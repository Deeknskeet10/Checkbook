using System;
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>
    /// The FY27+ UFR rules shared by <see cref="UnfundedRequestGenerator"/> (live),
    /// <see cref="GenerateUnfundedRequestsPlugin"/> (backfill) and <see cref="UfrRollupHelper"/>
    /// (OPR amounts). Keep them in one place so every path counts the same rows and amounts.
    /// </summary>
    internal static class UfrRules
    {
        /// <summary>Max(0, a − b). Null counts as 0.</summary>
        public static decimal Unfunded(decimal? validated, decimal? funded)
        {
            var value = (validated ?? 0m) - (funded ?? 0m);
            return value > 0m ? value : 0m;
        }

        /// <summary>
        /// Prioritization columns the State UFR amount depends on. The Prioritization's
        /// <c>book_unfundedamount</c> formula reads <c>book_newrequestedamount</c> and
        /// <c>book_newfundedamounttdp</c>; the generator's Prioritization step filters on these.
        /// </summary>
        public static readonly string[] PrioritizationAmountColumns =
        {
            PrioritizationAttributes.UnfundedAmount,
            PrioritizationAttributes.RequestedAmount,
            PrioritizationAttributes.FundedAmountTDP,
            PrioritizationAttributes.ValidatedAmount,
        };

        /// <summary>
        /// A Prioritization's unfunded amount = its <c>book_unfundedamount</c> formula column, read as
        /// stored. Until the NPM accepts it, the State UFR's own amount reads this same column, so a State UFR
        /// is created exactly when it would show an amount above 0. Today the formula is Max(0, requested − funded); if it ever
        /// changes, the UFRs follow without a code change.
        /// </summary>
        public static decimal PrioritizationUnfunded(Entity prio)
        {
            var value = NumericHelper.ToDecimal(prio, PrioritizationAttributes.UnfundedAmount) ?? 0m;
            return value > 0m ? value : 0m;
        }

        /// <summary>UFR columns <see cref="Remaining"/> reads.</summary>
        public static readonly string[] RemainingColumns =
        {
            UnfundedRequestsAttributes.NPMStateRecommendation,
            UnfundedRequestsAttributes.NpmUnfundedAmount,
            UnfundedRequestsAttributes.FinalUnfundedAmount,
            UnfundedRequestsAttributes.NpmFundedBaseline,
        };

        public static bool IsNpmAccepted(Entity ufr)
        {
            return ufr?.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.NPMStateRecommendation)?.Value ==
                   NpmStateRecommendationValues.Accept;
        }

        /// <summary>
        /// What a State UFR still counts for on its OPR UFR. Until the NPM accepts, its Prioritization's unfunded
        /// amount. After that, the final amount less whatever was funded since the NPM accepted, never more than
        /// the unfunded amount. <paramref name="funded"/> and <paramref name="unfunded"/> are the Prioritization's.
        /// </summary>
        public static decimal Remaining(Entity ufr, decimal unfunded, decimal funded)
        {
            var final = NumericHelper.ToDecimal(ufr, UnfundedRequestsAttributes.FinalUnfundedAmount);
            if (!IsNpmAccepted(ufr) || final == null) return unfunded;
            var baseline = NumericHelper.ToDecimal(ufr, UnfundedRequestsAttributes.NpmFundedBaseline) ?? funded;
            return Math.Max(0m, Math.Min(unfunded, final.Value - (funded - baseline)));
        }

        public static bool IsFinalOutcome(int? outcome)
        {
            return outcome != null && outcome != UfrOutcomeValues.AwaitingDecision;
        }

        /// <summary>RF unfunded amount: Max(0, book_newvalidatedamount − book_newfundedamount), as its formula.</summary>
        public static decimal RequirementFundingUnfunded(Entity rf)
        {
            return Unfunded(
                NumericHelper.ToDecimal(rf, RequirementFundingAttributes.ValidatedAmount),
                NumericHelper.ToDecimal(rf, RequirementFundingAttributes.FundedAmount));
        }

        /// <summary>
        /// True for an FY26-or-earlier UFR row: no <c>book_prioritization</c> and no fiscal year. Only
        /// FY27+ rows carry either.
        /// </summary>
        public static bool IsLegacyUfr(Entity ufr)
        {
            return ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.Prioritization) == null &&
                   ufr.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.FiscalYear) == null;
        }

        /// <summary>FY26 and earlier (or no FY) — still owned by the generation flows.</summary>
        public static bool IsLegacy(int? fiscalYear)
        {
            return FiscalYearHelper.IsLegacyFiscalYear(fiscalYear);
        }

        /// <summary>The fiscal-year choice value (the year, e.g. 2027) of <paramref name="row"/>, or null.</summary>
        public static int? FiscalYearOf(Entity row, string attribute)
        {
            return row.GetAttributeValue<OptionSetValue>(attribute)?.Value;
        }

        /// <summary>FY check on a Requirement Funding row (book_newfiscalyear).</summary>
        public static bool IsLegacy(Entity rf)
        {
            return IsLegacy(FiscalYearOf(rf, RequirementFundingAttributes.FiscalYear));
        }

        /// <summary>FY check on a Prioritization row (book_newfiscalyear).</summary>
        public static bool IsLegacyPrioritization(Entity prio)
        {
            return IsLegacy(FiscalYearOf(prio, PrioritizationAttributes.FiscalYear));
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
        ///   UFR - NPM State Actions (deny), UFR - RI Actions, UFR - OPR Denied, and copied down to
        ///   child State UFRs by UFR - Update Outcome for State UFR;</item>
        ///   <item><c>book_stateaction</c> = Remove State UFR / Remove from NPM UFR — the State's choice
        ///   (still counts if the outcome was edited afterwards);</item>
        ///   <item><c>book_npmstaterecommendation</c> = Unsubstantiated / Reject — the NPM's denial.</item>
        /// </list>
        /// Inactive UFRs without any of these (unfunded amount reached 0, deactivated by hand or by a
        /// cleanup) may be reactivated.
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

        /// <summary>Sets the status on a UFR update (book_unfundedrequests has one status reason per state).</summary>
        public static void SetActive(Entity update, bool active)
        {
            update[CommonAttributes.StateCode] = new OptionSetValue(active ? StateCodeValues.Active : StateCodeValues.Inactive);
            update[CommonAttributes.StatusCode] = new OptionSetValue(active ? 1 : StatusCodeValues.InactiveDefault);
        }

        /// <summary>Active, or statecode not loaded.</summary>
        public static bool IsActive(Entity row)
        {
            var state = row.GetAttributeValue<OptionSetValue>(CommonAttributes.StateCode);
            return state == null || state.Value == StateCodeValues.Active;
        }
    }
}
