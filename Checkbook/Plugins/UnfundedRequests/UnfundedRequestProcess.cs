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
    ///   <item>NPM Accept confirms <c>book_npmunfundedamount</c>: above 0, at most requested − funded. Left out,
    ///   it is the current unfunded amount. NPMs may change it while the UFR stays accepted;</item>
    ///   <item>reactivating starts it over at State Input as Pending (<see cref="Reopen"/>);</item>
    ///   <item>only a Checkbook Administrator can clear a decision.</item>
    /// </list>
    /// OPR UFR: clearing the latest decision(s) returns it to that step. It is finished by its Outcome (not
    /// Awaiting Decision), which needs the amount and narrative; the adjudicator may correct it to another one.
    /// The RWG, RCoC, RISC and PPBG-C reviews are left out for now (see <see cref="UfrProcess"/>).
    ///
    /// Closing a rejected UFR stays in <see cref="UnfundedRequestActions"/> and the "UFR - RI Actions" workflow.
    ///
    /// Register (see PLUGIN-REGISTRATION.md → Unfunded Requests), Update of book_unfundedrequests, PreOperation, Sync, no images.
    ///   FilteringAttributes: book_staterecommendation, book_stateaction, book_npmstaterecommendation,
    ///   book_npmrecommendation, book_riaction, book_outcome, book_stateprocess, book_oprprocess,
    ///   book_newstateaction, book_npmunfundedamount, book_npmfundedbaseline, statecode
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
                    Reopen(service, target);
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
        private static void Reopen(IOrganizationService service, Entity target)
        {
            var restarted = Restarted(target.Id);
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

            // After an RI denial, "UFR - RI Actions" sets the Outcome and closes the UFR; that is not an adjudication.
            var ri = UfrProcess.ValueOf(stored, UnfundedRequestsAttributes.RIAction);
            var closing = ri == UfrRiActionValues.UnsubstantiatedReject || ri == UfrRiActionValues.ValidatedButUnfunded ||
                UfrProcess.ValueOf(target, CommonAttributes.StateCode) == StateCodeValues.Inactive;

            for (var i = 0; i < steps.Length; i++)
            {
                var step = steps[i];
                var isOutcome = step.Column == UnfundedRequestsAttributes.Outcome;
                if (isOutcome && closing) continue;

                var before = UfrProcess.DecisionOf(stored, step);
                var after = UfrProcess.DecisionOf(merged, step);
                if (before == after) continue; // re-sent unchanged (Excel, flows)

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
                ApplyNpmAmount(context, service, tracing, target, stored, merged);
                target[UnfundedRequestsAttributes.DecisionStatus] = new OptionSetValue(UfrProcess.StateStatus(merged));
                target[UnfundedRequestsAttributes.StateProcess] = new OptionSetValue(UfrProcess.StateStage(merged));
                return;
            }

            target[UnfundedRequestsAttributes.OprProcess] = new OptionSetValue(UfrProcess.OprStage(merged));
        }

        /// <summary>
        /// Checks the amount the NPM confirms on Accept (or changes while accepted) and records the funded
        /// amount it was confirmed against. Clears both when the acceptance is cleared.
        /// </summary>
        private static void ApplyNpmAmount(
            IPluginExecutionContext context, IOrganizationService service, ITracingService tracing,
            Entity target, Entity stored, Entity merged)
        {
            const string column = UnfundedRequestsAttributes.NpmUnfundedAmount;
            const string npm = UnfundedRequestsAttributes.NPMStateRecommendation;
            target.Attributes.Remove(UnfundedRequestsAttributes.NpmFundedBaseline);

            var sent = NumericHelper.ToDecimal(target, column);
            var wasAccepted = UfrProcess.ValueOf(stored, npm) == UfrProcess.StateForward;
            if (UfrProcess.ValueOf(merged, npm) != UfrProcess.StateForward)
            {
                if (sent != null)
                    throw new InvalidPluginExecutionException("The NPM's unfunded amount can only be entered when the NPM accepts the UFR.");
                if (!wasAccepted) return;
                target[column] = null;
                target[UnfundedRequestsAttributes.NpmFundedBaseline] = null;
                return;
            }

            if (wasAccepted)
            {
                if (!target.Contains(column) || sent == NumericHelper.ToDecimal(stored, column)) return;
                if (sent == null)
                    throw new InvalidPluginExecutionException("The NPM's unfunded amount cannot be blank on an accepted UFR.");
                RequireRole(context, service, tracing, "change the NPM's unfunded amount", UfrProcess.NpmRoles);
            }

            var reference = stored.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.Prioritization);
            if (reference == null)
                throw new InvalidPluginExecutionException(
                    "This State UFR is not linked to a Prioritization, so it cannot be accepted. Contact a Checkbook Administrator.");

            var prio = ElevatedService.OrElse(service).Retrieve(EntityNames.Prioritization, reference.Id,
                new ColumnSet(PrioritizationAttributes.UnfundedAmount, PrioritizationAttributes.FundedAmountTDP));
            var available = Math.Round(UfrRules.PrioritizationUnfunded(prio), 2);
            var amount = Math.Round(sent ?? available, 2);
            if (amount <= 0m)
                throw new InvalidPluginExecutionException("The unfunded amount must be above 0. To ask for nothing, reject the UFR.");
            if (amount > available)
                throw new InvalidPluginExecutionException(string.Format(CultureInfo.GetCultureInfo("en-US"),
                    "The unfunded amount cannot be more than {0:C2}, the requested amount minus the funded amount.", available));

            target[column] = amount;
            target[UnfundedRequestsAttributes.NpmFundedBaseline] =
                NumericHelper.ToDecimal(prio, PrioritizationAttributes.FundedAmountTDP) ?? 0m;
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
