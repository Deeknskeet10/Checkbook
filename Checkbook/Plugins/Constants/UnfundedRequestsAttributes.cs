namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Attribute schema names for book_unfundedrequests (UFRs).
    /// FY27+ (created / reactivated by <c>UnfundedRequestGenerator</c>):
    /// <list type="bullet">
    ///   <item>OPR UFR — one per Requirement per fiscal year: <see cref="Requirement"/> +
    ///   <see cref="FiscalYear"/> (alternate key <c>book_newrequirementufr</c>). "UFR-FY{FY}-{Requirement}".</item>
    ///   <item>State UFR — one per Prioritization: <see cref="Prioritization"/> (alternate key
    ///   on it + type), parent <see cref="HigherLevelUFR"/>. "UFR-{Prioritization}".
    ///   Leaves <see cref="Requirement"/> empty (see <see cref="FiscalYear"/>).</item>
    /// </list>
    /// FY26 and earlier: the "UFR - Generate Request" / "UFR - Generate All Requests" flows —
    /// OPR UFR per Requirement Funding, State UFR per Prioritization, no fiscal year.
    /// </summary>
    public static class UnfundedRequestsAttributes
    {
        public const string Id = "book_unfundedrequestsid";
        public const string Name = "book_name";

        /// <summary>Choice — see <see cref="UfrTypeValues"/>.</summary>
        public const string UFRType = "book_ufrtype";

        /// <summary>
        /// Lookup → book_prioritization — the FY27+ State UFR anchor, with an alternate key on this +
        /// <see cref="UFRType"/>. FY26 UFRs leave it empty (see <see cref="StateRequirement"/>).
        /// </summary>
        public const string Prioritization = "book_prioritization";

        /// <summary>
        /// Lookup → book_prioritization, FY26 and earlier only (written by the generation flows; alternate
        /// key <c>book_prioritizationufr</c>). Retire it with the FY26 process.
        /// </summary>
        public const string StateRequirement = "book_staterequirement";

        /// <summary>Lookup → book_requirementfunding. FY26 only (both types); FY27+ UFRs leave it empty.</summary>
        public const string RequirementFunding = "book_requirementfunding";

        /// <summary>
        /// Lookup → book_requirementfunding, set on FY26 OPR UFRs only. Exists for the
        /// book_requirementufr alternate key (book_ufrtype + this column). FY27+ leaves it empty.
        /// </summary>
        public const string KeyColumnRequirementFunding = "book_keycolumnrequirementfunding";

        /// <summary>Lookup → book_unfundedrequests — a State UFR's parent OPR UFR.</summary>
        public const string HigherLevelUFR = "book_higherlevelufr";

        /// <summary>
        /// Lookup → book_requirements. FY27+: the OPR UFR anchor (with <see cref="FiscalYear"/>).
        /// The FY26 flows set it on both types.
        /// </summary>
        public const string Requirement = "book_requirement";

        /// <summary>
        /// Choice (global fiscal-year choice — the value IS the year, e.g. 2027). Set on FY27+ UFRs of
        /// both types; empty on FY26 rows, which is what the <c>book_unfundedamount</c> formula and the
        /// "is this an FY27 OPR UFR" checks test. Alternate key <c>book_newrequirementufr</c> =
        /// this + <see cref="Requirement"/> + <see cref="UFRType"/>: FY27+ State UFRs must therefore leave
        /// <see cref="Requirement"/> empty, or every State UFR of one Requirement and FY would share the
        /// same key values.
        /// </summary>
        public const string FiscalYear = "book_fiscalyear";

        /// <summary>
        /// Formula. FY27+ OPR UFR → <see cref="UnfundedAmountOpr"/>; FY26 OPR UFR → its RF's unfunded;
        /// State UFR → its Prioritization's <c>book_unfundedamount</c>, or, once an FY27+ one is accepted,
        /// what is left of <see cref="NpmUnfundedAmount"/>. Read-only.
        /// </summary>
        public const string UnfundedAmount = "book_unfundedamount";

        /// <summary>
        /// Plain decimal, written by plugins (<c>UfrRollupHelper</c>) on FY27+ OPR UFRs: Σ the unfunded
        /// amount of every ACTIVE child State UFR, or — for a directly funded Requirement (no
        /// Prioritizations) — Σ the unfunded amount of the Requirement's active RFs in that FY.
        /// </summary>
        public const string UnfundedAmountOpr = "book_unfundedamountopr";

        /// <summary>
        /// Decimal, FY27+ State UFRs: the unfunded amount the NPM confirmed on Accept. Blank until then.
        /// Checked by <c>UnfundedRequestProcess</c>.
        /// </summary>
        public const string NpmUnfundedAmount = "book_npmunfundedamount";

        /// <summary>
        /// Decimal, written only by <c>UnfundedRequestProcess</c>: the Prioritization's funded amount when
        /// <see cref="NpmUnfundedAmount"/> was confirmed. Funding added later reduces what is left of it.
        /// </summary>
        public const string NpmFundedBaseline = "book_npmfundedbaseline";

        /// <summary>Decimal, FY27+ State UFRs: what the BE or RI leaves the State after the NPM. Set with the NPM amount.</summary>
        public const string FinalUnfundedAmount = "book_finalunfundedamount";

        public const string State = "book_state";
        public const string LineOfAccounting = "book_lineofaccounting";
        public const string Priority = "book_priority";
        public const string Justification = "book_justification";
        public const string SpendPlanGenerated = "book_spendplangenerated";

        /// <summary>
        /// Datetime "touch" column — stamped by RequirementUpdatedOnCascade when the
        /// parent Requirement / Prioritization / Requirement Funding is renamed; re-fires
        /// UnfundedRequestNameSetter.
        /// </summary>
        public const string RequirementUpdatedOn = "book_requirementupdatedon";

        /// <summary>
        /// Formula (decimal) — the Prioritization's <c>book_validatedamount</c> (via
        /// <see cref="Prioritization"/>); 0 on OPR UFRs. Read-only; never written by plugins. Its
        /// parent-side total is <see cref="TotalValidatedAmount"/>.
        /// </summary>
        public const string ValidatedAmount = "book_validatedamount";

        /// <summary>
        /// Plain decimal column (a double or currency column also works), written by
        /// <c>UfrRollupHelper</c> on FY27+ OPR UFRs: Σ the Prioritization validated amount of every ACTIVE
        /// child State UFR (<see cref="HigherLevelUFR"/> = this UFR); deactivated (denied / removed)
        /// children are left out. 0 on a directly funded Requirement's OPR UFR.
        /// </summary>
        public const string TotalValidatedAmount = "book_totalvalidatedamount";

        public const string StateCode = "statecode";

        // ── Decision fields (see UfrRules.IsClosedByDecision) ──

        /// <summary>Choice (book_outcome) — see <see cref="UfrOutcomeValues"/>. Set to Denied / Non-Conduct by the
        /// Remove State UFR, NPM State Actions (deny) and OPR Denied workflows.</summary>
        public const string Outcome = "book_outcome";

        /// <summary>Text — why the UFR got its outcome.</summary>
        public const string OutcomeNarrative = "book_outcomenarrative";

        /// <summary>Choice (book_fy27stateaction), FY27+ State UFRs — see <see cref="StateDecisionStatusValues"/>.
        /// Worked out from the decisions by UnfundedRequestProcess; a value sent by a caller is replaced.</summary>
        public const string DecisionStatus = "book_newstateaction";

        /// <summary>Choice (book_stateufractions), display name "State Action (old)" — see <see cref="StateUfrActionValues"/>.
        /// FY27+ still records the State Approval step here (0 forward, 1 reject).</summary>
        public const string StateAction = "book_stateaction";

        /// <summary>Choice (book_npmstateufr) — see <see cref="NpmStateRecommendationValues"/>. Handled by the UnfundedRequestActions plugins.</summary>
        public const string NPMStateRecommendation = "book_npmstaterecommendation";

        // ── FY27+ approval process (UnfundedRequestProcess; steps in UfrProcess) ──

        /// <summary>Choice (book_ufrstateprocess), State UFRs only — see <see cref="UfrStateProcessValues"/>.
        /// Set by UnfundedRequestProcess from the decision columns. Empty on FY26 and OPR UFRs.</summary>
        public const string StateProcess = "book_stateprocess";

        /// <summary>The State's comment for the NPM. Cleared when the NPM rejects or the UFR is reactivated.</summary>
        public const string StateProcessStateComment = "book_stateprocessstatecomment";

        /// <summary>The NPM's comment for the State, given on Reject.</summary>
        public const string StateProcessNPMComment = "book_stateprocessnpmcomment";

        /// <summary>Choice (book_ufroprprocess), OPR UFRs only — see <see cref="UfrOprProcessValues"/>.
        /// Set by UnfundedRequestProcess from the decision columns. Empty on FY26 and State UFRs.</summary>
        public const string OprProcess = "book_oprprocess";

        /// <summary>Choice (book_stateufractions), FY26 only: the Fund Center's recommendation. FY27+ has no Fund Center review.</summary>
        public const string FundCenterReview = "book_fundcenterreview";

        /// <summary>Choice (book_stateufractions): the State Input step. FY27+: 0 forward, 1 reject. FY26: the State PM's recommendation.</summary>
        public const string StateRecommendation = "book_staterecommendation";

        public const string UnresourcedActions = "book_unresourcedactions";
        public const string Risk = "book_risk";
        public const string RiskStatement = "book_newriskstatement";

        /// <summary>Choice (book_ufrnpmrecommendation), OPR UFR. Same values as <see cref="UfrRiActionValues"/>.</summary>
        public const string NPMRecommendation = "book_npmrecommendation";

        /// <summary>Choice — see <see cref="UfrRiActionValues"/>.</summary>
        public const string RIAction = "book_riaction";

        public const string OutcomeAmount = "book_outcomeamount";
    }

    /// <summary>book_fy27stateaction option values (book_newstateaction).</summary>
    public static class StateDecisionStatusValues
    {
        public const int Pending = 0;
        public const int Accepted = 1;
        public const int Rejected = 2;

        /// <summary>The OPR UFR above it has its final Outcome ("OPR UFR Completed").</summary>
        public const int OprCompleted = 3;
    }

    /// <summary>book_ufrstateprocess option values: the last State step that is done.</summary>
    public static class UfrStateProcessValues
    {
        public const int StateInput = 1;
        public const int StateReviewed = 2;

        /// <summary>Sent forward: with the NPM.</summary>
        public const int StateApproved = 3;
    }

    /// <summary>book_ufroprprocess option values: the step the OPR UFR is waiting at.</summary>
    public static class UfrOprProcessValues
    {
        public const int NPMInput = 1;
        public const int RIValidation = 2;

        /// <summary>Last step. The UFR is finished once its Outcome is final; there is no Completed value.</summary>
        public const int UFRAdjudication = 3;

        // RWG, RCoC, RISC and PPBG-C reviews are not in the process for now. If added, they are numbered 4 onward.
    }

    /// <summary>
    /// book_ufrriactions option values (book_riaction); book_ufrnpmrecommendation (book_npmrecommendation) uses
    /// the same ones. FY27+: only 3 (Send Forward) and 0 (Reject) can be chosen.
    /// </summary>
    public static class UfrRiActionValues
    {
        public const int UnsubstantiatedReject = 0;
        public const int ValidatedButUnfunded = 1;
        public const int FundInternalToOpr = 2;
        public const int AcceptSendToPpbcG = 3;
    }

    /// <summary>book_outcome option values.</summary>
    public static class UfrOutcomeValues
    {
        public const int ApprovedFullyFund = 0;
        public const int ApprovedPartiallyFund = 1;
        public const int DeniedNonConduct = 2;
        public const int AwaitingDecision = 3;
        public const int ResourceInternally = 4;
    }

    /// <summary>book_stateufractions option values (book_stateaction).</summary>
    public static class StateUfrActionValues
    {
        public const int SendForward = 0;
        public const int RemoveStateUfr = 1;
        public const int RemoveFromNpmUfr = 2;
    }

    /// <summary>book_npmstateufr option values (book_npmstaterecommendation).</summary>
    public static class NpmStateRecommendationValues
    {
        public const int Accept = 0;
        public const int UnsubstantiatedReject = 1;
        public const int ConcurNonConduct = 2;
    }

    /// <summary>book_unfundedrequests.book_ufrtype option values (local option set).</summary>
    public static class UfrTypeValues
    {
        /// <summary>State UFR — one per Prioritization, named after it.</summary>
        public const int State = 0;

        /// <summary>OPR UFR — FY27+: one per Requirement per FY; FY26: one per Requirement Funding.</summary>
        public const int OPR = 1;
    }
}
