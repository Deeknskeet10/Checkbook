using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;
using Checkbook.Plugins.StateSwaps.Helpers;

namespace Checkbook.Plugins.StateSwaps
{
    /// <summary>
    /// Post-operation orchestrator that posts an approved State Swap.
    ///
    /// Which approval posts it depends on SAG (SwapRules.CrossesSag, recomputed live):
    ///   • crosses SAG (and every FY26 swap): State A → State B → BE; book_beapproved = true posts.
    ///   • no part crosses SAG (FY27+):       State A → State B; the state approval that
    ///     leaves both state flags true posts (SwapValidator refuses BE approval on it).
    ///
    /// Fires on book_stateswap Update when the payload carries one of those
    /// approval flags = true and the swap is still active — deactivation at
    /// step 7 marks "processed" and the ledger-existence guard is the durable
    /// double-processing barrier. No nesting/Depth guard: server-side field
    /// setters on this table (real-time Business Rules, pre-op target
    /// mutation) can nest the decision-bearing save under another
    /// book_stateswap Update, and an ancestor-walk guard silently dropped
    /// every approval (same failure RealignmentProcessor had — see the note
    /// in ExecutePlugin).
    /// Runs the financial side effects:
    ///   1. Idempotency guard (existing ledger blocks re-processing)
    ///   2. Resolve LOAs + parent RFs for every active item
    ///   3. Ledger pairs: one debit + one credit per item, skipping items where
    ///      debit LOA == credit LOA (net-zero at the LOA level, per user spec)
    ///   4. Recalc LOA TDP for every LOA that got a ledger row
    ///   5. Apply Prio.FundedAmount + parent RF.TDP deltas (aggregated per Prio / RF)
    ///   6. Recalc LOA TDP again as a catch-all (mirrors Realignment)
    ///      then create AFP/Allotment Distributions (SwapDistributionCreator:
    ///      per direction, giving state → A18 pair + A18 → receiving state pair,
    ///      all linked to the swap via book_stateswap)
    ///   7. Deactivate the swap (statecode Inactive, statuscode 2 = Approved)
    ///
    /// Steps 3–6 above are the FY26 (Prio-level) path. FY27+ swaps (PF → PF legs,
    /// branch on book_newfiscalyear) resolve via SwapLOAResolver.ResolveLegs and run
    /// SwapExecutor instead (docs/StateSwap-FY27-Redesign.md §6); distributions and
    /// deactivation are shared.
    ///
    /// Validation (role gating, balance, overdraw) is owned by SwapValidator
    /// running pre-op on the same Update. By the time this runs we trust the
    /// input; the idempotency guard is defense-in-depth.
    ///
    /// Register PreImage 'PreImage' (full image) on the Update step, filtering attributes
    /// book_beapproved, book_stateaapproved, book_statebapproved.
    /// </summary>
    public class SwapApprovalPlugin : PluginBase
    {
        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.StateSwap) return;
            if (context.MessageName != "Update") return;

            // NOTE: Do NOT skip when nested inside another book_stateswap
            // Update. Real-time Business Rules / server-side field setters on
            // this table issue a nested book_stateswap Update, so the user's
            // BE-approval save can run *inside* that nesting — an
            // same-table-nesting guard here silently dropped every approval
            // (symptom: trace showed only "self re-entry — skipping"; no
            // ledgers, no distributions, swap never deactivated). Same failure
            // and same fix as RealignmentProcessor (commit 23aef51).
            //
            // No self re-entry guard is needed. The deactivation at step 7
            // writes only statecode/statuscode and this step is filtered on
            // book_beapproved, so it cannot re-trigger the orchestrator;
            // SwapRollupPlugin's parent writes (totals + isbalanced) cannot
            // either. Idempotency comes from the record-active check plus the
            // ledger-existence guard below.

            var target = GetTarget(context);
            var preImage = TryGetPreImage(context);

            // Value + active detection: processed swaps are always deactivated
            // at step 7, so an *active* swap whose payload carries
            // book_beapproved = true is unprocessed — even if the flag was
            // already true (a stuck approval that committed without processing
            // is re-driven by re-saving the flag; a transition check would
            // skip it). The ledger-existence guard below is the durable
            // double-processing barrier.
            bool recordActive =
                (preImage?.GetAttributeValue<OptionSetValue>(CommonAttributes.StateCode)?.Value
                 ?? StateCodeValues.Active) == StateCodeValues.Active;

            if (!recordActive)
            {
                tracing.Trace("SwapApprovalPlugin: swap already inactive (processed) — skipping.");
                return;
            }

            bool beApprovedInPayload = ApprovalTransitionDetector.PayloadHasBoolValue(
                target, StateSwapAttributes.BEApproved);
            bool stateAInPayload = ApprovalTransitionDetector.PayloadHasBoolValue(
                target, StateSwapAttributes.StateAApproved);
            bool stateBInPayload = ApprovalTransitionDetector.PayloadHasBoolValue(
                target, StateSwapAttributes.StateBApproved);

            if (!beApprovedInPayload && !stateAInPayload && !stateBInPayload)
            {
                tracing.Trace("SwapApprovalPlugin: no approval value in payload; nothing to do.");
                return;
            }

            var swapId = context.PrimaryEntityId;
            var swap = service.Retrieve(EntityNames.StateSwap, swapId,
                new ColumnSet(StateSwapAttributes.FiscalYear, StateSwapAttributes.StateA, StateSwapAttributes.StateB));

            // Which approval posts the swap: BE when it crosses SAG (SwapValidator refuses BE
            // approval otherwise), else the second state approval. A state approval that leaves
            // the other state outstanding, or that BE must still follow, posts nothing.
            bool postOnStateApproval = false;
            if (!beApprovedInPayload)
            {
                bool effA = GetEffectiveBool(target, preImage, StateSwapAttributes.StateAApproved);
                bool effB = GetEffectiveBool(target, preImage, StateSwapAttributes.StateBApproved);
                if (!effA || !effB)
                {
                    tracing.Trace("SwapApprovalPlugin: state approval recorded; the other state has not approved yet.");
                    return;
                }
                if (SwapRules.CrossesSag(service, tracing, swap))
                {
                    tracing.Trace("SwapApprovalPlugin: both states approved; swap crosses SAG — waiting for BE approval.");
                    return;
                }
                postOnStateApproval = true;
                tracing.Trace("SwapApprovalPlugin: both states approved and no part crosses SAG — posting now.");
            }

            // ---- 0. Authorize, then post as SYSTEM ----
            // The posting writes Ledgers, LOA TDP, Prio / PF / RF funding and Distributions across
            // both states. No user role may create Ledgers, so the posting runs in SYSTEM context
            // once the acting user is confirmed as an approver. SwapValidator already enforces this
            // pre-op; it is re-checked here (on InitiatingUserId, the real user) so the elevation
            // never depends on another step being registered.
            if (postOnStateApproval)
                AuthorizeStateApprover(service, tracing, context.InitiatingUserId, swap, stateAInPayload, stateBInPayload);
            else if (!UserRoleHelper.HasAnyRole(
                    service, tracing, context.InitiatingUserId,
                    RoleNames.BudgetExecutor, RoleNames.CheckbookAdministrator))
            {
                throw new InvalidPluginExecutionException(
                    "Only users in the Budget Executor or Checkbook Administrator roles " +
                    "may grant Budget Execution approval on a State Swap.");
            }
            service = ElevatedService.ForAuthorizedPosting(service);

            // ---- 1. Idempotency (defense-in-depth) ----
            if (LedgerIdempotency.HasExistingLedger(service, LedgerAttributes.StateSwap, swapId))
            {
                tracing.Trace(
                    "SwapApprovalPlugin: ledger entries already exist for this swap — orchestrator declines. " +
                    "(Validator should have blocked this pre-op; defensive guard.)");
                return;
            }

            tracing.Trace(
                $"SwapApprovalPlugin: processing {(postOnStateApproval ? "final state" : "BE")} approval on swap {swapId}.");

            bool legacy = SwapRules.IsLegacy(swap);

            // ---- 2. Resolve LOAs + RFs ----
            var items = legacy
                ? SwapLOAResolver.ResolveItems(service, tracing, swapId)
                : SwapLOAResolver.ResolveLegs(service, tracing, swapId);
            if (items.Count == 0)
            {
                throw new InvalidPluginExecutionException(
                    "State Swap has no active Swap Items to process.");
            }

            if (legacy)
                ExecuteLegacy(service, tracing, swapId, items);
            else
                SwapExecutor.Execute(service, tracing, swapId, items);

            // ---- 6b. AFP/Allotment Distributions (state → A18 → state) ----
            // Linked to the swap via book_stateswap; the swap-related
            // Distribution views and GFEBS entry work off these rows.
            SwapDistributionCreator.CreateDistributions(service, tracing, swapId, items);

            // ---- 7. Deactivate ----
            // statuscode 2 = Approved (mapped Inactive in the schema; labelled "BE Approved"
            // until 2026-12-10 — a same-SAG swap ends here without BE).
            tracing.Trace($"SwapApprovalPlugin: deactivating swap {swapId}.");
            service.Update(new Entity(EntityNames.StateSwap, swapId)
            {
                [CommonAttributes.StateCode] = new OptionSetValue(StateCodeValues.Inactive),
                [CommonAttributes.StatusCode] = new OptionSetValue(StatusCodeValues.InactiveDefault),
            });

            tracing.Trace("SwapApprovalPlugin: completed successfully.");
        }

        /// <summary>
        /// Mirrors SwapValidator.EnforceApprovalRoles for the state approval(s) in the payload:
        /// a state approver role, and membership in that state's business unit unless the user
        /// is a Checkbook Administrator.
        /// </summary>
        private static void AuthorizeStateApprover(
            IOrganizationService service, ITracingService tracing, Guid userId,
            Entity swap, bool stateAInPayload, bool stateBInPayload)
        {
            if (UserRoleHelper.HasAnyRole(service, tracing, userId, RoleNames.CheckbookAdministrator))
                return;
            if (!UserRoleHelper.HasAnyRole(service, tracing, userId,
                    RoleNames.StateApprover, RoleNames.StateAdministrator))
            {
                throw new InvalidPluginExecutionException(
                    "Only users in the State Approver, State Administrator, or Checkbook " +
                    "Administrator roles may approve a State Swap for a State.");
            }
            var sides = new[]
            {
                new { InPayload = stateAInPayload, State = swap.GetAttributeValue<EntityReference>(StateSwapAttributes.StateA), Label = "State A" },
                new { InPayload = stateBInPayload, State = swap.GetAttributeValue<EntityReference>(StateSwapAttributes.StateB), Label = "State B" },
            };
            foreach (var side in sides)
            {
                if (side.InPayload && (side.State == null
                        || !StateMembershipHelper.IsUserInStateBU(service, tracing, userId, side.State)))
                {
                    throw new InvalidPluginExecutionException(
                        $"You cannot approve the {side.Label} side of this Swap — your account " +
                        $"does not belong to {side.Label}'s business unit.");
                }
            }
        }

        /// <summary>FY26 (Prio-level) steps 3–6: ledgers, LOA recalcs, Prio / RF deltas.</summary>
        private static void ExecuteLegacy(
            IOrganizationService service,
            ITracingService tracing,
            Guid swapId,
            List<ResolvedSwapItem> items)
        {
            // ---- 3. Ledger pairs (skip same-LOA net-zero rows) ----
            var touchedLOAs = new HashSet<Guid>();
            foreach (var item in items)
            {
                if (item.DebitLOA.Id == item.CreditLOA.Id)
                {
                    tracing.Trace(
                        $"SwapApprovalPlugin: item {item.SwapItemId} debits + credits LOA {item.DebitLOA.Id} " +
                        "— net-zero at LOA, skipping ledger creation.");
                    continue;
                }

                LedgerCreator.CreateStateSwapPair(
                    service, tracing,
                    item.DebitLOA, item.CreditLOA,
                    item.Amount, swapId);

                touchedLOAs.Add(item.DebitLOA.Id);
                touchedLOAs.Add(item.CreditLOA.Id);
            }

            // ---- 4. Recalc LOA TDP after ledger writes ----
            // Intermediate: ledgers are in but the RF/Prio deltas (step 5) are not,
            // so remaining is transiently off. The non-negative guard runs on the
            // final recalc in step 6, not here.
            foreach (var loaId in touchedLOAs)
                TDPCalculationHelper.RecalculateLOATDP(service, loaId, tracing, enforceNonNegative: false);

            // ---- 5. Apply Prio + RF deltas ----
            // The RF validator's IsTriggeredByStateSwap bypass covers the
            // intermediate states this creates on each RF.
            SwapExecutorLegacy.ApplyFundingDeltas(service, tracing, items);

            // ---- 6. Recalc LOA TDP once more (catch-all, matches Realignment) ----
            foreach (var loaId in touchedLOAs)
                TDPCalculationHelper.RecalculateLOATDP(service, loaId, tracing);
        }
    }
}
