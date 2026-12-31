using System;
using System.Collections.Generic;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Messages;
using Microsoft.Xrm.Sdk.Metadata;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.UnfundedRequests.Helpers
{
    /// <summary>
    /// The one place that computes an FY27+ OPR UFR's plugin-written amounts:
    /// <list type="bullet">
    ///   <item><c>book_unfundedamountopr</c> — Σ the unfunded amount of every ACTIVE child State UFR
    ///   (<see cref="UfrRules.Remaining"/>, so an amount the NPM, BE or RI lowered lowers the total). For a
    ///   directly funded Requirement — no child State UFR and no active Prioritization in that FY —
    ///   Σ the unfunded amount of the Requirement's active RFs in that FY instead.</item>
    ///   <item><c>book_totalvalidatedamount</c> — Σ the Prioritization validated amount of the same active
    ///   children (0 for a directly funded Requirement).</item>
    /// </list>
    /// A deactivated State UFR (removed by the State / denied by the NPM or RI) drops out; reactivating
    /// it adds it back.
    ///
    /// The OPR UFR's status follows its unfunded amount: 0 → deactivated (no decision recorded); above 0
    /// → reactivated, unless it was closed by a decision or its Requirement is inactive.
    ///
    /// Only FY27+ OPR UFRs (type OPR, fiscal year and Requirement set) are written:
    /// FY26 parents and old-flow rows are skipped, so their amounts stay on the RF formula.
    ///
    /// Callers: <see cref="UnfundedRequestRollup"/> (a State UFR is created / re-linked / re-parented /
    /// (de)activated / deleted), <see cref="PrioritizationUfrRollup"/> (a Prioritization's amounts change),
    /// <see cref="UnfundedRequestGenerator"/> (a directly funded Requirement's RF changes) and the backfill.
    /// </summary>
    internal static class UfrRollupHelper
    {
        private const string PrioAlias = "prio";

        /// <summary>
        /// Recomputes and stores the amounts on each OPR UFR in <paramref name="oprUfrIds"/>.
        /// Reads and writes run as SYSTEM: a State user cannot see other states' child UFRs (the sum
        /// would come out short), and the columns are plugin-owned derived values.
        /// </summary>
        public static void Recalculate(
            IOrganizationService service, IEnumerable<Guid> oprUfrIds, ITracingService tracing)
        {
            var system = ElevatedService.ForDerivedFieldSync(service);
            var done = new HashSet<Guid>();
            foreach (var id in oprUfrIds)
            {
                if (id != Guid.Empty && done.Add(id))
                    RecalculateOne(system, id, tracing);
            }
        }

        private static void RecalculateOne(IOrganizationService service, Guid oprUfrId, ITracingService tracing)
        {
            var columns = new ColumnSet(
                CommonAttributes.StateCode,
                UnfundedRequestsAttributes.UFRType,
                UnfundedRequestsAttributes.FiscalYear,
                UnfundedRequestsAttributes.Requirement,
                UnfundedRequestsAttributes.TotalValidatedAmount,
                UnfundedRequestsAttributes.UnfundedAmountOpr);
            columns.AddColumns(UfrRules.DecisionColumns);

            var parents = service.RetrieveMultiple(new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = columns,
                TopCount = 1,
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(UnfundedRequestsAttributes.Id, ConditionOperator.Equal, oprUfrId),
                    },
                },
            }).Entities;

            if (parents.Count == 0)
            {
                tracing.Trace($"Parent UFR {oprUfrId} no longer exists — nothing to roll up.");
                return;
            }

            var parent = parents[0];
            var type = parent.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.UFRType)?.Value;
            var fy = UfrRules.FiscalYearOf(parent, UnfundedRequestsAttributes.FiscalYear);
            var requirement = parent.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.Requirement);
            if (type != UfrTypeValues.OPR || !fy.HasValue || requirement == null)
            {
                tracing.Trace($"UFR {oprUfrId} is not an FY27+ OPR UFR (type {type?.ToString() ?? "null"}, " +
                              $"FY {fy?.ToString() ?? "none"}) — amounts left to the formulas.");
                return;
            }

            decimal unfunded, validated;
            bool reducedToZero;
            var children = SumChildren(service, oprUfrId, out unfunded, out validated, out reducedToZero);
            var source = $"{children} active State UFR(s)";
            if (children == 0 && !HasActivePrioritization(service, requirement.Id, fy.Value))
            {
                unfunded = SumDirectUnfunded(service, requirement.Id, fy.Value);
                validated = 0m;
                source = "directly funded Requirement's RFs";
            }

            var update = new Entity(EntityNames.UnfundedRequests, oprUfrId);
            if (Differs(parent, UnfundedRequestsAttributes.UnfundedAmountOpr, unfunded))
                update[UnfundedRequestsAttributes.UnfundedAmountOpr] = unfunded;
            if (Differs(parent, UnfundedRequestsAttributes.TotalValidatedAmount, validated))
                update[UnfundedRequestsAttributes.TotalValidatedAmount] = ToTotalValidatedValue(service, validated, tracing);

            var active = UfrRules.IsActive(parent);
            // States reduced to 0 by the BE or RI still need the Outcome, so the UFR stays open until it has one.
            var awaitingOutcome = reducedToZero && !UfrRules.IsFinalOutcome(
                parent.GetAttributeValue<OptionSetValue>(UnfundedRequestsAttributes.Outcome)?.Value);
            if (active && unfunded <= 0m && !awaitingOutcome)
                UfrRules.SetActive(update, false);
            else if (!active && unfunded > 0m && MayReactivate(service, parent, requirement.Id, tracing))
                UfrRules.SetActive(update, true);

            if (update.Attributes.Count == 0)
            {
                tracing.Trace($"UFR {oprUfrId} already unfunded {unfunded} / validated {validated} ({source}) — no write.");
                return;
            }

            service.Update(update);
            tracing.Trace($"UFR {oprUfrId} amounts from {source}: unfunded {unfunded}, validated {validated} " +
                          $"({string.Join(", ", update.Attributes.Keys)}).");
        }

        /// <summary>False when the OPR UFR was closed by a decision or its Requirement is inactive.</summary>
        private static bool MayReactivate(
            IOrganizationService service, Entity oprUfr, Guid requirementId, ITracingService tracing)
        {
            if (UfrRules.IsClosedByDecision(oprUfr))
            {
                tracing.Trace($"UFR {oprUfr.Id} was closed by a decision — not reactivated.");
                return false;
            }

            var requirement = service.Retrieve(EntityNames.Requirements, requirementId, new ColumnSet(CommonAttributes.StateCode));
            if (UfrRules.IsActive(requirement)) return true;

            tracing.Trace($"Requirement {requirementId} is inactive — UFR {oprUfr.Id} not reactivated.");
            return false;
        }

        /// <summary>
        /// Σ over the OPR UFR's active State UFR children: unfunded (<see cref="UfrRules.Remaining"/>) and validated (the Prioritization's <c>book_validatedamount</c>).
        /// Read row by row, not as an aggregate: the amount depends on each row's own columns. A parent has at most one child per state, so the set is small.
        /// </summary>
        private static int SumChildren(IOrganizationService service, Guid oprUfrId,
            out decimal unfunded, out decimal validated, out bool reducedToZero)
        {
            var query = new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(UfrRules.RemainingColumns),
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active),
                        new ConditionExpression(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, UfrTypeValues.State),
                        new ConditionExpression(UnfundedRequestsAttributes.HigherLevelUFR, ConditionOperator.Equal, oprUfrId),
                    },
                },
            };
            var prio = query.AddLink(EntityNames.Prioritization,
                UnfundedRequestsAttributes.Prioritization, PrioritizationAttributes.Id, JoinOperator.Inner);
            prio.EntityAlias = PrioAlias;
            prio.Columns = new ColumnSet(PrioritizationAttributes.ValidatedAmount,
                PrioritizationAttributes.UnfundedAmount, PrioritizationAttributes.FundedAmountTDP);

            unfunded = 0m;
            validated = 0m;
            reducedToZero = false;
            var rows = service.RetrieveMultiple(query).Entities;
            foreach (var row in rows)
            {
                var prefix = PrioAlias + ".";
                reducedToZero |= UfrRules.IsNpmAccepted(row) &&
                    NumericHelper.ToDecimal(row, UnfundedRequestsAttributes.FinalUnfundedAmount) == 0m;
                unfunded += UfrRules.Remaining(row,
                    Math.Max(0m, AliasedValueHelper.GetDecimal(row, prefix + PrioritizationAttributes.UnfundedAmount)),
                    AliasedValueHelper.GetDecimal(row, prefix + PrioritizationAttributes.FundedAmountTDP));
                validated += AliasedValueHelper.GetDecimal(row, PrioAlias + "." + PrioritizationAttributes.ValidatedAmount);
            }
            unfunded = Math.Round(unfunded, 2);
            validated = Math.Round(validated, 2);
            return rows.Count;
        }

        /// <summary>True when the Requirement has an active Prioritization in <paramref name="fiscalYear"/> — i.e. it is not directly funded.</summary>
        public static bool HasActivePrioritization(IOrganizationService service, Guid requirementId, int fiscalYear)
        {
            var query = new QueryExpression(EntityNames.Prioritization)
            {
                ColumnSet = new ColumnSet(PrioritizationAttributes.Id),
                TopCount = 1,
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(PrioritizationAttributes.Requirement, ConditionOperator.Equal, requirementId),
                        new ConditionExpression(PrioritizationAttributes.FiscalYear, ConditionOperator.Equal, fiscalYear),
                        new ConditionExpression(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active),
                    },
                },
            };
            return service.RetrieveMultiple(query).Entities.Count > 0;
        }

        /// <summary>Σ Max(0, validated − funded) over the Requirement's active RFs in <paramref name="fiscalYear"/>.</summary>
        public static decimal SumDirectUnfunded(IOrganizationService service, Guid requirementId, int fiscalYear)
        {
            var query = new QueryExpression(EntityNames.RequirementFunding)
            {
                ColumnSet = new ColumnSet(RequirementFundingAttributes.ValidatedAmount, RequirementFundingAttributes.FundedAmount),
                Criteria =
                {
                    Conditions =
                    {
                        new ConditionExpression(RequirementFundingAttributes.Requirement, ConditionOperator.Equal, requirementId),
                        new ConditionExpression(RequirementFundingAttributes.FiscalYear, ConditionOperator.Equal, fiscalYear),
                        new ConditionExpression(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active),
                    },
                },
            };
            var total = 0m;
            foreach (var rf in service.RetrieveMultiple(query).Entities)
                total += UfrRules.RequirementFundingUnfunded(rf);
            return Math.Round(total, 2);
        }

        /// <summary>True when the stored value is empty or differs from <paramref name="value"/> by a cent or more.</summary>
        private static bool Differs(Entity row, string attribute, decimal value)
        {
            var raw = row.Contains(attribute) ? row[attribute] : null;
            if (raw == null) return true;
            return Math.Abs(NumericHelper.ToDecimal(raw) - value) >= 0.005m;
        }

        /// <summary>
        /// <c>book_totalvalidatedamount</c> was specified as a plain decimal, but a double or currency column
        /// also works: write it in the column's own type. (<c>book_unfundedamountopr</c> is a decimal.)
        /// </summary>
        private static object ToTotalValidatedValue(IOrganizationService service, decimal total, ITracingService tracing)
        {
            var response = (RetrieveAttributeResponse)service.Execute(new RetrieveAttributeRequest
            {
                EntityLogicalName = EntityNames.UnfundedRequests,
                LogicalName = UnfundedRequestsAttributes.TotalValidatedAmount,
                RetrieveAsIfPublished = false,
            });

            var type = response.AttributeMetadata.AttributeType;
            switch (type)
            {
                case AttributeTypeCode.Double: return (double)total;
                case AttributeTypeCode.Money: return new Money(total);
                case AttributeTypeCode.Decimal: return total;
                default:
                    tracing.Trace($"{UnfundedRequestsAttributes.TotalValidatedAmount} column type: {type}.");
                    throw new InvalidPluginExecutionException(
                        $"{UnfundedRequestsAttributes.TotalValidatedAmount} must be a decimal, floating-point or currency column (found {type}).");
            }
        }
    }
}
