using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// Keeps an OPR UFR's <c>book_totalvalidatedamount</c> (Σ validated amount of its child State
    /// UFRs) correct when the child set changes: a State UFR with a Prioritization Funding is
    /// created, deleted, linked to / unlinked from a PF, re-parented to another OPR UFR
    /// (<c>book_higherlevelufr</c>), or deactivated / reactivated (only active children count). Covers the live generator, the backfill (AdoptLegacy sets the
    /// PF lookup), and manual edits. A change to the PF's own validated amount is handled by
    /// <see cref="PrioritizationFundingUfrRollup"/>.
    ///
    /// Only State UFRs that have a PF count (FY27+). FY26 State UFRs have a parent but no PF, so
    /// they leave the legacy parent untouched. The write goes to the OPR UFR's total column,
    /// which is not in this step's filter — no loop, so no depth guard.
    ///
    /// Registration (Plugin Registration Tool — see PLUGIN-REGISTRATION.md → Unfunded Requests):
    ///   • Create — book_unfundedrequests — PostOperation, Sync
    ///   • Update — book_unfundedrequests — PostOperation, Sync
    ///       FilteringAttributes: book_prioritizationfunding, book_higherlevelufr, statecode
    ///       PreImage "PreImage": book_prioritizationfunding, book_higherlevelufr
    ///   • Delete — book_unfundedrequests — PostOperation, Sync
    ///       PreImage "PreImage": book_prioritizationfunding, book_higherlevelufr
    /// </summary>
    public class UnfundedRequestRollup : PluginBase
    {
        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.UnfundedRequests) return;

            var parents = new List<Guid>();

            switch (context.MessageName)
            {
                case "Create":
                    AddParent(parents, GetTarget(context));
                    break;

                case "Update":
                {
                    var pre = TryGetPreImage(context);
                    if (pre == null)
                    {
                        // Without the pre-image an old parent / old PF cannot be seen. Fail loudly:
                        // a silent skip would leave the previous parent's total stale.
                        throw new InvalidPluginExecutionException(
                            "Pre-image 'PreImage' (book_prioritizationfunding, book_higherlevelufr) is missing on the Update step.");
                    }
                    AddParent(parents, pre);
                    AddParent(parents, Merge(pre, GetTarget(context)));
                    break;
                }

                case "Delete":
                    AddParent(parents, TryGetPreImage(context));
                    break;

                default:
                    return;
            }

            if (parents.Count == 0)
            {
                tracing.Trace("No State UFR with a PF and a parent — nothing to roll up.");
                return;
            }

            UfrRollupHelper.Recalculate(service, parents, tracing);
        }

        /// <summary>Adds the row's parent OPR UFR when the row is a PF-anchored State UFR.</summary>
        private static void AddParent(List<Guid> parents, Entity ufr)
        {
            if (ufr == null) return;
            if (ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.PrioritizationFunding) == null) return;

            var parent = ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.HigherLevelUFR);
            if (parent != null) parents.Add(parent.Id);
        }

        /// <summary>The row as it is after the update: pre-image values overridden by the Target.</summary>
        private static Entity Merge(Entity pre, Entity target)
        {
            var merged = new Entity(pre.LogicalName, pre.Id);
            foreach (var attr in pre.Attributes) merged[attr.Key] = attr.Value;
            foreach (var attr in target.Attributes) merged[attr.Key] = attr.Value;
            return merged;
        }
    }
}
