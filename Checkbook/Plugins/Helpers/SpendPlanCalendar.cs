using System;

namespace Checkbook.Plugins.Helpers
{
    /// <summary>
    /// Month cutoffs for the FY27 spend plan lines.
    ///
    /// Planned (month-by-month plans) locks on the first day of its month
    /// (<see cref="MonthHasStarted"/>). Adjusted stays editable through its month and
    /// locks when the month ends (<see cref="MonthHasEnded(int,int)"/>). The cutoff is
    /// judged in a fixed US time zone rather than UTC: at 8 pm Eastern on the last day
    /// of a month it is already the next month in UTC, which would close the window
    /// several hours early.
    /// </summary>
    public static class SpendPlanCalendar
    {
        /// <summary>Windows time-zone id used to judge "has the month ended".</summary>
        public const string ZoneId = "Eastern Standard Time";

        /// <summary>Extra whole days after month end during which Adjusted stays editable.</summary>
        public const int GraceDays = 0;

        private static readonly TimeZoneInfo Zone = ResolveZone();

        private static TimeZoneInfo ResolveZone()
        {
            try { return TimeZoneInfo.FindSystemTimeZoneById(ZoneId); }
            catch (Exception) { return TimeZoneInfo.Utc; } // zone data missing: degrade to UTC
        }

        /// <summary>Current wall-clock time in the planning time zone.</summary>
        public static DateTime NowLocal()
        {
            return TimeZoneInfo.ConvertTimeFromUtc(DateTime.UtcNow, Zone);
        }

        /// <summary>
        /// True once the federal FY month (0 = October … 11 = September) is over,
        /// plus <see cref="GraceDays"/>. The current month is still open.
        /// </summary>
        public static bool MonthHasEnded(int fiscalYear, int monthIdx)
        {
            return MonthHasEnded(fiscalYear, monthIdx, NowLocal());
        }

        /// <summary>English month name for a federal FY month index (0 = October … 11 = September).</summary>
        public static string MonthLabel(int monthIdx)
        {
            string[] labels =
            {
                "October", "November", "December", "January", "February", "March",
                "April", "May", "June", "July", "August", "September",
            };
            return labels[monthIdx];
        }

        /// <summary>
        /// True from the first day of the federal FY month (0 = October … 11 = September)
        /// onward, so the current month counts as started. Planned on Requirement and
        /// State plans locks here while the freeze switch is off.
        /// </summary>
        public static bool MonthHasStarted(int fiscalYear, int monthIdx)
        {
            var calYear = monthIdx < 3 ? fiscalYear - 1 : fiscalYear;
            var monthNum = (monthIdx + 9) % 12 + 1;
            return NowLocal() >= new DateTime(calYear, monthNum, 1);
        }

        /// <summary>Same as <see cref="MonthHasEnded(int,int)"/> with an explicit local time.</summary>
        public static bool MonthHasEnded(int fiscalYear, int monthIdx, DateTime nowLocal)
        {
            var calYear = monthIdx < 3 ? fiscalYear - 1 : fiscalYear;
            var monthNum = (monthIdx + 9) % 12 + 1;
            var firstOfNext = new DateTime(calYear, monthNum, 1).AddMonths(1);
            return nowLocal >= firstOfNext.AddDays(GraceDays);
        }
    }
}
