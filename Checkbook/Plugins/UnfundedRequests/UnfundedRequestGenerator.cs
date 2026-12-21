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
    /// "UFR - Generate All Requests" flows for FY27+ funding: whenever a funding row's
    /// unfunded amount is above zero, it makes sure that row has an active UFR.
    /// <list type="bullet">
    ///   <item><b>Prioritization Funding</b> (unfunded = Max(0, validated − funded)) →
    ///   <b>State UFR</b> (<c>book_ufrtype</c> = 0) anchored on <c>book_prioritizationfunding</c>.
    ///   It also makes sure the parent OPR UFR for the PF's Requirement Funding exists and is
    ///   active, and links it as <c>book_higherlevelufr</c>.</item>
    ///   <item><b>Requirement Funding</b> (unfunded = Max(0, validated − funded)) →
    ///   <b>OPR UFR</b> (<c>book_ufrtype</c> = 1) anchored on <c>book_requirementfunding</c>
    ///   (+ <c>book_keycolumnrequirementfunding</c> for the alternate key).</item>
    /// </list>
    /// No UFR yet → create it. UFR exists but inactive → reactivate it, unless it was closed by
    /// a decision (State removed it / NPM denied it — <see cref="UfrRules.IsClosedByDecision"/>),
    /// which stays closed. Already active → no-op. A PF whose parent OPR UFR was closed by a
    /// decision gets no State UFR. Nothing is ever deactivated here (an unfunded amount dropping
    /// to 0 leaves the UFR alone).
    ///
    /// UFRs created here never set the legacy Requirement / Prioritization lookups
    /// (<c>book_requirement</c>, <c>book_staterequirement</c>, "zz…" in Dev). UFR amounts are
    /// formula columns, so nothing is written for them — they follow the funding rows.
    ///
    /// The unfunded amounts are formula columns and fire no events, so the steps filter on the
    /// columns those formulas read. A PF funding change rolls up to its RF
    /// (<c>PrioritizationFundingRollup</c> writes the RF's new validated/funded amounts), which
    /// fires the RF step too — so the OPR UFR is also covered by that path. The State path still
    /// ensures the parent itself, because the RF can net to 0 unfunded while one PF is short.
    ///
    /// Legacy (FY26-and-earlier) Requirement Fundings are skipped; the flows still own them.
    ///
    /// Register (see PLUGIN-REGISTRATION.md → Unfunded Requests). Async, so a UFR problem never
    /// blocks a funding save, and each write commits on its own (lets the duplicate-key
    /// recovery below work):
    ///   • Create — book_prioritizationfunding — PostOperation, Async
    ///   • Update — book_prioritizationfunding — PostOperation, Async
    ///       FilteringAttributes: book_validatedamount, book_fundedamount, statecode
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
                case EntityNames.PrioritizationFunding:
                    HandlePrioritizationFunding(writer, target.Id, tracing);
                    break;
                case EntityNames.RequirementFunding:
                    if (context.MessageName != "Update") return;
                    HandleRequirementFunding(writer, target.Id, tracing);
                    break;
            }
        }

        // ── Prioritization Funding → State UFR ───────────────────────────────

        private static void HandlePrioritizationFunding(
            IOrganizationService service, Guid pfId, ITracingService tracing)
        {
            var pf = service.Retrieve(EntityNames.PrioritizationFunding, pfId, new ColumnSet(
                PrioritizationFundingAttributes.Name,
                PrioritizationFundingAttributes.ValidatedAmount,
                PrioritizationFundingAttributes.FundedAmount,
                PrioritizationFundingAttributes.Prioritization,
                PrioritizationFundingAttributes.RequirementFunding,
                PrioritizationFundingAttributes.LineOfAccounting,
                CommonAttributes.OwnerId,
                CommonAttributes.StateCode));

            if (!IsActive(pf))
            {
                tracing.Trace("PF inactive — no UFR.");
                return;
            }

            var unfunded = Unfunded(
                pf.GetAttributeValue<decimal?>(PrioritizationFundingAttributes.ValidatedAmount),
                pf.GetAttributeValue<decimal?>(PrioritizationFundingAttributes.FundedAmount));
            if (unfunded <= 0m)
            {
                tracing.Trace($"PF unfunded amount {unfunded} — no UFR.");
                return;
            }

            var rfRef = pf.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.RequirementFunding);
            if (rfRef == null)
            {
                tracing.Trace("PF has no Requirement Funding — no UFR.");
                return;
            }

            var rf = RetrieveRequirementFunding(service, rfRef.Id);
            if (!IsActive(rf))
            {
                tracing.Trace("PF's Requirement Funding is inactive — no UFR.");
                return;
            }
            if (IsLegacy(rf))
            {
                tracing.Trace("PF's Requirement Funding is a legacy FY — left to the generation flows.");
                return;
            }

            // The State UFR rolls up into the OPR UFR, so the parent must exist and be active.
            var oprId = EnsureOprUfr(service, rf, tracing);
            if (oprId == null)
            {
                tracing.Trace("The RF's OPR UFR was closed by a decision — no State UFR.");
                return;
            }

            var existing = FindUfr(service, UfrTypeValues.State,
                UnfundedRequestsAttributes.PrioritizationFunding, pfId);
            if (existing != null)
            {
                ActivateIfNeeded(service, existing, oprId, tracing);
                return;
            }

            var ufr = UfrFactory.NewStateUfr(service, pf, rfRef, oprId.Value);

            CreateOrRecover(service, ufr, tracing,
                () => FindUfr(service, UfrTypeValues.State, UnfundedRequestsAttributes.PrioritizationFunding, pfId),
                found => ActivateIfNeeded(service, found, oprId, tracing));
        }

        // ── Requirement Funding → OPR UFR ────────────────────────────────────

        private static void HandleRequirementFunding(
            IOrganizationService service, Guid rfId, ITracingService tracing)
        {
            var rf = RetrieveRequirementFunding(service, rfId);
            if (!IsActive(rf))
            {
                tracing.Trace("RF inactive — no UFR.");
                return;
            }
            if (IsLegacy(rf))
            {
                tracing.Trace("RF is a legacy FY — left to the generation flows.");
                return;
            }

            var unfunded = Unfunded(
                rf.GetAttributeValue<decimal?>(RequirementFundingAttributes.ValidatedAmount),
                rf.GetAttributeValue<decimal?>(RequirementFundingAttributes.FundedAmount));
            if (unfunded <= 0m)
            {
                tracing.Trace($"RF unfunded amount {unfunded} — no UFR.");
                return;
            }

            EnsureOprUfr(service, rf, tracing);
        }

        /// <summary>
        /// Returns the id of the RF's active OPR UFR, creating it or reactivating it as needed.
        /// Returns null when the only OPR UFR is inactive and was closed by a decision — it stays
        /// closed, and no State UFR may be hung under it.
        /// Callers have already checked the RF is active and not a legacy FY.
        /// </summary>
        private static Guid? EnsureOprUfr(IOrganizationService service, Entity rf, ITracingService tracing)
        {
            var existing = FindUfr(service, UfrTypeValues.OPR,
                UnfundedRequestsAttributes.KeyColumnRequirementFunding, rf.Id);
            if (existing != null)
                return ActivateIfNeeded(service, existing, null, tracing) ? existing.Id : (Guid?)null;

            var ufr = UfrFactory.NewOprUfr(service, rf);

            Guid? id = null;
            CreateOrRecover(service, ufr, tracing,
                () => FindUfr(service, UfrTypeValues.OPR, UnfundedRequestsAttributes.KeyColumnRequirementFunding, rf.Id),
                found => id = ActivateIfNeeded(service, found, null, tracing) ? found.Id : (Guid?)null,
                created => id = created);
            return id;
        }

        // ── Shared helpers ───────────────────────────────────────────────────

        private static Entity RetrieveRequirementFunding(IOrganizationService service, Guid rfId)
        {
            return service.Retrieve(EntityNames.RequirementFunding, rfId, new ColumnSet(
                RequirementFundingAttributes.Name,
                RequirementFundingAttributes.ValidatedAmount,
                RequirementFundingAttributes.FundedAmount,
                RequirementFundingAttributes.FiscalYear,
                RequirementFundingAttributes.Requirement,
                RequirementFundingAttributes.LineOfAccounting,
                CommonAttributes.OwnerId,
                CommonAttributes.StateCode));
        }

        /// <summary>Any UFR (active or not) of <paramref name="type"/> whose anchor lookup is <paramref name="anchorId"/>.</summary>
        private static Entity FindUfr(IOrganizationService service, int type, string anchorLookup, Guid anchorId)
        {
            var query = new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(UfrRules.DecisionColumns)
                {
                    Columns = { CommonAttributes.StateCode, UnfundedRequestsAttributes.HigherLevelUFR },
                },
                TopCount = 1,
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, type),
                        new ConditionExpression(anchorLookup, ConditionOperator.Equal, anchorId),
                    },
                },
            };
            // Prefer an active row if there are several.
            query.AddOrder(CommonAttributes.StateCode, OrderType.Ascending);
            var rows = service.RetrieveMultiple(query).Entities;
            return rows.Count > 0 ? rows[0] : null;
        }

        /// <summary>
        /// Reactivates <paramref name="ufr"/> if inactive — unless it was closed by a decision
        /// (<see cref="UfrRules.IsClosedByDecision"/>: State removed it, NPM denied it), in which
        /// case it is left untouched. For a State UFR, also fills <c>book_higherlevelufr</c> when
        /// it is empty or points elsewhere.
        /// Returns true when the UFR is (now) active; false when it stays closed.
        /// </summary>
        private static bool ActivateIfNeeded(
            IOrganizationService service, Entity ufr, Guid? parentId, ITracingService tracing)
        {
            if (!IsActive(ufr) && UfrRules.IsClosedByDecision(ufr))
            {
                tracing.Trace($"UFR {ufr.Id} was closed by a decision (State removed / NPM denied) — not reactivated.");
                return false;
            }

            var update = new Entity(EntityNames.UnfundedRequests, ufr.Id);

            if (!IsActive(ufr))
            {
                update[CommonAttributes.StateCode] = new OptionSetValue(StateCodeValues.Active);
                update[CommonAttributes.StatusCode] = new OptionSetValue(1); // book_unfundedrequests' only Active reason
            }

            if (parentId.HasValue &&
                ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.HigherLevelUFR)?.Id != parentId.Value)
            {
                update[UnfundedRequestsAttributes.HigherLevelUFR] =
                    new EntityReference(EntityNames.UnfundedRequests, parentId.Value);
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

        // Shared with the GenerateUnfundedRequestsPlugin backfill — see UfrRules.
        private static decimal Unfunded(decimal? validated, decimal? funded) => UfrRules.Unfunded(validated, funded);

        private static bool IsLegacy(Entity rf) => UfrRules.IsLegacy(rf);

        private static bool IsActive(Entity row) => UfrRules.IsActive(row);

    }
}
