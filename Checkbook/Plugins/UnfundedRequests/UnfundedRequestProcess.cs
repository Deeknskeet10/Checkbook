using System;
using System.Collections.Generic;
using System.Globalization;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// FY27+ UFR approval process (steps: <see cref="UfrProcess"/>). Replaces the two UFR business
    /// process flows; FY26 UFRs keep them and are ignored here.
    ///
    /// When a decision column changes:
    /// <list type="bullet">
    ///   <item>only the decision the UFR is waiting for may be made, by a role allowed to make it, with the
    ///   step's required columns filled;</item>
    ///   <item><c>book_stateprocess</c>, <c>book_newstateaction</c> (State UFR) and <c>book_oprprocess</c>
    ///   (OPR UFR) are set from the decisions. A value sent by the caller is replaced.</item>
    /// </list>
    /// State UFR:
    /// <list type="bullet">
    ///   <item>each step is Send Forward / Accept or Reject. A rejection needs no required columns or spend plan;</item>
    ///   <item>going forward from State Approval, and NPM Accept, need the spend plan (<see cref="UfrSpendPlan"/>);</item>
    ///   <item>amounts: see <see cref="ApplyAmounts"/>. NPM Accept confirms <c>book_npmunfundedamount</c> (above 0,
    ///   at most requested − funded); the BE or RI may then lower <c>book_finalunfundedamount</c>;</item>
    ///   <item>reactivating starts it over at State Input as Pending (<see cref="Reopen"/>);</item>
    ///   <item>only a Checkbook Administrator can clear a decision.</item>
    /// </list>
    /// OPR UFR: NPM Input and RI Validation are Send Forward or Reject, and a rejection closes it. Clearing
    /// the latest decision(s) returns it to that step. It is finished by its Outcome (not
    /// Awaiting Decision), which needs the amount and narrative; the adjudicator may correct it to another one.
    /// The RWG, RCoC, RISC and PPBG-C reviews are left out for now (see <see cref="UfrProcess"/>).
    ///
    /// Closing a rejected UFR stays in <see cref="UnfundedRequestActions"/> and the "UFR - RI Actions" workflow.
    ///
    /// Register (see PLUGIN-REGISTRATION.md → Unfunded Requests), Update of book_unfundedrequests, PreOperation, Sync, no images.
    ///   FilteringAttributes: book_staterecommendation, book_stateaction, book_npmstaterecommendation,
    ///   book_npmrecommendation, book_riaction, book_outcome, book_stateprocess, book_oprprocess,
    ///   book_newstateaction, book_npmunfundedamount, book_finalunfundedamount, book_npmfundedbaseline, statecode
    /// </summary>
    public class UnfundedRequestProcess : PluginBase
    {
        private const int PreOperation = 20;

        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.UnfundedRequests || context.MessageName != "Update" ||
                context.Stage != PreOperation) return;

            var target = GetTarget(context);

            // Read as SYSTEM: some decision columns are column-secured, and an unreadable one would look empty.
            var stored = ElevatedService.OrElse(service).Retrieve(EntityNames.UnfundedRequests, target.Id, Columns());
            if (UfrRules.IsLegacyUfr(stored)) { tracing.Trace("FY26 UFR — left to the business process flow."); return; }

            if (IsState(stored))
            {
                if (IsReopening(context, target)) return;
                if (UfrProcess.ValueOf(target, CommonAttributes.StateCode) == StateCodeValues.Active && !UfrRules.IsActive(stored))
                {
                    Reopen(service, target, stored);
                    return;
                }
            }

            ApplyDecision(context, service, tracing, target, stored);
        }

        private static bool IsState(Entity stored)
        {
            return UfrProcess.ValueOf(stored, UnfundedRequestsAttributes.UFRType) == UfrTypeValues.State;
        }

        /// <summary>What a reactivated State UFR starts over with. The NPM's comment is kept: it says why it was rejected.</summary>
        private static Entity Restarted(Guid ufrId)
        {
            return new Entity(EntityNames.UnfundedRequests, ufrId)
            {
                [UnfundedRequestsAttributes.StateRecommendation] = null,
                [UnfundedRequestsAttributes.StateAction] = null,
                [UnfundedRequestsAttributes.NPMStateRecommendation] = null,
                [UnfundedRequestsAttributes.Outcome] = new OptionSetValue(UfrOutcomeValues.AwaitingDecision),
                [UnfundedRequestsAttributes.OutcomeNarrative] = null,
                [UnfundedRequestsAttributes.NpmUnfundedAmount] = null,
                [UnfundedRequestsAttributes.FinalUnfundedAmount] = null,
                [UnfundedRequestsAttributes.NpmFundedBaseline] = null,
                [UnfundedRequestsAttributes.StateProcessStateComment] = null,
                [UnfundedRequestsAttributes.StateProcess] = new OptionSetValue(UfrStateProcessValues.StateInput),
                [UnfundedRequestsAttributes.DecisionStatus] = new OptionSetValue(StateDecisionStatusValues.Pending),
            };
        }

        /// <summary>
        /// Clears the earlier review of a State UFR that is being reactivated. Runs as SYSTEM: whoever
        /// reactivates it may have no update right on the secured decision columns.
        /// </summary>
        private static void Reopen(IOrganizationService service, Entity target, Entity stored)
        {
            var restarted = Restarted(target.Id);
            var prio = PrioritizationOf(service, stored);
            if (prio != null)
            {
                var unfunded = Math.Round(UfrRules.PrioritizationUnfunded(prio), 2);
                restarted[UnfundedRequestsAttributes.NpmUnfundedAmount] = unfunded;
                restarted[UnfundedRequestsAttributes.FinalUnfundedAmount] = unfunded;
            }
            foreach (var column in restarted.Attributes.Keys) target.Attributes.Remove(column);
            ElevatedService.ForAuthorizedDecision(service).Update(restarted);
        }

        /// <summary>
        /// True inside the update <see cref="Reopen"/> makes: it carries exactly those cleared decisions, and its
        /// parent is a reactivation of the same UFR. Being nested is not enough, since real-time business rules
        /// nest a user's own save under an update of the same UFR.
        /// </summary>
        private static bool IsReopening(IPluginExecutionContext context, Entity target)
        {
            var parent = context.ParentContext;
            return parent != null && parent.MessageName == "Update" &&
                parent.PrimaryEntityName == EntityNames.UnfundedRequests &&
                parent.PrimaryEntityId == context.PrimaryEntityId &&
                parent.InputParameters.TryGetValue("Target", out var value) && value is Entity request &&
                UfrProcess.ValueOf(request, CommonAttributes.StateCode) == StateCodeValues.Active &&
                UfrProcess.State.All(step => target.Contains(step.Column) && target[step.Column] == null);
        }

        private static ColumnSet Columns()
        {
            var columns = new ColumnSet(
                UnfundedRequestsAttributes.UFRType,
                UnfundedRequestsAttributes.FiscalYear,
                UnfundedRequestsAttributes.Prioritization,
                UnfundedRequestsAttributes.NpmUnfundedAmount,
                UnfundedRequestsAttributes.FinalUnfundedAmount,
                UnfundedRequestsAttributes.DecisionStatus,
                UnfundedRequestsAttributes.HigherLevelUFR,
                CommonAttributes.StateCode);
            columns.AddColumns(UfrProcess.State.Concat(UfrProcess.Opr).Select(d => d.Column).ToArray());
            columns.AddColumns(UfrProcess.Labels.Keys.ToArray());
            return columns;
        }

        private static void ApplyDecision(
            IPluginExecutionContext context, IOrganizationService service, ITracingService tracing,
            Entity target, Entity stored)
        {
            var isState = IsState(stored);
            var steps = isState ? UfrProcess.State : UfrProcess.Opr;
            var merged = GetMergedEntity(target, stored);
            var open = UfrProcess.OpenIndex(steps, stored);
            if (!isState) ApplyOutcomeAmount(service, target, merged);
            var parent = isState ? ParentOf(service, stored) : null;
            var completed = parent != null && UfrRules.IsFinalOutcome(
                UfrProcess.ValueOf(parent, UnfundedRequestsAttributes.Outcome));
            var wasCompleted = completed && UfrProcess.ValueOf(stored, UnfundedRequestsAttributes.DecisionStatus) ==
                StateDecisionStatusValues.OprCompleted;

            // After an NPM rejection UnfundedRequestActions, and after an RI rejection "UFR - RI Actions", sets the
            // Outcome and closes the UFR; that is not an adjudication.
            var ri = UfrProcess.ValueOf(stored, UnfundedRequestsAttributes.RIAction);
            var closing = UfrProcess.ValueOf(stored, UnfundedRequestsAttributes.NPMRecommendation) == UfrProcess.OprReject ||
                ri == UfrRiActionValues.UnsubstantiatedReject || ri == UfrRiActionValues.ValidatedButUnfunded ||
                UfrProcess.ValueOf(target, CommonAttributes.StateCode) == StateCodeValues.Inactive;

            for (var i = 0; i < steps.Length; i++)
            {
                var step = steps[i];
                var isOutcome = step.Column == UnfundedRequestsAttributes.Outcome;
                if (isOutcome && closing) continue;

                var before = UfrProcess.DecisionOf(stored, step);
                var after = UfrProcess.DecisionOf(merged, step);
                if (before == after) continue; // re-sent unchanged (Excel, flows)
                if (wasCompleted)
                    throw new InvalidPluginExecutionException(
                        "The OPR UFR is completed, so this State UFR can no longer be changed.");

                if (after == null)
                {
                    // Returning to this step: every later decision has to go too.
                    var later = steps.Skip(i + 1).FirstOrDefault(d => UfrProcess.DecisionOf(merged, d) != null);
                    if (later != null)
                        throw new InvalidPluginExecutionException(
                            $"{step.Label} cannot be cleared while {later.Label} is still set. Clear the later decision first.");
                    RequireRole(context, service, tracing, $"clear the {step.Label}",
                        isState ? UfrProcess.CorrectionRoles : step.Roles);
                    continue;
                }

                // A final Outcome may be corrected to another one; every other decision is cleared first.
                var correcting = isOutcome && before != null && open >= steps.Length;
                if (i != open && !correcting)
                    throw new InvalidPluginExecutionException(OutOfOrder(steps, open, step));

                RequireRole(context, service, tracing, $"set the {step.Label}", step.Roles);

                if (isState && after != UfrProcess.StateForward && after != UfrProcess.StateReject)
                    throw new InvalidPluginExecutionException(
                        $"{step.Label}: an FY 2027 or later State UFR can only be sent forward / accepted, or rejected.");

                if (!isState && !isOutcome && after != UfrProcess.OprForward && after != UfrProcess.OprReject)
                    throw new InvalidPluginExecutionException(
                        $"{step.Label}: an FY 2027 or later OPR UFR can only be sent forward or rejected.");

                // The RI and BE work from final NPM amounts. Outcome too: a State UFR can be added after NPM Input.
                if (step.Column == UnfundedRequestsAttributes.NPMRecommendation || isOutcome)
                    RequireStatesAccepted(service, target.Id);

                var rejecting = isState && after == UfrProcess.StateReject;
                if (!rejecting) RequireFilled(merged, step.Required);

                // The State can still work on the plan during State Input (first step).
                if (isState && !rejecting && i > 0 && !UfrSpendPlan.Exists(service, target.Id))
                    throw new InvalidPluginExecutionException(
                        step.Column == UnfundedRequestsAttributes.StateAction
                            ? "Incomplete Spend Plan: enter and save a spend plan on this State UFR before sending it forward."
                            : "Incomplete Spend Plan: the State must enter a spend plan on this State UFR before the NPM can " +
                              "accept it.");

                if (rejecting && step.Column == UnfundedRequestsAttributes.NPMStateRecommendation)
                    target[UnfundedRequestsAttributes.StateProcessStateComment] = null;
            }

            if (isState)
            {
                if (wasCompleted && target.Contains(UnfundedRequestsAttributes.NpmUnfundedAmount) &&
                    NumericHelper.ToDecimal(target, UnfundedRequestsAttributes.NpmUnfundedAmount) !=
                    NumericHelper.ToDecimal(stored, UnfundedRequestsAttributes.NpmUnfundedAmount))
                    throw new InvalidPluginExecutionException(
                        "The OPR UFR is completed, so this State UFR can no longer be changed.");
                ApplyAmounts(context, service, tracing, target, stored, merged, parent);
                var status = UfrProcess.StateStatus(merged);
                // Set by UnfundedRequestActions when the OPR UFR gets its Outcome, and kept while it has one.
                if (completed && status != StateDecisionStatusValues.Rejected &&
                    (wasCompleted || UfrProcess.ValueOf(target, UnfundedRequestsAttributes.DecisionStatus) ==
                        StateDecisionStatusValues.OprCompleted))
                    status = StateDecisionStatusValues.OprCompleted;
                target[UnfundedRequestsAttributes.DecisionStatus] = new OptionSetValue(status);
                target[UnfundedRequestsAttributes.StateProcess] = new OptionSetValue(UfrProcess.StateStage(merged));
                return;
            }

            target[UnfundedRequestsAttributes.OprProcess] = new OptionSetValue(UfrProcess.OprStage(merged));
        }

        /// <summary>
        /// The NPM and final amounts of a State UFR. Until the NPM accepts, both follow the Prioritization's
        /// unfunded amount. Accepting (or changing the NPM amount while accepted) sets both and records the funded
        /// amount at that moment. After that the BE or RI may lower the final amount during the OPR review.
        /// </summary>
        private static void ApplyAmounts(
            IPluginExecutionContext context, IOrganizationService service, ITracingService tracing,
            Entity target, Entity stored, Entity merged, Entity parent)
        {
            const string npmColumn = UnfundedRequestsAttributes.NpmUnfundedAmount;
            const string finalColumn = UnfundedRequestsAttributes.FinalUnfundedAmount;
            const string decision = UnfundedRequestsAttributes.NPMStateRecommendation;
            target.Attributes.Remove(UnfundedRequestsAttributes.NpmFundedBaseline);

            var sent = NumericHelper.ToDecimal(target, npmColumn);
            var sentFinal = NumericHelper.ToDecimal(target, finalColumn);
            var wasAccepted = UfrProcess.ValueOf(stored, decision) == UfrProcess.StateForward;
            var accepted = UfrProcess.ValueOf(merged, decision) == UfrProcess.StateForward;
            var prio = PrioritizationOf(service, stored);

            if (!accepted)
            {
                if (prio == null) return;
                var current = Math.Round(UfrRules.PrioritizationUnfunded(prio), 2);
                if ((sent != null && sent != current) || (sentFinal != null && sentFinal != current))
                    throw new InvalidPluginExecutionException(
                        "The NPM and final unfunded amounts can only be changed once the NPM has accepted the UFR.");
                target[npmColumn] = current;
                target[finalColumn] = current;
                if (wasAccepted) target[UnfundedRequestsAttributes.NpmFundedBaseline] = null;
                return;
            }

            var storedNpm = NumericHelper.ToDecimal(stored, npmColumn);
            var npmChanged = !wasAccepted || (target.Contains(npmColumn) && sent != storedNpm);
            if (!npmChanged)
            {
                if (!target.Contains(finalColumn) || sentFinal == NumericHelper.ToDecimal(stored, finalColumn)) return;
                RequireRole(context, service, tracing, "change the final unfunded amount", UfrProcess.FinalAmountRoles);
                var stage = parent == null ? null : UfrProcess.ValueOf(parent, UnfundedRequestsAttributes.OprProcess);
                if (stage == null || stage < UfrOprProcessValues.RIValidation ||
                    UfrRules.IsFinalOutcome(UfrProcess.ValueOf(parent, UnfundedRequestsAttributes.Outcome)))
                    throw new InvalidPluginExecutionException(
                        "The final unfunded amount can only be changed from RI Validation until the OPR UFR is adjudicated.");
                if (sentFinal == null || sentFinal < 0m || sentFinal > storedNpm)
                    throw new InvalidPluginExecutionException(string.Format(CultureInfo.GetCultureInfo("en-US"),
                        "The final unfunded amount must be from $0.00 to {0:C2}, the NPM's amount.", storedNpm));
                target[finalColumn] = Math.Round(sentFinal.Value, 2);
                return;
            }

            if (wasAccepted)
            {
                if (sent == null)
                    throw new InvalidPluginExecutionException("The NPM's unfunded amount cannot be blank on an accepted UFR.");
                RequireRole(context, service, tracing, "change the NPM's unfunded amount", UfrProcess.NpmRoles);
                if (parent != null && UfrProcess.ValueOf(parent, UnfundedRequestsAttributes.OprProcess) >= UfrOprProcessValues.RIValidation)
                    throw new InvalidPluginExecutionException(
                        "The NPM's unfunded amount is final once the OPR UFR has left NPM Input.");
            }
            if (prio == null)
                throw new InvalidPluginExecutionException(
                    "This State UFR is not linked to a Prioritization, so it cannot be accepted. Contact a Checkbook Administrator.");

            var available = Math.Round(UfrRules.PrioritizationUnfunded(prio), 2);
            // Accepting without an amount takes the State's.
            var amount = Math.Round((target.Contains(npmColumn) ? sent : null) ?? available, 2);
            if (amount <= 0m)
                throw new InvalidPluginExecutionException("The unfunded amount must be above 0. To ask for nothing, reject the UFR.");
            if (amount > available)
                throw new InvalidPluginExecutionException(string.Format(CultureInfo.GetCultureInfo("en-US"),
                    "The unfunded amount cannot be more than {0:C2}, the requested amount minus the funded amount.", available));

            target[npmColumn] = amount;
            target[finalColumn] = amount;
            target[UnfundedRequestsAttributes.NpmFundedBaseline] =
                NumericHelper.ToDecimal(prio, PrioritizationAttributes.FundedAmountTDP) ?? 0m;
        }

        /// <summary>
        /// An OPR UFR's Outcome Amount is the total of its active State UFRs' final amounts, saved with the
        /// Outcome; 0 when denied. Without State UFRs (directly funded Requirement) the adjudicator's own value stays.
        /// </summary>
        private static void ApplyOutcomeAmount(IOrganizationService service, Entity target, Entity merged)
        {
            const string column = UnfundedRequestsAttributes.OutcomeAmount;
            if (!target.Contains(UnfundedRequestsAttributes.Outcome)) return;
            var outcome = UfrProcess.ValueOf(target, UnfundedRequestsAttributes.Outcome);
            if (!UfrRules.IsFinalOutcome(outcome)) return;

            var query = new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(UnfundedRequestsAttributes.FinalUnfundedAmount, CommonAttributes.StateCode),
            };
            query.Criteria.AddCondition(UnfundedRequestsAttributes.HigherLevelUFR, ConditionOperator.Equal, target.Id);
            query.Criteria.AddCondition(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, UfrTypeValues.State);
            var children = ElevatedService.OrElse(service).RetrieveMultiple(query).Entities;
            if (children.Count == 0) return;

            var total = outcome == UfrOutcomeValues.DeniedNonConduct ? 0m : children.Where(UfrRules.IsActive)
                .Sum(c => NumericHelper.ToDecimal(c, UnfundedRequestsAttributes.FinalUnfundedAmount) ?? 0m);
            target[column] = new Money(total);
            merged[column] = target[column];
        }

        /// <summary>Every active State UFR under the OPR UFR must be accepted; rejected ones are inactive.</summary>
        private static void RequireStatesAccepted(IOrganizationService service, Guid oprUfrId)
        {
            var query = new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(UnfundedRequestsAttributes.Name, UnfundedRequestsAttributes.NPMStateRecommendation),
            };
            query.Criteria.AddCondition(UnfundedRequestsAttributes.HigherLevelUFR, ConditionOperator.Equal, oprUfrId);
            query.Criteria.AddCondition(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, UfrTypeValues.State);
            query.Criteria.AddCondition(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);

            var waiting = ElevatedService.OrElse(service).RetrieveMultiple(query).Entities
                .Where(u => !UfrRules.IsNpmAccepted(u))
                .Select(u => u.GetAttributeValue<string>(UnfundedRequestsAttributes.Name) ?? "(unnamed)").ToList();
            if (waiting.Count == 0) return;
            var more = waiting.Count > 5 ? $" and {waiting.Count - 5} more" : string.Empty;
            throw new InvalidPluginExecutionException(
                "The NPM must accept or reject every State UFR first. Still waiting: " +
                $"{string.Join(", ", waiting.Take(5))}{more}.");
        }

        private static Entity PrioritizationOf(IOrganizationService service, Entity ufr)
        {
            var reference = ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.Prioritization);
            return reference == null ? null : ElevatedService.OrElse(service).Retrieve(EntityNames.Prioritization, reference.Id,
                new ColumnSet(PrioritizationAttributes.UnfundedAmount, PrioritizationAttributes.FundedAmountTDP));
        }

        private static Entity ParentOf(IOrganizationService service, Entity ufr)
        {
            var reference = ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.HigherLevelUFR);
            return reference == null ? null : ElevatedService.OrElse(service).Retrieve(EntityNames.UnfundedRequests,
                reference.Id, new ColumnSet(UnfundedRequestsAttributes.Outcome, UnfundedRequestsAttributes.OprProcess));
        }

        private static string OutOfOrder(UfrDecision[] steps, int open, UfrDecision step)
        {
            return open >= steps.Length
                ? $"{step.Label} cannot be changed: this UFR has no open decision at that step."
                : $"{step.Label} cannot be set yet: this UFR is waiting for the {steps[open].Label}.";
        }

        private static void RequireFilled(Entity ufr, IEnumerable<string> columns)
        {
            var missing = UfrProcess.Missing(ufr, columns);
            if (missing.Count > 0)
                throw new InvalidPluginExecutionException($"Fill in and save these before continuing: {string.Join(", ", missing)}.");
        }

        /// <summary>Checks the actual user (not the step's execution identity).</summary>
        private static void RequireRole(
            IPluginExecutionContext context, IOrganizationService service, ITracingService tracing,
            string action, params string[] roles)
        {
            if (UserRoleHelper.HasAnyRole(service, tracing, context.InitiatingUserId, roles)) return;
            var names = string.Join(", ", roles.Select(r => r.Replace("Book - ", string.Empty)));
            throw new InvalidPluginExecutionException($"You need one of these roles to {action}: {names}.");
        }
    }
}
