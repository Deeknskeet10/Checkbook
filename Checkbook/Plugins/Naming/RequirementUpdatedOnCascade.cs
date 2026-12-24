using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.Naming
{
    /// <summary>
    /// Keeps derived record names in step with the names they embed. When a
    /// parent's <c>book_name</c> really changes, stamps
    /// <c>book_requirementupdatedon</c> = now on every active child whose name
    /// contains the parent's name. That column is a filtering attribute on each
    /// child's name builder, so the stamp re-fires it and the child renames
    /// itself — which, if the child is itself a parent here, cascades one level
    /// further.
    ///
    /// Cascade graph (parent → children stamped, and what rebuilds the child name):
    /// <code>
    ///   book_requirements      → book_prioritization        (PrioritizationNameSetter — FY27+ name embeds Requirement)
    ///                          → book_requirementfunding    ("Requirement Funding - Create Name" workflow)
    ///                          → book_requirementdetails    ("Requirement Details - Set Name" workflow)
    ///                          → book_unfundedrequests      (UnfundedRequestNameSetter — FY27+ OPR "UFR-FY{FY}-{Requirement}")
    ///   book_requirementfunding→ book_prioritization        (PrioritizationNameSetter — FY25/26 name embeds RF)
    ///                          → book_prioritizationfunding (FundingJunctionNameSetter — "Prio ↔ RF")
    ///                          → book_requirementdetailfunding (FundingJunctionNameSetter — "RD ↔ RF")
    ///                          → book_unfundedrequests      (UnfundedRequestNameSetter — FY26 OPR "UFR-{RF}")
    ///   book_prioritization    → book_prioritizationfunding (FundingJunctionNameSetter)
    ///                          → book_linrequests           ("LIN Request - Create Name" workflow)
    ///                          → book_unfundedrequests      (UnfundedRequestNameSetter — State "UFR-{Prio}")
    ///   book_requirementdetails→ book_requirementdetailfunding (FundingJunctionNameSetter)
    /// </code>
    /// So a Requirement rename reaches FY27 Prios directly, FY25/26 Prios via
    /// the RF rename, and the junction rows via whichever parent renamed. The
    /// graph is acyclic: no child here stamps its parent, and this plugin only
    /// reacts to <c>book_name</c>, never to the stamp column.
    ///
    /// Only real changes cascade: the new name is compared with the PreImage,
    /// because the RF / RD workflows and PrioritizationNameSetter re-write
    /// <c>book_name</c> every time they run, even when the value is unchanged.
    ///
    /// Every child table must have <c>book_requirementupdatedon</c> (Date and Time):
    /// a stamp on a table without it fails the whole cascade job.
    ///
    /// Writes go through <see cref="ElevatedService.ForDerivedFieldSync"/>:
    /// State roles have no Write on Prioritization Funding, and NPM writes
    /// Requirement Detail Funding at Local depth only.
    ///
    /// Register (one step per parent table — see PLUGIN-REGISTRATION.md → Naming):
    ///   Message=Update, Stage=PostOperation, Mode=Async,
    ///   FilteringAttributes: book_name, PreImage "PreImage": book_name
    ///   on book_requirements, book_requirementfunding, book_prioritization,
    ///   book_requirementdetails.
    /// </summary>
    public class RequirementUpdatedOnCascade : PluginBase
    {
        private sealed class ChildLink
        {
            public ChildLink(string entity, string parentLookup)
            {
                Entity = entity;
                ParentLookup = parentLookup;
            }

            public string Entity { get; }
            public string ParentLookup { get; }
        }

        // Every child table carries book_requirementupdatedon and statecode
        // under the same logical names, so only the entity + lookup vary.
        private static readonly Dictionary<string, ChildLink[]> Children =
            new Dictionary<string, ChildLink[]>(StringComparer.OrdinalIgnoreCase)
            {
                [EntityNames.Requirements] = new[]
                {
                    new ChildLink(EntityNames.Prioritization, PrioritizationAttributes.Requirement),
                    new ChildLink(EntityNames.RequirementFunding, RequirementFundingAttributes.Requirement),
                    new ChildLink(EntityNames.RequirementDetails, RequirementDetailsAttributes.Requirement),
                    // FY27+ OPR UFRs. FY26 UFRs from the flows carry the Requirement too; their re-stamp
                    // is a harmless no-op rename.
                    new ChildLink(EntityNames.UnfundedRequests, UnfundedRequestsAttributes.Requirement),
                },
                [EntityNames.RequirementFunding] = new[]
                {
                    new ChildLink(EntityNames.Prioritization, PrioritizationAttributes.RequirementFunding),
                    new ChildLink(EntityNames.PrioritizationFunding, PrioritizationFundingAttributes.RequirementFunding),
                    new ChildLink(EntityNames.RequirementDetailFunding, RequirementDetailFundingAttributes.RequirementFunding),
                    // State UFRs carry the RF too; their re-stamp is a harmless no-op rename.
                    new ChildLink(EntityNames.UnfundedRequests, UnfundedRequestsAttributes.RequirementFunding),
                },
                [EntityNames.Prioritization] = new[]
                {
                    new ChildLink(EntityNames.PrioritizationFunding, PrioritizationFundingAttributes.Prioritization),
                    new ChildLink(EntityNames.LINRequests, LINRequestsAttributes.Prioritization),
                    new ChildLink(EntityNames.UnfundedRequests, UnfundedRequestsAttributes.Prioritization),
                    // FY26 State UFRs.
                    new ChildLink(EntityNames.UnfundedRequests, UnfundedRequestsAttributes.StateRequirement),
                },
                [EntityNames.RequirementDetails] = new[]
                {
                    new ChildLink(EntityNames.RequirementDetailFunding, RequirementDetailFundingAttributes.RequirementDetail),
                },
            };

        // book_name / statecode / book_requirementupdatedon share one logical
        // name on every table involved.
        private const string NameAttribute = "book_name";
        private const string StampAttribute = PrioritizationAttributes.RequirementUpdatedOn;

        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.MessageName != "Update") return;
            if (!Children.TryGetValue(context.PrimaryEntityName, out var links)) return;

            var target = GetTarget(context);
            if (!target.Contains(NameAttribute))
            {
                tracing.Trace("book_name not in Target — nothing to cascade.");
                return;
            }

            var newName = target.GetAttributeValue<string>(NameAttribute);
            var preImage = TryGetPreImage(context);
            if (preImage != null && preImage.Contains(NameAttribute) &&
                string.Equals(preImage.GetAttributeValue<string>(NameAttribute), newName, StringComparison.Ordinal))
            {
                tracing.Trace($"book_name unchanged ('{newName}') — no cascade.");
                return;
            }
            if (preImage == null)
                tracing.Trace("No PreImage registered — cascading without the unchanged-name check.");

            var writer = ElevatedService.ForDerivedFieldSync(service);
            var stamp = DateTime.UtcNow;

            foreach (var link in links)
            {
                var touched = 0;
                foreach (var childId in QueryActiveChildIds(writer, link, target.Id))
                {
                    writer.Update(new Entity(link.Entity, childId)
                    {
                        [StampAttribute] = stamp,
                    });
                    touched++;
                }
                tracing.Trace($"Stamped {StampAttribute} on {touched} {link.Entity} row(s) via {link.ParentLookup}.");
            }
        }

        private static IEnumerable<Guid> QueryActiveChildIds(
            IOrganizationService service, ChildLink link, Guid parentId)
        {
            var query = new QueryExpression(link.Entity)
            {
                ColumnSet = new ColumnSet(false),
                NoLock = true,
                PageInfo = new PagingInfo { Count = 5000, PageNumber = 1 },
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(link.ParentLookup, ConditionOperator.Equal, parentId),
                        new ConditionExpression(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active),
                    },
                },
            };

            while (true)
            {
                var page = service.RetrieveMultiple(query);
                foreach (var row in page.Entities)
                    yield return row.Id;

                if (!page.MoreRecords) yield break;
                query.PageInfo.PageNumber++;
                query.PageInfo.PagingCookie = page.PagingCookie;
            }
        }
    }
}
