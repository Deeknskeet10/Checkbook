using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Constants;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>One decision in an FY27+ UFR process: the column it is stored in, who may make it, and what it needs.</summary>
    internal sealed class UfrDecision
    {
        public UfrDecision(string column, string label, int[] continueValues, string[] roles, params string[] required)
        {
            Column = column;
            Label = label;
            ContinueValues = continueValues;
            Roles = roles;
            Required = required;
        }

        public string Column { get; }
        public string Label { get; }

        /// <summary>The values that open the next decision; null = every value does. Any other value ends the chain.</summary>
        public int[] ContinueValues { get; }

        /// <summary>Same groups as the column's update rights in the field security profiles, where it is secured.</summary>
        public string[] Roles { get; }

        /// <summary>Columns that must be filled before this decision (the BPF's required steps, except Risk: it is a formula column).</summary>
        public string[] Required { get; }
    }

    /// <summary>
    /// The FY27+ UFR approval steps, which replace the business process flows "ARNG Checkbook - UFR
    /// Acceptance" (State UFR) and "ARNG Checkbook - UFR Validation" (OPR UFR).
    ///
    /// The decision columns are the source of truth; <c>book_stateprocess</c> / <c>book_oprprocess</c>
    /// are worked out from them, so the stage can never disagree with the decisions. An OPR UFR ends at
    /// UFR Adjudication: it is finished once its Outcome is final.
    ///
    /// NOTE - RWG, RCoC, RISC and PPBG-C reviews are left out for now (2026-12-24): the live OPR process goes
    /// NPM Input, RI Validation, UFR Adjudication. They are not in book_ufroprprocess (new values go
    /// from 4 onward) and their outcome columns are ignored here. To add them, see "Boards left out" in 2027 UFR.md.
    /// </summary>
    internal static class UfrProcess
    {
        private static readonly string[] StateInputRoles =
            { RoleNames.StatePM, RoleNames.StateAdministrator, RoleNames.PEC, RoleNames.CheckbookAdministrator };
        private static readonly string[] StateRoles =
            { RoleNames.StateApprover, RoleNames.StateAdministrator, RoleNames.PEC, RoleNames.CheckbookAdministrator };
        public static readonly string[] NpmRoles = { RoleNames.NPM, RoleNames.CheckbookAdministrator };
        private static readonly string[] RiRoles = { RoleNames.ResourceIntegrator, RoleNames.CheckbookAdministrator };

        /// <summary>May lower a State UFR's final unfunded amount during the OPR review.</summary>
        public static readonly string[] FinalAmountRoles =
            { RoleNames.BudgetExecutor, RoleNames.ResourceIntegrator, RoleNames.CheckbookAdministrator };

        /// <summary>The final adjudication of an OPR UFR.</summary>
        public static readonly string[] AdjudicatorRoles = { RoleNames.BudgetExecutor, RoleNames.CheckbookAdministrator };

        /// <summary>May clear a decision on a State UFR (a correction). Everyone else reactivates it to start over.</summary>
        public static readonly string[] CorrectionRoles = { RoleNames.CheckbookAdministrator };

        /// <summary>The value that moves a State UFR on, in all three decision columns (Send Forward / Accept).</summary>
        public const int StateForward = 0;

        /// <summary>The value that rejects and closes it, in all three (old labels: Remove State UFR, Unsubstantiated / Reject).</summary>
        public const int StateReject = 1;

        /// <summary>
        /// State UFR, in order. Every step is Send Forward / Accept or Reject; the other values of these
        /// choices are FY26 only. The required columns and the spend plan are needed only to go forward.
        /// </summary>
        public static readonly UfrDecision[] State =
        {
            new UfrDecision(UnfundedRequestsAttributes.StateRecommendation, "State Input", new[] { StateForward }, StateInputRoles,
                UnfundedRequestsAttributes.RiskStatement, UnfundedRequestsAttributes.Justification),
            new UfrDecision(UnfundedRequestsAttributes.StateAction, "State Approval", new[] { StateForward }, StateRoles,
                UnfundedRequestsAttributes.UnresourcedActions),
            new UfrDecision(UnfundedRequestsAttributes.NPMStateRecommendation, "NPM Recommendation", null, NpmRoles),
        };

        /// <summary>Send Forward at NPM Input and RI Validation of an OPR UFR.</summary>
        public const int OprForward = UfrRiActionValues.AcceptSendToPpbcG;

        /// <summary>Reject at NPM Input and RI Validation: denies and closes the OPR UFR.</summary>
        public const int OprReject = UfrRiActionValues.UnsubstantiatedReject;

        /// <summary>
        /// OPR UFR, in order. NPM Input and RI Validation take only <see cref="OprForward"/> or
        /// <see cref="OprReject"/>. The other values that continue were allowed until 2026-12-31; they stay
        /// here so UFRs decided before that can go on.
        /// </summary>
        public static readonly UfrDecision[] Opr =
        {
            new UfrDecision(UnfundedRequestsAttributes.NPMRecommendation, "NPM Recommendation",
                new[] { UfrRiActionValues.ValidatedButUnfunded, UfrRiActionValues.FundInternalToOpr, OprForward }, NpmRoles,
                UnfundedRequestsAttributes.Priority, UnfundedRequestsAttributes.RiskStatement,
                UnfundedRequestsAttributes.Justification),
            new UfrDecision(UnfundedRequestsAttributes.RIAction, "RI Action",
                new[] { UfrRiActionValues.FundInternalToOpr, OprForward }, RiRoles),
            new UfrDecision(UnfundedRequestsAttributes.Outcome, "Outcome", null, AdjudicatorRoles,
                UnfundedRequestsAttributes.OutcomeAmount, UnfundedRequestsAttributes.OutcomeNarrative),
        };

        /// <summary>Column labels for the "fill these in first" message.</summary>
        public static readonly IReadOnlyDictionary<string, string> Labels = new Dictionary<string, string>
        {
            [UnfundedRequestsAttributes.Priority] = "Priority",
            [UnfundedRequestsAttributes.RiskStatement] = "Risk Statement",
            [UnfundedRequestsAttributes.Justification] = "Justification",
            [UnfundedRequestsAttributes.UnresourcedActions] = "Unresourced Actions",
            [UnfundedRequestsAttributes.OutcomeAmount] = "Outcome Amount",
            [UnfundedRequestsAttributes.OutcomeNarrative] = "Outcome Narrative",
        };

        public static int? ValueOf(Entity row, string column) => row.GetAttributeValue<OptionSetValue>(column)?.Value;

        /// <summary>The decision made at <paramref name="step"/>, or null. An Outcome of Awaiting Decision is no decision.</summary>
        public static int? DecisionOf(Entity row, UfrDecision step)
        {
            var value = ValueOf(row, step.Column);
            return step.Column == UnfundedRequestsAttributes.Outcome && value == UfrOutcomeValues.AwaitingDecision ? null : value;
        }

        /// <summary>Index of the decision being waited for; <c>steps.Length</c> when the chain has ended.</summary>
        public static int OpenIndex(UfrDecision[] steps, Entity ufr)
        {
            for (var i = 0; i < steps.Length; i++)
            {
                var value = DecisionOf(ufr, steps[i]);
                if (value == null) return i;
                if (steps[i].ContinueValues != null && !steps[i].ContinueValues.Contains(value.Value)) return steps.Length;
            }
            return steps.Length;
        }

        /// <summary>book_stateprocess for these decisions. A rejected UFR stays at the step that rejected it.</summary>
        public static int StateStage(Entity ufr)
        {
            if (ValueOf(ufr, UnfundedRequestsAttributes.StateRecommendation) != StateForward) return UfrStateProcessValues.StateInput;
            return ValueOf(ufr, UnfundedRequestsAttributes.StateAction) == StateForward
                ? UfrStateProcessValues.StateApproved
                : UfrStateProcessValues.StateReviewed;
        }

        /// <summary>book_newstateaction for these decisions.</summary>
        public static int StateStatus(Entity ufr)
        {
            if (State.Any(step => ValueOf(ufr, step.Column) == StateReject)) return StateDecisionStatusValues.Rejected;
            return ValueOf(ufr, UnfundedRequestsAttributes.NPMStateRecommendation) == StateForward
                ? StateDecisionStatusValues.Accepted
                : StateDecisionStatusValues.Pending;
        }

        /// <summary>book_oprprocess for these decisions.</summary>
        public static int OprStage(Entity ufr)
        {
            var open = OpenIndex(Opr, ufr);
            if (open == 0) return UfrOprProcessValues.NPMInput;
            return open == 1 ? UfrOprProcessValues.RIValidation : UfrOprProcessValues.UFRAdjudication;
        }

        /// <summary>Labels of the <paramref name="columns"/> that are empty on <paramref name="ufr"/>.</summary>
        public static List<string> Missing(Entity ufr, IEnumerable<string> columns)
        {
            return columns
                .Where(c => !ufr.Contains(c) || ufr[c] == null || (ufr[c] is string s && string.IsNullOrWhiteSpace(s)))
                .Select(c => Labels[c])
                .ToList();
        }
    }
}
