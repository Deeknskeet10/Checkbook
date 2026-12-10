namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Attribute schema names for book_stateswap entity.
    /// A State Swap records an agreed-upon fund exchange between two states.
    /// Owned by the initiating State's user; auto-shared with StateA + StateB
    /// role-teams. BE approval is required when the swap crosses SAG (and on every
    /// FY26 swap); a FY27+ swap whose parts all stay on their SAG is posted on the
    /// second state approval instead. Posting writes ledger entries (skipping
    /// same-LOA pairs as net-zero) and adjusts funding on both sides.
    /// </summary>
    public static class StateSwapAttributes
    {
        public const string Id = "book_stateswapid";
        public const string Name = "book_name";
        public const string StateA = "book_statea";
        public const string StateB = "book_stateb";
        public const string FiscalYear = "book_newfiscalyear";

        // Plugin-maintained totals (SwapRollupPlugin). Bucketed by the debit
        // Prio's state, not by the parent's StateA/StateB slots literally —
        // "sent by A" means Σ items whose debit Prio belongs to StateA.
        public const string TotalSentByA = "book_totalsentbya";
        public const string TotalSentByB = "book_totalsentbyb";
        // Two Options; true iff totals are equal and > 0.
        public const string IsBalanced = "book_isbalanced";
        // Two Options, plugin-maintained (SwapRollupPlugin): true when any part lands on a
        // different SAG than the line it is sent from (always true for FY26 swaps). Decides
        // the approval chain: false → State A → State B (State B's approval posts the swap);
        // true → State A → State B → BE. Display only: the approval plugins recompute it
        // live (SwapRules.CrossesSag), so a stale value can never skip BE approval.
        public const string CrossSag = "book_crosssag";

        // Approval flags. State A and State B approvals gate BE approval;
        // BE approval is the ledger-write trigger. Written by the PCF (and
        // enforced by SwapValidator).
        public const string StateAApproved = "book_stateaapproved";
        public const string StateAApprovedBy = "book_stateaapprovedby";
        public const string StateAApprovedOn = "book_stateaapprovedon";
        public const string StateBApproved = "book_statebapproved";
        public const string StateBApprovedBy = "book_statebapprovedby";
        public const string StateBApprovedOn = "book_statebapprovedon";
        public const string BEApproved = "book_beapproved";
        public const string BEApprovedBy = "book_beapprovedby";
        public const string BEApprovedOn = "book_beapprovedon";

        // Denial workflow. Any approver can deny; SwapDenialPlugin resets the
        // state approvals and preserves DenialReason as history until the
        // drafter resubmits.
        public const string Denied = "book_denied";
        public const string DenialReason = "book_denialreason";

        public const string Notes = "book_notes";
        public const string StateCode = "statecode";
    }
}
