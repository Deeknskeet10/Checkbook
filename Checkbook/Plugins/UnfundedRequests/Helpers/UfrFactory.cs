using System;
using System.ServiceModel;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Constants;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>
    /// Builds new FY27+ UFR rows. Shared by <see cref="UnfundedRequestGenerator"/> (live) and
    /// <see cref="GenerateUnfundedRequestsPlugin"/> (backfill) so both create identical rows.
    /// The returned entities are not saved — the caller creates them.
    /// </summary>
    internal static class UfrFactory
    {
        public const string NamePrefix = "UFR-";

        // Alternate-key / duplicate violations, raised when two writers race to create the same UFR.
        private const int DuplicateRecordError = unchecked((int)0x80040237);
        private const int DuplicateKeyError = unchecked((int)0x80060892);

        /// <summary>Columns <see cref="NewOprUfr"/> reads from the Requirement Funding row.</summary>
        public static readonly string[] RequirementFundingColumns =
        {
            RequirementFundingAttributes.Name,
            RequirementFundingAttributes.Requirement,
            RequirementFundingAttributes.LineOfAccounting,
            CommonAttributes.OwnerId,
        };

        /// <summary>Columns <see cref="NewStateUfr"/> reads from the Prioritization Funding row.</summary>
        public static readonly string[] PrioritizationFundingColumns =
        {
            PrioritizationFundingAttributes.Name,
            PrioritizationFundingAttributes.Prioritization,
            PrioritizationFundingAttributes.LineOfAccounting,
            CommonAttributes.OwnerId,
        };

        /// <summary>True for the alternate-key / duplicate-record faults.</summary>
        public static bool IsDuplicate(FaultException<OrganizationServiceFault> ex)
        {
            return ex.Detail != null &&
                   (ex.Detail.ErrorCode == DuplicateKeyError || ex.Detail.ErrorCode == DuplicateRecordError);
        }

        /// <summary>
        /// New OPR UFR (<c>book_ufrtype</c> = 1) for <paramref name="rf"/>: anchored on
        /// <c>book_requirementfunding</c> + <c>book_keycolumnrequirementfunding</c>; owner and LOA from
        /// the RF; priority + justification from the RF's Requirement (read only — not linked).
        /// </summary>
        public static Entity NewOprUfr(IOrganizationService service, Entity rf)
        {
            var ufr = new Entity(EntityNames.UnfundedRequests)
            {
                [UnfundedRequestsAttributes.UFRType] = new OptionSetValue(UfrTypeValues.OPR),
                [UnfundedRequestsAttributes.Name] = NamePrefix + rf.GetAttributeValue<string>(RequirementFundingAttributes.Name),
                [UnfundedRequestsAttributes.RequirementFunding] = rf.ToEntityReference(),
                [UnfundedRequestsAttributes.KeyColumnRequirementFunding] = rf.ToEntityReference(),
                [UnfundedRequestsAttributes.SpendPlanGenerated] = false,
            };
            CopyIfSet(rf, RequirementFundingAttributes.LineOfAccounting, ufr, UnfundedRequestsAttributes.LineOfAccounting);
            CopyIfSet(rf, CommonAttributes.OwnerId, ufr, CommonAttributes.OwnerId);

            var reqRef = rf.GetAttributeValue<EntityReference>(RequirementFundingAttributes.Requirement);
            if (reqRef != null)
            {
                var req = service.Retrieve(EntityNames.Requirements, reqRef.Id,
                    new ColumnSet("book_priority", "book_statutoryjustification"));
                CopyIfSet(req, "book_priority", ufr, UnfundedRequestsAttributes.Priority);
                CopyIfSet(req, "book_statutoryjustification", ufr, UnfundedRequestsAttributes.Justification);
            }
            return ufr;
        }

        /// <summary>
        /// New State UFR (<c>book_ufrtype</c> = 0) for <paramref name="pf"/>: anchored on
        /// <c>book_prioritizationfunding</c>, with the PF's RF and the parent OPR UFR
        /// (<c>book_higherlevelufr</c>); owner and LOA from the PF; State + priority from the PF's
        /// Prioritization.
        /// </summary>
        public static Entity NewStateUfr(IOrganizationService service, Entity pf, EntityReference rfRef, Guid oprId)
        {
            var ufr = new Entity(EntityNames.UnfundedRequests)
            {
                [UnfundedRequestsAttributes.UFRType] = new OptionSetValue(UfrTypeValues.State),
                [UnfundedRequestsAttributes.Name] = NamePrefix + pf.GetAttributeValue<string>(PrioritizationFundingAttributes.Name),
                [UnfundedRequestsAttributes.PrioritizationFunding] = pf.ToEntityReference(),
                [UnfundedRequestsAttributes.RequirementFunding] = rfRef,
                [UnfundedRequestsAttributes.HigherLevelUFR] = new EntityReference(EntityNames.UnfundedRequests, oprId),
                [UnfundedRequestsAttributes.SpendPlanGenerated] = false,
            };
            CopyIfSet(pf, PrioritizationFundingAttributes.LineOfAccounting, ufr, UnfundedRequestsAttributes.LineOfAccounting);
            CopyIfSet(pf, CommonAttributes.OwnerId, ufr, CommonAttributes.OwnerId);

            var prioRef = pf.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.Prioritization);
            if (prioRef != null)
            {
                var prio = service.Retrieve(EntityNames.Prioritization, prioRef.Id, new ColumnSet(
                    PrioritizationAttributes.State,
                    PrioritizationAttributes.StatePriority));
                CopyIfSet(prio, PrioritizationAttributes.State, ufr, UnfundedRequestsAttributes.State);
                CopyIfSet(prio, PrioritizationAttributes.StatePriority, ufr, UnfundedRequestsAttributes.Priority);
            }
            return ufr;
        }

        private static void CopyIfSet(Entity from, string fromAttr, Entity to, string toAttr)
        {
            if (from.Contains(fromAttr) && from[fromAttr] != null)
                to[toAttr] = from[fromAttr];
        }
    }
}
