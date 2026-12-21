using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// When a Prioritization Funding's <c>book_validatedamount</c> changes, refreshes
    /// <c>book_totalvalidatedamount</c> on the OPR UFR(s) above the PF's State UFR. The State UFR's
    /// own <c>book_validatedamount</c> is a formula column, so it follows the PF by itself but fires
    /// no event — this plugin is the trigger. A State UFR created / re-linked / deleted is handled by
    /// <see cref="UnfundedRequestRollup"/>.
    ///
    /// A PF has at most one State UFR (alternate key), but the lookup is read as a list so a stray
    /// duplicate (or a UFR in any status) still gets its parent refreshed. Registered Sync so the
    /// total is correct in the same transaction as the PF change; the cost is one small query plus
    /// at most one aggregate per PF save.
    ///
    /// Registration (Plugin Registration Tool — see PLUGIN-REGISTRATION.md → Unfunded Requests):
    ///   • Update — book_prioritizationfunding — PostOperation, Sync
    ///       FilteringAttributes: book_validatedamount
    ///       No images (the PF id comes from the Target).
    /// </summary>
    public class PrioritizationFundingUfrRollup : PluginBase
    {
        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.PrioritizationFunding ||
                context.MessageName != "Update")
                return;

            var target = GetTarget(context);
            if (!target.Contains(PrioritizationFundingAttributes.ValidatedAmount))
                return;

            // SYSTEM read: the UFR may be owned by another state's business unit.
            var system = ElevatedService.ForDerivedFieldSync(service);

            var query = new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(UnfundedRequestsAttributes.HigherLevelUFR),
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(UnfundedRequestsAttributes.PrioritizationFunding, ConditionOperator.Equal, target.Id),
                        new ConditionExpression(UnfundedRequestsAttributes.HigherLevelUFR, ConditionOperator.NotNull),
                    },
                },
            };

            var parents = new List<Guid>();
            foreach (var ufr in system.RetrieveMultiple(query).Entities)
                parents.Add(ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.HigherLevelUFR).Id);

            if (parents.Count == 0)
            {
                tracing.Trace($"PF {target.Id} has no State UFR with a parent — nothing to roll up.");
                return;
            }

            UfrRollupHelper.Recalculate(service, parents, tracing);
        }
    }
}
