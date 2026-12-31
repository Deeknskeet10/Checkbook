using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.Recalculations
{
    /// <summary>
    /// Keeps a Prioritization's book_spendplanactual = Σ the 12 months of its active Actual
    /// spend plan rows (one per funding line). Blank when no month has an Actual; an entered
    /// 0 counts, so the total is then 0.
    ///
    /// Only Breakout plans stamp book_prioritization on their Actual row (SpendPlanValidator),
    /// so State-Rollup, Centrally Managed and FY26 Prioritizations stay blank. The State UFR
    /// shows the same amount through its own formula column; nothing is written there.
    ///
    /// No depth guard: Excel imports and other plugins' writes must refresh the total too.
    /// </summary>
    /// <remarks>
    /// Register: PostOperation, Sync, book_spendplan —
    ///   1. Create (no filter, no images).
    ///   2. Update, filter: the 12 book_new* month columns, book_rowtype,
    ///      book_prioritization, statecode.
    ///   3. Delete.
    /// Pre-image "PreImage" (Update + Delete): book_rowtype, book_prioritization.
    /// </remarks>
    public class SpendPlanActualRollup : PluginBase
    {
        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.SpendPlan)
                return;
            if (context.MessageName != "Create" &&
                context.MessageName != "Update" &&
                context.MessageName != "Delete")
                return;

            // Required on Update and Delete: without it a change would be missed silently.
            var preImage = context.MessageName == "Create" ? null : GetPreImage(context);
            var target = context.MessageName == "Delete" ? null : GetTarget(context);

            // Old and new parent: they differ when a row is moved, unlinked or retyped.
            var prioritizationIds = new HashSet<Guid>();
            AddParent(prioritizationIds, preImage, null);
            if (target != null)
                AddParent(prioritizationIds, target, preImage);

            if (prioritizationIds.Count == 0)
            {
                tracing.Trace("Not an Actual row of a Prioritization — nothing to roll up.");
                return;
            }

            // Plugin-owned derived column: the user may edit the plan but not the Prioritization.
            var system = ElevatedService.ForDerivedFieldSync(service);
            foreach (var id in prioritizationIds)
                Recalculate(system, id, tracing);
        }

        private static void AddParent(HashSet<Guid> ids, Entity row, Entity fallback)
        {
            var rowType = GetEffectiveOptionSetValue(row, fallback, SpendPlanAttributes.RowType)?.Value;
            var parent = GetEffectiveEntityReference(row, fallback, SpendPlanAttributes.Prioritization);
            if (rowType == SpendPlanRowTypeValues.Actual && parent != null)
                ids.Add(parent.Id);
        }

        private static void Recalculate(
            IOrganizationService service, Guid prioritizationId, ITracingService tracing)
        {
            // A query, not Retrieve: the Prioritization may be gone (this row's link is
            // cleared when its Prioritization is deleted).
            var parents = service.RetrieveMultiple(new QueryExpression(EntityNames.Prioritization)
            {
                ColumnSet = new ColumnSet(PrioritizationAttributes.SpendPlanActual),
                TopCount = 1,
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(
                            PrioritizationAttributes.Id, ConditionOperator.Equal, prioritizationId),
                    },
                },
            }).Entities;
            if (parents.Count == 0)
            {
                tracing.Trace($"Prioritization {prioritizationId} no longer exists — skipping.");
                return;
            }

            var stored = parents[0].GetAttributeValue<decimal?>(PrioritizationAttributes.SpendPlanActual);
            var total = SumActual(service, prioritizationId);
            if (stored == total)
            {
                tracing.Trace($"Prioritization {prioritizationId} Spend Plan Actual already {Text(total)}.");
                return;
            }

            service.Update(new Entity(EntityNames.Prioritization, prioritizationId)
            {
                [PrioritizationAttributes.SpendPlanActual] = total,
            });
            tracing.Trace($"Prioritization {prioritizationId} Spend Plan Actual: {Text(stored)} → {Text(total)}.");
        }

        /// <summary>
        /// Σ every month of the active Actual rows, or null when all months are blank. Read from
        /// the months because book_newspendplantotal is a formula column, which cannot be aggregated.
        /// </summary>
        private static decimal? SumActual(IOrganizationService service, Guid prioritizationId)
        {
            var rows = service.RetrieveMultiple(new QueryExpression(EntityNames.SpendPlan)
            {
                ColumnSet = new ColumnSet(SpendPlanAttributes.DecimalMonths),
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(
                            SpendPlanAttributes.Prioritization, ConditionOperator.Equal, prioritizationId),
                        new ConditionExpression(
                            SpendPlanAttributes.RowType, ConditionOperator.Equal, SpendPlanRowTypeValues.Actual),
                        new ConditionExpression(
                            SpendPlanAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active),
                    },
                },
            }).Entities;

            var amounts = rows
                .SelectMany(row => SpendPlanAttributes.DecimalMonths
                    .Select(month => row.GetAttributeValue<decimal?>(month)))
                .Where(amount => amount.HasValue)
                .Select(amount => amount.Value)
                .ToList();
            return amounts.Count == 0 ? (decimal?)null : Math.Round(amounts.Sum(), 2);
        }

        private static string Text(decimal? amount) => amount?.ToString("N2") ?? "blank";
    }
}
