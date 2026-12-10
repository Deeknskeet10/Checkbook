using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.StateSwaps.Helpers
{
    /// <summary>
    /// Everything an FY27 swap needs to know about one Prioritization Funding leg end:
    /// the junction, its Prioritization (state, approval, mode, Fund Center) and its RF's
    /// LOA (Fund / PG, plus the Fund's name and fiscal year). Loaded in one FetchXml
    /// round-trip by <see cref="Load"/>.
    /// See docs/StateSwap-FY27-Redesign.md §2–§3.
    /// </summary>
    public sealed class SwapPfContext
    {
        public Guid PfId;
        public string Name;
        public decimal Funded;
        public bool Active;

        public EntityReference Prioritization;
        public EntityReference State;
        public int? ApprovalStatus;
        public bool PrioActive;
        public bool PrioItemized;
        public EntityReference FundCenter;

        public EntityReference RequirementFunding;
        public EntityReference LOA;
        public EntityReference Fund;
        public EntityReference PG;
        /// <summary>The LOA's SAG. Decides whether a leg crosses SAG (BE approval needed).</summary>
        public EntityReference SAG;
        public string FundName;
        public int? FundFiscalYear;

        /// <summary>A Fund's appropriation: the first 4 characters of its name (2060D2700 → 2060).</summary>
        public string Appropriation
            => FundName != null && FundName.Trim().Length >= 4 ? FundName.Trim().Substring(0, 4) : null;

        public string Label => Name ?? PfId.ToString();

        /// <summary>
        /// Why this PF can't be a swap leg end, or null when it can. Both sides of every
        /// leg must be an active, funded PF on an active Prioritization in NPM Review
        /// (FinalApproved) — RF.Funded only counts junctions on FinalApproved Prios, so
        /// anything else would leak out of the RF roll-up (decision 7).
        /// </summary>
        public string UnusableReason()
        {
            if (!Active) return $"Prioritization Funding {Label} is inactive";
            if (Funded <= 0m) return $"Prioritization Funding {Label} has no funding";
            if (Prioritization == null) return $"Prioritization Funding {Label} has no Prioritization";
            if (!PrioActive) return $"the Prioritization on {Label} is inactive";
            if (ApprovalStatus != ApprovalStatusValues.FinalApproved)
                return $"the Prioritization on {Label} is not in NPM Review";
            if (State == null) return $"the Prioritization on {Label} has no State";
            if (RequirementFunding == null || LOA == null)
                return $"Prioritization Funding {Label} does not resolve to a Requirement Funding with an LOA";
            if (Fund == null || PG == null) return $"the LOA behind {Label} has no Fund or PG";
            if (Appropriation == null) return $"the Fund behind {Label} has no 4-character appropriation in its name";
            if (FundFiscalYear == null) return $"the Fund behind {Label} has no Fiscal Year";
            return null;
        }

        /// <summary>
        /// Why money can't move from <paramref name="debit"/> to <paramref name="credit"/>, or null
        /// when it can. The two Funds must share an appropriation and a Fiscal Year; Fund, PG and
        /// SAG may otherwise differ. Both ends must already pass <see cref="UnusableReason"/>.
        /// </summary>
        public static string FundMismatchReason(SwapPfContext debit, SwapPfContext credit)
        {
            if (!string.Equals(debit.Appropriation, credit.Appropriation, StringComparison.OrdinalIgnoreCase))
                return $"Fund {debit.FundName} (appropriation {debit.Appropriation}) and Fund {credit.FundName} " +
                       $"(appropriation {credit.Appropriation}) are different appropriations";
            if (debit.FundFiscalYear != credit.FundFiscalYear)
                return $"Fund {debit.FundName} and Fund {credit.FundName} are in different Fiscal Years";
            return null;
        }

        public static Dictionary<Guid, SwapPfContext> Load(IOrganizationService service, IEnumerable<Guid> pfIds)
        {
            var ids = pfIds.Distinct().ToList();
            var result = new Dictionary<Guid, SwapPfContext>();
            if (ids.Count == 0) return result;

            var values = string.Concat(ids.Select(g => $"<value>{g}</value>"));
            var fetch = $@"
                <fetch>
                    <entity name='{EntityNames.PrioritizationFunding}'>
                        <attribute name='{PrioritizationFundingAttributes.Id}'/>
                        <attribute name='{PrioritizationFundingAttributes.Name}'/>
                        <attribute name='{PrioritizationFundingAttributes.FundedAmount}'/>
                        <attribute name='{PrioritizationFundingAttributes.StateCode}'/>
                        <attribute name='{PrioritizationFundingAttributes.Prioritization}'/>
                        <attribute name='{PrioritizationFundingAttributes.RequirementFunding}'/>
                        <filter>
                            <condition attribute='{PrioritizationFundingAttributes.Id}' operator='in'>{values}</condition>
                        </filter>
                        <link-entity name='{EntityNames.Prioritization}' from='{PrioritizationAttributes.Id}'
                                     to='{PrioritizationFundingAttributes.Prioritization}' link-type='outer' alias='p'>
                            <attribute name='{PrioritizationAttributes.State}'/>
                            <attribute name='{PrioritizationAttributes.ApprovalStatus}'/>
                            <attribute name='{PrioritizationAttributes.StateCode}'/>
                            <attribute name='{PrioritizationAttributes.FundingMode}'/>
                            <attribute name='{PrioritizationAttributes.FundCenter}'/>
                        </link-entity>
                        <link-entity name='{EntityNames.RequirementFunding}' from='{RequirementFundingAttributes.Id}'
                                     to='{PrioritizationFundingAttributes.RequirementFunding}' link-type='outer' alias='rf'>
                            <attribute name='{RequirementFundingAttributes.LineOfAccounting}'/>
                            <link-entity name='{EntityNames.FundingLine}' from='{FundingLineAttributes.Id}'
                                         to='{RequirementFundingAttributes.LineOfAccounting}' link-type='outer' alias='loa'>
                                <attribute name='{FundingLineAttributes.Fund}'/>
                                <attribute name='{FundingLineAttributes.PG}'/>
                                <attribute name='{FundingLineAttributes.SAG}'/>
                                <link-entity name='{EntityNames.Fund}' from='{FundAttributes.Id}'
                                             to='{FundingLineAttributes.Fund}' link-type='outer' alias='f'>
                                    <attribute name='{FundAttributes.Name}'/>
                                    <attribute name='{FundAttributes.FiscalYear}'/>
                                </link-entity>
                            </link-entity>
                        </link-entity>
                    </entity>
                </fetch>";

            // A leg spans two states: the other state's line is owned by its business unit, so the
            // calling user cannot read it. Read-only SYSTEM lookup; callers validate the result
            // (states belong to the swap, same appropriation and Fund FY, funded, NPM Review).
            var reader = ElevatedService.OrElse(service);
            foreach (var row in reader.RetrieveMultiple(new FetchExpression(fetch)).Entities)
            {
                result[row.Id] = new SwapPfContext
                {
                    PfId = row.Id,
                    Name = row.GetAttributeValue<string>(PrioritizationFundingAttributes.Name),
                    Funded = row.GetAttributeValue<decimal?>(PrioritizationFundingAttributes.FundedAmount) ?? 0m,
                    Active = row.GetAttributeValue<OptionSetValue>(PrioritizationFundingAttributes.StateCode)?.Value
                             == StateCodeValues.Active,
                    Prioritization = row.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.Prioritization),
                    State = AliasedValueHelper.GetReference(row, "p." + PrioritizationAttributes.State),
                    ApprovalStatus = Option(row, "p." + PrioritizationAttributes.ApprovalStatus),
                    PrioActive = Option(row, "p." + PrioritizationAttributes.StateCode) == StateCodeValues.Active,
                    PrioItemized = Option(row, "p." + PrioritizationAttributes.FundingMode) == FundingModeValues.Itemized,
                    FundCenter = AliasedValueHelper.GetReference(row, "p." + PrioritizationAttributes.FundCenter),
                    RequirementFunding = row.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.RequirementFunding),
                    LOA = AliasedValueHelper.GetReference(row, "rf." + RequirementFundingAttributes.LineOfAccounting),
                    Fund = AliasedValueHelper.GetReference(row, "loa." + FundingLineAttributes.Fund),
                    PG = AliasedValueHelper.GetReference(row, "loa." + FundingLineAttributes.PG),
                    SAG = AliasedValueHelper.GetReference(row, "loa." + FundingLineAttributes.SAG),
                    FundName = row.GetAttributeValue<AliasedValue>("f." + FundAttributes.Name)?.Value as string,
                    FundFiscalYear = Option(row, "f." + FundAttributes.FiscalYear),
                };
            }
            return result;
        }

        private static int? Option(Entity row, string alias)
            => row.Contains(alias) ? AliasedValueHelper.GetInt(row, alias) : (int?)null;
    }
}
