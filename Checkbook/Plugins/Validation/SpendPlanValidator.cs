using System;
using System.Collections.Generic;
using System.Linq;
using Microsoft.Xrm.Sdk;
using Microsoft.Xrm.Sdk.Query;
using Checkbook.Plugins.Base;
using Checkbook.Plugins.Constants;
using Checkbook.Plugins.Helpers;
using Checkbook.Plugins.UnfundedRequests.Helpers;

namespace Checkbook.Plugins.Validation
{
    /// <summary>
    /// Guards FY27+ spend plan rows across all three grains:
    ///   • Mode B (Breakout)     — anchored on book_prioritizationfunding, one
    ///     row per (PF, Fund Center, Row Type); cap vs the PF funded amount.
    ///   • Mode A (Centrally Mgd)— anchored on book_requirementfunding, one row
    ///     per (RF, Row Type); cap vs the RF funded amount.
    ///   • Mode C (State-Rollup) — anchored on (book_state, book_fund, book_sag)
    ///     with explicit book_newfiscalyear, one row per (State, Fund, SAG, FY,
    ///     Row Type); cap vs the stored bucket funded amount (book_fundedamount,
    ///     maintained by SpendPlanStateRollup).
    /// Shared for every mode:
    ///   • Anchor exclusivity — exactly one of the three, and none of the legacy
    ///     book_prioritization / book_requirement / book_unfundedrequest lookups.
    ///   • Planned — total ≤ funded (equality NOT required). Two modes, chosen by the
    ///     book_FreezePlannedSpendPlan environment variable (default No):
    ///       No  (release) — original behavior: entered month by month, a month
    ///           locks from its first day (current month and earlier are frozen).
    ///       Yes (future)  — entered ONCE, in full: all 12 months present (0 allowed,
    ///           blank not), none negative, no month lock on creation so a late plan
    ///           still covers the whole year; frozen afterwards by
    ///           SpendPlanPlannedLockGuard.
    ///   • Adjusted (Adjusted Planned) — the working plan (book_rowtype = 2). Created
    ///     equal to Planned (by SpendPlanAdjustedSync); afterwards a month is editable
    ///     until it ENDS (Eastern time; past months are locked for every user, the
    ///     current month stays open), amounts are not negative, and Σ Adjusted must
    ///     equal the FUNDED amount on every save (not Planned: Funded can change after
    ///     the plan is created, and the state then adjusts to it). Breakout is not
    ///     held to that total (below).
    ///   • Actual month locks — Actual cells accept passed months from anyone with
    ///     write access; future months only from State PM, State Approver, State
    ///     Administrator, Checkbook Administrator or System Administrator (Actual =
    ///     what the state really spent). Unchanged.
    /// Breakout (Prioritization) plans replace the Planned month rules above:
    ///   • A new Planned row must carry all 12 months, totalling the PF funded amount.
    ///   • A complete Planned row is locked (System Administrators exempt), and the
    ///     completion is remembered in book_plannedcompleted (see SpendPlanCompletion).
    ///   • An older, unfinished Planned row stays editable in every month until complete.
    ///   • Adjusted and Actual cannot be changed until Planned is complete.
    ///   • A month with an Actual (0 included) overrides Adjusted: its Adjusted amount is
    ///     locked, even before the month ends. The plan may be saved with a deficit or surplus against the PF funded
    ///     amount; the grid shows a warning.
    ///   • No Actual month may exceed the PF funded amount. Checked when an Actual amount
    ///     changes.
    /// State UFR plans (book_rowtype = 3) have their own rules, in UfrSpendPlan; none of the above applies.
    /// Legacy (FY26) rows — no FY27 anchor/marker — pass through untouched.
    /// </summary>
    /// <remarks>
    /// Register: PreOperation, Sync, book_spendplan —
    ///   1. Create (no filter, no images).
    ///   2. Update, filter: book_prioritizationfunding, book_requirementfunding,
    ///      book_state, book_fund, book_sag, book_newfiscalyear, book_fundcenter,
    ///      book_rowtype, book_fundedamount, book_prioritization,
    ///      book_plannedcompleted, book_unfundedrequest, and the 12 book_new* month columns.
    ///      Pre-image "PreImage": the same attributes plus statecode.
    /// </remarks>
    public class SpendPlanValidator : PluginBase
    {
        private const decimal Tolerance = 0.005m;

        /// <summary>
        /// Shared variable for SpendPlanAdjustedSync: true when the Breakout Planned row
        /// being updated was not yet complete before this write.
        /// </summary>
        public const string PlannedWasUnfinished = "book_PlannedWasUnfinished";

        private enum Mode { None, Breakout, Central, StateRollup }

        protected override void ExecutePlugin(
            IPluginExecutionContext context,
            IOrganizationService service,
            ITracingService tracing)
        {
            if (context.PrimaryEntityName != EntityNames.SpendPlan)
                return;
            if (context.MessageName != "Create" && context.MessageName != "Update")
                return;

            var target = GetTarget(context);
            var preImage = TryGetPreImage(context);

            if (UfrSpendPlan.RowTypeOf(target) == SpendPlanRowTypeValues.Ufr ||
                (preImage != null && UfrSpendPlan.RowTypeOf(preImage) == SpendPlanRowTypeValues.Ufr))
            {
                UfrSpendPlan.Validate(service, target, context.MessageName == "Create");
                return;
            }

            var pfRef = GetEffectiveEntityReference(target, preImage, SpendPlanAttributes.PrioritizationFunding);
            var rfRef = GetEffectiveEntityReference(target, preImage, SpendPlanAttributes.RequirementFunding);
            var stateRef = GetEffectiveEntityReference(target, preImage, SpendPlanAttributes.State);
            var fundRef = GetEffectiveEntityReference(target, preImage, SpendPlanAttributes.Fund);
            var sagRef = GetEffectiveEntityReference(target, preImage, SpendPlanAttributes.Sag);
            var hasRowType = target.Contains(SpendPlanAttributes.RowType) ||
                             (preImage != null && preImage.Contains(SpendPlanAttributes.RowType));

            var mode = DetectMode(pfRef, rfRef, stateRef, fundRef, sagRef, hasRowType);
            if (mode == Mode.None)
            {
                tracing.Trace("No FY27 anchor; legacy spend plan row — skipping.");
                return;
            }

            EnforceExclusivity(target, preImage, mode, pfRef, rfRef, stateRef, fundRef, sagRef);

            var fcRef = GetEffectiveEntityReference(target, preImage, SpendPlanAttributes.FundCenter);
            var rowType = GetEffectiveOptionSetValue(target, preImage, SpendPlanAttributes.RowType)?.Value
                          ?? SpendPlanRowTypeValues.Planned;

            // Planned lock switch: no user may create or change the Planned line while it
            // is on. Server-side automation (any non-wrapper parent) passes.
            var touchesPlanned = rowType == SpendPlanRowTypeValues.Planned ||
                preImage?.GetAttributeValue<OptionSetValue>(SpendPlanAttributes.RowType)?.Value
                    == SpendPlanRowTypeValues.Planned;
            if (touchesPlanned && !HasNonWrapperAncestor(context) &&
                (context.MessageName == "Create" || PlanContentChanged(target, preImage)) &&
                SpendPlanPlannedLock.AppliesTo(service, tracing, context.InitiatingUserId))
            {
                throw new InvalidPluginExecutionException(SpendPlanPlannedLock.Message);
            }

            // Only this plugin sets the completion flag; drop a value a user sends.
            if (context.MessageName == "Update" && target.Contains(SpendPlanAttributes.PlannedCompleted) &&
                !HasNonWrapperAncestor(context) && !IsSystemAdmin(service, tracing, context))
                target.Attributes.Remove(SpendPlanAttributes.PlannedCompleted);

            // Resolve funded amount + fiscal year + the sibling-anchor filter once.
            var resolved = Resolve(service, mode, target, preImage, pfRef, rfRef, stateRef, fundRef, sagRef);

            // Stamp the Prioritization + LOA onto Breakout rows so State views can
            // read them straight off the spend plan row (no PF walk), and put the row
            // in the Prioritization's business unit so whoever can reach the
            // Prioritization / PF can also edit its spend plan, whichever BU the
            // creator sits in. Done on Create only; the anchor is immutable after that.
            if (context.MessageName == "Create" && mode == Mode.Breakout)
            {
                StampBreakoutContext(tracing, target, resolved);
                StampBusinessUnit(tracing, target, resolved);
            }

            var anchorAttrs = AnchorAttrs(mode).Concat(new[] { SpendPlanAttributes.FundCenter, SpendPlanAttributes.RowType });
            var anchorsChanged = context.MessageName == "Create" ||
                                 anchorAttrs.Any(a => HasAttributeChanged(target, a));

            if (anchorsChanged)
                EnforceUniqueRow(service, target, mode, resolved, fcRef, rowType);

            var monthsChanged = SpendPlanAttributes.DecimalMonths.Any(m => HasAttributeChanged(target, m));
            var isCreate = context.MessageName == "Create";

            // FUTURE RELEASE switch (book_FreezePlannedSpendPlan, default off). Read only
            // for Planned rows so Actual and Adjusted saves pay no extra query.
            var plannedFrozen = rowType == SpendPlanRowTypeValues.Planned &&
                EnvironmentVariableHelper.GetOptionalBool(service, EnvironmentVariableKeys.FreezePlannedSpendPlan);

            // Frozen mode: Planned is entered once, in full, at creation. A blank month
            // is not "unplanned yet", it is an unplanned month. Checked before the
            // early-out so a Create with no month columns at all is still rejected.
            if (isCreate && plannedFrozen)
            {
                EnforceExplicitMonths(target, "Planned");
                EnforceNonNegative(target, null, "Planned");
            }
            if (isCreate && rowType == SpendPlanRowTypeValues.Adjusted)
                EnforceExplicitMonths(target, "Adjusted");

            if (!monthsChanged && !anchorsChanged)
                return;

            // Breakout: Adjusted and Actual stay shut until Planned is complete.
            if (mode == Mode.Breakout && rowType != SpendPlanRowTypeValues.Planned)
                EnforcePlannedCompleteFirst(service, tracing, context, target, preImage, resolved, fcRef, rowType);

            if (rowType == SpendPlanRowTypeValues.Adjusted)
            {
                EnforceAdjusted(service, tracing, context, target, preImage, resolved, fcRef,
                    isCreate, monthsChanged);
                return;
            }

            if (rowType == SpendPlanRowTypeValues.Planned)
            {
                // Breakout has its own rules (complete, then locked) and no month lock.
                if (mode == Mode.Breakout)
                {
                    if (!EnforceBreakoutPlanned(service, tracing, context, target, preImage, resolved, isCreate))
                        return;
                    EnforcePlannedCap(service, tracing, target, preImage, context, mode, resolved);
                    return;
                }

                // Switch off (release behavior): the original rule — Planned is editable
                // month by month, but a month locks from its FIRST DAY (the current
                // month and earlier are frozen). Switch on (future release): Planned is
                // write-once (SpendPlanPlannedLockGuard) and creation is deliberately
                // NOT month-locked, so a plan made after the FY has started still covers
                // all 12 months.
                if (!plannedFrozen && monthsChanged)
                    EnforcePlannedMonthLocks(tracing, target, preImage, resolved);

                EnforcePlannedCap(service, tracing, target, preImage, context, mode, resolved);
                return;
            }

            if (monthsChanged)
            {
                EnforceMonthLocks(service, tracing, context, target, preImage, resolved, rowType);
                if (mode == Mode.Breakout && rowType == SpendPlanRowTypeValues.Actual)
                    EnforceActualLimits(context, target, preImage, resolved);
            }
        }

        private static bool IsSystemAdmin(
            IOrganizationService service, ITracingService tracing, IPluginExecutionContext context)
        {
            return UserRoleHelper.HasAnyRole(
                service, tracing, context.InitiatingUserId, RoleNames.SystemAdministrator);
        }

        /// <summary>
        /// Breakout Planned rules. A new row must be complete; a complete row is locked;
        /// an unfinished one (made before this rule) may be edited until it is complete.
        /// Returns false when there is nothing further to check (a locked row re-sent
        /// unchanged, whose total may legitimately exceed a since-reduced funding).
        /// </summary>
        private bool EnforceBreakoutPlanned(
            IOrganizationService service, ITracingService tracing, IPluginExecutionContext context,
            Entity target, Entity preImage, Resolved resolved, bool isCreate)
        {
            var userWrite = !HasNonWrapperAncestor(context);
            object Effective(string attr) =>
                target.Contains(attr) ? target[attr]
                : preImage != null && preImage.Contains(attr) ? preImage[attr] : null;

            if (!isCreate)
            {
                var stored = service.Retrieve(EntityNames.SpendPlan, target.Id,
                    new ColumnSet(SpendPlanAttributes.PlannedCompleted));
                var wasComplete =
                    stored.GetAttributeValue<bool>(SpendPlanAttributes.PlannedCompleted) ||
                    SpendPlanCompletion.MonthsComplete(
                        a => preImage != null && preImage.Contains(a) ? preImage[a] : null,
                        resolved.Funded);
                context.SharedVariables[PlannedWasUnfinished] = !wasComplete;

                if (wasComplete && userWrite)
                {
                    if (!PlanContentChanged(target, preImage))
                        return false;
                    if (!IsSystemAdmin(service, tracing, context))
                        throw new InvalidPluginExecutionException(
                            "This Planned spend plan is complete and locked. Record changes on " +
                            "the Adjusted line.");
                }
            }
            else if (userWrite)
            {
                EnforceExplicitMonths(target, "Planned");
                var total = SpendPlanAttributes.DecimalMonths
                    .Sum(a => GetEffectiveDecimal(target, preImage, a));
                if (Math.Abs(total - resolved.Funded) > Tolerance)
                    throw new InvalidPluginExecutionException(
                        $"A new Planned spend plan must total the funded amount of {resolved.Funded:C2} " +
                        $"for {resolved.Label}; the months add up to {total:C2}.");
            }

            EnforceNonNegative(target, preImage, "Planned");

            if (SpendPlanCompletion.MonthsComplete(Effective, resolved.Funded))
                target[SpendPlanAttributes.PlannedCompleted] = true;
            else if (isCreate)
                target[SpendPlanAttributes.PlannedCompleted] = false;
            return true;
        }

        /// <summary>
        /// Adjusted and Actual amounts of a Breakout plan cannot change until its Planned
        /// line is complete. Automation passes (it creates and mirrors these rows), and so
        /// does creating an Adjusted row, which can only be a copy of Planned.
        /// </summary>
        private void EnforcePlannedCompleteFirst(
            IOrganizationService service, ITracingService tracing, IPluginExecutionContext context,
            Entity target, Entity preImage, Resolved resolved, EntityReference fcRef, int rowType)
        {
            if (HasNonWrapperAncestor(context))
                return;
            if (context.MessageName == "Create" && rowType == SpendPlanRowTypeValues.Adjusted)
                return;

            var amountsChanged = SpendPlanAttributes.DecimalMonths.Any(m => target.Contains(m) &&
                NumericHelper.ToDecimal(target[m], 0m) !=
                NumericHelper.ToDecimal(preImage != null && preImage.Contains(m) ? preImage[m] : null, 0m));
            if (!amountsChanged)
                return;

            var planned = FindSibling(service, resolved, fcRef, SpendPlanRowTypeValues.Planned,
                SpendPlanAttributes.DecimalMonths.Concat(new[] { SpendPlanAttributes.PlannedCompleted }).ToArray());
            if (planned != null && SpendPlanCompletion.IsComplete(planned, resolved.Funded))
            {
                // A plan finished before the flag existed: remember it now that it is in use.
                if (!planned.GetAttributeValue<bool>(SpendPlanAttributes.PlannedCompleted))
                {
                    var stamp = new Entity(EntityNames.SpendPlan, planned.Id);
                    stamp[SpendPlanAttributes.PlannedCompleted] = true;
                    service.Update(stamp);
                }
                return;
            }

            if (IsSystemAdmin(service, tracing, context))
                return;

            throw new InvalidPluginExecutionException(
                $"Complete the Planned line for {resolved.Label} first: all 12 months, totalling " +
                $"{resolved.Funded:C2}. Adjusted and Actual are locked until then.");
        }

        /// <summary>
        /// True when an Update really changes a month amount, an anchor, the Fund Center,
        /// Fiscal Year or row type. A re-sent unchanged value (blank = 0) is not a change.
        /// </summary>
        private static bool PlanContentChanged(Entity target, Entity preImage)
        {
            if (SpendPlanAttributes.DecimalMonths.Any(m => target.Contains(m) &&
                NumericHelper.ToDecimal(target[m], 0m) !=
                NumericHelper.ToDecimal(preImage != null && preImage.Contains(m) ? preImage[m] : null, 0m)))
                return true;

            return new[]
            {
                SpendPlanAttributes.PrioritizationFunding, SpendPlanAttributes.RequirementFunding,
                SpendPlanAttributes.State, SpendPlanAttributes.Fund, SpendPlanAttributes.Sag,
                SpendPlanAttributes.FundCenter, SpendPlanAttributes.FiscalYear,
                SpendPlanAttributes.RowType,
            }.Any(a => target.Contains(a) &&
                       !Equals(target[a], preImage != null && preImage.Contains(a) ? preImage[a] : null));
        }

        private static Mode DetectMode(
            EntityReference pf, EntityReference rf,
            EntityReference state, EntityReference fund, EntityReference sag, bool hasRowType)
        {
            if (state != null && fund != null && sag != null) return Mode.StateRollup;
            if (pf != null) return Mode.Breakout;
            if (rf != null && hasRowType) return Mode.Central; // rowtype marks an FY27 row, not a legacy RF row
            return Mode.None;
        }

        private void EnforceExclusivity(
            Entity target, Entity preImage, Mode mode,
            EntityReference pf, EntityReference rf,
            EntityReference state, EntityReference fund, EntityReference sag)
        {
            var anchorCount = (pf != null ? 1 : 0) +
                              (rf != null ? 1 : 0) +
                              (state != null && fund != null && sag != null ? 1 : 0);
            if (anchorCount > 1)
                throw new InvalidPluginExecutionException(
                    "A spend plan row must use exactly one anchor — Prioritization Funding " +
                    "(breakout), Requirement Funding (centrally managed), or State + Fund + SAG " +
                    "(state rollup). Clear the others.");

            // A partial state-rollup anchor is a data error.
            var anyBucketPart = state != null || fund != null || sag != null;
            if (mode != Mode.StateRollup && anyBucketPart)
                throw new InvalidPluginExecutionException(
                    "State, Fund and SAG must all be set together for a state-rollup spend plan row.");
            if (mode == Mode.StateRollup &&
                GetEffectiveOptionSetValue(target, preImage, SpendPlanAttributes.FiscalYear) == null)
                throw new InvalidPluginExecutionException(
                    "A state-rollup spend plan row requires a Fiscal Year.");

            var legacyReq = GetEffectiveEntityReference(target, preImage, SpendPlanAttributes.Requirement);
            var legacyUfr = GetEffectiveEntityReference(target, preImage, SpendPlanAttributes.UnfundedRequest);
            // book_prioritization is now stamped on FY27 Breakout rows as an
            // informational lookup (State views read it), so it is no longer a
            // legacy-only marker. book_requirement / book_unfundedrequest stay
            // FY26-only; Mode Central legitimately uses book_requirementfunding,
            // never the legacy book_requirement lookup.
            if (legacyUfr != null || legacyReq != null)
                throw new InvalidPluginExecutionException(
                    "FY27 spend plan rows must leave the legacy Requirement and Unfunded " +
                    "Request lookups empty — those are reserved for FY26 spend plans.");
        }

        // ── Resolved anchor context ──────────────────────────────────────────

        private sealed class Resolved
        {
            public Mode Mode;
            public decimal Funded;
            public int? FiscalYear;
            public string Label;
            public List<ConditionExpression> AnchorConditions; // identifies sibling rows of the same anchor
            public EntityReference PrioRef;                    // Breakout: the PF's Prioritization (informational stamp)
            public EntityReference LoaRef;                     // Breakout: the PF's Line of Accounting (informational stamp)
            public EntityReference BusinessUnitRef;            // Breakout: the Prioritization's (else the PF's) owning BU
        }

        private Resolved Resolve(
            IOrganizationService service, Mode mode, Entity target, Entity preImage,
            EntityReference pf, EntityReference rf,
            EntityReference state, EntityReference fund, EntityReference sag)
        {
            switch (mode)
            {
                case Mode.Breakout:
                {
                    var e = service.Retrieve(EntityNames.PrioritizationFunding, pf.Id, new ColumnSet(
                        PrioritizationFundingAttributes.FundedAmount,
                        PrioritizationFundingAttributes.Prioritization,
                        PrioritizationFundingAttributes.LineOfAccounting,
                        PrioritizationFundingAttributes.Name,
                        CommonAttributes.OwningBusinessUnit));
                    var prioRef = e.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.Prioritization);
                    var prio = RetrievePrio(service, prioRef);
                    return new Resolved
                    {
                        Mode = mode,
                        Funded = NumericHelper.ToDecimal(e.GetAttributeValue<object>(PrioritizationFundingAttributes.FundedAmount), 0m),
                        FiscalYear = FyOf(prio),
                        Label = e.GetAttributeValue<string>(PrioritizationFundingAttributes.Name) ?? "this Prioritization Funding row",
                        AnchorConditions = new List<ConditionExpression>
                        {
                            new ConditionExpression(SpendPlanAttributes.PrioritizationFunding, ConditionOperator.Equal, pf.Id),
                        },
                        PrioRef = prioRef,
                        LoaRef = e.GetAttributeValue<EntityReference>(PrioritizationFundingAttributes.LineOfAccounting),
                        // The Prioritization is the state's record of truth; older PF junctions
                        // may still sit in the national BU (created by NPM before ownership was
                        // stamped), so the PF's BU is only the fallback.
                        BusinessUnitRef = prio?.GetAttributeValue<EntityReference>(CommonAttributes.OwningBusinessUnit)
                                          ?? e.GetAttributeValue<EntityReference>(CommonAttributes.OwningBusinessUnit),
                    };
                }
                case Mode.Central:
                {
                    var e = service.Retrieve(EntityNames.RequirementFunding, rf.Id, new ColumnSet(
                        RequirementFundingAttributes.FundedAmount,
                        RequirementFundingAttributes.FiscalYear,
                        RequirementFundingAttributes.Name));
                    return new Resolved
                    {
                        Mode = mode,
                        Funded = NumericHelper.ToDecimal(e.GetAttributeValue<object>(RequirementFundingAttributes.FundedAmount), 0m),
                        FiscalYear = e.GetAttributeValue<OptionSetValue>(RequirementFundingAttributes.FiscalYear)?.Value,
                        Label = e.GetAttributeValue<string>(RequirementFundingAttributes.Name) ?? "this Requirement Funding row",
                        AnchorConditions = new List<ConditionExpression>
                        {
                            new ConditionExpression(SpendPlanAttributes.RequirementFunding, ConditionOperator.Equal, rf.Id),
                        },
                    };
                }
                default: // StateRollup — funded is the stored bucket rollup on this row
                {
                    var fy = GetEffectiveOptionSetValue(target, preImage, SpendPlanAttributes.FiscalYear)?.Value;
                    return new Resolved
                    {
                        Mode = mode,
                        Funded = GetEffectiveDecimal(target, preImage, SpendPlanAttributes.FundedAmount),
                        FiscalYear = fy,
                        Label = "this state-rollup bucket",
                        AnchorConditions = new List<ConditionExpression>
                        {
                            new ConditionExpression(SpendPlanAttributes.State, ConditionOperator.Equal, state.Id),
                            new ConditionExpression(SpendPlanAttributes.Fund, ConditionOperator.Equal, fund.Id),
                            new ConditionExpression(SpendPlanAttributes.Sag, ConditionOperator.Equal, sag.Id),
                            new ConditionExpression(SpendPlanAttributes.FiscalYear, ConditionOperator.Equal, fy),
                        },
                    };
                }
            }
        }

        private static string[] AnchorAttrs(Mode mode)
        {
            switch (mode)
            {
                case Mode.Breakout: return new[] { SpendPlanAttributes.PrioritizationFunding };
                case Mode.Central: return new[] { SpendPlanAttributes.RequirementFunding };
                default: return new[]
                {
                    SpendPlanAttributes.State, SpendPlanAttributes.Fund,
                    SpendPlanAttributes.Sag, SpendPlanAttributes.FiscalYear,
                };
            }
        }

        // ── Stamping ─────────────────────────────────────────────────────────

        /// <summary>
        /// Copies the anchor Prioritization and its Line of Accounting onto a new
        /// Breakout spend plan row (PreOperation Create — writes into Target).
        /// Skips either field if the caller already supplied it, so an explicit
        /// value is never overwritten.
        /// </summary>
        private static void StampBreakoutContext(ITracingService tracing, Entity target, Resolved resolved)
        {
            // Only skip when the caller supplied a REAL (non-null) value — a
            // present-but-null attribute in the create payload must not suppress
            // the stamp. Contains() alone returns true for an explicit null, which
            // silently strands the LOA when the client sends an empty lookup.
            var prioStamped = false;
            var loaStamped = false;
            if (resolved.PrioRef != null && !HasValue(target, SpendPlanAttributes.Prioritization))
            {
                target[SpendPlanAttributes.Prioritization] = resolved.PrioRef;
                prioStamped = true;
            }
            if (resolved.LoaRef != null && !HasValue(target, SpendPlanAttributes.LineOfAccountingLOA))
            {
                target[SpendPlanAttributes.LineOfAccountingLOA] = resolved.LoaRef;
                loaStamped = true;
            }
            tracing.Trace(
                $"Stamped Breakout context: prio={resolved.PrioRef?.Id} (written={prioStamped}), " +
                $"loa={resolved.LoaRef?.Id} (written={loaStamped}).");
        }

        /// <summary>
        /// Puts a new Breakout spend plan row in the business unit of its Prioritization
        /// (PreOperation Create — writes into Target). Without this the row lands in the
        /// creator's BU, and a state user of the Prioritization's BU, who can edit the
        /// Prioritization and its PF, cannot edit a plan someone from another BU started.
        /// Always overrides the caller's value; the owner stays the creating user.
        /// Needs "Record ownership across business units" on in the environment (already
        /// relied on by LOANameSetter and the junction BU stamps).
        /// </summary>
        private static void StampBusinessUnit(ITracingService tracing, Entity target, Resolved resolved)
        {
            if (resolved.BusinessUnitRef == null)
            {
                tracing.Trace("Prioritization/PF has no owning BU; leaving the spend plan BU to the Dataverse default.");
                return;
            }
            target[CommonAttributes.OwningBusinessUnit] = resolved.BusinessUnitRef;
            tracing.Trace($"Spend plan BU set to {resolved.BusinessUnitRef.Id} (from the Prioritization/PF).");
        }

        /// <summary>True only when the attribute is present AND carries a non-null value.</summary>
        private static bool HasValue(Entity e, string attr)
            => e.Contains(attr) && e[attr] != null;

        // ── Rules ────────────────────────────────────────────────────────────

        private static void EnforceUniqueRow(
            IOrganizationService service, Entity target, Mode mode, Resolved resolved,
            EntityReference fcRef, int rowType)
        {
            var query = new QueryExpression(EntityNames.SpendPlan)
            {
                TopCount = 1,
                ColumnSet = new ColumnSet(false),
                NoLock = true,
                Criteria = new FilterExpression(LogicalOperator.And),
            };
            foreach (var c in resolved.AnchorConditions)
                query.Criteria.AddCondition(c);
            query.Criteria.AddCondition(SpendPlanAttributes.RowType, ConditionOperator.Equal, rowType);
            query.Criteria.AddCondition(SpendPlanAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);

            if (mode == Mode.Breakout) // FC is part of the breakout key (nullable)
                query.Criteria.AddCondition(fcRef == null
                    ? new ConditionExpression(SpendPlanAttributes.FundCenter, ConditionOperator.Null)
                    : new ConditionExpression(SpendPlanAttributes.FundCenter, ConditionOperator.Equal, fcRef.Id));

            if (target.Id != Guid.Empty)
                query.Criteria.AddCondition(SpendPlanAttributes.Id, ConditionOperator.NotEqual, target.Id);

            if (service.RetrieveMultiple(query).Entities.Count > 0)
                throw new InvalidPluginExecutionException(
                    "A spend plan row of this type already exists for this anchor — edit the " +
                    "existing row instead of creating another.");
        }

        /// <summary>Roles that may record Actual spend for ANY month, including
        /// months that have not finished. Everyone else is limited to passed months.</summary>
        private static readonly string[] ActualAnytimeRoles =
        {
            RoleNames.StatePM,
            RoleNames.StateApprover,
            RoleNames.StateAdministrator,
            RoleNames.CheckbookAdministrator,
            RoleNames.SystemAdministrator,
        };

        private void EnforceMonthLocks(
            IOrganizationService service, ITracingService tracing, IPluginExecutionContext context,
            Entity target, Entity preImage, Resolved resolved, int rowType)
        {
            if (resolved.FiscalYear == null)
            {
                tracing.Trace("Fiscal year unknown; skipping month-lock enforcement.");
                return;
            }

            for (var idx = 0; idx < SpendPlanAttributes.DecimalMonths.Length; idx++)
            {
                var attr = SpendPlanAttributes.DecimalMonths[idx];
                if (!HasAttributeChanged(target, attr))
                    continue;

                var newValue = NumericHelper.ToDecimal(target[attr], 0m);
                var oldValue = preImage != null && preImage.Contains(attr)
                    ? NumericHelper.ToDecimal(preImage[attr], 0m) : 0m;
                if (Math.Abs(newValue - oldValue) < Tolerance)
                    continue;

                // Actual only (Planned is write-once, Adjusted has its own
                // month-end lock in EnforceAdjusted). Completed months are open to every writer; a month that has
                // not finished yet needs one of the ActualAnytimeRoles. Role lookup
                // runs only in that case.
                if (rowType == SpendPlanRowTypeValues.Actual &&
                    !MonthHasPassed(resolved.FiscalYear.Value, idx))
                {
                    if (UserRoleHelper.HasAnyRole(
                            service, tracing, context.InitiatingUserId, ActualAnytimeRoles))
                    {
                        tracing.Trace($"Actual for unfinished {MonthLabel(idx)} — caller holds an Actual-anytime role, allow.");
                        continue;
                    }
                    throw new InvalidPluginExecutionException(
                        $"{MonthLabel(idx)} has not finished yet for FY {resolved.FiscalYear} — Actual " +
                        "amounts for an unfinished month can only be entered by a State PM, State " +
                        "Approver, State Administrator or Checkbook Administrator.");
                }
            }
        }

        /// <summary>
        /// Breakout Actual limit: no month above the funded amount. The totals are not checked:
        /// a state may save a deficit or surplus. Automation passes, and so does a write that changes
        /// no amount (blank to 0 included), so a later funding cut never blocks a re-save.
        /// </summary>
        private static void EnforceActualLimits(
            IPluginExecutionContext context, Entity target, Entity preImage, Resolved resolved)
        {
            if (HasNonWrapperAncestor(context) || !PlanContentChanged(target, preImage))
                return;

            for (var idx = 0; idx < SpendPlanAttributes.DecimalMonths.Length; idx++)
            {
                var amount = GetEffectiveDecimal(target, preImage, SpendPlanAttributes.DecimalMonths[idx]);
                if (amount > resolved.Funded + Tolerance)
                    throw new InvalidPluginExecutionException(
                        $"Actual for {MonthLabel(idx)} is {amount:C2}, which is more than the funded " +
                        $"amount of {resolved.Funded:C2} for {resolved.Label}.");
            }
        }

        private void EnforcePlannedCap(
            IOrganizationService service, ITracingService tracing,
            Entity target, Entity preImage, IPluginExecutionContext context, Mode mode, Resolved resolved)
        {
            decimal thisRowTotal = SpendPlanAttributes.DecimalMonths
                .Sum(attr => GetEffectiveDecimal(target, preImage, attr));

            var query = new QueryExpression(EntityNames.SpendPlan)
            {
                ColumnSet = new ColumnSet(SpendPlanAttributes.DecimalMonths),
                NoLock = true,
                Criteria = new FilterExpression(LogicalOperator.And),
            };
            foreach (var c in resolved.AnchorConditions)
                query.Criteria.AddCondition(c);
            query.Criteria.AddCondition(SpendPlanAttributes.RowType, ConditionOperator.Equal, SpendPlanRowTypeValues.Planned);
            query.Criteria.AddCondition(SpendPlanAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);
            if (context.MessageName == "Update" && target.Id != Guid.Empty)
                query.Criteria.AddCondition(SpendPlanAttributes.Id, ConditionOperator.NotEqual, target.Id);

            decimal siblingTotal = 0m;
            foreach (var sibling in service.RetrieveMultiple(query).Entities)
                foreach (var attr in SpendPlanAttributes.DecimalMonths)
                    siblingTotal += NumericHelper.ToDecimal(sibling.Contains(attr) ? sibling[attr] : null, 0m);

            var total = thisRowTotal + siblingTotal;
            if (total > resolved.Funded + Tolerance)
                throw new InvalidPluginExecutionException(
                    $"Planned spend for {resolved.Label} would total {total:C2}, which exceeds the " +
                    $"funded amount of {resolved.Funded:C2}. Reduce the monthly amounts so the plan " +
                    "does not exceed funding.");
            tracing.Trace($"Planned cap OK: {total} <= {resolved.Funded} (+{Tolerance}).");
        }

        // ── Planned / Adjusted rules ─────────────────────────────────────────

        /// <summary>
        /// Release-behavior Planned lock: a month's Planned amount cannot change from
        /// the first day of that month (current month included). Only months whose
        /// value really changes are checked, so null → 0 or a re-sent value passes.
        /// </summary>
        private static void EnforcePlannedMonthLocks(
            ITracingService tracing, Entity target, Entity preImage, Resolved resolved)
        {
            if (resolved.FiscalYear == null)
            {
                tracing.Trace("Fiscal year unknown; skipping Planned month lock.");
                return;
            }

            for (var idx = 0; idx < SpendPlanAttributes.DecimalMonths.Length; idx++)
            {
                var attr = SpendPlanAttributes.DecimalMonths[idx];
                if (!HasAttributeChanged(target, attr))
                    continue;

                var newValue = NumericHelper.ToDecimal(target[attr], 0m);
                var oldValue = preImage != null && preImage.Contains(attr)
                    ? NumericHelper.ToDecimal(preImage[attr], 0m) : 0m;
                if (Math.Abs(newValue - oldValue) < Tolerance)
                    continue;

                if (SpendPlanCalendar.MonthHasStarted(resolved.FiscalYear.Value, idx))
                    throw new InvalidPluginExecutionException(
                        $"{MonthLabel(idx)} has already started for FY {resolved.FiscalYear} — its " +
                        "Planned amount locks on the first day of the month. Record what was " +
                        "actually spent in the Actual row, or change the plan going forward on " +
                        "the Adjusted row.");
            }
        }

        /// <summary>
        /// Every month must be present and non-null. 0 is a valid value; blank is
        /// not. Applied on Create of Planned and Adjusted rows.
        /// </summary>
        private static void EnforceExplicitMonths(Entity target, string label)
        {
            var missing = SpendPlanAttributes.DecimalMonths
                .Select((attr, idx) => new { attr, idx })
                .Where(m => !HasValue(target, m.attr))
                .Select(m => MonthLabel(m.idx))
                .ToList();
            if (missing.Count == 0)
                return;

            throw new InvalidPluginExecutionException(
                $"A {label} spend plan must have an amount for all 12 months. Missing: " +
                $"{string.Join(", ", missing)}. Enter 0 for a month with no spending — a blank " +
                "month is not allowed.");
        }

        /// <summary>Planned and Adjusted amounts may not be negative.</summary>
        private static void EnforceNonNegative(Entity target, Entity preImage, string label)
        {
            for (var idx = 0; idx < SpendPlanAttributes.DecimalMonths.Length; idx++)
            {
                var attr = SpendPlanAttributes.DecimalMonths[idx];
                if (GetEffectiveDecimal(target, preImage, attr) < 0m)
                    throw new InvalidPluginExecutionException(
                        $"{label} spend for {MonthLabel(idx)} is negative. {label} amounts " +
                        "must be zero or more.");
            }
        }

        /// <summary>
        /// Adjusted-row rules:
        ///   Create  — must pair with an active Planned row and start equal to it,
        ///             month for month (the creator plugin and the cutover flow both
        ///             copy Planned exactly).
        ///   Update  — a month is editable until it ends (Eastern time), then
        ///             locked for every user; amounts are not negative; and the 12 Adjusted months must total exactly the
        ///             Funded amount of the anchor. Breakout: a month with an Actual
        ///             is locked too, whether or not it has ended, and the total is not enforced.
        /// </summary>
        private void EnforceAdjusted(
            IOrganizationService service, ITracingService tracing, IPluginExecutionContext context,
            Entity target, Entity preImage, Resolved resolved, EntityReference fcRef,
            bool isCreate, bool monthsChanged)
        {
            var planned = FindSibling(service, resolved, fcRef, SpendPlanRowTypeValues.Planned,
                SpendPlanAttributes.DecimalMonths);
            if (planned == null)
                throw new InvalidPluginExecutionException(isCreate
                    ? "An Adjusted spend plan row can only be created for an existing Planned row. " +
                      "Create the Planned plan first."
                    : "This Adjusted row has no active Planned row to balance against, so it " +
                      "cannot be changed. Contact a Checkbook Administrator.");

            if (isCreate)
            {
                foreach (var attr in SpendPlanAttributes.DecimalMonths)
                {
                    var adjusted = NumericHelper.ToDecimal(target[attr], 0m);
                    var plan = NumericHelper.ToDecimal(planned.Contains(attr) ? planned[attr] : null, 0m);
                    if (Math.Abs(adjusted - plan) > Tolerance)
                        throw new InvalidPluginExecutionException(
                            "A new Adjusted row must start equal to its Planned row, month for " +
                            "month. Adjust the months afterwards.");
                }
                return;
            }

            if (!monthsChanged)
                return;

            if (preImage == null)
                preImage = service.Retrieve(EntityNames.SpendPlan, target.Id,
                    new ColumnSet(SpendPlanAttributes.DecimalMonths));

            EnforceNonNegative(target, preImage, "Adjusted");

            // Balance: Σ Adjusted == Funded. (Planned is not the yardstick: when the Funded
            // amount changes after the plan exists, Planned stays put and the state
            // adjusts down or up to the new Funded amount.) Automation is exempt: the
            // Planned→Adjusted carry in SpendPlanAdjustedSync copies Planned, which may
            // legitimately differ from a since-changed Funded amount.
            if (HasNonWrapperAncestor(context))
            {
                tracing.Trace("Adjusted written by automation; month locks and Funded balance not applied.");
                return;
            }

            EnforceAdjustedMonthLocks(tracing, target, preImage, resolved);

            // Breakout: a month with an Actual (0 included) is locked and counts at its Actual.
            var actual = resolved.Mode == Mode.Breakout
                ? FindSibling(service, resolved, fcRef, SpendPlanRowTypeValues.Actual,
                    SpendPlanAttributes.DecimalMonths)
                : null;
            decimal adjustedTotal = 0m;
            for (var idx = 0; idx < SpendPlanAttributes.DecimalMonths.Length; idx++)
            {
                var attr = SpendPlanAttributes.DecimalMonths[idx];
                var amount = GetEffectiveDecimal(target, preImage, attr);
                if (actual == null || !HasValue(actual, attr))
                {
                    adjustedTotal += amount;
                    continue;
                }

                var stored = NumericHelper.ToDecimal(preImage.Contains(attr) ? preImage[attr] : null, 0m);
                if (Math.Abs(amount - stored) > Tolerance)
                    throw new InvalidPluginExecutionException(
                        $"Planned Adjustments for {MonthLabel(idx)} is locked because that month has " +
                        "an Actual amount. Change a month that has not ended and has no Actual instead.");
                adjustedTotal += NumericHelper.ToDecimal(actual[attr], 0m);
            }

            // Breakout may be saved with a deficit or surplus; the grid warns about it.
            var difference = adjustedTotal - resolved.Funded;
            if (resolved.Mode == Mode.Breakout)
            {
                tracing.Trace($"Breakout plan total {adjustedTotal}, funded {resolved.Funded} (difference {difference}).");
                return;
            }
            if (Math.Abs(difference) > Tolerance)
                throw new InvalidPluginExecutionException(
                    $"Planned Adjustments for {resolved.Label} would total {adjustedTotal:C2}, but the " +
                    $"Funded amount is {resolved.Funded:C2} (difference {difference:C2}). The Planned " +
                    "Adjustments total must equal the Funded amount.");

            tracing.Trace($"Adjusted balance OK: {adjustedTotal} == {resolved.Funded}.");
        }

        /// <summary>
        /// An Adjusted amount cannot change once its month has ended (the current month
        /// stays open). Only months whose value really changes are checked, so a re-sent
        /// value passes.
        /// </summary>
        private static void EnforceAdjustedMonthLocks(
            ITracingService tracing, Entity target, Entity preImage, Resolved resolved)
        {
            if (resolved.FiscalYear == null)
            {
                tracing.Trace("Fiscal year unknown; skipping Adjusted month lock.");
                return;
            }

            for (var idx = 0; idx < SpendPlanAttributes.DecimalMonths.Length; idx++)
            {
                var attr = SpendPlanAttributes.DecimalMonths[idx];
                if (!target.Contains(attr))
                    continue;

                var newValue = NumericHelper.ToDecimal(target[attr], 0m);
                var oldValue = NumericHelper.ToDecimal(preImage.Contains(attr) ? preImage[attr] : null, 0m);
                if (Math.Abs(newValue - oldValue) < Tolerance)
                    continue;

                if (SpendPlanCalendar.MonthHasEnded(resolved.FiscalYear.Value, idx))
                    throw new InvalidPluginExecutionException(
                        $"Planned Adjustments for {MonthLabel(idx)} is locked: {MonthLabel(idx)} has " +
                        $"ended for FY {resolved.FiscalYear}, and an adjustment locks when its month " +
                        "ends. Change the current or a later month instead.");
            }
        }

        /// <summary>
        /// The active row of the given type for the same anchor (and, for Breakout,
        /// the same Fund Center) as the row being validated — i.e. its Planned or
        /// Adjusted partner. Null when none exists.
        /// </summary>
        private static Entity FindSibling(
            IOrganizationService service, Resolved resolved, EntityReference fcRef, int rowType,
            string[] columns)
        {
            var query = new QueryExpression(EntityNames.SpendPlan)
            {
                TopCount = 1,
                ColumnSet = new ColumnSet(columns),
                NoLock = true,
                Criteria = new FilterExpression(LogicalOperator.And),
            };
            foreach (var c in resolved.AnchorConditions)
                query.Criteria.AddCondition(c);
            query.Criteria.AddCondition(SpendPlanAttributes.RowType, ConditionOperator.Equal, rowType);
            query.Criteria.AddCondition(SpendPlanAttributes.StateCode, ConditionOperator.Equal, StateCodeValues.Active);

            if (resolved.Mode == Mode.Breakout) // Fund Center is part of the breakout key (nullable)
                query.Criteria.AddCondition(fcRef == null
                    ? new ConditionExpression(SpendPlanAttributes.FundCenter, ConditionOperator.Null)
                    : new ConditionExpression(SpendPlanAttributes.FundCenter, ConditionOperator.Equal, fcRef.Id));

            return service.RetrieveMultiple(query).Entities.FirstOrDefault();
        }

        // ── Fiscal-year helpers ──────────────────────────────────────────────

        /// <summary>The PF's Prioritization (fiscal year + owning BU), or null when the PF has none.</summary>
        private static Entity RetrievePrio(IOrganizationService service, EntityReference prioRef)
        {
            if (prioRef == null) return null;
            return service.Retrieve(EntityNames.Prioritization, prioRef.Id,
                new ColumnSet(PrioritizationAttributes.FiscalYear, CommonAttributes.OwningBusinessUnit));
        }

        private static int? FyOf(Entity prio)
        {
            var fy = prio?.GetAttributeValue<OptionSetValue>(PrioritizationAttributes.FiscalYear)?.Value;
            return fy != null && fy >= 1990 && fy <= 2200 ? fy : null;
        }

        /// <summary>True when the FY month (0 = Oct … 11 = Sep) is fully past.</summary>
        private static bool MonthHasPassed(int fiscalYear, int monthIdx)
        {
            var calYear = monthIdx < 3 ? fiscalYear - 1 : fiscalYear;
            var monthNum = (monthIdx + 9) % 12 + 1;
            var monthEnd = new DateTime(calYear, monthNum, 1).AddMonths(1);
            return DateTime.UtcNow >= monthEnd;
        }

        private static string MonthLabel(int monthIdx)
        {
            string[] labels =
            {
                "October", "November", "December", "January", "February", "March",
                "April", "May", "June", "July", "August", "September",
            };
            return labels[monthIdx];
        }
    }
}
