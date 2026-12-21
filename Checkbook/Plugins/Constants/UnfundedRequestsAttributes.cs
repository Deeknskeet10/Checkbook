namespace Checkbook.Plugins.Constants
{
    /// <summary>
    /// Attribute schema names for book_unfundedrequests (UFRs).
    /// FY27+: created/reactivated by <c>UnfundedRequestGenerator</c> — State UFRs
    /// anchor on a Prioritization Funding ("UFR-{PF}"), OPR UFRs on a Requirement
    /// Funding ("UFR-{RF}"). FY26 and earlier: the "UFR - Generate Request" /
    /// "UFR - Generate All Requests" flows, State UFRs anchored on a Prioritization.
    /// </summary>
    public static class UnfundedRequestsAttributes
    {
        public const string Id = "book_unfundedrequestsid";
        public const string Name = "book_name";

        /// <summary>Choice — see <see cref="UfrTypeValues"/>.</summary>
        public const string UFRType = "book_ufrtype";

        /// <summary>
        /// LEGACY (shown as "zz…" in Dev) — Lookup → book_prioritization, the
        /// FY26-and-earlier State UFR anchor. FY27+ UFRs leave it empty.
        /// </summary>
        public const string StateRequirement = "book_staterequirement";

        /// <summary>
        /// Lookup → book_prioritizationfunding — the FY27+ State UFR anchor.
        /// ⚠ Logical name assumed; confirm against the column created in Dev.
        /// </summary>
        public const string PrioritizationFunding = "book_prioritizationfunding";

        /// <summary>Lookup → book_requirementfunding. Set on both types; it names OPR UFRs.</summary>
        public const string RequirementFunding = "book_requirementfunding";

        /// <summary>
        /// Lookup → book_requirementfunding, set on OPR UFRs only. Exists for the
        /// book_requirementufr alternate key (book_ufrtype + this column).
        /// </summary>
        public const string KeyColumnRequirementFunding = "book_keycolumnrequirementfunding";

        /// <summary>Lookup → book_unfundedrequests — a State UFR's parent OPR UFR.</summary>
        public const string HigherLevelUFR = "book_higherlevelufr";

        /// <summary>LEGACY (shown as "zz…" in Dev) — Lookup → book_requirements. FY27+ UFRs leave it empty.</summary>
        public const string Requirement = "book_requirement";

        public const string State = "book_state";
        public const string LineOfAccounting = "book_lineofaccounting";
        public const string Priority = "book_priority";
        public const string Justification = "book_justification";
        public const string SpendPlanGenerated = "book_spendplangenerated";

        /// <summary>
        /// Datetime "touch" column — stamped by RequirementUpdatedOnCascade when the
        /// parent Prioritization / Requirement Funding is renamed; re-fires
        /// UnfundedRequestNameSetter.
        /// </summary>
        public const string RequirementUpdatedOn = "book_requirementupdatedon";

        /// <summary>
        /// Formula (decimal) — FY27+ State UFRs only: the Prioritization Funding's
        /// <c>book_validatedamount</c>; empty when the UFR has no PF (OPR UFRs and FY26 State UFRs).
        /// Read-only; never written by plugins. Its parent-side total is
        /// <see cref="TotalValidatedAmount"/>.
        /// </summary>
        public const string ValidatedAmount = "book_validatedamount";

        /// <summary>
        /// Plain decimal column (a double or currency column also works), written by <c>UnfundedRequestRollup</c> /
        /// <c>PrioritizationFundingUfrRollup</c> on OPR UFRs: Σ <see cref="ValidatedAmount"/> (the PF's
        /// validated amount) of every ACTIVE child State UFR (<see cref="HigherLevelUFR"/> = this UFR);
        /// deactivated (denied / removed) children are left out. ⚠ Logical name assumed — confirm against the column created in Dev.
        /// </summary>
        public const string TotalValidatedAmount = "book_totalvalidatedamount";

        public const string StateCode = "statecode";

        // ── Decision fields (see UfrRules.IsClosedByDecision) ──

        /// <summary>Choice (book_outcome) — see <see cref="UfrOutcomeValues"/>. Set to Denied / Non-Conduct by the
        /// Remove State UFR, NPM State Actions (deny) and OPR Denied workflows.</summary>
        public const string Outcome = "book_outcome";

        /// <summary>Choice (book_stateufractions) — see <see cref="StateUfrActionValues"/>. Triggers UFR - Remove State UFR.</summary>
        public const string StateAction = "book_stateaction";

        /// <summary>Choice (book_npmstateufr) — see <see cref="NpmStateRecommendationValues"/>. Triggers UFR - NPM State Actions.</summary>
        public const string NPMStateRecommendation = "book_npmstaterecommendation";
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
        /// <summary>State UFR — named after its Prioritization Funding (FY27+) or Prioritization (legacy).</summary>
        public const int State = 0;

        /// <summary>OPR UFR — named after its Requirement Funding.</summary>
        public const int OPR = 1;
    }
}
