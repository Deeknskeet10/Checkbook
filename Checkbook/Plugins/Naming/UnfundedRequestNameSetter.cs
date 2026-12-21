using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;

namespace Checkbook.Plugins.Naming
{
    /// <summary>
    /// Rebuilds <c>book_name</c> on <c>book_unfundedrequests</c> when
    /// <c>book_requirementupdatedon</c> is stamped by
    /// <see cref="RequirementUpdatedOnCascade"/> (the parent was renamed), in the
    /// format the UFR generation flows use:
    /// <list type="bullet">
    ///   <item>State UFR (<c>book_ufrtype</c> = 0) → "UFR-{Prioritization Funding}" via
    ///   <c>book_prioritizationfunding</c> (FY27+), else "UFR-{Prioritization}" via the legacy
    ///   <c>book_staterequirement</c></item>
    ///   <item>OPR UFR (<c>book_ufrtype</c> = 1) → "UFR-{Requirement Funding}" via <c>book_requirementfunding</c></item>
    /// </list>
    /// A UFR with no type is treated as State when it has a Prioritization Funding or
    /// Prioritization, else OPR. When the naming parent is missing or unnamed the existing name is
    /// left alone. Parent names are always re-read from the database.
    ///
    /// Register (see PLUGIN-REGISTRATION.md → Naming):
    ///   Message=Update, Stage=PreOperation, Mode=Sync, entity book_unfundedrequests
    ///   FilteringAttributes: book_requirementupdatedon
    ///   PreImage "PreImage": book_ufrtype, book_prioritizationfunding, book_staterequirement,
    ///                        book_requirementfunding
    /// </summary>
    public class UnfundedRequestNameSetter : PluginBase
    {
        private const string Prefix = "UFR-";

        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.UnfundedRequests) return;
            if (context.MessageName != "Update") return;
            if (context.Stage != 20) return; // PreOperation only — writes into Target

            var target = GetTarget(context);
            var preImage = TryGetPreImage(context);

            if (preImage == null)
            {
                // Fall back to the stored row so a missing image still names correctly.
                preImage = service.Retrieve(target.LogicalName, target.Id, new ColumnSet(
                    UnfundedRequestsAttributes.UFRType,
                    UnfundedRequestsAttributes.PrioritizationFunding,
                    UnfundedRequestsAttributes.StateRequirement,
                    UnfundedRequestsAttributes.RequirementFunding));
            }

            var type = GetEffectiveOptionSetValue(target, preImage, UnfundedRequestsAttributes.UFRType)?.Value;
            var pf = GetEffectiveEntityReference(target, preImage, UnfundedRequestsAttributes.PrioritizationFunding);
            var prio = GetEffectiveEntityReference(target, preImage, UnfundedRequestsAttributes.StateRequirement);
            var rf = GetEffectiveEntityReference(target, preImage, UnfundedRequestsAttributes.RequirementFunding);

            var stateAnchor = pf ?? prio; // FY27+ PF, else the legacy Prioritization
            var isState = type == UfrTypeValues.State || (type == null && stateAnchor != null);
            var parent = isState ? stateAnchor : rf;

            var parentName = ReadName(service, parent);
            if (parentName == null)
            {
                tracing.Trace($"UFR type {(type?.ToString() ?? "null")}: naming parent missing or unnamed — name left unchanged.");
                return;
            }

            var name = Prefix + parentName;
            tracing.Trace($"Computed book_unfundedrequests.book_name = '{name}'");
            target[UnfundedRequestsAttributes.Name] = name;
        }

        private static string ReadName(IOrganizationService service, EntityReference reference)
        {
            if (reference == null) return null;
            var record = service.Retrieve(reference.LogicalName, reference.Id, new ColumnSet("book_name"));
            var name = record.GetAttributeValue<string>("book_name");
            return string.IsNullOrWhiteSpace(name) ? null : name;
        }
    }
}
