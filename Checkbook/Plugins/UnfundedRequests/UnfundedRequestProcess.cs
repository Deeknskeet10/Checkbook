using System;
using System.Collections.Generic;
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
    ///   <item>sending a State UFR forward and the NPM State Recommendation also need the State UFR's spend
    ///   plan (<see cref="UfrSpendPlan"/>);</item>
    ///   <item>while a State UFR waits for the NPM, writing State Input to <c>book_stateprocess</c> returns it to
    ///   the State (<see cref="ReturnToState"/>);</item>
    ///   <item>an NPM rejection and a return clear the State's comment;</item>
    ///   <item>clearing the latest decision(s) returns the UFR to that step;</item>
    ///   <item><c>book_stateprocess</c> / <c>book_oprprocess</c> are set from the decisions. A value sent by the
    ///   caller is replaced.</item>
    ///   <item>an OPR UFR is finished by its Outcome (not Awaiting Decision), which needs the amount and
    ///   narrative. The adjudicator may correct it to another one.</item>
    /// </list>
    /// The RWG, RCoC, RISC and PPBG-C reviews are left out for now (see <see cref="UfrProcess"/>).
    ///
    /// What a decision does to the UFR and its Prioritization stays in <see cref="UnfundedRequestActions"/>
    /// and the "UFR - RI Actions" workflow.
    ///
    /// Register (see PLUGIN-REGISTRATION.md → Unfunded Requests), Update of book_unfundedrequests, PreOperation, Sync, no images.
    ///   FilteringAttributes: book_fundcenterreview, book_stateaction, book_npmstaterecommendation,
    ///   book_npmrecommendation, book_riaction, book_outcome, book_stateprocess, book_oprprocess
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

            if (IsReturnToState(target) && AwaitsNpm(stored))
            {
                ReturnToState(context, service, tracing, target);
                target[UnfundedRequestsAttributes.StateProcessStateComment] = null;
                return;
            }

            ApplyDecision(context, service, tracing, target, stored);
        }

        /// <summary>The caller asks for State Input and sends no decision of its own.</summary>
        private static bool IsReturnToState(Entity target)
        {
            return UfrProcess.ValueOf(target, UnfundedRequestsAttributes.StateProcess) == UfrStateProcessValues.StateInput &&
                !UfrProcess.State.Any(step => target.Contains(step.Column));
        }

        private static bool AwaitsNpm(Entity stored)
        {
            var open = UfrProcess.OpenIndex(UfrProcess.State, stored);
            return UfrProcess.ValueOf(stored, UnfundedRequestsAttributes.UFRType) == UfrTypeValues.State &&
                open < UfrProcess.State.Length &&
                UfrProcess.State[open].Column == UnfundedRequestsAttributes.NPMStateRecommendation;
        }

        /// <summary>
        /// Clears the Fund Center Review and the State Action. NPMs have no update right on these secured
        /// columns, so they ask through <c>book_stateprocess</c> and the clearing runs as SYSTEM.
        /// </summary>
        private static void ReturnToState(
            IPluginExecutionContext context, IOrganizationService service, ITracingService tracing, Entity target)
        {
            RequireRole(context, service, tracing, "return this UFR to the State", UfrProcess.ReturnToStateRoles);

            // The comment is the NPM's, so a State Administrator or PEC is not asked for one.
            if (string.IsNullOrWhiteSpace(target.GetAttributeValue<string>(UnfundedRequestsAttributes.StateProcessNPMComment)) &&
                UserRoleHelper.HasAnyRole(service, tracing, context.InitiatingUserId, UfrProcess.NpmRoles))
                throw new InvalidPluginExecutionException("Enter a comment for the State before returning this UFR.");

            ElevatedService.ForAuthorizedDecision(service).Update(new Entity(EntityNames.UnfundedRequests, target.Id)
            {
                [UnfundedRequestsAttributes.FundCenterReview] = null,
                [UnfundedRequestsAttributes.StateAction] = null,
            });
        }

        /// <summary>
        /// True inside the update <see cref="ReturnToState"/> makes: its parent is a return request on the same
        /// UFR, whose role check has passed. Being nested is not enough, since real-time business rules nest a
        /// user's own save under an update of the same UFR.
        /// </summary>
        private static bool IsReturning(IPluginExecutionContext context)
        {
            var parent = context.ParentContext;
            return parent != null && parent.MessageName == "Update" &&
                parent.PrimaryEntityName == EntityNames.UnfundedRequests &&
                parent.PrimaryEntityId == context.PrimaryEntityId &&
                parent.InputParameters.TryGetValue("Target", out var value) && value is Entity request &&
                IsReturnToState(request);
        }

        private static ColumnSet Columns()
        {
            var columns = new ColumnSet(
                UnfundedRequestsAttributes.UFRType,
                UnfundedRequestsAttributes.FiscalYear,
                UnfundedRequestsAttributes.Prioritization);
            columns.AddColumns(UfrProcess.State.Concat(UfrProcess.Opr).Select(d => d.Column).ToArray());
            columns.AddColumns(UfrProcess.Labels.Keys.ToArray());
            return columns;
        }

        private static void ApplyDecision(
            IPluginExecutionContext context, IOrganizationService service, ITracingService tracing,
            Entity target, Entity stored)
        {
            var isState = UfrProcess.ValueOf(stored, UnfundedRequestsAttributes.UFRType) == UfrTypeValues.State;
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
                    if (!IsReturning(context))
                        RequireRole(context, service, tracing, $"clear the {step.Label}", step.Roles);
                    continue;
                }

                // A final Outcome may be corrected to another one; every other decision is cleared first.
                var correcting = isOutcome && before != null && open >= steps.Length;
                if (i != open && !correcting)
                    throw new InvalidPluginExecutionException(OutOfOrder(steps, open, step));

                RequireRole(context, service, tracing, $"set the {step.Label}", step.Roles);

                // Removing a UFR needs no explanation of what happens if it is not resourced.
                var removing = step.Column == UnfundedRequestsAttributes.StateAction && after != StateUfrActionValues.SendForward;
                if (!removing) RequireFilled(merged, step.Required);

                // The Fund Center Review (first step) is a recommendation, so it does not need the plan.
                if (isState && !removing && i > 0 && !UfrSpendPlan.Exists(service, target.Id))
                    throw new InvalidPluginExecutionException(
                        step.Column == UnfundedRequestsAttributes.StateAction
                            ? "Incomplete Spend Plan: enter and save a spend plan on this State UFR before sending it forward."
                            : "Incomplete Spend Plan: the State must enter a spend plan on this State UFR before the NPM can " +
                              "decide on it. Return it to the State if needed.");

                if (step.Column == UnfundedRequestsAttributes.NPMStateRecommendation &&
                    after == NpmStateRecommendationValues.UnsubstantiatedReject)
                    target[UnfundedRequestsAttributes.StateProcessStateComment] = null;
            }

            if (isState)
            {
                target[UnfundedRequestsAttributes.StateProcess] = new OptionSetValue(UfrProcess.StateStage(merged));
                return;
            }

            target[UnfundedRequestsAttributes.OprProcess] = new OptionSetValue(UfrProcess.OprStage(merged));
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
