using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Metadata;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>
    /// The one place that computes an OPR UFR's <c>book_totalvalidatedamount</c>, shared by
    /// <see cref="UnfundedRequestRollup"/> (a State UFR is created / re-linked / deleted) and
    /// <see cref="PrioritizationFundingUfrRollup"/> (a PF's validated amount changes).
    ///
    /// Total = Σ <c>book_prioritizationfunding.book_validatedamount</c> over every State UFR
    /// whose <c>book_higherlevelufr</c> is the OPR UFR — the same value each State UFR shows in its
    /// own <c>book_validatedamount</c> formula column. Only ACTIVE children count: a deactivated
    /// State UFR (removed by the State / denied by the NPM or RI) drops out of the total, and
    /// reactivating it adds it back — which is why <c>statecode</c> is in the UFR Update step's filter.
    /// State UFRs without a PF (FY26 and earlier) are skipped by the inner join, so FY26
    /// parents are never touched.
    /// </summary>
    internal static class UfrRollupHelper
    {
        /// <summary>
        /// Recomputes and stores the total on each OPR UFR in <paramref name="oprUfrIds"/>.
        /// Reads and writes run as SYSTEM: a State user cannot see other states' child UFRs
        /// (the sum would come out short), and the write is a plugin-owned derived column.
        /// </summary>
        public static void Recalculate(
            IOrganizationService service, IEnumerable<Guid> oprUfrIds, ITracingService tracing)
        {
            var system = ElevatedService.ForDerivedFieldSync(service);
            var done = new HashSet<Guid>();
            foreach (var id in oprUfrIds)
            {
                if (id != Guid.Empty && done.Add(id))
                    RecalculateOne(system, id, tracing);
            }
        }

        private static void RecalculateOne(IOrganizationService service, Guid oprUfrId, ITracingService tracing)
        {
            var parents = service.RetrieveMultiple(new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(UnfundedRequestsAttributes.TotalValidatedAmount),
                TopCount = 1,
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(UnfundedRequestsAttributes.Id, ConditionOperator.Equal, oprUfrId),
                    },
                },
            }).Entities;

            if (parents.Count == 0)
            {
                tracing.Trace($"Parent UFR {oprUfrId} no longer exists — nothing to roll up.");
                return;
            }

            var total = SumChildValidated(service, oprUfrId);

            // The column is a plain decimal; a double or currency column also works. Read it as whatever
            // it holds, write it in the column's own type.
            var raw = parents[0].Contains(UnfundedRequestsAttributes.TotalValidatedAmount)
                ? parents[0][UnfundedRequestsAttributes.TotalValidatedAmount]
                : null;
            decimal? current = raw == null ? (decimal?)null : NumericHelper.ToDecimal(raw);

            // Skip identical writes: no modifiedon / audit churn, and no needless step firing.
            if (current.HasValue && Math.Abs(current.Value - total) < 0.005m)
            {
                tracing.Trace($"UFR {oprUfrId} total validated already {total} — no write.");
                return;
            }

            var update = new Entity(EntityNames.UnfundedRequests, oprUfrId);
            update[UnfundedRequestsAttributes.TotalValidatedAmount] = ToColumnValue(service, total, tracing);
            service.Update(update);
            tracing.Trace($"UFR {oprUfrId} total validated {(current.HasValue ? current.Value.ToString() : "(empty)")} → {total}.");
        }

        /// <summary>Converts <paramref name="total"/> to the CLR type the total column expects.</summary>
        private static object ToColumnValue(IOrganizationService service, decimal total, ITracingService tracing)
        {
            var response = (RetrieveAttributeResponse)service.Execute(new RetrieveAttributeRequest
            {
                EntityLogicalName = EntityNames.UnfundedRequests,
                LogicalName = UnfundedRequestsAttributes.TotalValidatedAmount,
                RetrieveAsIfPublished = false,
            });

            var type = response.AttributeMetadata.AttributeType;
            tracing.Trace($"{UnfundedRequestsAttributes.TotalValidatedAmount} column type: {type}.");
            switch (type)
            {
                case AttributeTypeCode.Double: return (double)total;
                case AttributeTypeCode.Money: return new Money(total);
                case AttributeTypeCode.Decimal: return total;
                default:
                    throw new InvalidPluginExecutionException(
                        $"{UnfundedRequestsAttributes.TotalValidatedAmount} must be a decimal, floating-point or currency column (found {type}).");
            }
        }

        /// <summary>Σ PF validated amount over the OPR UFR's active State UFR children (server-side aggregate).</summary>
        private static decimal SumChildValidated(IOrganizationService service, Guid oprUfrId)
        {
            var fetch = $@"
                <fetch aggregate='true'>
                    <entity name='{EntityNames.UnfundedRequests}'>
                        <filter type='and'>
                            <condition attribute='{CommonAttributes.StateCode}' operator='eq' value='{StateCodeValues.Active}'/>
                            <condition attribute='{UnfundedRequestsAttributes.UFRType}' operator='eq' value='{UfrTypeValues.State}'/>
                            <condition attribute='{UnfundedRequestsAttributes.HigherLevelUFR}' operator='eq' value='{oprUfrId}'/>
                        </filter>
                        <link-entity name='{EntityNames.PrioritizationFunding}' from='{PrioritizationFundingAttributes.Id}' to='{UnfundedRequestsAttributes.PrioritizationFunding}' link-type='inner'>
                            <attribute name='{PrioritizationFundingAttributes.ValidatedAmount}' alias='total_validated' aggregate='sum'/>
                        </link-entity>
                    </entity>
                </fetch>";

            var rows = service.RetrieveMultiple(new FetchExpression(fetch)).Entities;
            if (rows.Count == 0) return 0m;
            return Math.Round(AliasedValueHelper.GetDecimal(rows[0], "total_validated"), 2);
        }
    }
}
