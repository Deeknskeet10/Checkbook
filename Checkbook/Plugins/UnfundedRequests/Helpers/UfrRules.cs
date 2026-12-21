using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>
    /// The FY27+ UFR rules shared by <see cref="UnfundedRequestGenerator"/> (live, per funding
    /// row) and <see cref="GenerateUnfundedRequestsPlugin"/> (backfill). Keep them in one place
    /// so the backfill counts exactly the rows the live generator would act on.
    /// </summary>
    internal static class UfrRules
    {
        /// <summary>Same as the formula columns: Max(0, validated − funded). Null counts as 0.</summary>
        public static decimal Unfunded(decimal? validated, decimal? funded)
        {
            var value = (validated ?? 0m) - (funded ?? 0m);
            return value > 0m ? value : 0m;
        }

        /// <summary>RF unfunded amount (book_newvalidatedamount − book_newfundedamount).</summary>
        public static decimal RequirementFundingUnfunded(Entity rf)
        {
            return Unfunded(
                NumericHelper.ToDecimal(rf, RequirementFundingAttributes.ValidatedAmount),
                NumericHelper.ToDecimal(rf, RequirementFundingAttributes.FundedAmount));
        }

        /// <summary>PF unfunded amount (book_validatedamount − book_fundedamount).</summary>
        public static decimal PrioritizationFundingUnfunded(Entity pf)
        {
            return Unfunded(
                NumericHelper.ToDecimal(pf, PrioritizationFundingAttributes.ValidatedAmount),
                NumericHelper.ToDecimal(pf, PrioritizationFundingAttributes.FundedAmount));
        }

        /// <summary>FY26 and earlier (or no FY) — still owned by the generation flows.</summary>
        public static bool IsLegacy(int? fiscalYear)
        {
            return FiscalYearHelper.IsLegacyFiscalYear(fiscalYear);
        }

        /// <summary>FY check on a Requirement Funding row (book_newfiscalyear).</summary>
        public static bool IsLegacy(Entity rf)
        {
            return IsLegacy(rf.GetAttributeValue<OptionSetValue>(RequirementFundingAttributes.FiscalYear)?.Value);
        }

        /// <summary>UFR columns <see cref="IsClosedByDecision"/> reads.</summary>
        public static readonly string[] DecisionColumns =
        {
            UnfundedRequestsAttributes.Outcome,
            UnfundedRequestsAttributes.StateAction,
            UnfundedRequestsAttributes.NPMStateRecommendation,
        };

        /// <summary>
        /// True when the UFR was closed by a decision, so an inactive one must stay inactive:
        /// <list type="bullet">
        ///   <item><c>book_outcome</c> = Denied / Non-Conduct — set by UFR - Remove State UFR,
        ///   UFR - NPM State Actions (deny) and UFR - OPR Denied;</item>
        ///   <item><c>book_stateaction</c> = Remove State UFR / Remove from NPM UFR — the State's choice
        ///   (still counts if the outcome was edited afterwards);</item>
        ///   <item><c>book_npmstaterecommendation</c> = Unsubstantiated / Reject — the NPM's denial.</item>
        /// </list>
        /// Inactive UFRs without any of these (deactivated by hand or by a cleanup) may be reactivated.
        /// </summary>
        public static bool IsClosedByDecision(Entity ufr)
        {
            var outcome = ufr.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.Outcome)?.Value;
            if (outcome == UfrOutcomeValues.DeniedNonConduct) return true;

            var stateAction = ufr.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.StateAction)?.Value;
            if (stateAction == StateUfrActionValues.RemoveStateUfr ||
                stateAction == StateUfrActionValues.RemoveFromNpmUfr) return true;

            var npm = ufr.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.NPMStateRecommendation)?.Value;
            return npm == NpmStateRecommendationValues.UnsubstantiatedReject;
        }

        /// <summary>Active, or statecode not loaded.</summary>
        public static bool IsActive(Entity row)
        {
            var state = row.GetAttributeValue<OptionSetValue>(CommonAttributes.StateCode);
            return state == null || state.Value == StateCodeValues.Active;
        }
    }
}
