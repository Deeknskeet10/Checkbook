namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Dataverse security role names used by role-gating plugins (see
    /// <see cref="Helpers.UserRoleHelper"/>). Names must match the role's
    /// display name exactly, since UserRoleHelper does a case-insensitive
    /// name lookup against the <c>role</c> entity.
    /// Source of truth: src/ARNGCheckbook/Roles/*.xml.
    /// </summary>
    public static class RoleNames
    {
        // Only roles actually referenced by role-gating plugins live here;
        // the full role list is src/ARNGCheckbook/Roles/. Add a constant when
        // a plugin starts gating on a new role, not before.
        public const string BudgetExecutor         = "Book - Budget Executor";
        public const string CheckbookAdministrator = "Book - Checkbook Administrator";
        public const string StateAdministrator     = "Book - State Administrator";
        public const string StatePM                = "Book - State PM";
        public const string StateApprover          = "Book - State Approver";
        // FY27 UFR process (UnfundedRequestProcess): the Fund Center Review, and PEC acting as its own State.
        public const string FCReviewer             = "Book - FC Reviewer";
        public const string PEC                    = "Book - PEC";
        // FY27 RF-level Turn-Ins: the NPM submits (first step), BE / RI / CSOR decide (TurnInValidator).
        public const string NPM                    = "Book - NPM";
        public const string ResourceIntegrator     = "Book - Resource Integrator";
        public const string HQ                     = "Book - HQ";   // formerly "Book - CSOR" (renamed in 1.11.0.168)

        // Platform role, not a Book role — used by DeactivationRoleGuard so
        // service accounts (flow connections, deployment users) are exempt.
        public const string SystemAdministrator    = "System Administrator";
    }
}
