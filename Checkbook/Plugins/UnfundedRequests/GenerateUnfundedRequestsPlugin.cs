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
    /// Custom API handler for <c>book_GenerateUnfundedRequests</c> — the one-time FY27+ UFR
    /// backfill for funding rows that were already unfunded before
    /// <see cref="UnfundedRequestGenerator"/> was registered (it only reacts to changes).
    ///
    /// Modes (run in this order):
    /// <list type="number">
    ///   <item><c>AdoptLegacy</c> — FY27+ State UFRs made by the old flows: anchored on the
    ///   Prioritization (<c>book_staterequirement</c>), PF lookup empty. Each one is matched to
    ///   the active PF with the same Prioritization + Requirement Funding. Exactly one match →
    ///   adopt (set <c>book_prioritizationfunding</c>). None / several / PF already has a State
    ///   UFR → listed for review. Without this, the State pass would duplicate them.</item>
    ///   <item><c>CreateOpr</c> — active FY27+ Requirement Fundings with an unfunded amount and
    ///   no OPR UFR (any state) → create the OPR UFR.</item>
    ///   <item><c>CreateState</c> — active PFs on an active FY27+ RF, with an unfunded amount, no
    ///   State UFR on the PF (any state) and no old-flow State UFR on its Prioritization + RF →
    ///   create the State UFR (and its parent OPR UFR when the RF has none).</item>
    /// </list>
    ///
    /// Two call shapes:
    /// <list type="bullet">
    ///   <item><b>Dry run</b> (<c>DryRun</c> true or missing): pages through the mode's rows,
    ///   returns counters, sample ids and <c>actionIds</c> — every row the write would act on.
    ///   Loop on <c>NextToken</c>.</item>
    ///   <item><b>Write</b> (<c>DryRun</c> false): <c>RecordId</c> is required — one row per call.
    ///   The row is checked again with the same rules, then created / adopted. One row per call
    ///   because a Custom API runs in one database transaction: a failed write rolls back the
    ///   whole call and cannot be caught and skipped, so batching would let one bad row undo or
    ///   block the rest. A failed row returns an error and changes nothing.</item>
    /// </list>
    ///
    /// Create-only, unlike the live generator: an inactive UFR is never reactivated (the State
    /// "remove" and NPM "deny" workflows deactivate UFRs on purpose). PFs whose parent OPR UFR is
    /// inactive are skipped and reported. Same unfunded / legacy-FY rules (<see cref="UfrRules"/>)
    /// and the same new-row shape (<see cref="UfrFactory"/>) as the live generator; the old
    /// flows' exclusions (unapproved Requirement, MDEP RISK, no LOA, State ≤ $10) are not
    /// applied, only counted.
    ///
    /// Inputs: <c>Mode</c> (string, required), <c>DryRun</c> (bool, default true),
    /// <c>RecordId</c> (string GUID — required when DryRun is false), <c>FiscalYear</c> (int,
    /// optional — the book_newfiscalyear value, e.g. 2027), <c>PageSize</c> (int, optional,
    /// 50–1000, default 500), <c>NextToken</c> (string, optional).
    /// Outputs: <c>Summary</c> (string — JSON), <c>NextToken</c> (string — empty when done).
    ///
    /// Reads run as SYSTEM (rows belong to every state's business unit); writes go through
    /// <see cref="ElevatedService.ForGeneratedRecords"/> like the live generator. Only a System
    /// Administrator or Checkbook Administrator may call it.
    /// </summary>
    public class GenerateUnfundedRequestsPlugin : PluginBase
    {
        private const string MessageName = "book_GenerateUnfundedRequests";

        public const string ModeAdoptLegacy = "AdoptLegacy";
        public const string ModeCreateOpr = "CreateOpr";
        public const string ModeCreateState = "CreateState";

        // Sandbox kill is 120s; stop starting new pages after 90s (one page is a handful of queries).
        private static readonly TimeSpan TimeBudget = TimeSpan.FromSeconds(90);

        private const int DefaultPageSize = 500;
        private const int MinPageSize = 50;
        private const int MaxPageSize = 1000; // also the size of the IN lists built per page

        // The old flows' exclusions — reported, not applied.
        private const decimal OldFlowStateMinimum = 10m;
        private const string RiskMdepName = "RISK";

        private const string ReqAlias = "req";
        private const string MdepAlias = "mdep";
        private const string RfAlias = "rf";
        private const string MdepId = "book_mdepid";
        private const string MdepName = "book_name";

        // Counter names (keys in Summary.counts).
        private const string Scanned = "Scanned";
        private const string Candidates = "Candidates";
        private const string SkippedLegacyFy = "SkippedLegacyFy";
        private const string NoUnfundedAmount = "NoUnfundedAmount";
        private const string AlreadyHasUfr = "AlreadyHasUfr";
        private const string SkippedInactiveUfr = "SkippedInactiveUfr";             // inactive, no decision — the live generator would reactivate it
        private const string SkippedClosedByDecision = "SkippedClosedByDecision";   // inactive, State removed / NPM denied — stays closed
        private const string SkippedParentClosedByDecision = "SkippedParentClosedByDecision";
        private const string SkippedNoRequirementFunding = "SkippedNoRequirementFunding";
        private const string SkippedRfMissingOrInactive = "SkippedRfMissingOrInactive";
        private const string SkippedLegacyAnchor = "SkippedLegacyAnchor";
        private const string SkippedParentInactive = "SkippedParentInactive";
        private const string ParentOprMissing = "ParentOprMissing";
        private const string CreatedParentOpr = "CreatedParentOpr";
        private const string WithUnapprovedRequirement = "WithUnapprovedRequirement";
        private const string WithRiskMdep = "WithRiskMdep";
        private const string WithNoLoa = "WithNoLoa";
        private const string WithAmountUpTo10 = "WithAmountUpTo10";
        private const string AdoptInactiveUfr = "AdoptInactiveUfr";
        private const string ReviewNoMatchingPf = "ReviewNoMatchingPf";
        private const string ReviewSeveralMatchingPfs = "ReviewSeveralMatchingPfs";
        private const string ReviewPfAlreadyHasUfr = "ReviewPfAlreadyHasUfr";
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
            public readonly HashSet<Guid> ClaimedPfs = new HashSet<Guid>(); // AdoptLegacy: matched in this call
            public readonly List<Guid> ActionIds = new List<Guid>();         // dry run: rows the write would act on

            public string CreateCounter => DryRun ? "WouldCreate" : "Created";
            public string AdoptCounter => DryRun ? "WouldAdopt" : "Adopted";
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
                // Inactive, deleted, outside the FY filter, or (AdoptLegacy) already adopted.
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
                case ModeCreateOpr: ProcessOprPage(run, rows); break;
                case ModeCreateState: ProcessStatePage(run, rows); break;
                case ModeAdoptLegacy: ProcessAdoptPage(run, rows); break;
            }
        }

        // ── Main query ───────────────────────────────────────────────────────

        /// <summary>The mode's row set; <paramref name="recordId"/> narrows it to one row (write calls).</summary>
        private static QueryExpression BuildMainQuery(string mode, int? fiscalYear, Guid? recordId)
        {
            QueryExpression query;
            switch (mode)
            {
                case ModeCreateOpr:
                    query = new QueryExpression(EntityNames.RequirementFunding) { ColumnSet = RequirementFundingColumns() };
                    query.Criteria.AddCondition(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
                    if (fiscalYear.HasValue)
                        query.Criteria.AddCondition(RequirementFundingAttributes.FiscalYear, ConditionOperator.Equal, fiscalYear.Value);
                    AddRequirementFundingFlagLinks(query);
                    break;

                case ModeCreateState:
                    var pfColumns = new ColumnSet(UfrFactory.PrioritizationFundingColumns);
                    pfColumns.AddColumns(
                        PrioritizationFundingAttributes.ValidatedAmount,
                        PrioritizationFundingAttributes.FundedAmount,
                        PrioritizationFundingAttributes.RequirementFunding,
                        CommonAttributes.StateCode);
                    query = new QueryExpression(EntityNames.PrioritizationFunding) { ColumnSet = pfColumns };
                    query.Criteria.AddCondition(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
                    if (fiscalYear.HasValue)
                    {
                        var rf = query.AddLink(EntityNames.RequirementFunding,
                            PrioritizationFundingAttributes.RequirementFunding, RequirementFundingAttributes.Id, JoinOperator.Inner);
                        rf.LinkCriteria.AddCondition(RequirementFundingAttributes.FiscalYear, ConditionOperator.Equal, fiscalYear.Value);
                    }
                    break;

                case ModeAdoptLegacy:
                    query = new QueryExpression(EntityNames.UnfundedRequests)
                    {
                        ColumnSet = new ColumnSet(
                            UnfundedRequestsAttributes.StateRequirement,
                            UnfundedRequestsAttributes.RequirementFunding,
                            CommonAttributes.StateCode),
                    };
                    query.Criteria.AddCondition(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, UfrTypeValues.State);
                    query.Criteria.AddCondition(UnfundedRequestsAttributes.PrioritizationFunding, ConditionOperator.Null);
                    query.Criteria.AddCondition(UnfundedRequestsAttributes.StateRequirement, ConditionOperator.NotNull);
                    var link = query.AddLink(EntityNames.RequirementFunding,
                        UnfundedRequestsAttributes.RequirementFunding, RequirementFundingAttributes.Id,
                        fiscalYear.HasValue ? JoinOperator.Inner : JoinOperator.LeftOuter);
                    link.EntityAlias = RfAlias;
                    link.Columns = new ColumnSet(RequirementFundingAttributes.FiscalYear);
                    if (fiscalYear.HasValue)
                        link.LinkCriteria.AddCondition(RequirementFundingAttributes.FiscalYear, ConditionOperator.Equal, fiscalYear.Value);
                    break;

                default:
                    throw new InvalidPluginExecutionException($"Unknown mode {mode}.");
            }

            if (recordId.HasValue)
                query.Criteria.AddCondition(query.EntityName + "id", ConditionOperator.Equal, recordId.Value);

            query.AddOrder(query.EntityName + "id", OrderType.Ascending); // stable order for paging
            return query;
        }

        // ── CreateOpr ────────────────────────────────────────────────────────

        private static void ProcessOprPage(Run run, IList<Entity> rfs)
        {
            var report = run.Report;
            var opr = LoadUfrHits(run.Reader, UfrTypeValues.OPR,
                UnfundedRequestsAttributes.KeyColumnRequirementFunding, rfs.Select(r => r.Id).ToList());

            foreach (var rf in rfs)
            {
                report.Count(Scanned);
                if (UfrRules.IsLegacy(rf)) { report.Count(SkippedLegacyFy); continue; }

                var unfunded = UfrRules.RequirementFundingUnfunded(rf);
                if (unfunded <= 0m) { report.Count(NoUnfundedAmount); continue; }

                report.Count(Candidates);
                switch (Presence(opr, rf.Id))
                {
                    case UfrPresence.Active:
                        report.Count(AlreadyHasUfr);
                        break;
                    case UfrPresence.InactiveOnly:
                        report.Count(opr[rf.Id].ClosedByDecision ? SkippedClosedByDecision : SkippedInactiveUfr, rf.Id);
                        break;
                    default:
                        if (run.DryRun)
                        {
                            run.ActionIds.Add(rf.Id);
                        }
                        else
                        {
                            var id = run.Writer.Create(UfrFactory.NewOprUfr(run.Reader, rf));
                            run.Tracing.Trace($"Created OPR UFR {id} for RF {rf.Id}.");
                        }
                        report.Count(run.CreateCounter, rf.Id);
                        CountOldFlowExclusions(report, rf, null);
                        break;
                }
            }
        }

        // ── CreateState ──────────────────────────────────────────────────────

        private static void ProcessStatePage(Run run, IList<Entity> pfs)
        {
            var report = run.Report;
            var rfIds = DistinctIds(pfs, PrioritizationFundingAttributes.RequirementFunding);
            var prioIds = DistinctIds(pfs, PrioritizationFundingAttributes.Prioritization);

            var rfs = LoadRequirementFundings(run.Reader, rfIds);
            var opr = LoadUfrHits(run.Reader, UfrTypeValues.OPR, UnfundedRequestsAttributes.KeyColumnRequirementFunding, rfIds);
            var state = LoadUfrHits(run.Reader, UfrTypeValues.State, UnfundedRequestsAttributes.PrioritizationFunding,
                pfs.Select(p => p.Id).ToList());
            var legacy = LoadLegacyStateUfrs(run.Reader, prioIds);

            foreach (var pf in pfs)
            {
                report.Count(Scanned);

                var rfRef = pf.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.RequirementFunding);
                if (rfRef == null) { report.Count(SkippedNoRequirementFunding, pf.Id); continue; }

                if (!rfs.TryGetValue(rfRef.Id, out var rf) || !UfrRules.IsActive(rf))
                {
                    report.Count(SkippedRfMissingOrInactive);
                    continue;
                }
                if (UfrRules.IsLegacy(rf)) { report.Count(SkippedLegacyFy); continue; }

                var unfunded = UfrRules.PrioritizationFundingUnfunded(pf);
                if (unfunded <= 0m) { report.Count(NoUnfundedAmount); continue; }

                report.Count(Candidates);

                var presence = Presence(state, pf.Id);
                if (presence == UfrPresence.Active) { report.Count(AlreadyHasUfr); continue; }
                if (presence == UfrPresence.InactiveOnly)
                {
                    report.Count(state[pf.Id].ClosedByDecision ? SkippedClosedByDecision : SkippedInactiveUfr, pf.Id);
                    continue;
                }

                var prioRef = pf.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.Prioritization);
                if (prioRef != null && legacy.TryGetValue(prioRef.Id, out var legacyRfs) &&
                    legacyRfs.Any(id => id == Guid.Empty || id == rfRef.Id))
                {
                    report.Count(SkippedLegacyAnchor, pf.Id); // AdoptLegacy handles (or lists) it
                    continue;
                }

                var parent = Presence(opr, rfRef.Id);
                if (parent == UfrPresence.InactiveOnly)
                {
                    report.Count(opr[rfRef.Id].ClosedByDecision ? SkippedParentClosedByDecision : SkippedParentInactive, pf.Id);
                    continue;
                }
                if (parent == UfrPresence.None) report.Count(ParentOprMissing, pf.Id);

                if (run.DryRun)
                {
                    run.ActionIds.Add(pf.Id);
                }
                else
                {
                    Guid oprId;
                    if (parent == UfrPresence.Active)
                    {
                        oprId = opr[rfRef.Id].ActiveId;
                    }
                    else
                    {
                        oprId = run.Writer.Create(UfrFactory.NewOprUfr(run.Reader, rf));
                        opr[rfRef.Id] = new UfrHit { Presence = UfrPresence.Active, ActiveId = oprId };
                        report.Count(CreatedParentOpr, rfRef.Id);
                        run.Tracing.Trace($"Created parent OPR UFR {oprId} for RF {rfRef.Id}.");
                    }

                    var id = run.Writer.Create(UfrFactory.NewStateUfr(run.Reader, pf, rfRef, oprId));
                    run.Tracing.Trace($"Created State UFR {id} for PF {pf.Id} (parent {oprId}).");
                }
                report.Count(run.CreateCounter, pf.Id);
                CountOldFlowExclusions(report, rf, unfunded);
            }
        }

        // ── AdoptLegacy ──────────────────────────────────────────────────────

        private static void ProcessAdoptPage(Run run, IList<Entity> ufrs)
        {
            var report = run.Report;
            var prioIds = DistinctIds(ufrs, UnfundedRequestsAttributes.StateRequirement);
            var pfsByPrio = LoadActivePfsByPrioritization(run.Reader, prioIds);
            var allPfIds = pfsByPrio.Values.SelectMany(list => list.Select(p => p.PfId)).Distinct().ToList();
            var linked = LoadUfrHits(run.Reader, UfrTypeValues.State, UnfundedRequestsAttributes.PrioritizationFunding, allPfIds);

            foreach (var ufr in ufrs)
            {
                report.Count(Scanned);

                var rfRef = ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.RequirementFunding);
                if (rfRef == null) { report.Count(SkippedNoRequirementFunding, ufr.Id); continue; }

                var fy = AliasedValueHelper.GetInt(ufr, RfAlias + "." + RequirementFundingAttributes.FiscalYear);
                if (UfrRules.IsLegacy(fy == 0 ? (int?)null : fy)) { report.Count(SkippedLegacyFy); continue; }

                report.Count(Candidates);

                var prioId = ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.StateRequirement).Id;
                var matches = pfsByPrio.TryGetValue(prioId, out var list)
                    ? list.Where(p => p.RfId == rfRef.Id).Select(p => p.PfId).ToList()
                    : new List<Guid>();

                if (matches.Count == 0) { report.Count(ReviewNoMatchingPf, ufr.Id); continue; }
                if (matches.Count > 1) { report.Count(ReviewSeveralMatchingPfs, ufr.Id); continue; }

                var pfId = matches[0];
                if (Presence(linked, pfId) != UfrPresence.None || run.ClaimedPfs.Contains(pfId))
                {
                    report.Count(ReviewPfAlreadyHasUfr, ufr.Id);
                    continue;
                }

                run.ClaimedPfs.Add(pfId);
                if (run.DryRun)
                {
                    run.ActionIds.Add(ufr.Id);
                }
                else
                {
                    // Only fills the empty anchor — amounts, status and parent link are left as they are.
                    run.Writer.Update(new Entity(EntityNames.UnfundedRequests, ufr.Id)
                    {
                        [UnfundedRequestsAttributes.PrioritizationFunding] =
                            new EntityReference(EntityNames.PrioritizationFunding, pfId),
                    });
                    run.Tracing.Trace($"Adopted UFR {ufr.Id} → PF {pfId}.");
                }
                report.Count(run.AdoptCounter, ufr.Id);
                if (!UfrRules.IsActive(ufr)) report.Count(AdoptInactiveUfr);
            }
        }

        // ── Batch lookups (one query per page) ───────────────────────────────

        private static ColumnSet RequirementFundingColumns()
        {
            var columns = new ColumnSet(UfrFactory.RequirementFundingColumns);
            columns.AddColumns(
                RequirementFundingAttributes.ValidatedAmount,
                RequirementFundingAttributes.FundedAmount,
                RequirementFundingAttributes.FiscalYear,
                RequirementFundingAttributes.MDEP,
                CommonAttributes.StateCode);
            return columns;
        }

        /// <summary>Outer links for the old-flow exclusion counts: Requirement approved + MDEP name.</summary>
        private static void AddRequirementFundingFlagLinks(QueryExpression query)
        {
            var req = query.AddLink(EntityNames.Requirements,
                RequirementFundingAttributes.Requirement, RequirementsAttributes.Id, JoinOperator.LeftOuter);
            req.EntityAlias = ReqAlias;
            req.Columns = new ColumnSet(RequirementsAttributes.RequirementApproved);

            var mdep = query.AddLink(EntityNames.MDEP, RequirementFundingAttributes.MDEP, MdepId, JoinOperator.LeftOuter);
            mdep.EntityAlias = MdepAlias;
            mdep.Columns = new ColumnSet(MdepName);
        }

        private static Dictionary<Guid, Entity> LoadRequirementFundings(IOrganizationService reader, List<Guid> ids)
        {
            var result = new Dictionary<Guid, Entity>();
            if (ids.Count == 0) return result;

            var query = new QueryExpression(EntityNames.RequirementFunding) { ColumnSet = RequirementFundingColumns() };
            query.Criteria.AddCondition(RequirementFundingAttributes.Id, ConditionOperator.In, ids.Cast<object>().ToArray());
            AddRequirementFundingFlagLinks(query);

            foreach (var rf in RetrieveAll(reader, query)) result[rf.Id] = rf;
            return result;
        }

        /// <summary>Per anchor id: the best UFR state found (any active → Active, with its id).</summary>
        private static Dictionary<Guid, UfrHit> LoadUfrHits(
            IOrganizationService reader, int ufrType, string anchorLookup, List<Guid> anchorIds)
        {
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

                if (!result.TryGetValue(anchor.Id, out var hit))
                    result[anchor.Id] = hit = new UfrHit { Presence = UfrPresence.InactiveOnly };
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
            return result;
        }

        /// <summary>
        /// Old-flow State UFRs (PF lookup empty) by Prioritization → their RF ids
        /// (<see cref="Guid.Empty"/> when the UFR has no RF). Any state.
        /// </summary>
        private static Dictionary<Guid, List<Guid>> LoadLegacyStateUfrs(IOrganizationService reader, List<Guid> prioIds)
        {
            var result = new Dictionary<Guid, List<Guid>>();
            if (prioIds.Count == 0) return result;

            var query = new QueryExpression(EntityNames.UnfundedRequests)
            {
                ColumnSet = new ColumnSet(UnfundedRequestsAttributes.StateRequirement, UnfundedRequestsAttributes.RequirementFunding),
            };
            query.Criteria.AddCondition(UnfundedRequestsAttributes.UFRType, ConditionOperator.Equal, UfrTypeValues.State);
            query.Criteria.AddCondition(UnfundedRequestsAttributes.PrioritizationFunding, ConditionOperator.Null);
            query.Criteria.AddCondition(UnfundedRequestsAttributes.StateRequirement, ConditionOperator.In, prioIds.Cast<object>().ToArray());

            foreach (var ufr in RetrieveAll(reader, query))
            {
                var prioId = ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.StateRequirement).Id;
                var rfId = ufr.GetAttributeValue<EntityReference>(UnfundedRequestsAttributes.RequirementFunding)?.Id ?? Guid.Empty;
                if (!result.TryGetValue(prioId, out var list)) result[prioId] = list = new List<Guid>();
                list.Add(rfId);
            }
            return result;
        }

        private struct PfLink
        {
            public Guid PfId;
            public Guid RfId;
        }

        private static Dictionary<Guid, List<PfLink>> LoadActivePfsByPrioritization(IOrganizationService reader, List<Guid> prioIds)
        {
            var result = new Dictionary<Guid, List<PfLink>>();
            if (prioIds.Count == 0) return result;

            var query = new QueryExpression(EntityNames.PrioritizationFunding)
            {
                ColumnSet = new ColumnSet(PrioritizationFundingAttributes.Prioritization, PrioritizationFundingAttributes.RequirementFunding),
            };
            query.Criteria.AddCondition(CommonAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
            query.Criteria.AddCondition(PrioritizationFundingAttributes.Prioritization, ConditionOperator.In, prioIds.Cast<object>().ToArray());

            foreach (var pf in RetrieveAll(reader, query))
            {
                var prioId = pf.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.Prioritization).Id;
                var rfId = pf.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.RequirementFunding)?.Id ?? Guid.Empty;
                if (!result.TryGetValue(prioId, out var list)) result[prioId] = list = new List<PfLink>();
                list.Add(new PfLink { PfId = pf.Id, RfId = rfId });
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
        private static void CountOldFlowExclusions(UfrBackfillReport report, Entity rf, decimal? stateUnfunded)
        {
            var approved = rf.GetAttributeValue<AliasedValue>(ReqAlias + "." + RequirementsAttributes.RequirementApproved)?.Value as bool?;
            if (approved != true) report.Count(WithUnapprovedRequirement);

            var mdep = AliasedValueHelper.GetString(rf, MdepAlias + "." + MdepName);
            if (mdep != null && string.Equals(mdep.Trim(), RiskMdepName, StringComparison.OrdinalIgnoreCase))
                report.Count(WithRiskMdep);

            if (rf.GetAttributeValue<EntityReference>(RequirementFundingAttributes.LineOfAccounting) == null)
                report.Count(WithNoLoa);

            if (stateUnfunded.HasValue && stateUnfunded.Value <= OldFlowStateMinimum)
                report.Count(WithAmountUpTo10);
        }

        private static UfrPresence Presence(Dictionary<Guid, UfrHit> map, Guid id)
            => map.TryGetValue(id, out var hit) ? hit.Presence : UfrPresence.None;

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
                case ModeCreateOpr: return EntityNames.RequirementFunding;
                case ModeCreateState: return EntityNames.PrioritizationFunding;
                default: return EntityNames.UnfundedRequests;
            }
        }

        private static string ReadMode(IPluginExecutionContext context)
        {
            var raw = (ReadString(context, "Mode") ?? string.Empty).Trim();
            foreach (var mode in new[] { ModeAdoptLegacy, ModeCreateOpr, ModeCreateState })
                if (string.Equals(raw, mode, StringComparison.OrdinalIgnoreCase)) return mode;

            throw new InvalidPluginExecutionException(
                $"Mode must be {ModeAdoptLegacy}, {ModeCreateOpr} or {ModeCreateState} (got '{raw}').");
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
