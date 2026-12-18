namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Schema names of Dataverse environment variables read by plugin code
    /// (via <see cref="Helpers.EnvironmentVariableHelper"/>).
    /// </summary>
    public static class EnvironmentVariableKeys
    {
        /// <summary>
        /// Integer (calendar year, e.g. 2027) — the open planning fiscal year.
        /// Anything strictly below it is historical and immutable: flag-flip
        /// cascades never re-stamp it and the spend-plan immutability guard
        /// rejects direct edits. When unset, plugins fall back to the computed
        /// federal FY (Oct-start; see FiscalYearHelper).
        /// </summary>
        public const string ActivePlanningFiscalYear = "book_activeplanningfy";

        /// <summary>
        /// Boolean — when Yes, the admin spend-plan lock is on: direct user
        /// Create/Update/Delete of book_spendplan rows (the Planned month values
        /// and anchors) is blocked by <see cref="Validation.SpendPlanEditLockGuard"/>.
        /// System-generated writes (roll-ups, the future automated Actual
        /// process) run under a parent context and are unaffected. Ships OFF;
        /// a Checkbook Administrator flips it from the Admin Center.
        /// </summary>
        public const string LockSpendPlanEdits = "book_LockSpendPlanEdits";

        /// <summary>
        /// Boolean — FUTURE RELEASE switch. When Yes, the FY27 Planned spend plan line
        /// is write-once: every month must be entered at creation (0 allowed, blank
        /// not), Planned cannot be edited, deleted or deactivated afterwards, and
        /// there is no month lock on creation. When No (the default and the state
        /// at release), Planned keeps its original behavior: editable month by
        /// month, with the current month and earlier locked from the first day of
        /// the month. The Adjusted line works the same either way. Read by
        /// <see cref="Validation.SpendPlanValidator"/> and
        /// <see cref="Validation.SpendPlanPlannedLockGuard"/>. Flip it only after the
        /// business confirms State users have had time to finish their plans.
        /// </summary>
        public const string FreezePlannedSpendPlan = "book_FreezePlannedSpendPlan";

        /// <summary>
        /// Yes/No, "ARNG Checkbook - Lock Spend Plan", default No. Yes = users cannot
        /// create, edit or delete the FY27 Planned line (Adjusted and Actual are not
        /// affected). A lock that can be turned on and off, unlike the write-once
        /// <see cref="FreezePlannedSpendPlan"/> model. Read through
        /// <see cref="Helpers.SpendPlanPlannedLock"/>; the spend plan grids read it too.
        /// </summary>
        public const string LockPlannedSpendPlan = "book_ARNGCheckbookLockSpendPlan";

        /// <summary>
        /// GUID of the A18 holding book_fundcenter. Every system-generated
        /// Distribution routes through it (see <see cref="Helpers.DistributionWriter"/>)
        /// and the GenerateDistributions reconcile nets against it.
        /// </summary>
        public const string DistributionHoldingFundCenter = "book_DistributionHoldingFundCenter";

        /// <summary>
        /// Boolean — when Yes, manual edits that LOWER a Funded amount are blocked
        /// on the five funding tables (see <see cref="Validation.FundedAmountLockBase"/>).
        /// Flipped by the book_ToggleFundedAmountLock Custom API.
        /// </summary>
        public const string LockManualFundedEdits = "book_LockManualFundedEdits";

        /// <summary>
        /// GUID of the ARNG (BE) OPR whose holding LOAs receive turned-in funds
        /// (FY27+ Turn-In credit side).
        /// </summary>
        public const string TurnInCreditOpr = "book_TurnInCreditOPR";
    }
}
