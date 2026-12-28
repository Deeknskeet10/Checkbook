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

            ApplyDecision(context, service, tracing, target, stored);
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
                if (!removing) RequireFilled(merged, step.Required, $"setting the {step.Label}");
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

        private static void RequireFilled(Entity ufr, IEnumerable<string> columns, string action)
        {
            var missing = UfrProcess.Missing(ufr, columns);
            if (missing.Count > 0)
                throw new InvalidPluginExecutionException($"Fill in and save these before {action}: {string.Join(", ", missing)}.");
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
