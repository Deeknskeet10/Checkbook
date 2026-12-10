namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Attribute schema names for book_turnin entity.
    /// </summary>
    public static class TurninAttributes
    {
        public const string Id = "book_turninid";
        public const string Name = "book_name";
        // Legacy book_amount (Double) was replaced by book_newamount (Decimal).
        // All plugin reads/writes should use NumericHelper.ToDecimal for safety.
        // Semantically the TDP amount being returned (Kind A) or 0 (Kind B sweep
        // record — TDP is not changing on overage detection).
        public const string Amount = "book_newamount";
        // AFP / Allotment amounts that will flow back as Distributions on approval.
        // Kind A: auto-computed by TurnInAmountCalculator from Amount × current pcts.
        // Kind B: written by the GenerateDistributions sweep as the detected overage.
        // Both columns must be created in the maker portal.
        public const string AFPAmount = "book_afpamount";
        public const string AllotmentAmount = "book_allotmentamount";
        // Sticky manual-override flags (Two Options / bool). When set, the
        // corresponding amount is human-entered and TurnInAmountCalculator leaves
        // it untouched on Create and Update — it will NOT be re-derived from
        // Amount × current pct. Clearing the flag lets the calculator resume
        // auto-sizing (the flags are in the Update step filter, so clearing one
        // retriggers a recompute of that amount). Both columns must be created
        // in the maker portal (default No). Applies to Kind A only.
        public const string AFPOverridden = "book_afpoverridden";
        public const string AllotmentOverridden = "book_allotmentoverridden";
        public const string FiscalYear = "book_fiscalyear";
        public const string Fund = "book_fund";
        public const string FundCenter = "book_fundcenter";
        public const string PG = "book_pg";
        public const string IdentifiedTurnInAmount = "book_identifiedturninamount";
        public const string StateApproved = "book_stateapproved";
        public const string BEApproved = "book_beapproved";
        // FY27+ National (RF-level, "TARC Requirement (NPM)") chain:
        //   NPM Submit (book_stateapproved) -> RI Approve -> CSOR Approve -> BE Approve (book_beapproved).
        // Decision = global book_approval choice (Approved 0 / Denied 1 — RealignmentBEDecisionValues),
        // *By = Lookup -> systemuser, *On = DateTime; the By/On pair is stamped by TurnInValidator.
        public const string RIDecision = "book_ridecision";
        public const string RIDecisionBy = "book_ridecisionby";
        public const string RIDecisionOn = "book_ridecisionon";
        public const string CSORDecision = "book_csordecision";
        public const string CSORDecisionBy = "book_csordecisionby";
        public const string CSORDecisionOn = "book_csordecisionon";
        // Derived flag: does this Turn-In need Budget Execution approval in addition
        // to State approval? True when (a) any active item lacks a Prioritization
        // (RF-only), or (b) the Turn-In has zero active items (AFP-only path).
        // Recomputed by TurnInRequiresBEApprovalRecalc on Turn-In Item changes.
        // Default in the maker portal should be Yes so a fresh (item-less) Turn-In
        // starts on the BE-approval path until items say otherwise.
        // NOTE: from FY27 every Turn-In needs BE approval regardless of this flag (the RF-level
        // route keeps its single RI / CSOR approval). The flag still drives the pre-FY27 routing
        // and, for FY27+, distinguishes the RF-level route (flag = true) in the approval PCF.
        public const string RequiresBEApproval = "book_requiresbeapproval";
        // Optionset book_turninstatus — see TurnInStatusValues. Default Pending (maker portal).
        public const string TurnInStatus = "book_turninstatus";
        // Distinguishes Kind A (State-submitted) from Kind B (sweep-created over-allocation
        // tracker). The Distributions sweep only mutates / deactivates Sweep-origin records.
        // Column must be created in the maker portal — option set values State=0, Sweep=1.
        public const string Origin = "book_origin";
        public const string StateCode = "statecode";
    }
}
