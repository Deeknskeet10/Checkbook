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
    /// When a Prioritization's amounts change, refreshes the plugin-written amounts on the OPR UFR above
    /// its State UFR (<c>book_unfundedamountopr</c>, <c>book_totalvalidatedamount</c>). The State UFR's own
    /// amount and Validated Amount are formula columns, so they follow the Prioritization by themselves
    /// but fire no event — this plugin is the trigger. A State UFR created / re-linked / (de)activated /
    /// deleted is handled by <see cref="UnfundedRequestRollup"/>. The OPR UFR's status follows its amount
    /// (see <see cref="UfrRollupHelper"/>); the State UFR's status is set by
    /// <see cref="UnfundedRequestGenerator"/>. Replaces PrioritizationFundingUfrRollup
    /// (the PF design).
    ///
    /// A Prioritization has at most one State UFR (alternate key <c>book_prioritizationufr</c>), but the
    /// lookup is read as a list so a stray duplicate still gets its parent refreshed. Non-FY27 parents are
    /// skipped by <see cref="UfrRollupHelper"/>. No depth guard: the Prioritization's amounts are written
    /// by roll-up plugins at depth 2+ (PrioritizationFundingRollup, the Itemized roll-up), and those
    /// writes must reach the UFR too. The write goes to the OPR UFR only — no loop.
    ///
    /// Registration (Plugin Registration Tool — see PLUGIN-REGISTRATION.md → Unfunded Requests):
    ///   • Update — book_prioritization — PostOperation, Sync
    ///       FilteringAttributes: book_newrequestedamount, book_newfundedamounttdp, book_validatedamount
    ///       No images (the Prioritization id comes from the Target).
    /// </summary>
    public class PrioritizationUfrRollup : PluginBase
    {
        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.Prioritization || context.MessageName != "Update")
                return;

            var target = GetTarget(context);

            // SYSTEM read: the UFR may be owned by another state's business unit.
            var system = ElevatedService.ForDerivedFieldSync(service);

            var query = new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(
                    UnfundedRequestsAttributes.HigherLevelUFR,
                    UnfundedRequestsAttributes.NPMStateRecommendation,
                    UnfundedRequestsAttributes.NpmUnfundedAmount,
                    CommonAttributes.StateCode),
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(UnfundedRequestsAttributes.Prioritization, ConditionOperator.Equal, target.Id),
                        new ConditionExpression(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, UfrTypeValues.State),
                        new ConditionExpression(UnfundedRequestsAttributes.HigherLevelUFR, ConditionOperator.NotNull),
                    },
                },
            };

            var parents = new List<Guid>();
            var rows = system.RetrieveMultiple(query).Entities;
            SyncUndecided(system, target.Id, rows);
            foreach (var ufr in rows)
                parents.Add(ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.HigherLevelUFR).Id);

            if (parents.Count == 0)
            {
                tracing.Trace($"Prioritization {target.Id} has no State UFR with a parent — nothing to roll up.");
                return;
            }

            UfrRollupHelper.Recalculate(service, parents, tracing);
        }

        /// <summary>
        /// Until the NPM accepts, a State UFR's NPM and final amounts follow its Prioritization's unfunded amount.
        /// </summary>
        private static void SyncUndecided(IOrganizationService system, Guid prioId, IEnumerable<Entity> ufrs)
        {
            var prio = system.Retrieve(EntityNames.Prioritization, prioId,
                new ColumnSet(PrioritizationAttributes.UnfundedAmount));
            var unfunded = Math.Round(UfrRules.PrioritizationUnfunded(prio), 2);
            foreach (var ufr in ufrs)
            {
                if (!UfrRules.IsActive(ufr) || UfrRules.IsNpmAccepted(ufr) ||
                    NumericHelper.ToDecimal(ufr, UnfundedRequestsAttributes.NpmUnfundedAmount) == unfunded) continue;
                system.Update(new Entity(EntityNames.UnfundedRequests, ufr.Id)
                {
                    [UnfundedRequestsAttributes.NpmUnfundedAmount] = unfunded,
                    [UnfundedRequestsAttributes.FinalUnfundedAmount] = unfunded,
                });
            }
        }
    }
}
