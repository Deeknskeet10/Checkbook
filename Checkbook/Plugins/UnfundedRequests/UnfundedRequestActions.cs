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
    /// Recommendation): Outcome = Denied, narrative, deactivated. No decision changes the
    /// Prioritization's amounts. Order, roles and the NPM's amount are checked before this, in
    /// <see cref="UnfundedRequestProcess"/>. FY26: <see cref="UnfundedRequestActionsLegacy"/>.
    ///
    /// Register (see PLUGIN-REGISTRATION.md → Unfunded Requests):
    ///   Message=Update, entity book_unfundedrequests, Stage=PostOperation, Mode=Sync
    ///   FilteringAttributes: book_staterecommendation, book_stateaction, book_npmstaterecommendation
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
            var narrative = RejectionNarrative(target);
            if (narrative == null) return;

            // The user was allowed to reject; the outcome columns are ones they may not edit.
            var system = ElevatedService.ForAuthorizedDecision(service);
            var ufr = system.Retrieve(EntityNames.UnfundedRequests, target.Id, new ColumnSet(
                UnfundedRequestsAttributes.UFRType,
                UnfundedRequestsAttributes.FiscalYear,
                UnfundedRequestsAttributes.Prioritization,
                CommonAttributes.StateCode));

            if (UfrRules.IsLegacyUfr(ufr) ||
                UfrProcess.ValueOf(ufr, UnfundedRequestsAttributes.UFRType) != UfrTypeValues.State)
            {
                tracing.Trace("Not an FY27+ State UFR — nothing to close.");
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
