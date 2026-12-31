using System;
using System.ServiceModel;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// FY27+ Unfunded Request (UFR) generation. Replaces the "UFR - Generate Request" /
    /// "UFR - Generate All Requests" flows for FY27+.
    /// <list type="bullet">
    ///   <item><b>Prioritization</b> (any approval status, unfunded amount = its <c>book_unfundedamount</c>
    ///   above 0) → <b>State UFR</b> (<c>book_ufrtype</c> = 0) anchored on <c>book_prioritization</c>,
    ///   under the <b>OPR UFR</b> of its Requirement for that fiscal year (created / reactivated as
    ///   needed and linked as <c>book_higherlevelufr</c>).</item>
    ///   <item><b>Requirement Funding</b> of a <b>directly funded</b> Requirement (no active
    ///   Prioritization in that FY) → the Requirement's <b>OPR UFR</b> for that FY, with no State UFRs,
    ///   when Σ the Requirement's RF unfunded amounts is above 0. Its amount is refreshed on every RF
    ///   change — also when it drops to 0. RF changes on prioritized Requirements are ignored: their OPR
    ///   amount follows the Prioritizations (<see cref="PrioritizationUfrRollup"/>).</item>
    /// </list>
    /// No UFR yet → create it. UFR exists but inactive → reactivate it, unless it was closed by a
    /// decision (<see cref="UfrRules.IsClosedByDecision"/>), which stays closed. Already active → no-op
    /// (a State UFR's parent link is repaired). A Prioritization whose parent OPR UFR was closed by a
    /// decision gets no State UFR.
    ///
    /// Once the NPM accepted a State UFR, its unfunded amount is what is left of the amount the NPM confirmed
    /// (its own <c>book_unfundedamount</c>), not the Prioritization's. A higher requested amount does not raise it.
    ///
    /// Unfunded amount 0 → the active State UFR is deactivated, with no decision recorded, so it is
    /// reactivated when the amount is above 0 again. The OPR UFR follows its own amount the same way in
    /// <see cref="UfrRollupHelper"/>.
    ///
    /// OPR UFR = <c>book_requirement</c> + <c>book_fiscalyear</c> (alternate key
    /// <c>book_newrequirementufr</c>); State UFR = <c>book_prioritization</c> (alternate key
    /// <c>book_prioritizationufr</c>). No LOA, no Requirement Funding; State UFRs leave
    /// <c>book_requirement</c> empty (see <see cref="UfrFactory"/>).
    ///
    /// Legacy (FY26-and-earlier) rows are skipped; the flows still own them.
    ///
    /// Register (see PLUGIN-REGISTRATION.md → Unfunded Requests). Async, so a UFR problem never
    /// blocks a save, and each write commits on its own (lets the duplicate-key recovery work):
    ///   • Create — book_prioritization — PostOperation, Async
    ///   • Update — book_prioritization — PostOperation, Async
    ///       FilteringAttributes: book_newrequestedamount, book_newfundedamounttdp, book_requirement, statecode
    ///   • Update — book_requirementfunding — PostOperation, Async
    ///       FilteringAttributes: book_newvalidatedamount, book_newfundedamount, statecode
    /// No images: the row is re-read, because an async job can run after later edits.
    /// </summary>
    public class UnfundedRequestGenerator : PluginBase
    {
        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.MessageName != "Create" && context.MessageName != "Update") return;

            var target = GetTarget(context);
            var writer = ElevatedService.ForGeneratedRecords(service);

            switch (context.PrimaryEntityName)
            {
                case EntityNames.Prioritization:
                    HandlePrioritization(writer, target.Id, tracing);
                    break;
                case EntityNames.RequirementFunding:
                    if (context.MessageName != "Update") return;
                    HandleRequirementFunding(writer, target.Id, tracing);
                    break;
                default:
                    // Steps left over from the PF design (book_prioritizationfunding) do nothing — remove them.
                    tracing.Trace($"UnfundedRequestGenerator does not handle {context.PrimaryEntityName} — step can be removed.");
                    break;
            }
        }

        // ── Prioritization → State UFR (+ parent OPR UFR) ────────────────────

        private static void HandlePrioritization(IOrganizationService service, Guid prioId, ITracingService tracing)
        {
            var columns = new ColumnSet(UfrFactory.PrioritizationColumns);
            columns.AddColumns(UfrRules.PrioritizationAmountColumns);
            var prio = service.Retrieve(EntityNames.Prioritization, prioId, columns);

            if (UfrRules.IsLegacyPrioritization(prio)) { tracing.Trace("Legacy FY — left to the generation flows."); return; }

            var existing = FindStateUfr(service, prioId);
            var unfunded = UfrRules.PrioritizationUnfunded(prio);
            // Fully funded, or everything the NPM / BE approved has been funded. An approved 0 stays open.
            var approvedFunded = existing != null && UfrRules.IsNpmAccepted(existing) &&
                (NumericHelper.ToDecimal(existing, UnfundedRequestsAttributes.FinalUnfundedAmount) ?? 0m) > 0m &&
                UfrRules.Remaining(existing, unfunded,
                    NumericHelper.ToDecimal(prio, PrioritizationAttributes.FundedAmountTDP) ?? 0m) <= 0m;
            if (unfunded <= 0m || approvedFunded)
            {
                DeactivateStateUfr(service, existing, tracing);
                return;
            }

            if (!UfrRules.IsActive(prio)) { tracing.Trace("Prioritization inactive — no UFR."); return; }

            var reqRef = prio.GetAttributeValue<EntityReference>(PrioritizationAttributes.Requirement);
            if (reqRef == null) { tracing.Trace("Prioritization has no Requirement — no UFR."); return; }

            var fy = UfrRules.FiscalYearOf(prio, PrioritizationAttributes.FiscalYear).Value; // not legacy ⇒ set

            var requirement = service.Retrieve(EntityNames.Requirements, reqRef.Id, new ColumnSet(UfrFactory.RequirementColumns));
            if (!UfrRules.IsActive(requirement)) { tracing.Trace("Requirement inactive — no UFR."); return; }

            // Checked before the parent: a closed State UFR must not reactivate an OPR UFR that has nothing left to fund.
            if (existing != null && !UfrRules.IsActive(existing) && UfrRules.IsClosedByDecision(existing))
            {
                tracing.Trace($"State UFR {existing.Id} was closed by a decision — not reactivated.");
                return;
            }

            // The State UFR rolls up into the OPR UFR, so the parent must exist and be active.
            var oprId = EnsureOprUfr(service, requirement, fy, tracing);
            if (oprId == null)
            {
                tracing.Trace("The Requirement's OPR UFR for this FY was closed by a decision — no State UFR.");
                return;
            }

            if (existing != null)
            {
                ActivateIfNeeded(service, existing, oprId, tracing);
                return;
            }

            CreateOrRecover(service, UfrFactory.NewStateUfr(prio, oprId.Value), tracing,
                () => FindStateUfr(service, prioId),
                found => ActivateIfNeeded(service, found, oprId, tracing));
        }

        /// <summary>
        /// Deactivates the Prioritization's active State UFR: nothing is left to fund. Its State Action
        /// (Pending / Accepted) stays. The status change
        /// fires <see cref="UnfundedRequestRollup"/>, which refreshes the parent OPR UFR.
        /// </summary>
        private static void DeactivateStateUfr(IOrganizationService service, Entity ufr, ITracingService tracing)
        {
            if (ufr == null || !UfrRules.IsActive(ufr))
            {
                tracing.Trace("Unfunded amount is 0 — no active State UFR to deactivate.");
                return;
            }

            var update = new Entity(EntityNames.UnfundedRequests, ufr.Id);
            UfrRules.SetActive(update, false);
            service.Update(update);
            tracing.Trace($"Unfunded amount is 0 — State UFR {ufr.Id} deactivated.");
        }

        // ── Requirement Funding of a directly funded Requirement → OPR UFR ───

        private static void HandleRequirementFunding(IOrganizationService service, Guid rfId, ITracingService tracing)
        {
            var rf = service.Retrieve(EntityNames.RequirementFunding, rfId, new ColumnSet(
                RequirementFundingAttributes.Requirement,
                RequirementFundingAttributes.FiscalYear));

            if (UfrRules.IsLegacy(rf)) { tracing.Trace("RF is a legacy FY — left to the generation flows."); return; }

            var reqRef = rf.GetAttributeValue<EntityReference>(RequirementFundingAttributes.Requirement);
            if (reqRef == null) { tracing.Trace("RF has no Requirement — no UFR."); return; }

            var fy = UfrRules.FiscalYearOf(rf, RequirementFundingAttributes.FiscalYear).Value; // not legacy ⇒ set

            if (UfrRollupHelper.HasActivePrioritization(service, reqRef.Id, fy))
            {
                tracing.Trace("Requirement is prioritized — its OPR UFR follows the Prioritizations, not the RF.");
                return;
            }

            // The RF itself may be inactive now: the Requirement-level total is what counts.
            var total = UfrRollupHelper.SumDirectUnfunded(service, reqRef.Id, fy);
            var existing = FindOprUfr(service, reqRef.Id, fy);
            var oprId = existing?.Id;

            if (total > 0m)
            {
                var requirement = service.Retrieve(EntityNames.Requirements, reqRef.Id, new ColumnSet(UfrFactory.RequirementColumns));
                if (UfrRules.IsActive(requirement))
                    oprId = EnsureOprUfr(service, requirement, fy, tracing) ?? oprId;
                else
                    tracing.Trace("Requirement inactive — no OPR UFR created or reactivated.");
            }
            else
            {
                tracing.Trace($"Directly funded Requirement unfunded total {total}.");
            }

            // Write the amount — including 0, which also deactivates it — on whatever OPR UFR exists, closed or not.
            if (oprId.HasValue)
                UfrRollupHelper.Recalculate(service, new[] { oprId.Value }, tracing);
        }

        /// <summary>
        /// Returns the id of the Requirement's active OPR UFR for <paramref name="fiscalYear"/>, creating
        /// it or reactivating it as needed. Returns null when the only one is inactive and was closed by a
        /// decision — it stays closed, and no State UFR may be hung under it.
        /// </summary>
        private static Guid? EnsureOprUfr(IOrganizationService service, Entity requirement, int fiscalYear, ITracingService tracing)
        {
            var existing = FindOprUfr(service, requirement.Id, fiscalYear);
            if (existing != null)
                return ActivateIfNeeded(service, existing, null, tracing) ? existing.Id : (Guid?)null;

            Guid? id = null;
            CreateOrRecover(service, UfrFactory.NewOprUfr(requirement, fiscalYear), tracing,
                () => FindOprUfr(service, requirement.Id, fiscalYear),
                found => id = ActivateIfNeeded(service, found, null, tracing) ? found.Id : (Guid?)null,
                created => id = created);
            return id;
        }

        // ── Shared helpers ───────────────────────────────────────────────────

        private static Entity FindOprUfr(IOrganizationService service, Guid requirementId, int fiscalYear)
        {
            return FindUfr(service, UfrTypeValues.OPR,
                new ConditionExpression(UnfundedRequestsAttributes.Requirement, ConditionOperator.Equal, requirementId),
                new ConditionExpression(UnfundedRequestsAttributes.FiscalYear, ConditionOperator.Equal, fiscalYear));
        }

        private static Entity FindStateUfr(IOrganizationService service, Guid prioId)
        {
            return FindUfr(service, UfrTypeValues.State,
                new ConditionExpression(UnfundedRequestsAttributes.Prioritization, ConditionOperator.Equal, prioId));
        }

        /// <summary>Any UFR (active or not) of <paramref name="type"/> matching <paramref name="anchor"/>; an active one first.</summary>
        private static Entity FindUfr(IOrganizationService service, int type, params ConditionExpression[] anchor)
        {
            var query = new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(UfrRules.DecisionColumns)
                {
                    Columns =
                    {
                        CommonAttributes.StateCode,
                        UnfundedRequestsAttributes.HigherLevelUFR,
                        UnfundedRequestsAttributes.FinalUnfundedAmount,
                        UnfundedRequestsAttributes.NpmFundedBaseline,
                    },
                },
                TopCount = 1,
            };
            query.Criteria.AddCondition(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, type);
            foreach (var condition in anchor) query.Criteria.AddCondition(condition);
            query.AddOrder(CommonAttributes.StateCode, OrderType.Ascending); // prefer an active row
            var rows = service.RetrieveMultiple(query).Entities;
            return rows.Count > 0 ? rows[0] : null;
        }

        /// <summary>
        /// Reactivates <paramref name="ufr"/> if inactive — unless it was closed by a decision, in which
        /// case it is left untouched. For a State UFR, also fills <c>book_higherlevelufr</c> when it is
        /// empty or points elsewhere. Returns true when the UFR is (now) active; false when it stays closed.
        /// </summary>
        private static bool ActivateIfNeeded(IOrganizationService service, Entity ufr, Guid? parentId, ITracingService tracing)
        {
            if (!UfrRules.IsActive(ufr) && UfrRules.IsClosedByDecision(ufr))
            {
                tracing.Trace($"UFR {ufr.Id} was closed by a decision (State removed / NPM or RI denied) — not reactivated.");
                return false;
            }

            var update = new Entity(EntityNames.UnfundedRequests, ufr.Id);

            if (!UfrRules.IsActive(ufr)) UfrRules.SetActive(update, true);

            if (parentId.HasValue &&
                ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.HigherLevelUFR)?.Id != parentId.Value)
            {
                update[UnfundedRequestsAttributes.HigherLevelUFR] = new EntityReference(EntityNames.UnfundedRequests, parentId.Value);
            }

            if (update.Attributes.Count == 0)
            {
                tracing.Trace($"UFR {ufr.Id} already active — nothing to do.");
                return true;
            }

            service.Update(update);
            tracing.Trace($"UFR {ufr.Id} updated ({string.Join(", ", update.Attributes.Keys)}).");
            return true;
        }

        /// <summary>
        /// Creates <paramref name="ufr"/>. If another job created the same UFR first (alternate-key
        /// violation), re-reads it and hands it to <paramref name="onExisting"/> instead.
        /// </summary>
        private static void CreateOrRecover(
            IOrganizationService service, Entity ufr, ITracingService tracing,
            Func<Entity> refind, Action<Entity> onExisting, Action<Guid> onCreated = null)
        {
            try
            {
                var id = service.Create(ufr);
                tracing.Trace($"Created UFR {id} '{ufr.GetAttributeValue<string>(UnfundedRequestsAttributes.Name)}'.");
                onCreated?.Invoke(id);
            }
            catch (FaultException<OrganizationServiceFault> ex) when (UfrFactory.IsDuplicate(ex))
            {
                tracing.Trace($"UFR create hit a duplicate key ({ex.Detail.ErrorCode:X}); using the existing row.");
                var found = refind();
                if (found == null) throw;
                onExisting(found);
            }
        }
    }
}
