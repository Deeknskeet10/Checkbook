using System;
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Constants;

namespace Checkbook.Plugins.Helpers
{
    /// <summary>
    /// The "ARNG Checkbook - Lock Spend Plan" switch (book_ARNGCheckbookLockSpendPlan,
    /// Yes/No). Yes = users cannot create, edit or delete the FY27 Planned line; Adjusted
    /// and Actual keep their own rules. No (or the variable not created) = the normal
    /// month-by-month Planned rules.
    ///
    /// Not the same as book_LockSpendPlanEdits, which locks every spend plan line.
    /// System Administrators are exempt, as they are from that lock, so data can still be
    /// corrected. Callers must let server-side automation through before asking.
    /// </summary>
    public static class SpendPlanPlannedLock
    {
        public const string Message =
            "Planned is locked by a Checkbook Administrator and cannot be changed. " +
            "Record changes on the Adjusted line.";

        public static bool AppliesTo(IOrganizationService service, ITracingService tracing, Guid userId)
        {
            if (!EnvironmentVariableHelper.GetOptionalBool(service, EnvironmentVariableKeys.LockPlannedSpendPlan))
                return false;

            // Checked last so the role lookup only runs while the lock is on.
            return !UserRoleHelper.HasAnyRole(service, tracing, userId, RoleNames.SystemAdministrator);
        }
    }
}
