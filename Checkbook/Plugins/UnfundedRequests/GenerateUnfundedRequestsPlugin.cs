using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Linq;
using System.ServiceModel;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.UnfundedRequests
{
    /// <summary>
    /// Custom API handler for <c>book_GenerateUnfundedRequests</c> — the one-time FY27+ UFR backfill
    /// for rows that were already unfunded before <see cref="UnfundedRequestGenerator"/> was
    /// registered (it only reacts to changes).
    ///
    /// Modes (run in this order):
    /// <list type="number">
    ///   <item><c>CreateState</c> — active FY27+ Prioritizations (any approval status) on an active Requirement,
    ///   unfunded amount above 0, no State UFR (any status) → create the State UFR, and the parent OPR
    ///   UFR for the Requirement + FY when there is none.</item>
    ///   <item><c>CreateOpr</c> — directly funded Requirements (no active Prioritization in the FY) whose
    ///   active RFs in that FY add up to an unfunded amount above 0, no OPR UFR (any status) → create the
    ///   OPR UFR and write its amount. Rows are RFs; an RF stands for its (Requirement, FY) pair.</item>
    /// </list>
    ///
    /// Two call shapes:
    /// <list type="bullet">
    ///   <item><b>Dry run</b> (<c>DryRun</c> true or missing): pages through the mode's rows, returns
    ///   counters, sample ids and <c>actionIds</c> — every row the write would act on. Loop on
    ///   <c>NextToken</c>.</item>
    ///   <item><b>Write</b> (<c>DryRun</c> false): <c>RecordId</c> is required — one row per call. The row
    ///   is checked again with the same rules, then acted on. One row per call because a Custom API runs
    ///   in one database transaction: a failed write rolls back the whole call and cannot be caught and
    ///   skipped, so batching would let one bad row undo or block the rest.</item>
    /// </list>
    ///
    /// Create-only for UFRs, unlike the live generator: an inactive UFR is never reactivated.
    /// Prioritizations whose parent OPR UFR is inactive are skipped and reported. Same rules
    /// (<see cref="UfrRules"/>) and the same new-row shape (<see cref="UfrFactory"/>) as the live
    /// generator; the old flows' exclusions (unapproved Requirement, MDEP RISK, State ≤ $10) are not
    /// applied, only counted.
    ///
    /// Inputs: <c>Mode</c> (string, required), <c>DryRun</c> (bool, default true), <c>RecordId</c>
    /// (string GUID — required when DryRun is false), <c>FiscalYear</c> (int, optional — the
    /// fiscal-year value, e.g. 2027), <c>PageSize</c> (int, optional, 50–1000, default 500),
    /// <c>NextToken</c> (string, optional). Outputs: <c>Summary</c> (string — JSON), <c>NextToken</c>
    /// (string — empty when done).
    ///
    /// Reads run as SYSTEM (rows belong to every state's business unit); writes go through
    /// <see cref="ElevatedService.ForGeneratedRecords"/> like the live generator. Only a System
    /// Administrator or Checkbook Administrator may call it.
    /// </summary>
    public class GenerateUnfundedRequestsPlugin : PluginBase
    {
        private const string MessageName = "book_GenerateUnfundedRequests";

        public const string ModeCreateState = "CreateState";
        public const string ModeCreateOpr = "CreateOpr";

        private static readonly string[] Modes = { ModeCreateState, ModeCreateOpr };

        // Sandbox kill is 120s; stop starting new pages after 90s (one page is a handful of queries).
        private static readonly TimeSpan TimeBudget = TimeSpan.FromSeconds(90);

        private const int DefaultPageSize = 500;
        private const int MinPageSize = 50;
        private const int MaxPageSize = 1000; // also the size of the IN lists built per page

        // The old flows' exclusions — reported, not applied.
        private const decimal OldFlowStateMinimum = 10m;
        private const string RiskMdepName = "RISK";

        private const string MdepAlias = "mdep";
        private const string MdepId = "book_mdepid";
        private const string MdepName = "book_name";

        // Counter names (keys in Summary.counts).
        private const string Scanned = "Scanned";
        private const string Candidates = "Candidates";
        private const string SkippedLegacyFy = "SkippedLegacyFy";
        private const string SkippedNoRequirement = "SkippedNoRequirement";
        private const string SkippedRequirementInactive = "SkippedRequirementInactive";
        private const string SkippedPrioritized = "SkippedPrioritized";             // CreateOpr: CreateState handles it
        private const string SkippedSamePair = "SkippedSamePair";                   // CreateOpr: pair already seen in this call
        private const string NoUnfundedAmount = "NoUnfundedAmount";
        private const string AlreadyHasUfr = "AlreadyHasUfr";
        private const string SkippedInactiveUfr = "SkippedInactiveUfr";             // inactive, no decision — the live generator would reactivate it
        private const string SkippedClosedByDecision = "SkippedClosedByDecision";   // inactive, State removed / NPM denied — stays closed
        private const string SkippedParentClosedByDecision = "SkippedParentClosedByDecision";
        private const string SkippedParentInactive = "SkippedParentInactive";
        private const string ParentOprMissing = "ParentOprMissing";
        private const string CreatedParentOpr = "CreatedParentOpr";
        private const string WithUnapprovedRequirement = "WithUnapprovedRequirement";
        private const string WithRiskMdep = "WithRiskMdep";
        private const string WithAmountUpTo10 = "WithAmountUpTo10";
        private const string NotFound = "NotFound";

        private enum UfrPresence { None = 0, InactiveOnly = 1, Active = 2 }

        private sealed class UfrHit
        {
            public UfrPresence Presence;
            public Guid ActiveId;
            /// <summary>An inactive UFR here was closed by a decision (State removed / NPM denied).</summary>
            public bool ClosedByDecision;
        }

        /// <summary>Per-call state.</summary>
        private sealed class Run
        {
            public IOrganizationService Reader;
            public IOrganizationService Writer;
            public ITracingService Tracing;
            public UfrBackfillReport Report;
            public bool DryRun;
            public readonly HashSet<string> SeenPairs = new HashSet<string>(); // CreateOpr
            public readonly List<Guid> ActionIds = new List<Guid>();          // dry run: rows the write would act on

            public string CreateCounter => DryRun ? "WouldCreate" : "Created";
        }

        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.MessageName != MessageName)
            {
                tracing.Trace($"Skipping — message {context.MessageName} is not {MessageName}.");
                return;
            }

            var reader = ElevatedService.OrElse(service);

            if (!UserRoleHelper.HasAnyRole(reader, tracing, context.InitiatingUserId,
                    RoleNames.SystemAdministrator, RoleNames.CheckbookAdministrator))
                throw new InvalidPluginExecutionException(
                    "Only a System Administrator or Checkbook Administrator can run the UFR backfill.");

            var mode = ReadMode(context);
            var dryRun = ReadDryRun(context);

            var fiscalYear = ReadInt(context, "FiscalYear");
            if (fiscalYear.HasValue && fiscalYear.Value <= 0) fiscalYear = null;

            var run = new Run
            {
                Reader = reader,
                Writer = ElevatedService.ForGeneratedRecords(service),
                Tracing = tracing,
                Report = new UfrBackfillReport(),
                DryRun = dryRun,
            };

            if (dryRun)
                RunDryRunPages(context, run, mode, fiscalYear);
            else
                RunSingleRecordWrite(context, run, mode, fiscalYear);
        }

        // ── Dry run: paged ───────────────────────────────────────────────────

        private static void RunDryRunPages(IPluginExecutionContext context, Run run, string mode, int? fiscalYear)
        {
            var pageSize = ReadInt(context, "PageSize") ?? DefaultPageSize;
            pageSize = Math.Max(MinPageSize, Math.Min(MaxPageSize, pageSize));

            var cursor = UfrBackfillCursor.Parse(ReadString(context, "NextToken"), mode, fiscalYear);

            run.Tracing.Trace($"UFR backfill dry run: Mode={mode}, " +
                              $"FiscalYear={(fiscalYear.HasValue ? fiscalYear.Value.ToString() : "all")}, " +
                              $"PageSize={pageSize}, resume page {cursor.PageNumber}.");

            var stopwatch = Stopwatch.StartNew();
            while (cursor != null)
            {
                var query = BuildMainQuery(mode, fiscalYear, null);
                query.PageInfo = new PagingInfo
                {
                    Count = pageSize,
                    PageNumber = cursor.PageNumber,
                    PagingCookie = cursor.PagingCookie,
                };
                var page = run.Reader.RetrieveMultiple(query);

                ProcessPage(run, mode, page.Entities);

                run.Report.Pages++;
                cursor = page.MoreRecords ? cursor.Next(page.PagingCookie) : null;

                if (cursor != null && stopwatch.Elapsed > TimeBudget)
                {
                    run.Tracing.Trace($"Time budget reached after {run.Report.Pages} page(s); returning NextToken.");
                    break;
                }
            }

            WriteOutputs(context, run, mode, fiscalYear, cursor);
        }

        // ── Write: one record per call ───────────────────────────────────────

        private static void RunSingleRecordWrite(IPluginExecutionContext context, Run run, string mode, int? fiscalYear)
        {
            // Accept the parameter as String or as Guid, whichever type it was created with.
            var recordId = Guid.Empty;
            if (context.InputParameters.TryGetValue("RecordId", out var raw))
            {
                if (raw is Guid g) recordId = g;
                else if (raw is string s) Guid.TryParse(s, out recordId);
            }
            if (recordId == Guid.Empty)
                throw new InvalidPluginExecutionException(
                    "DryRun = false needs RecordId (one record per call). Run a dry run first to list the record ids.");

            run.Tracing.Trace($"UFR backfill write: Mode={mode}, RecordId={recordId}.");

            var rows = run.Reader.RetrieveMultiple(BuildMainQuery(mode, fiscalYear, recordId)).Entities;
            run.Report.Pages = 1;
            if (rows.Count == 0)
            {
                // Inactive, deleted, or outside the FY filter.
                run.Report.Count(NotFound, recordId);
            }
            else
            {
                try
                {
                    ProcessPage(run, mode, rows);
                }
                catch (FaultException<OrganizationServiceFault> ex)
                {
                    // The transaction is already rolled back; surface the reason with the record id.
                    throw new InvalidPluginExecutionException(
                        $"{mode} {recordId}: {ex.Detail?.Message ?? ex.Message}", ex);
                }
            }

            WriteOutputs(context, run, mode, fiscalYear, null);
        }

        private static void WriteOutputs(
            IPluginExecutionContext context, Run run, string mode, int? fiscalYear, UfrBackfillCursor cursor)
        {
            var summary = run.Report.ToJson(mode, run.DryRun, fiscalYear, SampleEntity(mode), run.ActionIds);
            run.Tracing.Trace($"UFR backfill summary: {(summary.Length > 4000 ? summary.Substring(0, 4000) + "…" : summary)}");

            context.OutputParameters["Summary"] = summary;
            context.OutputParameters["NextToken"] = cursor != null ? cursor.Serialize() : string.Empty;
        }

        private static void ProcessPage(Run run, string mode, IList<Entity> rows)
        {
            switch (mode)
            {
                case ModeCreateState: ProcessStatePage(run, rows); break;
                case ModeCreateOpr: ProcessOprPage(run, rows); break;
            }
        }

        // ── Main query ───────────────────────────────────────────────────────

        /// <summary>The mode's row set; <paramref name="recordId"/> narrows it to one row (write calls).</summary>
        private static QueryExpression BuildMainQuery(string mode, int? fiscalYear, Guid? recordId)
        {
            QueryExpression query;
            switch (mode)
            {
                case ModeCreateState:
                {
                    var columns = new ColumnSet(UfrFactory.PrioritizationColumns);
                    columns.AddColumns(UfrRules.PrioritizationAmountColumns);
                    query = new QueryExpression(EntityNames.Prioritization) { ColumnSet = columns };
                    query.Criteria.AddCondition(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
                    if (fiscalYear.HasValue)
                        query.Criteria.AddCondition(PrioritizationAttributes.FiscalYear, ConditionOperator.Equal, fiscalYear.Value);
                    AddMdepLink(query, PrioritizationAttributes.MDEP);
                    break;
                }

                case ModeCreateOpr:
                {
                    query = new QueryExpression(EntityNames.RequirementFunding)
                    {
                        ColumnSet = new ColumnSet(
                            RequirementFundingAttributes.Requirement,
                            RequirementFundingAttributes.FiscalYear,
                            CommonAttributes.StateCode),
                    };
                    query.Criteria.AddCondition(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
                    if (fiscalYear.HasValue)
                        query.Criteria.AddCondition(RequirementFundingAttributes.FiscalYear, ConditionOperator.Equal, fiscalYear.Value);
                    AddMdepLink(query, RequirementFundingAttributes.MDEP);
                    break;
                }

                default:
                    throw new InvalidPluginExecutionException($"Unknown mode {mode}.");
            }

            if (recordId.HasValue)
                query.Criteria.AddCondition(query.EntityName + "id", ConditionOperator.Equal, recordId.Value);

            query.AddOrder(query.EntityName + "id", OrderType.Ascending); // stable order for paging
            return query;
        }

        /// <summary>Outer link for the old-flow "MDEP RISK" count.</summary>
        private static void AddMdepLink(QueryExpression query, string mdepLookup)
        {
            var mdep = query.AddLink(EntityNames.MDEP, mdepLookup, MdepId, JoinOperator.LeftOuter);
            mdep.EntityAlias = MdepAlias;
            mdep.Columns = new ColumnSet(MdepName);
        }

        // ── CreateState ──────────────────────────────────────────────────────

        private static void ProcessStatePage(Run run, IList<Entity> prios)
        {
            var report = run.Report;
            var reqIds = DistinctIds(prios, PrioritizationAttributes.Requirement);

            var requirements = LoadRequirements(run.Reader, reqIds);
            var opr = LoadOprHits(run.Reader, reqIds);
            var state = LoadUfrHits(run.Reader, UfrTypeValues.State, UnfundedRequestsAttributes.StateRequirement,
                prios.Select(p => p.Id).ToList());

            foreach (var prio in prios)
            {
                report.Count(Scanned);

                if (UfrRules.IsLegacyPrioritization(prio)) { report.Count(SkippedLegacyFy); continue; }

                var reqRef = prio.GetAttributeValue<EntityReference>(PrioritizationAttributes.Requirement);
                if (reqRef == null) { report.Count(SkippedNoRequirement, prio.Id); continue; }
                if (!requirements.TryGetValue(reqRef.Id, out var requirement) || !UfrRules.IsActive(requirement))
                {
                    report.Count(SkippedRequirementInactive, prio.Id);
                    continue;
                }

                var unfunded = UfrRules.PrioritizationUnfunded(prio);
                if (unfunded <= 0m) { report.Count(NoUnfundedAmount); continue; }

                report.Count(Candidates);

                var presence = Presence(state, prio.Id);
                if (presence == UfrPresence.Active) { report.Count(AlreadyHasUfr); continue; }
                if (presence == UfrPresence.InactiveOnly)
                {
                    report.Count(state[prio.Id].ClosedByDecision ? SkippedClosedByDecision : SkippedInactiveUfr, prio.Id);
                    continue;
                }

                var fy = UfrRules.FiscalYearOf(prio, PrioritizationAttributes.FiscalYear).Value; // not legacy ⇒ set
                var pair = PairKey(reqRef.Id, fy);
                var parent = Presence(opr, pair);
                if (parent == UfrPresence.InactiveOnly)
                {
                    report.Count(opr[pair].ClosedByDecision ? SkippedParentClosedByDecision : SkippedParentInactive, prio.Id);
                    continue;
                }
                if (parent == UfrPresence.None) report.Count(ParentOprMissing, prio.Id);

                if (run.DryRun)
                {
                    run.ActionIds.Add(prio.Id);
                }
                else
                {
                    Guid oprId;
                    if (parent == UfrPresence.Active)
                    {
                        oprId = opr[pair].ActiveId;
                    }
                    else
                    {
                        oprId = run.Writer.Create(UfrFactory.NewOprUfr(requirement, fy));
                        opr[pair] = new UfrHit { Presence = UfrPresence.Active, ActiveId = oprId };
                        report.Count(CreatedParentOpr, reqRef.Id);
                        run.Tracing.Trace($"Created parent OPR UFR {oprId} for Requirement {reqRef.Id} FY{fy}.");
                    }

                    // UnfundedRequestRollup (Create step) refreshes the parent's amounts.
                    var id = run.Writer.Create(UfrFactory.NewStateUfr(prio, oprId));
                    run.Tracing.Trace($"Created State UFR {id} for Prioritization {prio.Id} (parent {oprId}).");
                }
                report.Count(run.CreateCounter, prio.Id);
                CountOldFlowExclusions(report, requirement, prio, unfunded);
            }
        }

        // ── CreateOpr (directly funded Requirements) ─────────────────────────

        private static void ProcessOprPage(Run run, IList<Entity> rfs)
        {
            var report = run.Report;
            var reqIds = DistinctIds(rfs, RequirementFundingAttributes.Requirement);

            var requirements = LoadRequirements(run.Reader, reqIds);
            var prioritized = LoadPrioritizedPairs(run.Reader, reqIds);
            var directTotals = LoadDirectTotals(run.Reader, reqIds);
            var opr = LoadOprHits(run.Reader, reqIds);

            foreach (var rf in rfs)
            {
                report.Count(Scanned);

                if (UfrRules.IsLegacy(rf)) { report.Count(SkippedLegacyFy); continue; }

                var reqRef = rf.GetAttributeValue<EntityReference>(RequirementFundingAttributes.Requirement);
                if (reqRef == null) { report.Count(SkippedNoRequirement, rf.Id); continue; }
                if (!requirements.TryGetValue(reqRef.Id, out var requirement) || !UfrRules.IsActive(requirement))
                {
                    report.Count(SkippedRequirementInactive, rf.Id);
                    continue;
                }

                var fy = UfrRules.FiscalYearOf(rf, RequirementFundingAttributes.FiscalYear).Value; // not legacy ⇒ set
                var pair = PairKey(reqRef.Id, fy);
                if (!run.SeenPairs.Add(pair)) { report.Count(SkippedSamePair); continue; }
                if (prioritized.Contains(pair)) { report.Count(SkippedPrioritized); continue; }

                var unfunded = directTotals.TryGetValue(pair, out var total) ? total : 0m;
                if (unfunded <= 0m) { report.Count(NoUnfundedAmount); continue; }

                report.Count(Candidates);

                switch (Presence(opr, pair))
                {
                    case UfrPresence.Active:
                        report.Count(AlreadyHasUfr);
                        break;
                    case UfrPresence.InactiveOnly:
                        report.Count(opr[pair].ClosedByDecision ? SkippedClosedByDecision : SkippedInactiveUfr, rf.Id);
                        break;
                    default:
                        if (run.DryRun)
                        {
                            run.ActionIds.Add(rf.Id);
                        }
                        else
                        {
                            var id = run.Writer.Create(UfrFactory.NewOprUfr(requirement, fy));
                            UfrRollupHelper.Recalculate(run.Writer, new[] { id }, run.Tracing);
                            run.Tracing.Trace($"Created OPR UFR {id} for directly funded Requirement {reqRef.Id} FY{fy}.");
                        }
                        report.Count(run.CreateCounter, rf.Id);
                        CountOldFlowExclusions(report, requirement, rf, null);
                        break;
                }
            }
        }

        // ── Batch lookups (one query per page) ───────────────────────────────

        private static string PairKey(Guid requirementId, int fiscalYear) => requirementId.ToString("N") + "|" + fiscalYear;

        private static Dictionary<Guid, Entity> LoadRequirements(IOrganizationService reader, List<Guid> ids)
        {
            var result = new Dictionary<Guid, Entity>();
            if (ids.Count == 0) return result;

            var query = new QueryExpression(EntityNames.Requirements) { ColumnSet = new ColumnSet(UfrFactory.RequirementColumns) };
            query.Criteria.AddCondition(RequirementsAttributes.Id, ConditionOperator.In, ids.Cast<object>().ToArray());
            foreach (var req in RetrieveAll(reader, query)) result[req.Id] = req;
            return result;
        }

        /// <summary>FY27+ OPR UFRs (any status) of the given Requirements, keyed by (Requirement, FY).</summary>
        private static Dictionary<string, UfrHit> LoadOprHits(IOrganizationService reader, List<Guid> requirementIds)
        {
            var result = new Dictionary<string, UfrHit>();
            if (requirementIds.Count == 0) return result;

            var columns = new ColumnSet(UfrRules.DecisionColumns);
            columns.AddColumns(UnfundedRequestsAttributes.Requirement, UnfundedRequestsAttributes.FiscalYear, CommonAttributes.StateCode);
            var query = new QueryExpression(EntityNames.UnfundedRequests) { ColumnSet = columns };
            query.Criteria.AddCondition(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, UfrTypeValues.OPR);
            query.Criteria.AddCondition(UnfundedRequestsAttributes.FiscalYear, ConditionOperator.NotNull);
            query.Criteria.AddCondition(UnfundedRequestsAttributes.Requirement, ConditionOperator.In, requirementIds.Cast<object>().ToArray());

            foreach (var ufr in RetrieveAll(reader, query))
            {
                var req = ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.Requirement);
                var fy = UfrRules.FiscalYearOf(ufr, UnfundedRequestsAttributes.FiscalYear);
                if (req == null || !fy.HasValue) continue;
                Record(result, PairKey(req.Id, fy.Value), ufr);
            }
            return result;
        }

        /// <summary>Per anchor id: the best UFR state found (any active → Active, with its id).</summary>
        private static Dictionary<Guid, UfrHit> LoadUfrHits(
            IOrganizationService reader, int ufrType, string anchorLookup, List<Guid> anchorIds)
        {
            var byKey = new Dictionary<string, UfrHit>();
            var result = new Dictionary<Guid, UfrHit>();
            if (anchorIds.Count == 0) return result;

            var columns = new ColumnSet(UfrRules.DecisionColumns);
            columns.AddColumns(anchorLookup, CommonAttributes.StateCode);
            var query = new QueryExpression(EntityNames.UnfundedRequests) { ColumnSet = columns };
            query.Criteria.AddCondition(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, ufrType);
            query.Criteria.AddCondition(anchorLookup, ConditionOperator.In, anchorIds.Cast<object>().ToArray());

            foreach (var ufr in RetrieveAll(reader, query))
            {
                var anchor = ufr.GetAttributeValue<EntityReference>(anchorLookup);
                if (anchor == null) continue;
                Record(byKey, anchor.Id.ToString("N"), ufr);
                result[anchor.Id] = byKey[anchor.Id.ToString("N")];
            }
            return result;
        }

        /// <summary>Folds one UFR into the per-key hit: any active row wins; an inactive one notes a decision.</summary>
        private static void Record(Dictionary<string, UfrHit> map, string key, Entity ufr)
        {
            if (!map.TryGetValue(key, out var hit))
                map[key] = hit = new UfrHit { Presence = UfrPresence.InactiveOnly };
            if (UfrRules.IsActive(ufr))
            {
                if (hit.Presence != UfrPresence.Active)
                {
                    hit.Presence = UfrPresence.Active;
                    hit.ActiveId = ufr.Id;
                }
            }
            else if (UfrRules.IsClosedByDecision(ufr))
            {
                hit.ClosedByDecision = true;
            }
        }

        /// <summary>(Requirement, FY) pairs that have an active Prioritization — i.e. not directly funded.</summary>
        private static HashSet<string> LoadPrioritizedPairs(IOrganizationService reader, List<Guid> requirementIds)
        {
            var result = new HashSet<string>();
            if (requirementIds.Count == 0) return result;

            var query = new QueryExpression(EntityNames.Prioritization)
            {
                ColumnSet = new ColumnSet(PrioritizationAttributes.Requirement, PrioritizationAttributes.FiscalYear),
            };
            query.Criteria.AddCondition(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
            query.Criteria.AddCondition(PrioritizationAttributes.Requirement, ConditionOperator.In, requirementIds.Cast<object>().ToArray());

            foreach (var prio in RetrieveAll(reader, query))
            {
                var req = prio.GetAttributeValue<EntityReference>(PrioritizationAttributes.Requirement);
                var fy = UfrRules.FiscalYearOf(prio, PrioritizationAttributes.FiscalYear);
                if (req != null && fy.HasValue) result.Add(PairKey(req.Id, fy.Value));
            }
            return result;
        }

        /// <summary>Σ RF unfunded per (Requirement, FY) over every active RF of the given Requirements.</summary>
        private static Dictionary<string, decimal> LoadDirectTotals(IOrganizationService reader, List<Guid> requirementIds)
        {
            var result = new Dictionary<string, decimal>();
            if (requirementIds.Count == 0) return result;

            var query = new QueryExpression(EntityNames.RequirementFunding)
            {
                ColumnSet = new ColumnSet(
                    RequirementFundingAttributes.Requirement,
                    RequirementFundingAttributes.FiscalYear,
                    RequirementFundingAttributes.ValidatedAmount,
                    RequirementFundingAttributes.FundedAmount),
            };
            query.Criteria.AddCondition(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
            query.Criteria.AddCondition(RequirementFundingAttributes.Requirement, ConditionOperator.In, requirementIds.Cast<object>().ToArray());

            foreach (var rf in RetrieveAll(reader, query))
            {
                var req = rf.GetAttributeValue<EntityReference>(RequirementFundingAttributes.Requirement);
                var fy = UfrRules.FiscalYearOf(rf, RequirementFundingAttributes.FiscalYear);
                if (req == null || !fy.HasValue) continue;
                var key = PairKey(req.Id, fy.Value);
                result.TryGetValue(key, out var sum);
                result[key] = sum + UfrRules.RequirementFundingUnfunded(rf);
            }
            return result;
        }

        private static List<Entity> RetrieveAll(IOrganizationService reader, QueryExpression query)
        {
            if (query.Orders.Count == 0) query.AddOrder(query.EntityName + "id", OrderType.Ascending);
            query.PageInfo = new PagingInfo { Count = 5000, PageNumber = 1 };

            var all = new List<Entity>();
            while (true)
            {
                var page = reader.RetrieveMultiple(query);
                all.AddRange(page.Entities);
                if (!page.MoreRecords) return all;
                query.PageInfo.PageNumber++;
                query.PageInfo.PagingCookie = page.PagingCookie;
            }
        }

        // ── Small helpers ────────────────────────────────────────────────────

        /// <summary>The old flows' exclusions, counted (not applied) among the rows that get a UFR.</summary>
        private static void CountOldFlowExclusions(UfrBackfillReport report, Entity requirement, Entity row, decimal? stateUnfunded)
        {
            if (requirement.GetAttributeValue<bool?>(RequirementsAttributes.RequirementApproved) != true)
                report.Count(WithUnapprovedRequirement);

            var mdep = AliasedValueHelper.GetString(row, MdepAlias + "." + MdepName);
            if (mdep != null && string.Equals(mdep.Trim(), RiskMdepName, StringComparison.OrdinalIgnoreCase))
                report.Count(WithRiskMdep);

            if (stateUnfunded.HasValue && stateUnfunded.Value <= OldFlowStateMinimum)
                report.Count(WithAmountUpTo10);
        }

        private static UfrPresence Presence(Dictionary<Guid, UfrHit> map, Guid id)
            => map.TryGetValue(id, out var hit) ? hit.Presence : UfrPresence.None;

        private static UfrPresence Presence(Dictionary<string, UfrHit> map, string key)
            => map.TryGetValue(key, out var hit) ? hit.Presence : UfrPresence.None;

        private static List<Guid> DistinctIds(IEnumerable<Entity> rows, string lookup)
        {
            return rows
                .Select(r => r.GetAttributeValue<EntityReference>(lookup))
                .Where(r => r != null)
                .Select(r => r.Id)
                .Distinct()
                .ToList();
        }

        private static string SampleEntity(string mode)
        {
            switch (mode)
            {
                case ModeCreateState: return EntityNames.Prioritization;
                case ModeCreateOpr: return EntityNames.RequirementFunding;
                default: return EntityNames.UnfundedRequests;
            }
        }

        private static string ReadMode(IPluginExecutionContext context)
        {
            var raw = (ReadString(context, "Mode") ?? string.Empty).Trim();
            foreach (var mode in Modes)
                if (string.Equals(raw, mode, StringComparison.OrdinalIgnoreCase)) return mode;

            throw new InvalidPluginExecutionException(
                $"Mode must be {string.Join(", ", Modes)} (got '{raw}').");
        }

        /// <summary>Missing DryRun counts as true — a call without it never writes.</summary>
        private static bool ReadDryRun(IPluginExecutionContext context)
            => !(context.InputParameters.TryGetValue("DryRun", out var raw) && raw is bool b) || b;

        private static string ReadString(IPluginExecutionContext context, string name)
            => context.InputParameters.TryGetValue(name, out var raw) ? raw as string : null;

        private static int? ReadInt(IPluginExecutionContext context, string name)
            => context.InputParameters.TryGetValue(name, out var raw) && raw is int i ? i : (int?)null;
    }
}
