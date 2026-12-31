using System;
using System.Globalization;
using System.ServiceModel;
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>
    /// Builds new FY27+ UFR rows. Shared by <see cref="UnfundedRequestGenerator"/> (live) and
    /// <see cref="GenerateUnfundedRequestsPlugin"/> (backfill) so both create identical rows.
    /// The returned entities are not saved — the caller creates them.
    ///
    /// No LOA, no Requirement Funding: an OPR UFR spans every RF of its Requirement, and nothing
    /// reads a UFR's LOA (decision 2026-12-22). State UFRs leave <c>book_requirement</c> empty — the
    /// OPR alternate key (FY + Requirement + type) depends on it.
    /// </summary>
    internal static class UfrFactory
    {
        public const string NamePrefix = "UFR-";

        // Requirement columns not in RequirementsAttributes (read for the OPR UFR only).
        public const string RequirementPriority = "book_priority";
        public const string RequirementJustification = "book_statutoryjustification";

        // Alternate-key / duplicate violations, raised when two writers race to create the same UFR.
        private const int DuplicateRecordError = unchecked((int)0x80040237);
        private const int DuplicateKeyError = unchecked((int)0x80060892);

        /// <summary>Requirement columns <see cref="NewOprUfr"/> reads (plus statecode for the callers' checks).</summary>
        public static readonly string[] RequirementColumns =
        {
            RequirementsAttributes.Name,
            RequirementsAttributes.RequirementApproved,
            RequirementPriority,
            RequirementJustification,
            CommonAttributes.OwnerId,
            CommonAttributes.StateCode,
        };

        /// <summary>Prioritization columns <see cref="NewStateUfr"/> reads.</summary>
        public static readonly string[] PrioritizationColumns =
        {
            PrioritizationAttributes.Name,
            PrioritizationAttributes.State,
            PrioritizationAttributes.StatePriority,
            PrioritizationAttributes.Requirement,
            PrioritizationAttributes.FiscalYear,
            CommonAttributes.OwnerId,
            CommonAttributes.StateCode,
        };

        /// <summary>True for the alternate-key / duplicate-record faults.</summary>
        public static bool IsDuplicate(FaultException<OrganizationServiceFault> ex)
        {
            return ex.Detail != null &&
                   (ex.Detail.ErrorCode == DuplicateKeyError || ex.Detail.ErrorCode == DuplicateRecordError);
        }

        /// <summary>"UFR-FY2027-{Requirement}" — also rebuilt by UnfundedRequestNameSetter.</summary>
        public static string OprName(string requirementName, int fiscalYear)
        {
            return NamePrefix + "FY" + fiscalYear.ToString(CultureInfo.InvariantCulture) + "-" + requirementName;
        }

        /// <summary>
        /// New FY27+ OPR UFR (<c>book_ufrtype</c> = 1) for <paramref name="requirement"/> in
        /// <paramref name="fiscalYear"/>: anchored on <c>book_requirement</c> + <c>book_fiscalyear</c>;
        /// owner, priority and justification from the Requirement. Its amount
        /// (<c>book_unfundedamountopr</c>) is written by <see cref="UfrRollupHelper"/>.
        /// </summary>
        public static Entity NewOprUfr(Entity requirement, int fiscalYear)
        {
            var ufr = new Entity(EntityNames.UnfundedRequests)
            {
                [UnfundedRequestsAttributes.UFRType] = new OptionSetValue(UfrTypeValues.OPR),
                [UnfundedRequestsAttributes.Name] =
                    OprName(requirement.GetAttributeValue<string>(RequirementsAttributes.Name), fiscalYear),
                [UnfundedRequestsAttributes.Requirement] = requirement.ToEntityReference(),
                [UnfundedRequestsAttributes.FiscalYear] = new OptionSetValue(fiscalYear),
                [UnfundedRequestsAttributes.OprProcess] = new OptionSetValue(UfrOprProcessValues.NPMInput),
                [UnfundedRequestsAttributes.SpendPlanGenerated] = false,
            };
            CopyIfSet(requirement, CommonAttributes.OwnerId, ufr, CommonAttributes.OwnerId);
            CopyIfSet(requirement, RequirementPriority, ufr, UnfundedRequestsAttributes.Priority);
            CopyIfSet(requirement, RequirementJustification, ufr, UnfundedRequestsAttributes.Justification);
            return ufr;
        }

        /// <summary>
        /// New FY27+ State UFR (<c>book_ufrtype</c> = 0) for <paramref name="prio"/>: anchored on
        /// <c>book_prioritization</c>, with the fiscal year and the parent OPR UFR
        /// (<c>book_higherlevelufr</c>); owner, State and priority from the Prioritization.
        /// </summary>
        public static Entity NewStateUfr(Entity prio, Guid oprId)
        {
            var ufr = new Entity(EntityNames.UnfundedRequests)
            {
                [UnfundedRequestsAttributes.UFRType] = new OptionSetValue(UfrTypeValues.State),
                [UnfundedRequestsAttributes.Name] = NamePrefix + prio.GetAttributeValue<string>(PrioritizationAttributes.Name),
                [UnfundedRequestsAttributes.Prioritization] = prio.ToEntityReference(),
                [UnfundedRequestsAttributes.HigherLevelUFR] = new EntityReference(EntityNames.UnfundedRequests, oprId),
                [UnfundedRequestsAttributes.StateProcess] = new OptionSetValue(UfrStateProcessValues.StateInput),
                [UnfundedRequestsAttributes.DecisionStatus] = new OptionSetValue(StateDecisionStatusValues.Pending),
                [UnfundedRequestsAttributes.SpendPlanGenerated] = false,
            };
            CopyIfSet(prio, PrioritizationAttributes.FiscalYear, ufr, UnfundedRequestsAttributes.FiscalYear);
            CopyIfSet(prio, CommonAttributes.OwnerId, ufr, CommonAttributes.OwnerId);
            CopyIfSet(prio, PrioritizationAttributes.State, ufr, UnfundedRequestsAttributes.State);
            CopyIfSet(prio, PrioritizationAttributes.StatePriority, ufr, UnfundedRequestsAttributes.Priority);
            var unfunded = NumericHelper.ToDecimal(prio, PrioritizationAttributes.UnfundedAmount);
            if (unfunded != null)
            {
                ufr[UnfundedRequestsAttributes.NpmUnfundedAmount] = Math.Round(unfunded.Value, 2);
                ufr[UnfundedRequestsAttributes.FinalUnfundedAmount] = Math.Round(unfunded.Value, 2);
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
