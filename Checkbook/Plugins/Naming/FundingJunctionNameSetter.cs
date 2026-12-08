using System;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;

namespace Checkbook.Plugins.Naming
{
    /// <summary>
    /// Rebuilds <c>book_name</c> on the two funding junction tables when
    /// <c>book_requirementupdatedon</c> is stamped by
    /// <see cref="RequirementUpdatedOnCascade"/> (i.e. a parent was renamed):
    /// <list type="bullet">
    ///   <item><c>book_prioritizationfunding</c> → "{Prioritization} ↔ {Requirement Funding}"</item>
    ///   <item><c>book_requirementdetailfunding</c> → "{Requirement Detail} ↔ {Requirement Funding}"</item>
    /// </list>
    /// The format is the one PrioritizationFundingGuard / RequirementDetailFundingGuard
    /// stamp on Create; this keeps it current afterwards. Parent names are always
    /// re-read from the database — a lookup's cached Name can predate the rename
    /// that triggered this run.
    ///
    /// Register (one step per junction table — see PLUGIN-REGISTRATION.md → Naming):
    ///   Message=Update, Stage=PreOperation, Mode=Sync
    ///   FilteringAttributes: book_requirementupdatedon
    ///   PreImage "PreImage":
    ///     book_prioritizationfunding:    book_prioritization, book_requirementfunding
    ///     book_requirementdetailfunding: book_requirementdetail, book_requirementfunding
    /// </summary>
    public class FundingJunctionNameSetter : PluginBase
    {
        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.MessageName != "Update") return;
            if (context.Stage != 20) return; // PreOperation only — writes into Target

            string leftLookup, rightLookup, leftFallback;
            switch (context.PrimaryEntityName)
            {
                case EntityNames.PrioritizationFunding:
                    leftLookup = PrioritizationFundingAttributes.Prioritization;
                    rightLookup = PrioritizationFundingAttributes.RequirementFunding;
                    leftFallback = "Prio";
                    break;
                case EntityNames.RequirementDetailFunding:
                    leftLookup = RequirementDetailFundingAttributes.RequirementDetail;
                    rightLookup = RequirementDetailFundingAttributes.RequirementFunding;
                    leftFallback = "RD";
                    break;
                default:
                    return;
            }

            var target = GetTarget(context);
            var preImage = TryGetPreImage(context);

            var left = GetEffectiveEntityReference(target, preImage, leftLookup);
            var right = GetEffectiveEntityReference(target, preImage, rightLookup);

            // No PreImage (or an incomplete one): read the row's own lookups.
            if (!HasEffective(target, preImage, leftLookup) || !HasEffective(target, preImage, rightLookup))
            {
                var current = service.Retrieve(target.LogicalName, target.Id, new ColumnSet(leftLookup, rightLookup));
                if (!HasEffective(target, preImage, leftLookup))
                    left = current.GetAttributeValue<EntityReference>(leftLookup);
                if (!HasEffective(target, preImage, rightLookup))
                    right = current.GetAttributeValue<EntityReference>(rightLookup);
            }

            var leftName = ReadName(service, left) ?? leftFallback;
            var rightName = ReadName(service, right) ?? "RF";
            var name = $"{leftName} ↔ {rightName}";

            tracing.Trace($"Computed {context.PrimaryEntityName}.book_name = '{name}'");
            target["book_name"] = name;
        }

        private static bool HasEffective(Entity target, Entity preImage, string attribute)
            => target.Contains(attribute) || (preImage != null && preImage.Contains(attribute));

        private static string ReadName(IOrganizationService service, EntityReference reference)
        {
            if (reference == null) return null;
            var record = service.Retrieve(reference.LogicalName, reference.Id, new ColumnSet("book_name"));
            var name = record.GetAttributeValue<string>("book_name");
            return string.IsNullOrWhiteSpace(name) ? null : name;
        }
    }
}
