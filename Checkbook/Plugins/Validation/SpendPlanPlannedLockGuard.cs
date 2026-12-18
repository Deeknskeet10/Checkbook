using System;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.Validation
{
    /// <summary>
    /// Protects the FY27 Planned / Adjusted pair from being reset by editing,
    /// delete-and-recreate or deactivate-and-recreate.
    ///
    /// TWO TIERS. The Adjusted-row protections are always on. Everything that touches a
    /// PLANNED row (write-once, no delete, no stand-alone deactivate) is a FUTURE RELEASE
    /// feature and only applies while the book_FreezePlannedSpendPlan environment variable
    /// is Yes (default No — Planned then keeps its original month-by-month behavior).
    ///
    ///   Update
    ///     • Planned row — any real change to a month, an anchor, the Fund Center,
    ///       the Fiscal Year or the row type is rejected. For everyone, System
    ///       Administrators included; the only break-glass is disabling this step in
    ///       the Plugin Registration Tool. A write that re-sends the stored value
    ///       (Excel re-import, null → 0 on an empty month) is not a change and passes.
    ///     • Adjusted row — months stay editable (SpendPlanValidator owns the month-end
    ///       lock and the balance rule); its anchor, Fund Center, Fiscal Year and row
    ///       type cannot move.
    ///   Delete — a user cannot delete a Planned or Adjusted row. Deleting Planned and
    ///     typing a new plan, or deleting Adjusted to reset it, defeats the rule.
    ///   Deactivate (Update of statecode, or SetState) — the same reasoning, with one
    ///     exception: a row may be deactivated when its anchor is already inactive
    ///     (RF for centrally managed rows; PF or its Prioritization for breakout rows).
    ///     That keeps the Requirement Funding / Prioritization deactivation flows
    ///     working. Reactivation is always allowed.
    ///
    /// Independent of the switch: a COMPLETE Breakout Planned row (see SpendPlanCompletion)
    /// cannot be deleted or deactivated on its own, so it cannot be recreated. System
    /// Administrators are exempt from that.
    ///
    /// Writes issued by server-side automation (a parent context beyond platform
    /// wrappers) pass untouched: cascade deletes when a PF or RF is removed, the
    /// roll-up that rewrites book_fundedamount, the Adjusted-row creator. That is the
    /// same ancestor test SpendPlanEditLockGuard uses. Actual rows and FY26 (legacy)
    /// rows are out of scope.
    /// </summary>
    /// <remarks>
    /// Register (Pre-Operation, Sync, Rank 6, Primary Entity book_spendplan, no images):
    ///   1. Update — filter: the 12 book_new* months, book_prioritizationfunding,
    ///      book_requirementfunding, book_state, book_fund, book_sag, book_newfiscalyear,
    ///      book_fundcenter, book_rowtype, statecode.
    ///   2. Delete.
    ///   3. SetState (and SetStateDynamicEntity if this org still raises it).
    /// </remarks>
    public class SpendPlanPlannedLockGuard : PluginBase
    {
        private const decimal Tolerance = 0.005m;

        /// <summary>Fields that identify the plan; frozen on both Planned and Adjusted.</summary>
        private static readonly string[] AnchorFields =
        {
            SpendPlanAttributes.PrioritizationFunding,
            SpendPlanAttributes.RequirementFunding,
            SpendPlanAttributes.State,
            SpendPlanAttributes.Fund,
            SpendPlanAttributes.Sag,
            SpendPlanAttributes.FiscalYear,
            SpendPlanAttributes.FundCenter,
            SpendPlanAttributes.RowType,
        };

        private static readonly string[] PlannedFrozenFields =
            SpendPlanAttributes.DecimalMonths.Concat(AnchorFields).ToArray();

        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.SpendPlan)
                return;

            var message = context.MessageName;
            if (message != "Update" && message != "Delete" &&
                message != "SetState" && message != "SetStateDynamicEntity")
                return;

            // Server-side automation (cascade delete, roll-up, creator plugin) passes.
            if (HasNonWrapperAncestor(context))
            {
                tracing.Trace("SpendPlanPlannedLock: automated parent operation — allow.");
                return;
            }

            var id = context.PrimaryEntityId;
            Entity target = null;
            if (message == "Update")
            {
                target = GetTarget(context);
                if (id == Guid.Empty) id = target.Id;
            }
            if (id == Guid.Empty)
                return;

            var columns = SpendPlanAttributes.DecimalMonths.Concat(AnchorFields)
                .Concat(new[] { SpendPlanAttributes.StateCode }).ToArray();
            var row = service.Retrieve(EntityNames.SpendPlan, id, new ColumnSet(columns));

            var rowType = row.GetAttributeValue<OptionSetValue>(SpendPlanAttributes.RowType)?.Value;
            if (rowType != SpendPlanRowTypeValues.Planned && rowType != SpendPlanRowTypeValues.Adjusted)
            {
                tracing.Trace("Not a Planned/Adjusted FY27 row (Actual or legacy) — out of scope.");
                return;
            }
            var label = rowType == SpendPlanRowTypeValues.Planned ? "Planned" : "Adjusted";

            // The Planned protections are a FUTURE RELEASE feature behind
            // book_FreezePlannedSpendPlan (default No). With it off, Planned keeps its
            // original behavior (SpendPlanValidator's month lock only) and this guard
            // leaves Planned rows alone. The Adjusted line is new, so it is protected
            // from day one either way.
            if (rowType == SpendPlanRowTypeValues.Planned &&
                !EnvironmentVariableHelper.GetOptionalBool(service, EnvironmentVariableKeys.FreezePlannedSpendPlan))
            {
                // The reversible Planned lock also stops a delete (and so delete-and-
                // recreate). Create and Update are handled by SpendPlanValidator.
                if (message == "Delete" &&
                    SpendPlanPlannedLock.AppliesTo(service, tracing, context.InitiatingUserId))
                    throw new InvalidPluginExecutionException(SpendPlanPlannedLock.Message);

                GuardCompletedPlan(service, tracing, context, target, row);
                tracing.Trace("Planned freeze switch is OFF — nothing else to protect on this row.");
                return;
            }

            switch (message)
            {
                case "Delete":
                    throw new InvalidPluginExecutionException(
                        $"A {label} spend plan row cannot be deleted. The Planned and Adjusted " +
                        "lines are a permanent record of the plan. Change the Adjusted amounts " +
                        "instead.");

                case "SetState":
                case "SetStateDynamicEntity":
                    var newState = context.InputParameters.Contains("State")
                        ? context.InputParameters["State"] as OptionSetValue : null;
                    if (newState != null && newState.Value == StateCodeValues.Inactive)
                        GuardDeactivate(service, tracing, row, label);
                    return;
            }

            // Update
            var newStatecode = target.Contains(SpendPlanAttributes.StateCode)
                ? target.GetAttributeValue<OptionSetValue>(SpendPlanAttributes.StateCode) : null;
            if (newStatecode != null && newStatecode.Value == StateCodeValues.Inactive)
                GuardDeactivate(service, tracing, row, label);

            if (rowType == SpendPlanRowTypeValues.Planned)
            {
                var changed = PlannedFrozenFields.FirstOrDefault(a => ValueChanged(target, row, a));
                if (changed != null)
                    throw new InvalidPluginExecutionException(
                        "This Planned spend plan is set in stone. Its monthly amounts and anchors " +
                        "cannot be changed after the plan is created. Make changes on the Adjusted " +
                        "line instead.");
            }
            else
            {
                var changed = AnchorFields.FirstOrDefault(a => ValueChanged(target, row, a));
                if (changed != null)
                    throw new InvalidPluginExecutionException(
                        "An Adjusted spend plan row cannot be moved to a different plan. Only its " +
                        "monthly amounts can be changed.");
            }
        }

        /// <summary>
        /// Stops a user deleting or deactivating a complete Breakout Planned row and typing
        /// a new one. Deactivating together with its Prioritization is still allowed.
        /// </summary>
        private static void GuardCompletedPlan(
            IOrganizationService service, ITracingService tracing, IPluginExecutionContext context,
            Entity target, Entity row)
        {
            var delete = context.MessageName == "Delete";
            var newState = delete ? null
                : target != null
                    ? target.GetAttributeValue<OptionSetValue>(SpendPlanAttributes.StateCode)
                    : context.InputParameters.Contains("State")
                        ? context.InputParameters["State"] as OptionSetValue : null;
            var deactivate = newState != null && newState.Value == StateCodeValues.Inactive;
            var pf = row.GetAttributeValue<EntityReference>(SpendPlanAttributes.PrioritizationFunding);
            if (pf == null || (!delete && !deactivate))
                return;

            var funded = NumericHelper.ToDecimal(service.Retrieve(EntityNames.PrioritizationFunding, pf.Id,
                    new ColumnSet(PrioritizationFundingAttributes.FundedAmount))
                .GetAttributeValue<object>(PrioritizationFundingAttributes.FundedAmount), 0m);
            var flag = service.Retrieve(EntityNames.SpendPlan, row.Id,
                    new ColumnSet(SpendPlanAttributes.PlannedCompleted))
                .GetAttributeValue<bool>(SpendPlanAttributes.PlannedCompleted);
            if (!flag && !SpendPlanCompletion.MonthsComplete(a => row.Contains(a) ? row[a] : null, funded))
                return;
            if (UserRoleHelper.HasAnyRole(
                    service, tracing, context.InitiatingUserId, RoleNames.SystemAdministrator))
                return;

            if (delete)
                throw new InvalidPluginExecutionException(
                    "A completed Planned spend plan cannot be deleted. Record changes on the " +
                    "Adjusted line.");
            GuardDeactivate(service, tracing, row, "Planned");
        }

        /// <summary>
        /// Deactivation is allowed only when the row's own anchor is already inactive
        /// (the deactivation flows run after the parent is switched off).
        /// </summary>
        private static void GuardDeactivate(
            IOrganizationService service, ITracingService tracing, Entity row, string label)
        {
            var pf = row.GetAttributeValue<EntityReference>(SpendPlanAttributes.PrioritizationFunding);
            var rf = row.GetAttributeValue<EntityReference>(SpendPlanAttributes.RequirementFunding);

            if (pf != null)
            {
                var pfRow = service.Retrieve(EntityNames.PrioritizationFunding, pf.Id, new ColumnSet(
                    PrioritizationFundingAttributes.StateCode,
                    PrioritizationFundingAttributes.Prioritization));
                if (IsInactive(pfRow, PrioritizationFundingAttributes.StateCode))
                {
                    tracing.Trace("Anchor PF is inactive — deactivation allowed.");
                    return;
                }
                var prio = pfRow.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.Prioritization);
                if (prio != null)
                {
                    var prioRow = service.Retrieve(EntityNames.Prioritization, prio.Id,
                        new ColumnSet(PrioritizationAttributes.StateCode));
                    if (IsInactive(prioRow, PrioritizationAttributes.StateCode))
                    {
                        tracing.Trace("Anchor Prioritization is inactive — deactivation allowed.");
                        return;
                    }
                }
            }
            else if (rf != null)
            {
                var rfRow = service.Retrieve(EntityNames.RequirementFunding, rf.Id,
                    new ColumnSet(RequirementFundingAttributes.StateCode));
                if (IsInactive(rfRow, RequirementFundingAttributes.StateCode))
                {
                    tracing.Trace("Anchor RF is inactive — deactivation allowed.");
                    return;
                }
            }

            throw new InvalidPluginExecutionException(
                $"A {label} spend plan row cannot be deactivated on its own. It can only be " +
                "deactivated together with the Prioritization or Requirement Funding it belongs " +
                "to.");
        }

        private static bool IsInactive(Entity e, string stateAttr)
        {
            var s = e.GetAttributeValue<OptionSetValue>(stateAttr);
            return s != null && s.Value == StateCodeValues.Inactive;
        }

        /// <summary>
        /// True when the Target carries the attribute AND its value really differs from
        /// the stored row. Decimals compare with null treated as 0.
        /// </summary>
        private static bool ValueChanged(Entity target, Entity row, string attr)
        {
            if (!target.Contains(attr))
                return false;

            var newValue = target[attr];
            var oldValue = row.Contains(attr) ? row[attr] : null;

            if (SpendPlanAttributes.DecimalMonths.Contains(attr))
                return Math.Abs(
                    NumericHelper.ToDecimal(newValue, 0m) - NumericHelper.ToDecimal(oldValue, 0m)) > Tolerance;

            if (newValue is EntityReference || oldValue is EntityReference)
                return (newValue as EntityReference)?.Id != (oldValue as EntityReference)?.Id;

            if (newValue is OptionSetValue || oldValue is OptionSetValue)
                return (newValue as OptionSetValue)?.Value != (oldValue as OptionSetValue)?.Value;

            return !Equals(newValue, oldValue);
        }
    }
}
