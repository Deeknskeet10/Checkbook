using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.Naming
{
    /// <summary>
    /// Rebuilds <c>book_name</c> on <c>book_unfundedrequests</c> when
    /// <c>book_requirementupdatedon</c> is stamped by <see cref="RequirementUpdatedOnCascade"/> (a parent
    /// was renamed), in the format the UFR generators use:
    /// <list type="bullet">
    ///   <item>State UFR (<c>book_ufrtype</c> = 0) → "UFR-{Prioritization}" via <c>book_prioritization</c>
    ///   (FY26: <c>book_staterequirement</c>)</item>
    ///   <item>FY27+ OPR UFR (<c>book_ufrtype</c> = 1, <c>book_fiscalyear</c> set) →
    ///   "UFR-FY{FY}-{Requirement}" via <c>book_requirement</c></item>
    ///   <item>FY26 OPR UFR (no fiscal year) → "UFR-{Requirement Funding}" via <c>book_requirementfunding</c></item>
    /// </list>
    /// A UFR with no type is treated as State when it has a Prioritization, else OPR. When the naming
    /// parent is missing or unnamed the existing name is left alone. The UFR's lookups and the parent
    /// names are always re-read from the database (no pre-image needed; this step only fires on rename
    /// stamps, so the extra read is rare).
    ///
    /// Register (see PLUGIN-REGISTRATION.md → Naming):
    ///   Message=Update, Stage=PreOperation, Mode=Sync, entity book_unfundedrequests
    ///   FilteringAttributes: book_requirementupdatedon
    /// </summary>
    public class UnfundedRequestNameSetter : PluginBase
    {
        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.UnfundedRequests) return;
            if (context.MessageName != "Update") return;
            if (context.Stage != 20) return; // PreOperation only — writes into Target

            var target = GetTarget(context);
            var stored = service.Retrieve(target.LogicalName, target.Id, new ColumnSet(
                UnfundedRequestsAttributes.UFRType,
                UnfundedRequestsAttributes.Prioritization,
                UnfundedRequestsAttributes.StateRequirement,
                UnfundedRequestsAttributes.Requirement,
                UnfundedRequestsAttributes.FiscalYear,
                UnfundedRequestsAttributes.RequirementFunding));

            var type = GetEffectiveOptionSetValue(target, stored, UnfundedRequestsAttributes.UFRType)?.Value;
            var prio = GetEffectiveEntityReference(target, stored, UnfundedRequestsAttributes.Prioritization)
                ?? GetEffectiveEntityReference(target, stored, UnfundedRequestsAttributes.StateRequirement);
            var isState = type == UfrTypeValues.State || (type == null && prio != null);

            string name;
            if (isState)
            {
                name = Prefixed(ReadName(service, prio));
            }
            else
            {
                var fy = GetEffectiveOptionSetValue(target, stored, UnfundedRequestsAttributes.FiscalYear)?.Value;
                var requirement = GetEffectiveEntityReference(target, stored, UnfundedRequestsAttributes.Requirement);
                if (fy.HasValue && requirement != null)
                {
                    var reqName = ReadName(service, requirement);
                    name = reqName == null ? null : UfrFactory.OprName(reqName, fy.Value);
                }
                else
                {
                    name = Prefixed(ReadName(service,
                        GetEffectiveEntityReference(target, stored, UnfundedRequestsAttributes.RequirementFunding)));
                }
            }

            if (name == null)
            {
                tracing.Trace($"UFR type {(type?.ToString() ?? "null")}: naming parent missing or unnamed — name left unchanged.");
                return;
            }

            tracing.Trace($"Computed book_unfundedrequests.book_name = '{name}'");
            target[UnfundedRequestsAttributes.Name] = name;
        }

        private static string Prefixed(string parentName) => parentName == null ? null : UfrFactory.NamePrefix + parentName;

        private static string ReadName(IOrganizationService service, EntityReference reference)
        {
            if (reference == null) return null;
            var record = service.Retrieve(reference.LogicalName, reference.Id, new ColumnSet("book_name"));
            var name = record.GetAttributeValue<string>("book_name");
            return string.IsNullOrWhiteSpace(name) ? null : name;
        }
    }
}
