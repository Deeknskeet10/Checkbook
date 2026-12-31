using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// Closes an FY27+ State UFR that is rejected at any step (State Input, State Approval, NPM
    /// Recommendation), and an FY27+ OPR UFR that the NPM rejects at NPM Input: Outcome = Denied, narrative,
    /// deactivated. (An RI rejection is closed by the "UFR - RI Actions" workflow.) No decision changes the
    /// Prioritization's amounts. Order, roles and the NPM's amount are checked before this, in
    /// <see cref="UnfundedRequestProcess"/>. FY26: <see cref="UnfundedRequestActionsLegacy"/>.
    ///
    /// Register (see PLUGIN-REGISTRATION.md → Unfunded Requests):
    ///   Message=Update, entity book_unfundedrequests, Stage=PostOperation, Mode=Sync
    ///   FilteringAttributes: book_staterecommendation, book_stateaction, book_npmstaterecommendation,
    ///   book_npmrecommendation, book_outcome
    /// </summary>
    public class UnfundedRequestActions : PluginBase
    {
        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.UnfundedRequests) return;
            if (context.MessageName != "Update") return;
            if (context.Stage != 40) return; // PostOperation only

            var target = GetTarget(context);
            if (target.Contains(UnfundedRequestsAttributes.Outcome)) MarkStateUfrs(service, target);

            var oprRejected = UfrProcess.ValueOf(target, UnfundedRequestsAttributes.NPMRecommendation) == UfrProcess.OprReject;
            var narrative = oprRejected ? "The NPM rejected this UFR." : RejectionNarrative(target);
            if (narrative == null) return;

            // The user was allowed to reject; the outcome columns are ones they may not edit.
            var system = ElevatedService.ForAuthorizedDecision(service);
            var ufr = system.Retrieve(EntityNames.UnfundedRequests, target.Id, new ColumnSet(
                UnfundedRequestsAttributes.UFRType,
                UnfundedRequestsAttributes.FiscalYear,
                UnfundedRequestsAttributes.Prioritization,
                CommonAttributes.StateCode));

            if (UfrRules.IsLegacyUfr(ufr) ||
                UfrProcess.ValueOf(ufr, UnfundedRequestsAttributes.UFRType) !=
                    (oprRejected ? UfrTypeValues.OPR : UfrTypeValues.State))
            {
                tracing.Trace("FY26 UFR, or not the type this decision belongs to — nothing to close.");
                return;
            }

            // Already closed: the decision was re-sent (Excel, flows).
            if (!UfrRules.IsActive(ufr)) return;

            var update = new Entity(EntityNames.UnfundedRequests, target.Id)
            {
                [UnfundedRequestsAttributes.Outcome] = new OptionSetValue(UfrOutcomeValues.DeniedNonConduct),
                [UnfundedRequestsAttributes.OutcomeNarrative] = narrative,
            };
            UfrRules.SetActive(update, false);
            system.Update(update);
        }

        /// <summary>
        /// When an OPR UFR gets its final Outcome, its active State UFRs become "OPR UFR Completed"; when the
        /// Outcome is set back to Awaiting Decision they return to Pending / Accepted.
        /// </summary>
        private static void MarkStateUfrs(IOrganizationService service, Entity target)
        {
            var system = ElevatedService.ForAuthorizedDecision(service);
            var completed = UfrRules.IsFinalOutcome(UfrProcess.ValueOf(target, UnfundedRequestsAttributes.Outcome));
            var query = new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(UnfundedRequestsAttributes.DecisionStatus,
                    UnfundedRequestsAttributes.NPMStateRecommendation),
            };
            query.Criteria.AddCondition(UnfundedRequestsAttributes.HigherLevelUFR, ConditionOperator.Equal, target.Id);
            query.Criteria.AddCondition(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, UfrTypeValues.State);
            query.Criteria.AddCondition(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);

            // Only an OPR UFR has State UFRs under it, so no type check on the parent.
            foreach (var child in system.RetrieveMultiple(query).Entities)
            {
                var status = completed ? StateDecisionStatusValues.OprCompleted
                    : UfrRules.IsNpmAccepted(child) ? StateDecisionStatusValues.Accepted : StateDecisionStatusValues.Pending;
                if (UfrProcess.ValueOf(child, UnfundedRequestsAttributes.DecisionStatus) == status) continue;
                system.Update(new Entity(EntityNames.UnfundedRequests, child.Id)
                {
                    [UnfundedRequestsAttributes.DecisionStatus] = new OptionSetValue(status),
                });
            }
        }

        private static string RejectionNarrative(Entity target)
        {
            if (Rejects(target, UnfundedRequestsAttributes.NPMStateRecommendation)) return "The NPM rejected this UFR.";
            if (Rejects(target, UnfundedRequestsAttributes.StateAction)) return "The State rejected this UFR at State Approval.";
            return Rejects(target, UnfundedRequestsAttributes.StateRecommendation)
                ? "The State rejected this UFR at State Input."
                : null;
        }

        private static bool Rejects(Entity target, string column)
        {
            return UfrProcess.ValueOf(target, column) == UfrProcess.StateReject;
        }
    }
}
