using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;
using Checkbook.Plugins.Validation;

namespace Checkbook.Plugins.SpendPlans
{
    /// <summary>
    /// Keeps an FY27 Adjusted spend plan row paired with its Planned row, and gives every
    /// Breakout (Prioritization) plan its Actual row.
    ///
    ///   Create of a Planned row — creates the Adjusted partner in the same transaction:
    ///     same anchor, Fund Center, Fiscal Year, funded amount, owner and 12 months
    ///     (blank Planned months become 0). Idempotent: skipped if an active Adjusted row
    ///     already exists for the anchor + Fund Center. A Breakout plan also gets an
    ///     Actual row with blank months, unless one exists.
    ///
    ///     While a Breakout Planned row is unfinished its Adjusted line is locked, so a
    ///     Planned change simply copies all 12 months into Adjusted.
    ///
    ///   Update of a Planned row — while Planned is still editable month by month (the
    ///     release behavior), a change to a Planned month is carried into the same month
    ///     of Adjusted by the same amount (new − old). That keeps
    ///     Σ Adjusted = Σ Planned true, and it keeps any adjustment the state has already
    ///     made. If the carry would push an Adjusted month below zero (the state moved
    ///     that month's money elsewhere), the Planned edit is rejected with a message
    ///     telling the user to raise the Adjusted amount first. A Planned row with no
    ///     Adjusted partner yet (made before this plugin was registered) gets one
    ///     created from its current months.
    ///
    /// Doing this in a plugin (not the grid) means Excel imports, flows and raw Web API
    /// calls cannot create a Planned row without an Adjusted row, or edit Planned and
    /// leave Adjusted behind. Post-Operation and Sync: a rejected Adjusted write rolls the
    /// Planned write back. The Adjusted write runs through SpendPlanValidator like any
    /// other, which re-checks pairing (the month locks and the balance
    /// apply to user edits only).
    ///
    /// Only Planned rows trigger it; Actual, Adjusted and FY26 (legacy) rows return at once.
    /// </summary>
    /// <remarks>
    /// Register (Post-Operation, Sync, book_spendplan, Rank 10):
    ///   1. Create — no filter, no images.
    ///   2. Update — filter: the 12 book_new* month columns. Pre-image "PreImage": the
    ///      same 12 month columns.
    /// </remarks>
    public class SpendPlanAdjustedSync : PluginBase
    {
        private const decimal Tolerance = 0.005m;

        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.SpendPlan)
                return;
            if (context.MessageName != "Create" && context.MessageName != "Update")
                return;

            var target = GetTarget(context);
            var plannedId = target.Id != Guid.Empty ? target.Id : context.PrimaryEntityId;

            // Read the committed row back: the pre-operation stamps (Prioritization,
            // LOA) are not guaranteed to be in the post-operation Target.
            var columns = SpendPlanAttributes.DecimalMonths.Concat(new[]
            {
                SpendPlanAttributes.Name,
                SpendPlanAttributes.RowType,
                SpendPlanAttributes.PrioritizationFunding,
                SpendPlanAttributes.RequirementFunding,
                SpendPlanAttributes.State,
                SpendPlanAttributes.Fund,
                SpendPlanAttributes.Sag,
                SpendPlanAttributes.FiscalYear,
                SpendPlanAttributes.FundCenter,
                SpendPlanAttributes.FundedAmount,
                SpendPlanAttributes.Prioritization,
                SpendPlanAttributes.LineOfAccountingLOA,
                CommonAttributes.OwnerId,
            }).ToArray();
            var planned = service.Retrieve(EntityNames.SpendPlan, plannedId, new ColumnSet(columns));

            // Rows with no row type are FY26 (legacy); only Planned has an Adjusted partner.
            var rowType = planned.GetAttributeValue<OptionSetValue>(SpendPlanAttributes.RowType)?.Value;
            if (rowType != SpendPlanRowTypeValues.Planned)
            {
                tracing.Trace("Not a Planned FY27 row — nothing to sync.");
                return;
            }

            if (context.MessageName == "Create")
            {
                CreateAdjusted(service, tracing, planned, plannedId);
                EnsureActual(service, tracing, planned);
            }
            else
                CarryPlannedChange(context, service, tracing, target, planned);
        }

        // ── Create ───────────────────────────────────────────────────────────

        private static void CreateAdjusted(
            IOrganizationService service, ITracingService tracing, Entity planned, Guid plannedId)
        {
            if (FindAdjusted(service, planned, new ColumnSet(false)) != null)
            {
                tracing.Trace("An active Adjusted row already exists for this plan — skipping.");
                return;
            }

            var adjusted = NewPartner(planned, SpendPlanRowTypeValues.Adjusted, "Adjusted");

            // All 12 months, copied exactly (blank → 0). SpendPlanValidator rejects a mismatch.
            foreach (var month in SpendPlanAttributes.DecimalMonths)
                adjusted[month] = NumericHelper.ToDecimal(
                    planned.Contains(month) ? planned[month] : null, 0m);

            service.Create(adjusted);
            tracing.Trace($"Created Adjusted row for Planned row {plannedId}.");
        }

        /// <summary>
        /// Breakout plans only: the Actual row, with blank months (nothing spent yet).
        /// Skipped when the plan already has one.
        /// </summary>
        private static void EnsureActual(
            IOrganizationService service, ITracingService tracing, Entity planned)
        {
            if (planned.GetAttributeValue<EntityReference>(SpendPlanAttributes.PrioritizationFunding) == null)
                return;
            if (FindPartner(service, planned, SpendPlanRowTypeValues.Actual, new ColumnSet(false)) != null)
                return;

            service.Create(NewPartner(planned, SpendPlanRowTypeValues.Actual, "Actual"));
            tracing.Trace($"Created Actual row for Planned row {planned.Id}.");
        }

        /// <summary>A row of another type on the same plan: anchor, name and owner copied.</summary>
        private static Entity NewPartner(Entity planned, int rowType, string label)
        {
            var row = new Entity(EntityNames.SpendPlan);
            row[SpendPlanAttributes.RowType] = new OptionSetValue(rowType);

            var plannedName = planned.GetAttributeValue<string>(SpendPlanAttributes.Name);
            if (!string.IsNullOrEmpty(plannedName))
                row[SpendPlanAttributes.Name] = plannedName.IndexOf("Planned", StringComparison.Ordinal) >= 0
                    ? plannedName.Replace("Planned", label)
                    : plannedName + " - " + label;

            CopyIfPresent(planned, row, SpendPlanAttributes.PrioritizationFunding);
            CopyIfPresent(planned, row, SpendPlanAttributes.RequirementFunding);
            CopyIfPresent(planned, row, SpendPlanAttributes.State);
            CopyIfPresent(planned, row, SpendPlanAttributes.Fund);
            CopyIfPresent(planned, row, SpendPlanAttributes.Sag);
            CopyIfPresent(planned, row, SpendPlanAttributes.FundCenter);
            CopyIfPresent(planned, row, SpendPlanAttributes.FiscalYear);
            CopyIfPresent(planned, row, SpendPlanAttributes.FundedAmount);
            CopyIfPresent(planned, row, SpendPlanAttributes.Prioritization);
            CopyIfPresent(planned, row, SpendPlanAttributes.LineOfAccountingLOA);

            // Same owner as the Planned row so the same people (and business unit) can
            // edit it. The step runs as an elevated account, which would otherwise own it.
            CopyIfPresent(planned, row, CommonAttributes.OwnerId);
            return row;
        }

        // ── Update ───────────────────────────────────────────────────────────

        private static void CarryPlannedChange(
            IPluginExecutionContext context, IOrganizationService service, ITracingService tracing,
            Entity target, Entity planned)
        {
            var preImage = GetPreImage(context); // old Planned months; required on the step

            // Per-month change in Planned (blank counts as 0).
            var deltas = new Dictionary<string, decimal>();
            foreach (var attr in SpendPlanAttributes.DecimalMonths)
            {
                if (!target.Contains(attr))
                    continue;
                var newValue = NumericHelper.ToDecimal(target[attr], 0m);
                var oldValue = NumericHelper.ToDecimal(preImage.Contains(attr) ? preImage[attr] : null, 0m);
                var delta = newValue - oldValue;
                if (Math.Abs(delta) >= Tolerance)
                    deltas[attr] = delta;
            }
            if (deltas.Count == 0)
            {
                tracing.Trace("No Planned month actually changed — nothing to carry.");
                return;
            }

            var adjustedColumns = new ColumnSet(SpendPlanAttributes.DecimalMonths);
            var adjusted = FindAdjusted(service, planned, adjustedColumns);
            if (adjusted == null)
            {
                // A Planned row made before this plugin was registered (or before the
                // cutover flow ran). `planned` was read back after the write, so the new
                // partner already includes this change — no delta to carry.
                tracing.Trace("No Adjusted partner yet — creating it from the current Planned row.");
                CreateAdjusted(service, tracing, planned, planned.Id);
                EnsureActual(service, tracing, planned);
                return;
            }
            EnsureActual(service, tracing, planned);

            // An unfinished Breakout plan (set by SpendPlanValidator): Adjusted just mirrors it.
            if (context.SharedVariables.TryGetValue(SpendPlanValidator.PlannedWasUnfinished, out var unfinished) &&
                unfinished is bool isUnfinished && isUnfinished)
            {
                var mirror = new Entity(EntityNames.SpendPlan, adjusted.Id);
                foreach (var month in SpendPlanAttributes.DecimalMonths)
                    mirror[month] = NumericHelper.ToDecimal(
                        planned.Contains(month) ? planned[month] : null, 0m);
                service.Update(mirror);
                tracing.Trace($"Copied the unfinished Planned row into Adjusted row {adjusted.Id}.");
                return;
            }

            var update = new Entity(EntityNames.SpendPlan, adjusted.Id);
            foreach (var kv in deltas)
            {
                var current = NumericHelper.ToDecimal(adjusted.Contains(kv.Key) ? adjusted[kv.Key] : null, 0m);
                var next = current + kv.Value;
                if (next < 0m)
                {
                    var idx = Array.IndexOf(SpendPlanAttributes.DecimalMonths, kv.Key);
                    throw new InvalidPluginExecutionException(
                        $"Planned for {SpendPlanCalendar.MonthLabel(idx)} cannot be lowered by " +
                        $"{-kv.Value:C2}: the Adjusted amount for that month is only {current:C2}. " +
                        "Raise the Adjusted amount for that month first, then lower Planned.");
                }
                update[kv.Key] = next;
            }

            service.Update(update);
            tracing.Trace($"Carried {deltas.Count} Planned change(s) into Adjusted row {adjusted.Id}.");
        }

        // ── Helpers ──────────────────────────────────────────────────────────

        private static void CopyIfPresent(Entity from, Entity to, string attr)
        {
            if (from.Contains(attr) && from[attr] != null)
                to[attr] = from[attr];
        }

        /// <summary>The active Adjusted row for the same anchor (+ Fund Center, + FY) as <paramref name="planned"/>.</summary>
        private static Entity FindAdjusted(IOrganizationService service, Entity planned, ColumnSet columns)
            => FindPartner(service, planned, SpendPlanRowTypeValues.Adjusted, columns);

        private static Entity FindPartner(
            IOrganizationService service, Entity planned, int rowType, ColumnSet columns)
        {
            var query = new QueryExpression(EntityNames.SpendPlan)
            {
                TopCount = 1,
                ColumnSet = columns,
                NoLock = true,
                Criteria = new FilterExpression(LogicalOperator.And),
            };
            query.Criteria.AddCondition(SpendPlanAttributes.RowType, ConditionOperator.Equal, rowType);
            query.Criteria.AddCondition(SpendPlanAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
            AddRef(query, planned, SpendPlanAttributes.PrioritizationFunding);
            AddRef(query, planned, SpendPlanAttributes.RequirementFunding);
            AddRef(query, planned, SpendPlanAttributes.State);
            AddRef(query, planned, SpendPlanAttributes.Fund);
            AddRef(query, planned, SpendPlanAttributes.Sag);
            AddRef(query, planned, SpendPlanAttributes.FundCenter);

            var fy = planned.GetAttributeValue<OptionSetValue>(SpendPlanAttributes.FiscalYear);
            query.Criteria.AddCondition(fy == null
                ? new ConditionExpression(SpendPlanAttributes.FiscalYear, ConditionOperator.Null)
                : new ConditionExpression(SpendPlanAttributes.FiscalYear, ConditionOperator.Equal, fy.Value));

            return service.RetrieveMultiple(query).Entities.FirstOrDefault();
        }

        private static void AddRef(QueryExpression query, Entity row, string attr)
        {
            var value = row.GetAttributeValue<EntityReference>(attr);
            query.Criteria.AddCondition(value == null
                ? new ConditionExpression(attr, ConditionOperator.Null)
                : new ConditionExpression(attr, ConditionOperator.Equal, value.Id));
        }
    }
}
