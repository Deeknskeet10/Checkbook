using System;
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Constants;

namespace Checkbook.Plugins.Helpers
{
    /// <summary>
    /// When is an FY27 Breakout (Prioritization) Planned line complete? All 12 months hold an
    /// amount and they total the Prioritization Funding's funded amount. A complete line is
    /// locked, and only then do its Adjusted and Actual lines open.
    ///
    /// Completion is remembered in book_plannedcompleted, so a later funding change (turn-in,
    /// realignment, swap) does not reopen a finished plan. Lines finished before the column
    /// existed have no flag yet and are recognized from their amounts.
    /// </summary>
    public static class SpendPlanCompletion
    {
        private const decimal Tolerance = 0.005m;

        /// <summary>True when the amounts alone make the line complete.</summary>
        /// <param name="month">Value of a month column; null when blank.</param>
        public static bool MonthsComplete(Func<string, object> month, decimal funded)
        {
            if (funded <= 0m) // nothing funded yet: there is no plan to finish
                return false;

            var total = 0m;
            foreach (var attr in SpendPlanAttributes.DecimalMonths)
            {
                var value = month(attr);
                if (value == null)
                    return false;
                total += NumericHelper.ToDecimal(value, 0m);
            }
            return Math.Abs(total - funded) <= Tolerance;
        }

        /// <summary>True when a stored Planned row is flagged complete or its amounts are.</summary>
        public static bool IsComplete(Entity planned, decimal funded)
        {
            return planned.GetAttributeValue<bool>(SpendPlanAttributes.PlannedCompleted) ||
                   MonthsComplete(a => planned.Contains(a) ? planned[a] : null, funded);
        }
    }
}
