using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;

namespace Checkbook.Plugins.StateSwaps.Helpers
{
    /// <summary>
    /// Creates AFP and Allotment Distributions for a BE-approved State Swap.
    ///
    /// Model (per stakeholder): a swap is both states performing a Turn-In to
    /// A18, then A18 distributing the agreed amounts back out. Each flow
    /// direction therefore produces TWO debit/credit pairs per funding type:
    ///   1. "Turn-In" pair:      Debit @ giving-state FC → Credit @ holding FC (A18)
    ///   2. "Distribution" pair: Debit @ holding FC (A18) → Credit @ receiving-state FC
    /// Opposing directions are NOT netted — each routes through A18 on its own.
    /// The Turn-In pair posts under the sending side's Fund / PG and the
    /// Distribution pair under the receiving side's, so the giving FC nets −amount
    /// and the receiving FC +amount in the buckets whose funded TDP the swap
    /// changes, and the GenerateDistributions reconcile sees balanced buckets
    /// afterward. When both sides share a Fund / PG, A18 nets to zero; when they
    /// differ (FY27+), A18 holds +amount in the sending bucket and −amount in the
    /// receiving one, mirroring the LOA TDP the ledger pair moves.
    ///
    /// Items are grouped by (giving state FC, receiving state FC, sending Fund / PG,
    /// receiving Fund / PG) and summed. State-level FCs are resolved by walking each Prio's FundCenter up
    /// the parent chain to the FC whose parent is the holding FC (same rule as
    /// the reconcile's bucket destinations). Per funding type, amount =
    /// Σ TDP × FundingDetails percentage, resolved per side from that side's
    /// Fund / PG; a side with no active FundingEvent for a type is skipped
    /// (traced), matching TurnInDistributionCreator.
    ///
    /// Every row is linked to the swap via book_stateswap — the swap-related
    /// Distribution views key off this lookup — and the reconcile treats
    /// swap-linked rows as immutable.
    /// </summary>
    public static class SwapDistributionCreator
    {

        public static void CreateDistributions(
            IOrganizationService service,
            ITracingService tracing,
            Guid swapId,
            IList<ResolvedSwapItem> items)
        {
            tracing.Trace("SwapDistributionCreator: creating AFP/Allotment distributions...");

            var holdingFcRef = DistributionWriter.GetHoldingFundCenter(service);
            var holdingFundCenterId = holdingFcRef.Id;
            var fcCache = new Dictionary<Guid, FundCenterMeta>();
            var swapRef = new EntityReference(EntityNames.StateSwap, swapId);
            var asOf = DateTime.UtcNow.Date;

            // Group directed flows by (giving FC, receiving FC, sending Fund/PG, receiving Fund/PG).
            var flows = new Dictionary<string, SwapFlow>();
            foreach (var item in items)
            {
                if (item.Fund == null || item.PG == null || item.CreditFund == null || item.CreditPG == null)
                {
                    throw new InvalidPluginExecutionException(
                        $"Swap Item {item.SwapItemId} is missing a Fund or PG — " +
                        "cannot create distributions.");
                }
                if (item.DebitFundCenter == null || item.CreditFundCenter == null)
                {
                    throw new InvalidPluginExecutionException(
                        $"Swap Item {item.SwapItemId} has a Prioritization without a Fund Center — " +
                        "cannot create distributions.");
                }
                if (item.Amount <= 0m) continue;

                var givingFc = FundCenterWalkHelper.ResolveStateFundCenter(
                    service, fcCache, tracing, item.DebitFundCenter.Id, holdingFundCenterId);
                var receivingFc = FundCenterWalkHelper.ResolveStateFundCenter(
                    service, fcCache, tracing, item.CreditFundCenter.Id, holdingFundCenterId);

                if (givingFc == receivingFc
                    && item.Fund.Id == item.CreditFund.Id && item.PG.Id == item.CreditPG.Id)
                {
                    tracing.Trace(
                        $"  Item {item.SwapItemId}: both sides resolve to state FC {givingFc} — " +
                        "net-zero at the Distribution level, skipping.");
                    continue;
                }

                var key = $"{givingFc}|{receivingFc}|{item.Fund.Id}|{item.PG.Id}|{item.CreditFund.Id}|{item.CreditPG.Id}";
                if (flows.TryGetValue(key, out var flow))
                {
                    flow.Amount += item.Amount;
                }
                else
                {
                    flows[key] = new SwapFlow
                    {
                        GivingFc    = new EntityReference(EntityNames.FundCenter, givingFc),
                        ReceivingFc = new EntityReference(EntityNames.FundCenter, receivingFc),
                        Fund        = item.Fund,
                        PG          = item.PG,
                        CreditFund  = item.CreditFund,
                        CreditPG    = item.CreditPG,
                        Amount      = item.Amount,
                    };
                }
            }

            tracing.Trace($"SwapDistributionCreator: {flows.Count} directed flow(s) after grouping.");

            var pctCache = new Dictionary<string, FundingPercentageHelper.FundingResolution>();
            var created = 0;
            foreach (var flow in flows.Values.OrderBy(f => f.GivingFc.Id).ThenBy(f => f.Fund.Id))
            {
                created += EmitFlow(service, tracing, swapRef, flow, holdingFcRef,
                                    FundingTypeValues.AFP, "AFP", asOf, pctCache);
                created += EmitFlow(service, tracing, swapRef, flow, holdingFcRef,
                                    FundingTypeValues.Allotment, "Allotment", asOf, pctCache);
            }

            tracing.Trace($"SwapDistributionCreator: {created} distribution row(s) created.");
        }

        private sealed class SwapFlow
        {
            public EntityReference GivingFc;
            public EntityReference ReceivingFc;
            public EntityReference Fund;
            public EntityReference PG;
            public EntityReference CreditFund;
            public EntityReference CreditPG;
            public decimal Amount;
        }

        private static int EmitFlow(
            IOrganizationService service,
            ITracingService tracing,
            EntityReference swapRef,
            SwapFlow flow,
            EntityReference holdingFcRef,
            int fundingType,
            string typeName,
            DateTime asOf,
            IDictionary<string, FundingPercentageHelper.FundingResolution> pctCache)
        {
            // Pair 1 — the giving state's "turn-in" to A18, under the sending Fund / PG.
            var created = EmitPair(service, tracing, swapRef, flow.Fund, flow.PG, flow.Amount,
                flow.GivingFc, holdingFcRef, "Turn-In", fundingType, typeName, asOf, pctCache);

            // Pair 2 — A18's distribution out to the receiving state, under the receiving Fund / PG.
            created += EmitPair(service, tracing, swapRef, flow.CreditFund, flow.CreditPG, flow.Amount,
                holdingFcRef, flow.ReceivingFc, "Distribution", fundingType, typeName, asOf, pctCache);
            return created;
        }

        private static int EmitPair(
            IOrganizationService service,
            ITracingService tracing,
            EntityReference swapRef,
            EntityReference fund,
            EntityReference pg,
            decimal tdp,
            EntityReference fromFc,
            EntityReference toFc,
            string leg,
            int fundingType,
            string typeName,
            DateTime asOf,
            IDictionary<string, FundingPercentageHelper.FundingResolution> pctCache)
        {
            var resolution = FundingPercentageHelper.Resolve(
                service, tracing, fund.Id, pg.Id, fundingType, asOf, pctCache);
            if (resolution == null)
            {
                tracing.Trace(
                    $"  No active {typeName} FundingEvent for (Fund={fund.Id}, PG={pg.Id}) " +
                    $"at {asOf:yyyy-MM-dd} — skipping the {leg} {typeName} pair.");
                return 0;
            }

            var amount = DistributionWriter.Size(tdp, resolution.Percentage);
            if (amount <= 0m)
            {
                tracing.Trace($"  {leg} {typeName} amount rounds to ≤ 0 (TDP={tdp:C}, pct={resolution.Percentage}) — skipping.");
                return 0;
            }

            DistributionWriter.CreatePair(service, DistributionsAttributes.StateSwap, swapRef,
                fund, pg, resolution.FundingEvent, amount, fromFc, toFc,
                $"State Swap {leg} {typeName} Debit", $"State Swap {leg} {typeName} Credit");

            tracing.Trace(
                $"  → {leg} {typeName} {fromFc.Id} → {toFc.Id}: {amount:C} (TDP={tdp:C}, " +
                $"pct={resolution.Percentage}, Fund={fund.Id}, PG={pg.Id}, FE={resolution.FundingEvent.Id}).");
            return 2;
        }
    }
}
