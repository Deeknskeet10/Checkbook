using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// Keeps an FY27+ OPR UFR's plugin-written amounts (<c>book_unfundedamountopr</c>,
    /// <c>book_totalvalidatedamount</c>) correct when its set of child State UFRs changes: a State UFR
    /// is created, deleted, re-linked to another Prioritization (<c>book_prioritization</c>),
    /// re-parented (<c>book_higherlevelufr</c>), given another NPM amount
    /// (<c>book_npmunfundedamount</c>), or deactivated / reactivated (only active children
    /// count). Covers the live generator, the backfill and manual edits. A change to a Prioritization's
    /// own amounts is handled by <see cref="PrioritizationUfrRollup"/>.
    ///
    /// Every parent the row had before or has after is refreshed; <see cref="UfrRollupHelper"/> skips
    /// anything that is not an FY27+ OPR UFR, so FY26 parents are never written. The write goes to the
    /// parent's amounts and status. A status change fires this step once more for the OPR UFR, which has
    /// no parent, so it stops there — no loop, so no depth guard.
    ///
    /// Registration (Plugin Registration Tool — see PLUGIN-REGISTRATION.md → Unfunded Requests):
    ///   • Create — book_unfundedrequests — PostOperation, Sync
    ///   • Update — book_unfundedrequests — PostOperation, Sync
    ///       FilteringAttributes: book_prioritization, book_higherlevelufr, statecode, book_npmunfundedamount, book_finalunfundedamount
    ///       PreImage "PreImage": book_higherlevelufr
    ///   • Delete — book_unfundedrequests — PostOperation, Sync
    ///       PreImage "PreImage": book_higherlevelufr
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
                        // Without the pre-image the old parent cannot be seen. Fail loudly: a silent
                        // skip would leave the previous parent's amounts stale.
                        throw new InvalidPluginExecutionException(
                            "Pre-image 'PreImage' (book_higherlevelufr) is missing on the Update step.");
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
                tracing.Trace("No parent UFR — nothing to roll up.");
                return;
            }

            UfrRollupHelper.Recalculate(service, parents, tracing);
        }

        private static void AddParent(List<Guid> parents, Entity ufr)
        {
            var parent = ufr?.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.HigherLevelUFR);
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
