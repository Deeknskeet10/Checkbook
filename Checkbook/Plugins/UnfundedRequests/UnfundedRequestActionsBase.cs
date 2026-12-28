// FY2026 SUNSET: after June 1, 2027 an edit can remove the FY2026 process — see UnfundedRequestActionsLegacy.cs.
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// The State and NPM decisions on a UFR. Replaces the classic workflows "UFR - Remove State UFR"
    /// and "UFR - NPM State Actions"; deactivate both when these steps are registered.
    /// <list type="bullet">
    ///   <item>State Action = Remove State UFR: Prioritization requested = funded; UFR denied and deactivated.</item>
    ///   <item>State Action = Remove from NPM UFR: requested and validated = funded; UFR denied and deactivated.</item>
    ///   <item>NPM Recommendation = Accept: Prioritization validated = its requested amount.</item>
    ///   <item>NPM Recommendation = Reject: UFR denied and deactivated.</item>
    /// </list>
    /// FY27+ (<see cref="UnfundedRequestActions"/>) and FY26 (<see cref="UnfundedRequestActionsLegacy"/>)
    /// are separate classes with their own steps; each ignores the other's UFRs.
    ///
    /// Register BOTH classes the same way (see PLUGIN-REGISTRATION.md → Unfunded Requests):
    ///   Message=Update, entity book_unfundedrequests, Stage=PostOperation, Mode=Sync
    ///   FilteringAttributes: book_stateaction, book_npmstaterecommendation
    /// </summary>
    public abstract class UnfundedRequestActionsBase : PluginBase
    {
        private const string RemoveStateNarrative = "State has elected to remove this UFR";
        private const string RemoveNpmNarrative = "State has chosen to remove State and NPM UFR";
        private const string NpmRejectNarrative = "No non-State action is planned to be taken on this UFR";

        private const int InactiveStatusReason = 2;

        /// <summary>The UFR lookup to the Prioritization that this fiscal-year path reads.</summary>
        protected abstract string PrioritizationLookup { get; }

        /// <summary>True when the UFR belongs to this class's fiscal years.</summary>
        protected abstract bool Handles(Entity ufr);

        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.UnfundedRequests) return;
            if (context.MessageName != "Update") return;
            if (context.Stage != 40) return; // PostOperation only

            var target = GetTarget(context);
            var stateAction = target.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.StateAction)?.Value;
            var npm = target.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.NPMStateRecommendation)?.Value;

            var removeState = stateAction == StateUfrActionValues.RemoveStateUfr;
            var removeNpm = stateAction == StateUfrActionValues.RemoveFromNpmUfr;
            var accept = npm == NpmStateRecommendationValues.Accept;
            var reject = npm == NpmStateRecommendationValues.UnsubstantiatedReject;
            if (!removeState && !removeNpm && !accept && !reject) return;

            var ufr = service.Retrieve(EntityNames.UnfundedRequests, target.Id, new ColumnSet(
                UnfundedRequestsAttributes.UFRType,
                UnfundedRequestsAttributes.FiscalYear,
                UnfundedRequestsAttributes.Prioritization,
                UnfundedRequestsAttributes.StateRequirement));

            if (!Handles(ufr))
            {
                tracing.Trace("UFR belongs to the other fiscal-year path.");
                return;
            }

            // The user was allowed to set the decision; its effects touch columns they may not edit.
            service = ElevatedService.ForAuthorizedDecision(service);

            if (removeState || removeNpm)
            {
                UpdatePrioritization(service, tracing, ufr, (prio, update) =>
                {
                    var funded = prio.GetAttributeValue<decimal?>(PrioritizationAttributes.FundedAmountTDP) ?? 0m;
                    update[PrioritizationAttributes.RequestedAmount] = funded;
                    if (removeNpm) update[PrioritizationAttributes.ValidatedAmount] = funded;
                });
                Deny(service, target.Id, removeState ? RemoveStateNarrative : RemoveNpmNarrative);
                return;
            }

            if (accept)
            {
                UpdatePrioritization(service, tracing, ufr, (prio, update) =>
                    update[PrioritizationAttributes.ValidatedAmount] =
                        prio.GetAttributeValue<decimal?>(PrioritizationAttributes.RequestedAmount));
                return;
            }

            Deny(service, target.Id, NpmRejectNarrative);
        }

        private void UpdatePrioritization(
            IOrganizationService service,
            ITracingService tracing,
            Entity ufr,
            System.Action<Entity, Entity> apply)
        {
            var reference = ufr.GetAttributeValue<EntityReference>(PrioritizationLookup);
            if (reference == null)
            {
                // An OPR UFR has no Prioritization: only its own decision applies. A State UFR must
                // have one, or the decision would be recorded without changing any amount.
                if (ufr.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.UFRType)?.Value == UfrTypeValues.State)
                {
                    throw new InvalidPluginExecutionException(
                        "This State UFR is not linked to a Prioritization, so the action cannot be applied. " +
                        "Contact a Checkbook Administrator.");
                }

                tracing.Trace("No Prioritization on this OPR UFR — no amounts to update.");
                return;
            }

            var prio = service.Retrieve(EntityNames.Prioritization, reference.Id, new ColumnSet(
                PrioritizationAttributes.RequestedAmount,
                PrioritizationAttributes.FundedAmountTDP));
            var update = new Entity(EntityNames.Prioritization, reference.Id);
            apply(prio, update);
            service.Update(update);
        }

        private static void Deny(IOrganizationService service, System.Guid ufrId, string narrative)
        {
            service.Update(new Entity(EntityNames.UnfundedRequests, ufrId)
            {
                [UnfundedRequestsAttributes.Outcome] = new OptionSetValue(UfrOutcomeValues.DeniedNonConduct),
                [UnfundedRequestsAttributes.OutcomeNarrative] = narrative,
                [CommonAttributes.StateCode] = new OptionSetValue(StateCodeValues.Inactive),
                ["statuscode"] = new OptionSetValue(InactiveStatusReason),
            });
        }
    }
}
