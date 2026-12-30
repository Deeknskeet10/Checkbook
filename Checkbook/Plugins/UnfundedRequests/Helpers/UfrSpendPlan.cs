using System;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>
    /// The spend plan of an FY27+ State UFR: how the State would spend the unfunded amount.
    /// One <c>book_spendplan</c> row per UFR (<c>book_rowtype</c> = 3, anchored on
    /// <c>book_unfundedrequest</c>); it has no Adjusted or Actual line.
    /// <list type="bullet">
    ///   <item>Editable at any time, whatever step the UFR is at. The spend plan lock switches do not apply.</item>
    ///   <item>A month locks when it ends (Eastern time), on create too, for every user.</item>
    ///   <item>Amounts are not negative. The total may differ from the unfunded amount; the grid only warns.</item>
    /// </list>
    /// Called by SpendPlanValidator (rules) and UnfundedRequestProcess (needed to send forward and for the NPM to decide).
    /// </summary>
    internal static class UfrSpendPlan
    {
        private const decimal Tolerance = 0.005m;

        /// <summary>Lookups that belong to the other spend plans.</summary>
        private static readonly string[] OtherAnchors =
        {
            SpendPlanAttributes.PrioritizationFunding, SpendPlanAttributes.RequirementFunding,
            SpendPlanAttributes.Requirement, SpendPlanAttributes.State, SpendPlanAttributes.Fund,
            SpendPlanAttributes.Sag, SpendPlanAttributes.FundCenter,
        };

        /// <summary>
        /// Validates a Create or Update of a UFR plan row (Pre-Operation), and stamps the UFR's fiscal
        /// year and business unit into <paramref name="target"/>.
        /// </summary>
        public static void Validate(IOrganizationService service, Entity target, bool isCreate)
        {
            // Read as SYSTEM: the rules must not depend on what the caller can see.
            var system = ElevatedService.OrElse(service);
            var stored = isCreate
                ? null
                : system.Retrieve(EntityNames.SpendPlan, target.Id, new ColumnSet(
                    SpendPlanAttributes.DecimalMonths
                        .Concat(new[] { SpendPlanAttributes.RowType, SpendPlanAttributes.UnfundedRequest })
                        .ToArray()));

            var rowType = RowTypeOf(target.Contains(SpendPlanAttributes.RowType) ? target : stored);
            if (rowType != SpendPlanRowTypeValues.Ufr ||
                (stored != null && RowTypeOf(stored) != SpendPlanRowTypeValues.Ufr))
                throw new InvalidPluginExecutionException(
                    "The row type of an Unfunded Request spend plan cannot be changed.");

            if (OtherAnchors.Any(a => target.GetAttributeValue<EntityReference>(a) != null))
                throw new InvalidPluginExecutionException(
                    "An Unfunded Request spend plan can only be linked to its Unfunded Request.");

            var ufrRef = target.Contains(SpendPlanAttributes.UnfundedRequest)
                ? target.GetAttributeValue<EntityReference>(SpendPlanAttributes.UnfundedRequest)
                : stored?.GetAttributeValue<EntityReference>(SpendPlanAttributes.UnfundedRequest);
            if (ufrRef == null)
                throw new InvalidPluginExecutionException("This spend plan must be linked to an Unfunded Request.");
            if (stored != null &&
                stored.GetAttributeValue<EntityReference>(SpendPlanAttributes.UnfundedRequest)?.Id != ufrRef.Id)
                throw new InvalidPluginExecutionException(
                    "A spend plan cannot be moved to a different Unfunded Request.");

            var ufr = system.Retrieve(EntityNames.UnfundedRequests, ufrRef.Id, new ColumnSet(
                UnfundedRequestsAttributes.UFRType,
                UnfundedRequestsAttributes.FiscalYear,
                CommonAttributes.OwningBusinessUnit));
            var fiscalYear = ufr.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.FiscalYear);
            if (ufr.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.UFRType)?.Value != UfrTypeValues.State ||
                UfrRules.IsLegacy(fiscalYear?.Value))
                throw new InvalidPluginExecutionException(
                    "This spend plan can only be created on a State Unfunded Request for FY 2027 or later.");

            if (isCreate)
            {
                EnforceOnePlan(system, ufrRef.Id);
                target[SpendPlanAttributes.FiscalYear] = fiscalYear;
                // The UFR's business unit, so everyone who works on the UFR can edit the plan,
                // whichever business unit its creator sits in.
                var unit = ufr.GetAttributeValue<EntityReference>(CommonAttributes.OwningBusinessUnit);
                if (unit != null) target[CommonAttributes.OwningBusinessUnit] = unit;
            }
            else if (target.Contains(SpendPlanAttributes.FiscalYear))
            {
                target[SpendPlanAttributes.FiscalYear] = fiscalYear;
            }

            EnforceMonths(target, stored, fiscalYear.Value);
        }

        /// <summary>True when the UFR has an active spend plan with an amount in it.</summary>
        public static bool Exists(IOrganizationService service, Guid ufrId)
        {
            var query = PlansOf(ufrId, new ColumnSet(SpendPlanAttributes.DecimalMonths));
            query.Criteria.AddCondition(SpendPlanAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
            return ElevatedService.OrElse(service).RetrieveMultiple(query).Entities
                .Any(plan => SpendPlanAttributes.DecimalMonths.Sum(m => Amount(plan, m)) > 0m);
        }

        /// <summary>True when the stored row is a UFR plan.</summary>
        public static bool IsUfrPlan(IOrganizationService service, Guid spendPlanId)
        {
            return RowTypeOf(service.Retrieve(EntityNames.SpendPlan, spendPlanId,
                new ColumnSet(SpendPlanAttributes.RowType))) == SpendPlanRowTypeValues.Ufr;
        }

        public static int? RowTypeOf(Entity row)
        {
            return row.GetAttributeValue<OptionSetValue>(SpendPlanAttributes.RowType)?.Value;
        }

        private static QueryExpression PlansOf(Guid ufrId, ColumnSet columns)
        {
            var query = new QueryExpression(EntityNames.SpendPlan) { ColumnSet = columns };
            query.Criteria.AddCondition(SpendPlanAttributes.UnfundedRequest, ConditionOperator.Equal, ufrId);
            query.Criteria.AddCondition(SpendPlanAttributes.RowType, ConditionOperator.Equal, SpendPlanRowTypeValues.Ufr);
            return query;
        }

        /// <summary>
        /// One row per UFR. Counts inactive rows too, as the alternate key book_uniqueufrspend does;
        /// the key also stops two saves at the same moment.
        /// </summary>
        private static void EnforceOnePlan(IOrganizationService service, Guid ufrId)
        {
            if (service.RetrieveMultiple(PlansOf(ufrId, new ColumnSet(false))).Entities.Count > 0)
                throw new InvalidPluginExecutionException(
                    "This Unfunded Request already has a spend plan (it may be inactive). Refresh the page and " +
                    "edit that one.");
        }

        private static void EnforceMonths(Entity target, Entity stored, int fiscalYear)
        {
            for (var idx = 0; idx < SpendPlanAttributes.DecimalMonths.Length; idx++)
            {
                var month = SpendPlanAttributes.DecimalMonths[idx];
                if (!target.Contains(month)) continue;

                var amount = Amount(target, month);
                // A re-sent value is not a change (blank counts as 0).
                if (Math.Abs(amount - (stored == null ? 0m : Amount(stored, month))) < Tolerance) continue;

                var label = SpendPlanCalendar.MonthLabel(idx);
                if (amount < 0m)
                    throw new InvalidPluginExecutionException(
                        $"The amount for {label} is negative. Spend plan amounts must be zero or more.");
                if (SpendPlanCalendar.MonthHasEnded(fiscalYear, idx))
                    throw new InvalidPluginExecutionException(
                        $"{label} has ended for FY {fiscalYear}, so its amount is locked. Plan the unfunded " +
                        "amount in the current or a later month.");
            }
        }

        private static decimal Amount(Entity row, string month)
        {
            return NumericHelper.ToDecimal(row.Contains(month) ? row[month] : null, 0m);
        }
    }
}
