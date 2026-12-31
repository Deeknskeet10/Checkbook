# Plugin Registration

How to register the `Checkbook_Plugins.dll` plugins against a Dataverse
environment using the **Plugin Registration Tool (PRT)**. PRT is the only
delivery mechanism — solution `.zip`s cannot carry step registrations for this
project (see `Checkbook/CLAUDE.md`).

This file is the source of truth for **what steps should exist** in any env
running these plugins. When you finish a registration session, walk the
verification checklist at the bottom and confirm every row is present.

The assembly currently ships **38 concrete plugin classes** (37 + the four
`LOATouchPropagator` subclasses minus the abstract base), grouped under
`Checkbook.Plugins.<folder>`. Deep-dive docs covering prerequisites, Custom
APIs, and smoke tests:
[`LOAs/REGISTRATION.md`](LOAs/REGISTRATION.md),
[`Distributions/REGISTRATION.md`](Distributions/REGISTRATION.md),
[`TurnIns/REGISTRATION.md`](TurnIns/REGISTRATION.md),
[`Naming/README.md`](Naming/README.md) (Prioritization naming + bulk rename),
and [`../docs/FundedAmountLock-Setup.md`](../docs/FundedAmountLock-Setup.md)
(Funded Amount lock: env var, Custom API, command button). Those docs assume
the canonical step tables below are authoritative.

---

## Prerequisites

- Plugin Registration Tool (ships with the [Power Platform CLI tools
  download](https://learn.microsoft.com/power-platform/developer/cli/reference/tools)
  or with the legacy `Microsoft.CrmSdk.XrmTooling.PluginRegistrationTool`
  NuGet package).
- A built copy of the assembly:
  ```bash
  cd Plugins && dotnet build -c Release
  # → bin/Release/net462/Checkbook_Plugins.dll
  ```
- A System Administrator (or Customizer) login for the target env.

---

## One-time: register the assembly

If `Checkbook_Plugins.dll` has never been registered in this env:

1. Launch PRT → **Create New Connection** → pick the env → **Login**.
2. **Register → Register New Assembly**.
3. Browse to `Plugins/bin/Release/net462/Checkbook_Plugins.dll`.
4. Step 2 — **Specify the location**: **Database** (default).
5. Step 2 — **Select the plugins** to register: leave all **38** checked.
6. Click **Register Selected Plugins**.

For subsequent code changes, use **Update Assembly** on the existing
`Checkbook_Plugins` row instead of re-registering — that preserves all step
registrations.

---

## Schema additions required (before deploying this build)

Four columns must be added to `book_turnin` in the maker portal before
registering the FundingEvent + Turn-In plugins below. The plugin code references
their schema names directly; the build will succeed without them, but at
runtime the Create / Update messages will fail.

| Column                  | Type                 | Default | Notes                                                                                  |
|-------------------------|----------------------|---------|----------------------------------------------------------------------------------------|
| `book_origin`           | Choice (option set)  | `State` | Values: **State** = `0`, **Sweep** = `1`. Distinguishes Kind A (state-submitted) from Kind B (sweep-created over-allocation tracker). |
| `book_afpamount`        | Decimal (2 decimals) | `0`     | AFP amount that will flow back to A18 on approval. Auto-populated by `TurnInAmountCalculator` for Kind A; written by `GenerateDistributions` for Kind B. |
| `book_allotmentamount`  | Decimal (2 decimals) | `0`     | Allotment amount that will flow back to A18 on approval. Same population sources as above. |
| `book_requiresbeapproval` | Two Options (Yes/No) | `No` | Derived flag driving the Turn-In BPF's BE-Approval branch. Kept in sync by `TurnInRequiresBEApprovalRecalc` on item Create/Update/Delete. Default **No**: a zero-item Turn-In (AFP-only / sweep-origin) is State-approved only, and the recalc never fires for it (no items), so the default must leave it off the BE path. The recalc flips it to **Yes** once an item lacking a Prioritization (RF-only) is added. ⚠ Change the column default from Yes→No in Dataverse to match. |

`book_newamount` keeps its existing schema; its semantic meaning narrows to
"TDP amount being returned (Kind A) or 0 (Kind B)" — no migration needed.

### State Swap schema

State Swap ships two new tables and a small additive change to `book_ledger`.
Full field-by-field spec is in [`../dist/SCHEMA-StateSwap.md`](../dist/SCHEMA-StateSwap.md).
Register the plugin steps below **after** these are created and published.

Required in the maker portal before enabling the State Swap steps:

| Item | Change |
|---|---|
| `book_stateswap` table (new) | Full attribute list in the schema doc §1. |
| `book_swapitem` table (new) | Full attribute list §2. Configure the 1:N from `book_stateswap` with **Share cascade = Cascade All** (§4) so item sharing follows the parent for items that exist when the swap is first shared. Items added *later* are shared per-row by `SwapItemAutoSharePlugin` (Cascade All is point-in-time and does not retroactively cover new children). |
| `book_ledger` (existing) | Add lookup `book_stateswap` → `book_stateswap` (peer of `book_turnin`, `book_realignment`). |
| `book_distributions` (existing) | Add lookup `book_stateswap` → `book_stateswap` (peer of `book_turnin`). Written by `SwapDistributionCreator` on BE approval; the swap-related Distribution views filter on it, and the `book_GenerateDistributions` reconcile treats swap-linked rows as immutable. |
| `book_distributions` (existing) | Add lookup `book_realignment` → `book_realignments` (peer of `book_turnin`, `book_stateswap`). Written by `RealignmentDistributionCreator` on approval of a non-same-Fund/SAG realignment; the realignment-related Distribution views filter on it, and the `book_GenerateDistributions` reconcile treats realignment-linked rows as immutable. |
| `book_ledgertype` option set (existing) | Relabel value `2` from **Add** to **Swap** (values stay Realignment=0, Turn-in=1, Swap=2, Cut=3). This corrects a pre-existing constants bug — `LedgerTypeValues` in this build now uses 0/1/2. Historical ledger rows previously written with `book_ledgertype = 100000001` / `100000002` should be backfilled to `0` / `1` if reporting on ledger type matters. |
| Owner teams per state | Names `{StateAbbr} - State Approver` and `{StateAbbr} - State Administrator` (e.g. `AL - State Approver`). One pair per state. `SwapAutoSharePlugin` looks them up by name and shares each swap with both teams. Missing teams are logged and skipped, not fatal. |
| Role privileges | Grant User-level Create/Read/Write/Delete/Append/AppendTo/Share on `book_stateswap` + `book_swapitem` to `Book - State Approver` and `Book - State Administrator`; Org-level Read to `Book - Budget Executor` and `Book - Read Only`; Org-level everything to `Book - Checkbook Administrator`. See schema doc §5.1. |

### Realignment approval schema (BPF replacement)

Ports the State-Swap approval control onto `book_realignments`: role/BU-gated
approvals + audit stamps + a PCF chevron replacing the BPF. Full
rollout/rollback: [`../dist/IMPLEMENTATION-RealignmentApprovalProcess.md`](../dist/IMPLEMENTATION-RealignmentApprovalProcess.md).
The existing `book_newstateapproved` / `book_bedecision` choice fields are
retained; add these audit/reason columns before deploying this build:

| Column | Type | Notes |
|---|---|---|
| `book_newstateapprovedby` | Lookup → `systemuser` | Stamped by `RealignmentValidator` on the State approval transition |
| `book_newstateapprovedon` | Date/Time | Stamped with the above |
| `book_bedecisionby` | Lookup → `systemuser` | Stamped on the BE approval transition |
| `book_bedecisionon` | Date/Time | Stamped with the above |
| `book_denialreason` | Multiple Lines of Text (2000) | Written by the approval PCF on deny |

Also: place `book_ARNGCheckbook.RealignmentApprovalProcess` on the
`book_realignments` form (on `book_name`), and retire the BPF
**Realignments - Review/Approve** + the business rules
**Realignments - SetStateApproval** / **Realignments - LockSameSAGFundField**.
Confirm the `book_approvals` option-set values (`Approved`/`Denied`) match the
`RealignmentBEDecisionValues` 0/1 assumption in the plugin + PCF.

### FY27 Spend Plan / Itemized Detail FC schema

The Itemized-Detail Fund Center + FY27 spend plan work (source in
`src/ARNGCheckbook`, also mirrored below for maker-portal deployment) adds:

| Item | Change |
|---|---|
| `book_itemizeddetails` (existing) | Add optional lookup `book_fundcenter` → `book_fundcenter`. Blank = state-level FC. Read by the ItemizedDetailsGrid PCF and the FY27 spend plan grid; no plugin requires it. |
| `book_spendplan` (existing) | Add lookup `book_prioritizationfunding` → `book_prioritizationfunding` (FY27 row anchor). `book_prioritization` + `book_lineofaccountingloa` are now **stamped** on FY27 Breakout rows by `SpendPlanValidator` (informational, for State views), so **delete** the single-column `book_uniquestatespendplan` alternate key — a Prio now has many rows (one per PF × FC × Row Type). Also: lookup `book_fundcenter` → `book_fundcenter` (null on per-RF rollup rows), Choice `book_rowtype` (**Planned** = `0`, **Actual** = `1`, **Adjusted** = `2` — added Dec 2026, see [`2027 Spend Plan.md`](../../2027%20Process/2027%20Spend%20Plan.md)), decimal twins `book_newoctober` … `book_newseptember` (12 columns, 2 decimals), calculated decimal `book_newspendplantotal` (sum of the 12 twins), and extend the `book_spendplantype` formula to treat PF-anchored rows as "Prioritization". |

Register the spend plan validator only after the `book_spendplan` changes
are published.

#### FY27 Spend Plan **modes** (Breakout / State-Rollup / Centrally Managed)

Extends the above so a Requirement's spend plan is maintained at the right
grain. Full rationale in
[`../dist/DESIGN-SpendPlanModes.md`](../dist/DESIGN-SpendPlanModes.md).

| Item | Change |
|---|---|
| `book_requirements` (existing) | Add Boolean `book_breakout` (default **false**). true ⇒ child Prios get individual (breakout) plans; false ⇒ their funded amounts roll up by State + Fund/SAG. Ignored when `book_national` (Centrally Managed) is set. |
| `book_prioritizationfunding` (existing) | Add Boolean `book_centrallymanaged`; Choice `book_spendplanmode` (**Breakout** = `0`, **State-Rollup** = `1`, **Central** = `2`); lookup `book_lineofaccounting` → `book_fundingline`. **All three are plugin-owned/read-only** — set by `PrioritizationFundingSpendPlanStamp`, kept in sync by the Requirement / RF cascades. |
| `book_spendplan` (existing) | Add Mode-A/C anchors + rollup: lookups `book_state` → `book_state`, `book_fund` → `book_fund`, `book_sag` → `book_sag`; FY `book_newfiscalyear` (same option set as elsewhere — stored explicitly on Mode-C rows); decimal `book_fundedamount` (the anchor's funded amount — on Mode-C rows the rollup written by `SpendPlanStateRollup`). Add an alternate key `(book_state, book_fund, book_sag, book_newfiscalyear, book_rowtype)` for Mode-C uniqueness. Extend the `book_spendplantype` formula with a leading branch: `If(!IsBlank(book_State) && !IsBlank(book_Fund), "State Rollup", …)`. Mode A anchors on the existing `book_requirementfunding` lookup (formula already yields "Requirement"). |

Anchor → mode map: `book_prioritizationfunding` set = **Breakout**;
`book_requirementfunding` set (with `book_rowtype`) = **Centrally Managed**;
`book_state`+`book_fund`+`book_sag` set = **State-Rollup**. Exactly one anchor
per row; the legacy `book_prioritization` / `book_requirement` /
`book_unfundedrequest` lookups stay empty on all FY27 rows.

Register the mode plugins only after these `book_spendplan` /
`book_prioritizationfunding` / `book_requirements` changes are published.

> **Retired (Aug 2026): the Itemized-Details FC lock.**
> `PrioritizationItemizedFundCenterDefault` and
> `PrioritizationFundCenterLockGuard` (which forced/locked the Prio FC to the
> state-level FC while active Itemized Details existed) were removed before
> ever being registered — states set the FC on their own Prioritizations;
> only centrally managed Requirements still push their FC onto Prios
> (`PrioritizationFundCenterBackfill` / `RequirementFundCenterCascade`).
> If either plugin was registered in an env from an older build, unregister
> its steps before updating the assembly.

---

## Environment variables required

| Variable                              | Type | Read by                                                  | Notes |
|---------------------------------------|------|----------------------------------------------------------|-------|
| `book_DistributionHoldingFundCenter`  | Text | `GenerateDistributionsPlugin` | See [`Distributions/REGISTRATION.md`](Distributions/REGISTRATION.md). The A18 record's GUID. |
| `book_TurnInCreditOPR`                | Text | `TurnInApprovalPlugin` (via `TurnInLOAResolver`)         | See [`TurnIns/REGISTRATION.md`](TurnIns/REGISTRATION.md). Required for FY27+ Turn-Ins. |
| `book_LockManualFundedEdits`          | Yes/No | `RequirementFundingFundedAmountLock` + `RequirementDetailFundingFundedAmountLock` + `PrioritizationFundingFundedAmountLock` + `PrioritizationFundedAmountLock` + `ItemizedDetailFundedAmountLock`; written by `ToggleFundedAmountLockPlugin` | See [`../docs/FundedAmountLock-Setup.md`](../docs/FundedAmountLock-Setup.md). Ships default `false`; toggled via the Admin Center button. Blocks manual **reductions** only (RF Funded, RD funding, FY27 junction amount, Prio rolled-up funded, itemized detail funded) — increases stay allowed; RF TDP stays editable down to Funded. |
| `book_LockSpendPlanEdits`             | Yes/No | `SpendPlanEditLockGuard`; written by `ToggleSpendPlanLockPlugin` | See [`../docs/SpendPlanLock-Setup.md`](../docs/SpendPlanLock-Setup.md). Ships default `false`; toggled via the Admin Center button. Blocks direct user create/update/delete of `book_spendplan`; system writes (roll-ups, cascades) and System Administrators pass. |
| `book_FreezePlannedSpendPlan`         | Yes/No | `SpendPlanValidator`, `SpendPlanPlannedLockGuard` | **Future Release switch**, default No (a missing variable counts as No). Yes = FY27 Planned becomes write-once: all 12 months required at creation, no edits, no delete or stand-alone deactivate. No = Planned keeps month-by-month entry with the first-day-of-month lock. Flip it only after the business confirms states have finished their plans. See [`2027 Spend Plan.md`](../../2027%20Process/2027%20Spend%20Plan.md). |
| `book_ARNGCheckbookLockSpendPlan`     | Yes/No | `SpendPlanValidator`, `SpendPlanPlannedLockGuard`, the spend plan grids | "ARNG Checkbook - Lock Spend Plan", default No (a missing variable counts as No). Yes = users cannot create, edit or delete the FY27 Planned line; System Administrators are exempt. No new steps: it uses the validator Create/Update and the guard Delete step. |
| `book_activeplanningfy`               | Text (integer) | `RequirementSpendPlanModeCascade`, `RequirementFundingLoaCascade`, `SpendPlanImmutabilityGuard`, `FiscalYearHelper` | The open planning FY (calendar year, e.g. `2027`). FYs below it are frozen. **Optional** — when unset, `FiscalYearHelper` falls back to the computed federal FY (Oct-start). |

---

## Custom APIs required

| Custom API                          | Plugin Type                                                     | Notes |
|-------------------------------------|------------------------------------------------------------------|-------|
| `book_GenerateLOAs`                 | `Checkbook.Plugins.LOAs.LOAGenerator`                            | See [`LOAs/REGISTRATION.md`](LOAs/REGISTRATION.md). |
| `book_GenerateDistributions`        | `Checkbook.Plugins.Distributions.GenerateDistributionsPlugin`    | See [`Distributions/REGISTRATION.md`](Distributions/REGISTRATION.md). |
| `book_ToggleFundedAmountLock`       | `Checkbook.Plugins.Admin.ToggleFundedAmountLockPlugin`           | Global, no inputs, output `IsLocked` (Boolean). Full spec in [`../docs/FundedAmountLock-Setup.md`](../docs/FundedAmountLock-Setup.md). |
| `book_ToggleSpendPlanLock`          | `Checkbook.Plugins.Admin.ToggleSpendPlanLockPlugin`             | Global, no inputs, output `IsLocked` (Boolean). Full spec in [`../docs/SpendPlanLock-Setup.md`](../docs/SpendPlanLock-Setup.md). |
| `book_CastVote`                     | `Checkbook.Plugins.Tickets.CastVotePlugin`                       | Global action. In `TicketId` (String), `Direction` (Integer ±1); out `NewScore`, `UserVote` (Integer). Full spec in [`Tickets/REGISTRATION.md`](Tickets/REGISTRATION.md). |

The Custom API record's **Plugin Type** field auto-wires the handler; no
separate SDK Message Processing Step is required beyond setting that field on
the Custom API.

---

## Steps to register

Each H3 below is one plugin class. Register every row in its table as a
separate SDK Message Processing Step. **Common PRT field values** for every
step unless noted otherwise:

- **Run in User's Context**: `Calling User`
- **Execution Order**: `1` unless the row states a **Rank** — same-rank steps
  on the same message/entity execute in nondeterministic order, so every
  documented Rank is load-bearing
- **Deployment**: `Server Only`
- **Description**: copy the row's *Notes* column

When a row says "**Requires PreImage**", register a pre-image with
**Name** = **Entity Alias** = `PreImage` containing the listed attributes.
Mode is **Synchronous** unless explicitly noted Async.

> ### Execution identity — how these steps authorize and read
>
> **Registration default is `Calling User`.** The code must not depend on that: a step may
> be registered under another identity in some environment (earlier environments ran several
> steps under an elevated generic account — Microsoft CDS / service account with admin
> roles), and the plugins must behave correctly either way. Two rules make that true:
>
> **1. Authorize on the acting user, never on `context.UserId`.**
> - `context.UserId` is the step's *execution identity*: the calling user, or the service
>   account if the step is registered to run as one. A service account holds admin roles and
>   sits in no state owner team / state BU, so authorizing against it silently rubber-stamps
>   every role gate and makes cross-state BU-scope checks
>   (`StateMembershipHelper.IsUserInStateBU`) pass as "admin" and skip entirely.
> - `context.InitiatingUserId` is the **actual user** — every role / team / BU authorization
>   check must use it. This bit the Turn-In "states must turn in through a Prioritization"
>   rule and the Realignment/Swap cross-state guards (gated on `context.UserId`, so they
>   failed open). Fixed 2026-09-17: `TurnInValidator`, `RealignmentValidator` and
>   `SwapValidator` use `InitiatingUserId`; newer plugins (`DeactivationRoleGuard`,
>   `ToggleFundedAmountLockPlugin`, `ToggleSpendPlanLockPlugin`, `CastVotePlugin`) already do.
>   **When adding a role/BU check, use `InitiatingUserId`.**
>
> **2. Cross-state reads use `ElevatedService`, not a registration setting.** A State Swap
> leg spans two states, and each state's Prioritization Funding / Prioritization / Itemized
> Detail rows are owned by its own business unit, so a calling user cannot read the other
> side (the query returns nothing, e.g. "Could not load the debit Prioritization Funding").
> The few swap lookups that need it — `SwapPfContext.Load`, the overdraw read in
> `SwapValidator`, the itemized-detail read in `SwapRules`, the FY26 Prioritization read in
> `SwapItemDerivedFieldsPlugin` — go through `Helpers/ElevatedService.OrElse(service)`, a
> **read-only SYSTEM-context** service (`CreateOrganizationService(null)`) that ships inside
> the DLL. Nothing to configure per environment (a "Run in User's Context" user is a
> per-environment record ID and does not travel with a solution). Use `OrElse` only for reads
> whose result is then validated.
>
> **3. Financial postings use `ElevatedService.ForAuthorizedPosting`.** No user role has Create on
> `book_ledger` (only System Administrator), so a plugin that posts Ledgers / TDP / funding /
> Distributions on an approval must post as SYSTEM — but **only after authorizing the acting
> user itself** on `InitiatingUserId`, so the elevation never depends on another step (e.g. a
> pre-op validator) being registered. Applied in `SwapApprovalPlugin` (BE approval: re-checks
> Budget Executor / Checkbook Administrator, then posts) and `TurnInApprovalPlugin` (re-runs
> `TurnInValidator.EnforceApprovalRoles`, then posts; the ARNG holding-LOA lookup in
> `TurnInLOAResolver` also reads as SYSTEM and names the near-miss LOAs when nothing matches).
> `RealignmentProcessor` does the same (re-runs `RealignmentValidator.EnforceApprovalRoles`,
> including the debiting-state BU scope, then posts). Denials write no Ledgers and stay on the
> calling user.
>
> **Column security:** users also need access to the secured funding columns
> (`book_newfundedamounttdp`, `book_fundedamount`, `book_validatedamount`,
> `book_requestedamount`, …). Add each state's owner teams to the column security profile, or
> Prioritization pickers and funded amounts load empty.

---

## Validation

### `Checkbook.Plugins.Validation.DeactivationRoleGuard`

Blocks deactivation (`statecode` → Inactive) of any `book_*` record unless the
initiating user holds **Book - State Administrator**,
**Book - Checkbook Administrator**, or **System Administrator** (the platform
role — so the cascade-deactivation flows keep working under a service-account
connection). Automated deactivations pass through:
pipeline depth > 1 (our own plugins, e.g. `TurnInDeactivator`) and Updates
with a surviving parent context (Custom APIs). Platform wrappers
(`SetState`, `SetStateDynamicEntity`, `ExecuteMultiple`,
`ExecuteTransaction`) do **not** count as automated — grid bulk-deactivate
and legacy SetState clients are direct user actions and are still gated.

This is a **global step** — in the PRT leave **Primary Entity** blank
(`none`). Global steps cannot have filtering attributes or images; the plugin
exits immediately unless Target carries `statecode = 1` on a `book_*` table.

| # | Message | Primary entity | Stage          | Mode | Filtering attributes | Notes |
|---|---------|----------------|----------------|------|----------------------|-------|
| 1 | Update  | *(none — global)* | Pre-Validation | Sync | *(n/a on global steps)* | Rank **1**. No images. Fires for every Update org-wide; guards only `book_*` deactivations by non-admin users. |

### `Checkbook.Plugins.Validation.FundingEventValidator`

Enforces (A) no two same-type Funding Events with overlapping date ranges and
(B) Allotment percentage ≤ AFP percentage per `(Fund, PG/SAG)` per date.

| # | Message | Primary entity         | Stage          | Mode | Filtering attributes                                                                 | Notes |
|---|---------|------------------------|----------------|------|--------------------------------------------------------------------------------------|-------|
| 1 | Create  | `book_fundingevent`    | Pre-Operation  | Sync | *(none)*                                                                             | Validates own dates + type vs siblings. |
| 2 | Update  | `book_fundingevent`    | Pre-Operation  | Sync | `book_fundingtype, book_startdate, book_enddate, statecode`                          | Re-validates on any range/type change. **Requires PreImage** (`book_name, book_fundingtype, book_startdate, book_enddate, statecode`). |
| 3 | Create  | `book_fundingdetails`  | Pre-Operation  | Sync | *(none)*                                                                             | Validates Allotment ≤ AFP for the new row. |
| 4 | Update  | `book_fundingdetails`  | Pre-Operation  | Sync | `book_distributionpercentage, book_fund, book_pgsag, book_fundingevent, statecode`   | Re-validates on pct / fund / PG change. **Requires PreImage** (`book_fundingevent, book_fund, book_pgsag, book_distributionpercentage, statecode`). |

### `Checkbook.Plugins.Validation.PrioritizationFundedAmountLock`

When the `book_LockManualFundedEdits` env var is `true`, blocks direct
**reductions** of `book_newfundedamounttdp` on `book_prioritization` —
increases and no-op writes are always allowed. A reduction passes only when
the update comes from an authorized parent operation (Turn-In / Realignment /
State Swap approval, `book_GenerateDistributions`, or a roll-up recompute
triggered from `book_prioritizationfunding` / `book_itemizeddetails` — all
detected by walking `context.ParentContext`). Shares its logic with
`RequirementFundingFundedAmountLock` and `PrioritizationFundingFundedAmountLock` via
`FundedAmountLockBase`. This guard covers **FY26 direct Prio-form edits and
single-RF FY27 Prio-form edits**; the FY27 junction path is covered by
`PrioritizationFundingFundedAmountLock` (the junction is an authorized
roll-up ancestor here, so this guard cannot see a direct junction reduction).
Full setup (env var, Custom API, command button):
[`../docs/FundedAmountLock-Setup.md`](../docs/FundedAmountLock-Setup.md).

| # | Message | Primary entity        | Stage          | Mode | Filtering attributes         | Notes |
|---|---------|-----------------------|----------------|------|------------------------------|-------|
| 1 | Update  | `book_prioritization` | Pre-Operation  | Sync | `book_newfundedamounttdp`    | Rank **10** — must run before the other Pre-Op Update validators, so those must be registered at a HIGHER rank (Dataverse runs lower ranks first; see "Rank order" below). **Requires PreImage** (`book_newfundedamounttdp`) — falls back to a Retrieve if the image is missing. |

### `Checkbook.Plugins.Validation.PrioritizationFundingApprovalGuard`

Enforces the invariant **funding ⟹ NPM Review**: a Prioritization may only hold
funding (`book_newfundedamounttdp`) while `book_approvalstatus == 4` (NPM
Review). Two concerns in one Pre-Op step:

1. **Block funding a not-yet-approved Prio** — rejects any *increase* to
   `book_newfundedamounttdp` when the effective approval status is not NPM
   Review (message: *"Funding can only be applied to a Prioritization that is in
   NPM Review…"*). Universal backstop across FY26 (the funding grid's direct
   field write) and FY27 (the junction roll-up write into the same field). **No**
   realignment / turn-in / state-swap carve-out — crediting a pending Prio from
   any tool is exactly what this blocks.
2. **Strip funding on pull-back** — when a State recalls a Prio out of NPM Review
   (pre-image status == 4 → new status != 4) while it still holds funding, folds
   a `book_newfundedamounttdp = 0` write into the same Update so the money
   returns to the parent RF via the Post-Op `PrioritizationRollupToRequirementFunding`
   recalc. Keys on the **pre-image** status, so FC/State-Review rejections
   (status 1/2 → 0, never funded) are untouched. The client modal in
   `book_checkbookButtons` (case 4 / `returnToStatePM`) warns the user first;
   this step is the guaranteed enforcement for bulk-edit / Web API paths.

Why it matters: `RF.FundedAmount` rolls up only FinalApproved (status 4) child
Prios (`FundingRollupHelper`) while `RF.TDP` is not approval-filtered, so
a Prio holding funding below status 4 is invisible to the roll-up and surfaces
as a phantom `TDP − Funded` gap on the parent RF.

FY27 caveat: funding physically lives on `book_prioritizationfunding` junction
rows there, so zeroing the rolled-up field alone would be restored by the next
junction roll-up — FY27 pull-backs additionally need the junction rows cleared
— done by `PrioritizationPullbackFundingCleanup` (post-op), while the junction-side
funding gate lives in `PrioritizationFundingGuard`.

| # | Message | Primary entity        | Stage          | Mode | Filtering attributes                        | Notes |
|---|---------|-----------------------|----------------|------|---------------------------------------------|-------|
| 1 | Create  | `book_prioritization` | Pre-Operation  | Sync | *(none)*                                    | Blocks creating a funded Prio below NPM Review. Order **before** `PrioritizationFundingValidator`. |
| 2 | Update  | `book_prioritization` | Pre-Operation  | Sync | `book_newfundedamounttdp, book_approvalstatus` | Rank **15** — after the reduction lock (10), before `PrioritizationFundingValidator`, so register the validator at rank 20 (lower ranks run first). **Requires PreImage** (`book_newfundedamounttdp, book_approvalstatus`). |

### `Checkbook.Plugins.Validation.PrioritizationFundingValidator`

Enforces RF TDP cap + LOA TDP allocation when a Prioritization's
`book_newfundedamounttdp` changes. Sibling sum of FINAL-APPROVED + ACTIVE
Prios under the parent RF must not exceed RF.TDP, and the resulting total
must not exceed the LOA's allocated TDP cap. Validated amounts are NOT
checked by this plugin (an earlier revision fetched them but never validated;
that dead code has been removed — do not re-add `book_validatedamount` to the
filter).

**Cap is enforced on INCREASES only** (`newFunded > oldFunded`; a Create is an
increase from 0). A reduction — or an update that leaves Funded unchanged —
can never push the RF total further over its cap, so it is always allowed even
if the total is still over cap. This is required because the plugin fires once
per Prioritization Update, but a grid save that rebalances two or more Prios is
only valid in aggregate: when the first row is validated the siblings still
hold their pre-save (higher) values, so the proposed total reflects only this
one row's change. If the RF is already over-cap (e.g. negative Withholding from
a Turn-In), no single reduction could get the per-row proposed total back under
the cap and every row's save would be rejected. Allowing reductions
unconditionally lets a user rebalance back into compliance while still blocking
genuine over-allocation (always an increase). The Itemized funding path inherits
this for free — an Itemized-detail reduction rolls a *lower* `book_newfundedamounttdp`
onto the Prio via `PrioritizationItemizedRollup`, which the validator sees as a
decrease and skips. The FY27 grid (`PrioritizationFundingGrid`) also orders its
writes decreases-first so a mixed increase/decrease save lands all reductions —
freeing headroom — before any increase is validated.

Skips entirely when an ancestor context is an Update on `book_turnin`,
`book_realignments`, or `book_stateswap` (recursive parent walk, same
pattern as `RequirementFundingTDPValidator`). Those orchestrators own their
own pre-op overdraw validation, and their funding deltas create intermediate
states that would otherwise fail the absolute checks here — e.g. a State
Swap reduces debit-side RF TDP only *after* the credit-side Prio update, and
a same-LOA swap item never grows the LOA total. No registration change: the
bypass is code-level, not a step filter.

| # | Message | Primary entity        | Stage          | Mode | Filtering attributes                                                                       | Notes |
|---|---------|-----------------------|----------------|------|----------------------------------------------------------------------------------------------|-------|
| 1 | Create  | `book_prioritization` | Pre-Operation  | Sync | *(none)*                                                                                   | Initial validation of a new Prio against its parent RF + LOA. |
| 2 | Update  | `book_prioritization` | Pre-Operation  | Sync | `book_newfundedamounttdp, book_requirementfunding, book_approvalstatus, statecode`         | Re-validates on funded/parent/approval change. **Requires PreImage** (`book_newfundedamounttdp, book_requirementfunding`). Envs registered from an older revision may still carry `book_validatedamount` in the filter — harmless, but remove it on the next registration pass. |

### `Checkbook.Plugins.Validation.PrioritizationFundingGuard`

Pre-op guard for the `book_prioritizationfunding` junction. Enforces both
parents present + same Requirement + same FY + unique `(Prio, RF)` pair + sum
of active junction FundedAmount on the RF ≤ RF.TDP + **funding only on an
NPM-Review Prio** (FY27 mirror of `PrioritizationFundingApprovalGuard`: a
funded-amount *increase* is rejected unless the parent Prioritization is in NPM
Review — reductions and the pull-back deactivation stay allowed).

The RF.TDP cap is enforced by the shared `JunctionGuard.EnforceTDPCap` helper
and, like the approval check, fires **on INCREASES only** — `newFunded` vs. what the row
contributed to THIS RF before the save (0 for a Create, a move from another RF, or a
reactivation).
A junction reduction can never push the RF total further over cap, so it is
always allowed — this is what lets the FY27 `PrioritizationFundingGrid` rebalance
allocations across RFs (pull funding off one, add to another) when the RF is
momentarily at/over cap between per-row writes, and lets a state reduce a
junction to remediate a negative Withholding. Same fix and rationale as
`PrioritizationFundingValidator` above. Because `EnforceTDPCap` is shared, the
`book_requirementdetailfunding` junction (`RequirementDetailFundingGuard`)
inherits the identical increase-only behavior. Autopopulates
`book_name` on Create when blank. On Create, also **aligns `ownerid` to the
parent Prioritization's owner** when the caller didn't set one — NPM creates
these rows in the national BU, but States read them at BU/parent-BU depth, and
Dataverse BU-hierarchy read only reaches downward, so the row is reassigned to
its (State-user-owned) parent Prioritization's owner to land it in the State's
BU. No step/PreImage change — same Create step; the guard reads `ownerid` from
the parent it already retrieves. Runs with system privileges, so no `prvAssign`
elevation needed.

| # | Message | Primary entity                | Stage          | Mode | Filtering attributes                                                                       | Notes |
|---|---------|-------------------------------|----------------|------|--------------------------------------------------------------------------------------------|-------|
| 1 | Create  | `book_prioritizationfunding`  | Pre-Operation  | Sync | *(none)*                                                                                   | Validates new junction + autopops name + aligns `ownerid` to parent Prio's owner. |
| 2 | Update  | `book_prioritizationfunding`  | Pre-Operation  | Sync | `book_prioritization, book_requirementfunding, book_fundedamount, book_validatedamount, statecode` | Re-validates on amount, parent or state change (a reactivation / move to another RF is checked as a full increase; deactivation is always allowed). **Requires PreImage** (same five attrs). ⚠ `statecode` added 2026-10-16 — update the step in PRT. |

> **FY27 reconciliation cap (2026-10-06, no new step):** the guard now also rejects a junction
> write that would make **Σ active PF.funded for the Prioritization exceed the Prio's funded
> total** — but only when the Prio is **Itemized** (Σ ItemizedDetails is the authoritative total
> the junctions distribute). **Funded only — Validated is not reconciled (may exceed Funded).**
> Direct-mode Prios have no independent item total
> (`PrioritizationFundingRollup` makes Prio.funded = Σ PF) so the cap is a no-op there.
> Under-allocation stays allowed (incomplete) — the grid blocks leaving it unbalanced.
> See `docs/Prioritization-Funding-Reconciliation.md`.

### `Checkbook.Plugins.Validation.FundingRequiresRequirementFundingGuard`

FY27 funding-reconciliation precondition (decision #7). Populating Validated/Funded — on a
`book_itemizeddetails` row (Itemized mode) or directly on the `book_prioritization` (Direct mode) —
requires **≥1 active `book_requirementfunding`** for the Prio's (Requirement, Fiscal Year). This
guarantees a funding source exists (and, when it is the only one, `PrioritizationSingleRfAutoAllocate`
materializes the junction so the allocation is always balanced). Only enforces that **one** exists;
the UI gives a soft notice to identify all sources up front. Gated to **Depth == 1** (originating
user/API write) so nested rollup/auto-allocate/orchestrator writes are never blocked. Resolves the
Requirement/FY via a Retrieve of the committed row when a funded-only Update omits them (no PreImage).

| # | Message | Primary entity           | Stage          | Mode | Filtering attributes                        | Notes |
|---|---------|--------------------------|----------------|------|---------------------------------------------|-------|
| 1 | Update  | `book_itemizeddetails`   | Pre-Operation  | Sync | `book_fundedamount, book_validatedamount`   | Blocks funding a detail when its Prio's Requirement has no RF for the FY. No PreImage (Retrieve fallback). |
| 2 | Update  | `book_prioritization`    | Pre-Operation  | Sync | `book_newfundedamounttdp, book_validatedamount` | Direct-mode analog on the Prio total. No PreImage (Retrieve fallback). |

### `Checkbook.Plugins.Validation.PrioritizationPullbackFundingCleanup`

FY27 companion to `PrioritizationFundingApprovalGuard`'s pull-back strip. When a
Prioritization is recalled out of NPM Review (pre-image status == 4 → new status
!= 4), its FY27 funding lives on `book_prioritizationfunding` junction rows —
zeroing the rolled-up `book_newfundedamounttdp` alone would be restored by the
next junction roll-up. This Post-Op step **deactivates the Prio's active
junction rows** so the funding truly returns to the parent RF(s); the junction
statecode change fires `PrioritizationFundingRollup`, which recomputes both the
Prio and RF funded totals. No-op for FY26 Prios (no junction rows). Keys on the
**pre-image** status so FC/State-Review rejections are ignored.

| # | Message | Primary entity        | Stage           | Mode | Filtering attributes | Notes |
|---|---------|-----------------------|-----------------|------|----------------------|-------|
| 1 | Update  | `book_prioritization` | Post-Operation  | Sync | `book_approvalstatus` | Deactivates active junction funding rows on pull-back out of NPM Review. **Requires PreImage** (`book_approvalstatus`). |

### `Checkbook.Plugins.Validation.RealignmentValidator`

Two-approval (State + BE Decision) gate on Realignment Update. Determines
when each approval is required based on the realignment shape (RF-level vs
Prio-to-Prio, Same Fund/SAG vs Cross-Fund/SAG). Throws on missing approvals.

As of the State-Swap-parity work (`IMPLEMENTATION-RealignmentApprovalProcess.md`),
it also **role-gates and stamps** every approval/denial transition — the
"control" gained when the BPF was retired:
- A **State stage** action (approve or deny `book_newstateapproved`) requires
  `Book - State Approver` / `Book - State Administrator` /
  `Book - Checkbook Administrator`, scoped (non-admins) to the **debiting
  state's** BU via `StateMembershipHelper.IsUserInStateBU`. The debiting state is
  read live: realignment → `book_debitedprioritization` → `book_state`.
- A **BE stage** action (approve or deny `book_bedecision`) requires
  `Book - Budget Executor` / `Book - Checkbook Administrator`.
- On each transition to Approved it stamps `book_newstateapprovedby/on` /
  `book_bedecisionby/on` (initiating user + UtcNow) via pre-op target mutation.
- **National (RF-level, no Prioritizations) chain, FY27+ only** (`IsOprApprovalChain`: fiscal year = `book_newfiscalyear`, else `book_fiscalyear`; FY ≤ 26 or blank = legacy, which keeps BE Decision only; RI/CSOR decisions on a legacy or State-path realignment are rejected) — no State stage: RI
  (`book_ridecision`, `Book - Resource Integrator`) → CSOR (`book_csordecision`,
  `Book - HQ`) → BE (`book_bedecision`) **only when Fund or SAG differs**.
  Checkbook Administrator may act on any stage; RI/CSOR are not BU-scoped. CSOR
  requires RI approved; BE requires RI + CSOR approved and is rejected on a
  same-Fund+SAG realignment; a State approval on an RF-level realignment is
  rejected. RI/CSOR/BE can each deny. Stamps `book_ridecisionby/on` and
  `book_csordecisionby/on`. The four decision columns use the global
  `book_approval` option set (Approved=0, Denied=1). `RealignmentProcessor`
  executes on CSOR approval (same Fund+SAG) or BE approval (otherwise).

**Centrally Managed block:** every approval (not denial) is rejected when any
Requirement behind the realignment's parent lookups or active items has
`book_national` = Yes, on both paths and in every fiscal year. This covers
drafts and records created outside the RealignmentBuilder, which hides these
items. Code only: no change to the step registration below.

Mirrors `StateSwaps/SwapValidator.EnforceApprovalRoles` + `StampApproval`. The
approval PCF `book_ARNGCheckbook.RealignmentApprovalProcess` mirrors these
checks in the UI but this plugin is the authoritative boundary. Denials carry
their reason in `book_denialreason` (written by the PCF); the validator does not
require one. **New columns** (maker portal): `book_newstateapprovedby`,
`book_newstateapprovedon`, `book_bedecisionby`, `book_bedecisionon`,
`book_denialreason`.

| # | Message | Primary entity      | Stage          | Mode | Filtering attributes                  | Notes |
|---|---------|---------------------|----------------|------|---------------------------------------|-------|
| 1 | Update  | `book_realignments` | Pre-Operation  | Sync | `book_newstateapproved, book_bedecision, book_ridecision, book_csordecision` | Triggers on approval **and denial** transitions. **Requires PreImage** (same four attrs). ⚠ `book_ridecision, book_csordecision` added for the National chain — **update the step's filtering attributes and PreImage in PRT**. The debit-prio → state read and the RI/CSOR prerequisite read are live Retrieves; stamps mutate the target. |

### `Checkbook.Plugins.Validation.RequirementDetailFundingGuard`

Pre-op guard for the `book_requirementdetailfunding` junction enforcing the
Prio XOR RD-direct-funding invariant at the Requirement level. Also rejects
new Prioritizations on a Requirement that already has active RD-direct
funding.

Shares the `JunctionGuard.EnforceTDPCap` helper with `PrioritizationFundingGuard`,
so its RF.TDP cap fires **on INCREASES only** (`newFunded > oldFunded`) —
reductions are always allowed even when the RF is over cap. See the
`PrioritizationFundingGuard` note above for the rationale.

| # | Message | Primary entity                    | Stage          | Mode | Filtering attributes                                                                              | Notes |
|---|---------|-----------------------------------|----------------|------|---------------------------------------------------------------------------------------------------|-------|
| 1 | Create  | `book_requirementdetailfunding`   | Pre-Operation  | Sync | *(none)*                                                                                          | Validates junction parents, XOR, uniqueness, RF.TDP cap; autopops name. |
| 2 | Update  | `book_requirementdetailfunding`   | Pre-Operation  | Sync | `book_requirementdetail, book_requirementfunding, book_fundedamount, book_validatedamount, statecode` | Re-validates on amount, parent or state change (reactivation / RF move = full increase; deactivation always allowed). **Requires PreImage** (same five attrs). ⚠ `statecode` added 2026-10-16 — update the step in PRT. |
| 3 | Create  | `book_prioritization`             | Pre-Operation  | Sync | *(none)*                                                                                          | Rank **20** (after `PrioritizationFundCenterBackfill` at 10, before `PrioritizationNameSetter` at 30). Rejects new Prio if its Requirement already has active RD-direct funding. |

### `Checkbook.Plugins.Validation.RequirementDetailFundingFundedAmountLock`

RD-direct-funding sibling of the funded locks (`FundedAmountLockBase`). When
`book_LockManualFundedEdits` is `true`, blocks direct **reductions** of
`book_requirementdetailfunding.book_fundedamount` — increases and no-op writes
are always allowed. `RequirementFundingFundedAmountLock` authorizes this entity
as a roll-up ancestor, so a manual RD funding reduction can only be blocked here.
Leaf field, so only the base authorized ancestors apply: Turn-Ins / Realignments /
State Swaps / the Distribution generator. **Added 2026-10-14.**

| # | Message | Primary entity                  | Stage          | Mode | Filtering attributes | Notes |
|---|---------|---------------------------------|----------------|------|----------------------|-------|
| 1 | Update  | `book_requirementdetailfunding` | Pre-Operation  | Sync | `book_fundedamount`  | Rank **10** — must run before `RequirementDetailFundingGuard`, so register that guard at rank 20 (lower ranks run first). **PreImage** `PreImage` (`book_fundedamount`). |

### `Checkbook.Plugins.Validation.RequirementFundingFundedAmountLock`

Requirement Funding sibling of `PrioritizationFundedAmountLock` (both inherit
`FundedAmountLockBase`). When the `book_LockManualFundedEdits` env var is
`true`, blocks direct **reductions** of `book_newfundedamount` (Funded Amount)
on `book_requirementfunding` — increases and no-op writes are always allowed.
**RF TDP is not locked**: it can move up or down, and `RequirementFundingTDPValidator`
(Funded ≤ TDP) keeps a TDP reduction within the available Withholding
(TDP − Funded). Authorized ancestors: the four funding tools + the Distribution
generator, plus the roll-up sources that recompute RF Funded via
`FundingRollupHelper.RecalculateRFFunded` — `book_prioritization`,
`book_prioritizationfunding`, `book_requirementdetailfunding` (Create / Update /
Delete). Full setup:
[`../docs/FundedAmountLock-Setup.md`](../docs/FundedAmountLock-Setup.md).

> **Migration (2026-10-14):** this replaces `RequirementFundingTDPLock` (which
> guarded `book_newtdp`). Un-register that step before registering this one —
> its plugin type no longer exists in the DLL.

| # | Message | Primary entity            | Stage          | Mode | Filtering attributes   | Notes |
|---|---------|---------------------------|----------------|------|------------------------|-------|
| 1 | Update  | `book_requirementfunding` | Pre-Operation  | Sync | `book_newfundedamount` | Rank **10** — must run before `RequirementFundingTDPValidator`, so register that validator at rank 20 (lower ranks run first). **Requires PreImage** (`book_newfundedamount`) — falls back to a Retrieve if the image is missing. |

### `Checkbook.Plugins.Validation.ItemizedDetailFundedAmountLock`

Itemized-detail sibling of the funded locks (`FundedAmountLockBase`). When
`book_LockManualFundedEdits` is `true`, blocks direct **reductions** of
`book_itemizeddetails.book_fundedamount` — the per-detail funded the NPM enters, the
authoritative total for an Itemized Prioritization (see
[`../docs/Prioritization-Funding-Reconciliation.md`](../docs/Prioritization-Funding-Reconciliation.md)).
Leaf field (nothing rolls up into it), so only the base authorized ancestors apply:
Turn-Ins / Realignments / State Swaps / the Distribution generator. **Added 2026-10-06**
to close the gap where detail funded could be reduced directly even with the toggle on.

| # | Message | Primary entity          | Stage          | Mode | Filtering attributes | Notes |
|---|---------|-------------------------|----------------|------|----------------------|-------|
| 1 | Update  | `book_itemizeddetails`  | Pre-Operation  | Sync | `book_fundedamount`  | Rank 10 (before PrioritizationItemizedRollup). **PreImage** `PreImage` (`book_fundedamount`). |

### `Checkbook.Plugins.Validation.PrioritizationFundingFundedAmountLock`

FY27 junction sibling of `PrioritizationFundedAmountLock` (both inherit
`FundedAmountLockBase`). When the `book_LockManualFundedEdits` env var is
`true`, blocks direct **reductions** of `book_fundedamount` on
`book_prioritizationfunding` — increases and no-op writes are always allowed.
For FY27+, a Prio's funding lives on these junction rows (edited in the
PrioritizationFundingGrid) and rolls up to the Prio's `book_newfundedamounttdp`;
the Prio-level guard authorizes the junction as a roll-up ancestor, so a direct
junction reduction can only be blocked here. The junction amount is a leaf, so
the only authorized ancestors are the four funding tools + the Distribution
generator (all via the base). Full setup:
[`../docs/FundedAmountLock-Setup.md`](../docs/FundedAmountLock-Setup.md).

| # | Message | Primary entity               | Stage          | Mode | Filtering attributes | Notes |
|---|---------|------------------------------|----------------|------|----------------------|-------|
| 1 | Update  | `book_prioritizationfunding` | Pre-Operation  | Sync | `book_fundedamount`  | Rank **10** — must run before `PrioritizationFundingGuard` so users get the lock message, not a cap error; register the guard at rank 20 (lower ranks run first). **Requires PreImage** (`book_fundedamount`) — falls back to a Retrieve if the image is missing. |

### `Checkbook.Plugins.Validation.RequirementFundingTDPValidator`

Enforces TDP ≥ 0, FundedAmount ≥ 0, FundedAmount ≤ TDP, and (when TDP changes
or FundedAmount changes on a leaf RF) the LOA TDP allocation cap. Skips the
LOA-allocation check when the update is mid-realignment (detected by walking
`context.ParentContext`).

| # | Message | Primary entity            | Stage          | Mode | Filtering attributes                                                              | Notes |
|---|---------|---------------------------|----------------|------|-----------------------------------------------------------------------------------|-------|
| 1 | Create  | `book_requirementfunding` | Pre-Operation  | Sync | *(none)*                                                                          | Validates new RF against its LOA. |
| 2 | Update  | `book_requirementfunding` | Pre-Operation  | Sync | `book_newtdp, book_newfundedamount, book_lineofaccounting`                              | Re-validates on TDP / Funded / LOA change. **Requires PreImage** (`book_newtdp, book_newfundedamount, book_lineofaccounting`). |

### `Checkbook.Plugins.Validation.SpendPlanValidator`

Guards FY27+ spend plan rows across all three anchor modes — **Breakout**
(`book_prioritizationfunding`), **Centrally Managed** (`book_requirementfunding`
+ `book_rowtype`), and **State-Rollup** (`book_state`+`book_fund`+`book_sag` +
`book_newfiscalyear`). Legacy rows (Prio / Requirement / UFR anchored, no FY27
marker) pass through untouched. Enforces: (1) **anchor exclusivity** — exactly
one anchor, and none of the legacy `book_requirement` / `book_unfundedrequest`
lookups (`book_prioritization` is now **allowed** on FY27 rows as a stamp — see
below); (2) **one active row per anchor +
Row Type** (Breakout also keys on Fund Center); (3) **Planned** — active Planned rows for the anchor may not exceed funded
(Breakout vs PF funded, Central vs RF `book_newfundedamount`, State-Rollup vs
the row's stored `book_fundedamount` bucket rollup); equality NOT required.
Two modes, chosen by the **`book_FreezePlannedSpendPlan`** environment variable
(Yes/No, default **No**; a missing variable counts as No):
**No (release 1)** — original behavior: entered month by month, blank months
allowed, and a month's Planned locks from its **first day** (current month and
earlier frozen; judged in Eastern time). **Yes (Future Release)** — entered
**once, in full**: all 12 months required on Create (0 valid, blank rejected),
none negative, **no** month lock on creation (a late plan covers the whole
year), and Planned frozen afterwards by `SpendPlanPlannedLockGuard`;
(4) **Adjusted** (`book_rowtype = 2`) — must pair with an active Planned row of
the same anchor (and Fund Center for Breakout); on Create it must equal Planned
month for month; on Update a month is editable until it **ends** (Eastern time,
`SpendPlanCalendar`; past months locked for every user, automation exempt), amounts are non-negative, and **Σ Adjusted must equal
the Funded amount** on every save. Actual is not checked against Adjusted;
**Breakout plans override (3)** (needs the Yes/No column `book_plannedcompleted`): a new Planned row
needs all 12 months totalling the PF funded amount, with no month lock; a complete row is locked (System
Administrators exempt) and flagged; an unfinished older row is editable in every month until complete;
and Adjusted / Actual amounts cannot change until Planned is complete. On Breakout, a
month with an Actual (0 included) locks its Adjusted amount even before the month ends, the Adjusted total may differ from the PF funded amount (the grid
warns), and no single Actual month may exceed it (checked when Actual changes);
(5) **Actual month locks** — Actual for passed months from any writer, for unfinished months only for State PM /
State Approver / State Administrator / Checkbook Administrator / System Administrator (FY resolved per anchor: Prio for Breakout, RF for Central, explicit
`book_newfiscalyear` for State-Rollup; skipped with a trace when unknown).

**State UFR plans** (`book_rowtype = 3`, added 2026-12-29) skip all of the above and follow
`UnfundedRequests/Helpers/UfrSpendPlan.cs`: one row per FY27+ State UFR (`book_unfundedrequest`), no other
anchor, months locked once they end (Eastern time, on Create too, every user), no negative amounts, total not
checked. On Create it stamps `book_newfiscalyear` and `owningbusinessunit` from the UFR.

| # | Message | Primary entity   | Stage          | Mode | Filtering attributes | Notes |
|---|---------|------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_spendplan` | Pre-Operation  | Sync | *(none)*             | Validates new FY27 rows; legacy creates return immediately. **Also stamps** `book_prioritization` + `book_lineofaccountingloa` onto Breakout rows from the anchor PF (informational, for State views). |
| 2 | Update  | `book_spendplan` | Pre-Operation  | Sync | `book_prioritizationfunding, book_requirementfunding, book_state, book_fund, book_sag, book_newfiscalyear, book_fundcenter, book_rowtype, book_fundedamount, book_prioritization, book_unfundedrequest, book_plannedcompleted, book_newoctober, book_newnovember, book_newdecember, book_newjanuary, book_newfebruary, book_newmarch, book_newapril, book_newmay, book_newjune, book_newjuly, book_newaugust, book_newseptember` | **Requires PreImage** (same attributes plus `statecode`; `book_plannedcompleted` is read live, so the image does not need it). Adding it to the filter stops users setting the flag themselves. `book_unfundedrequest` (2026-12-29) stops a State UFR plan being moved to another UFR; it is read live too. |

> **FY27 Prio/LOA stamp** — a Prioritization now has **many** spend plan rows
> (one per PF × Fund Center × Row Type); the old single-column
> `book_uniquestatespendplan` alternate key (on `book_prioritization`) must be
> **deleted** in the Maker Portal. FY27 uniqueness is enforced by rule (2) above.
> See [`../docs/SpendPlan-Access-and-Stamping.md`](../docs/SpendPlan-Access-and-Stamping.md).

### `Checkbook.Plugins.Validation.FundingLockGuard`

The per-record **Funding Lock** (added 2026-12-18). Needs a Yes/No column `book_fundinglock`
(display "Funding Lock", default No) on **Requirement** (`book_requirements`) and **Prioritization**.
Create both columns **before** registering these steps.

While the field is Yes, no funded amount under that record can change, by any user (System
Administrators included: turn it off first) or any process, Realignment, Turn-In, State Swap and
Distribution runs included. Those processors are synchronous, so a blocked approval rolls back whole.

- **Locked Requirement:** its Requirement Funding (every fiscal year), Requirement Detail funding, and
  its Prioritizations' funding rows and Itemized Details.
- **Locked Prioritization:** its funded amount, funding rows and Itemized Details, including a
  pull-back out of NPM Review (which strips funding).
- **Still allowed:** validated amounts, TDP, comments and other fields.
- Only Checkbook Administrator, Resource Integrator, Budget Executor or System Administrator can turn
  the field on or off.

Separate from the global `book_LockManualFundedEdits` switch (the Admin Center "Funding Lock" button),
which only blocks manual reductions.

Register **18 steps**: for each table below, **Create**, **Update** and **Delete**, all Pre-Operation,
Sync, Rank 4, no images. (If this org still raises `SetState`, add it too.)

| Primary entity | Create / Delete filter | Update filtering attributes | Images |
|---|---|---|---|
| `book_requirements` | *(none)* | `book_fundinglock, statecode` | *(none)* |
| `book_prioritization` | *(none)* | `book_fundinglock, book_newfundedamounttdp, book_requirement, book_requirementfunding, book_approvalstatus, statecode` | *(none)* |
| `book_prioritizationfunding` | *(none)* | `book_fundedamount, book_prioritization, book_requirementfunding, statecode` | *(none)* |
| `book_itemizeddetails` | *(none)* | `book_fundedamount, book_prioritization, statecode` | *(none)* |
| `book_requirementdetailfunding` | *(none)* | `book_fundedamount, book_requirementfunding, book_requirementdetail, statecode` | *(none)* |
| `book_requirementfunding` | *(none)* | `book_newfundedamount, book_requirement, statecode` | *(none)* |

### `Checkbook.Plugins.Validation.SpendPlanImmutabilityGuard`

Makes past FYs immutable by construction (the invariant backing the FY-gated
cascades). Rejects an Update that would change a PF's spend-plan stamp, or a
`book_spendplan` row's FY27 planning values, once the record's FY is **below the
active planning FY** (`book_activeplanningfy`, else computed federal FY) — no
matter the path. Legacy (FY26) rows are out of scope. FY resolved from live
related records; no pre-image needed.

| # | Message | Primary entity              | Stage          | Mode | Filtering attributes | Notes |
|---|---------|-----------------------------|----------------|------|----------------------|-------|
| 1 | Update  | `book_prioritizationfunding`| Pre-Operation  | Sync | `book_centrallymanaged, book_spendplanmode, book_lineofaccounting` | Blocks stamp edits on closed-FY PFs. |
| 2 | Update  | `book_spendplan`            | Pre-Operation  | Sync | `book_prioritizationfunding, book_requirementfunding, book_state, book_fund, book_sag, book_newfiscalyear, book_fundcenter, book_rowtype, book_fundedamount, book_newoctober, book_newnovember, book_newdecember, book_newjanuary, book_newfebruary, book_newmarch, book_newapril, book_newmay, book_newjune, book_newjuly, book_newaugust, book_newseptember` | Blocks planning edits on closed-FY rows. |

### `Checkbook.Plugins.Validation.SpendPlanEditLockGuard`

Admin edit-lock. When `book_LockSpendPlanEdits` is on, blocks direct user
Create / Update / Delete of `book_spendplan`. Exits immediately when a
`ParentContext` is present, so roll-ups, cascades, and the future automated
Actual process pass through; a top-level Update touching only `book_fundedamount`
(the roll-up field) is also allowed. Users with the **System Administrator**
role bypass the lock, and State UFR plans (`book_rowtype = 3`) are not locked.
Toggled by `ToggleSpendPlanLockPlugin`.
Full setup in [`../docs/SpendPlanLock-Setup.md`](../docs/SpendPlanLock-Setup.md).

| # | Message | Primary entity   | Stage         | Mode | Filtering attributes | Notes |
|---|---------|------------------|---------------|------|----------------------|-------|
| 1 | Create  | `book_spendplan` | Pre-Operation | Sync | *(none)* | **Rank 5** (before `SpendPlanValidator`). No image. |
| 2 | Update  | `book_spendplan` | Pre-Operation | Sync | *(none)* | **Rank 5**. No image. |
| 3 | Delete  | `book_spendplan` | Pre-Operation | Sync | *(none)* | **Rank 5**. No image. |

### `Checkbook.Plugins.Validation.SpendPlanPlannedLockGuard`

Protects the FY27 Planned / Adjusted pair from being reset by editing,
delete-and-recreate or deactivate-and-recreate. **Two tiers:**

*Always on (release 1) — Adjusted rows:*
- **Update** of an Adjusted row — only its months may change (the validator owns the
  month-end lock and balance rule); anchor / FC / FY / row type are frozen.
- **Delete** of an Adjusted row is rejected.
- **Deactivate** (Update of `statecode`, or `SetState`) of an Adjusted row is rejected
  **unless its anchor is already inactive** (RF for centrally managed rows; the PF or its
  Prioritization for breakout rows). That keeps `RequirementFunding - Deactivation` and
  `Prioritization - Deactivation` working. Reactivation is always allowed.

*Future Release — Planned rows, only while `book_FreezePlannedSpendPlan` = Yes (default No):*
- **Update** of a Planned row — any real change to a month, anchor, Fund Center, Fiscal
  Year or row type is rejected, for **every** user including System Administrators (a
  re-sent unchanged value, or null → 0, is not a change). The only break-glass is
  disabling this step in the Plugin Registration Tool.
- **Delete** and stand-alone **deactivate** of a Planned row are rejected (same anchor
  exception as above).

With the switch off, Planned rows keep their original behavior here, with one exception that is
independent of the switch: a **complete Breakout** Planned row cannot be deleted or deactivated on its
own (System Administrators exempt; the inactive-anchor exception applies).

Writes made by server-side automation (any parent context beyond platform wrappers —
cascade deletes when a PF/RF is removed, the roll-up, `SpendPlanAdjustedSync`) pass.
Actual rows and FY26 (legacy) rows are out of scope. No images needed (it reads the live row).

| # | Message | Primary entity   | Stage         | Mode | Filtering attributes | Notes |
|---|---------|------------------|---------------|------|----------------------|-------|
| 1 | Update  | `book_spendplan` | Pre-Operation | Sync | `book_prioritizationfunding, book_requirementfunding, book_state, book_fund, book_sag, book_newfiscalyear, book_fundcenter, book_rowtype, statecode, book_newoctober, book_newnovember, book_newdecember, book_newjanuary, book_newfebruary, book_newmarch, book_newapril, book_newmay, book_newjune, book_newjuly, book_newaugust, book_newseptember` | **Rank 6** (after `SpendPlanEditLockGuard`, before `SpendPlanValidator`). |
| 2 | Delete  | `book_spendplan` | Pre-Operation | Sync | *(none)* | **Rank 6**. |
| 3 | SetState | `book_spendplan` | Pre-Operation | Sync | *(none)* | **Rank 6**. If this org still raises `SetStateDynamicEntity` for deactivation, register the same step on that message too. |

> **Cutover flow.** The one-time flow
> ([`../docs/SpendPlan-FY27-Cutover-Flow.md`](../docs/SpendPlan-FY27-Cutover-Flow.md))
> gives every existing Planned row an Adjusted partner. It can run before or after
> these steps are registered. Run it before states start adjusting, or an existing plan's
> Adjusted line stays a read-only copy of Planned in the grid.

### `Checkbook.Plugins.SpendPlans.SpendPlanAdjustedSync`

Keeps an FY27 Adjusted row paired with its Planned row, and creates the Actual row of each Breakout
plan (blank months). While a Breakout Planned row is unfinished, a change copies all 12 months into
Adjusted instead of carrying the difference. (Renamed from the draft name
`SpendPlanAdjustedCreator` before anything was registered.)

- **Create of a Planned row** — creates the **Adjusted** partner in the same
  transaction: same anchor, Fund Center, Fiscal Year, funded amount, owner and 12
  months (blank Planned months become 0; Prioritization + LOA are copied too). Idempotent
  (skips if an active Adjusted row already exists for the anchor + Fund Center).
- **Update of a Planned row** — while Planned is still editable month by month, a change
  to a Planned month is carried into the same month of Adjusted by the same amount
  (new − old), keeping Σ Adjusted = Σ Planned and any adjustment already made. If that
  would push an Adjusted month below zero the Planned edit is rejected ("Raise the
  Adjusted amount for that month first"). A Planned row with no Adjusted partner yet
  (made before these steps were registered) gets one created from its current months.

Post-Operation / Sync, so a rejected Adjusted write rolls the Planned write back. The
Adjusted write runs through `SpendPlanValidator` (pairing; the month locks and balance apply to user edits only).
Actual, Adjusted and FY26 rows return immediately.

| # | Message | Primary entity   | Stage          | Mode | Filtering attributes | Notes |
|---|---------|------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_spendplan` | Post-Operation | Sync | *(none)* | **Rank 10**. No images. |
| 2 | Update  | `book_spendplan` | Post-Operation | Sync | `book_newoctober, book_newnovember, book_newdecember, book_newjanuary, book_newfebruary, book_newmarch, book_newapril, book_newmay, book_newjune, book_newjuly, book_newaugust, book_newseptember` | **Rank 10**. **Requires PreImage** named `PreImage` with the same 12 columns. |

> **Controls that read spend plan rows.** `PrioritizationSpendPlanGrid` 0.9.0 shows the
> Adjusted line. `RequirementSpendPlanGrid` 0.4.7 and `book_stateSpendPlan.html` do not show
> it yet; they only exclude `book_rowtype = 2` so an Adjusted row is not read as Planned.
> Import the new zip (and paste the web resource) **before** registering this plugin, or
> those two surfaces will mix Adjusted rows into Planned.

> **Environment variable `book_FreezePlannedSpendPlan`** (Yes/No, default No) — the
> Future Release switch read by `SpendPlanValidator` and `SpendPlanPlannedLockGuard`.
> Optional to create for release 1; a missing variable counts as No.

### `Checkbook.Plugins.Validation.RequirementBreakoutConsistencyGuard`

Keeps `book_breakout` and `book_national` consistent — a centrally managed
Requirement can't be breakout — by force-clearing `book_breakout` to false when
the effective record is centrally managed. Pre-op so the correction lands in the
same write and the PF stamp derives the right mode.

| # | Message | Primary entity      | Stage          | Mode | Filtering attributes | Notes |
|---|---------|---------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_requirements` | Pre-Operation  | Sync | *(none)*             | Clears breakout on new CM requirements. |
| 2 | Update  | `book_requirements` | Pre-Operation  | Sync | `book_national, book_breakout` | **Requires PreImage** (`book_national, book_breakout`). |

---

## Realignments

> **Approval process:** the "Realignments - Review/Approve" BPF is replaced by
> the field-bound PCF `book_ARNGCheckbook.RealignmentApprovalProcess` (chevron
> bar on `book_name`), with role/BU gating + audit stamps enforced by
> `RealignmentValidator` (above). The two real-time business rules
> `Realignments - SetStateApproval` and `Realignments - LockSameSAGFundField`
> are retired too — `SetSameFundSagFlagPlugin` sets `book_samefundandsag`
> server-side already. Full rollout/rollback: `dist/IMPLEMENTATION-RealignmentApprovalProcess.md`.

### `Checkbook.Plugins.Realignments.SetSameFundSagFlagPlugin`

Sets `book_samefundandsag` on the realignment header from the selected debit
and credit LOAs, and enforces the funds-availability + chain-consistency
rules that the form's cascading filters describe. Runs on every save so
users can't bypass the form by populating fields bottom-up.

| # | Message | Primary entity      | Stage          | Mode | Filtering attributes | Notes |
|---|---------|---------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_realignments` | Pre-Operation  | Sync | *(none)*             | Validates chain + amount on initial save; sets SameFundAndSAG flag. |
| 2 | Update  | `book_realignments` | Pre-Operation  | Sync | *(none)*             | Re-validates every save (no filter so an LOA/amount edit can't escape). **Requires PreImage** (full image — the plugin reads many attrs via `GetEffective*`). |

### `Checkbook.Plugins.Realignments.RealignmentProcessor`

Post-op executor that fires on approval/denial. Creates the Ledger
debit/credit pair, applies the RF (and Prio, on Prior→Prior) funding
movements, recalculates touched LOAs, and deactivates the Realignment.
When the debit/credit LOAs do **not** share the same Fund AND SAG
(`book_samefundandsag = false`), it also calls `RealignmentDistributionCreator`
to emit round-trip AFP/Allotment Distributions — the debited state returns the
debited Fund to A18 (Turn-In pair) and A18 issues the credited Fund back out
(Distribution pair), per active funding type. Rows carry `book_realignment` and
are immutable to the `book_GenerateDistributions` reconcile. Same-Fund-and-SAG
realignments create none.

Trigger semantics (hardened Jul 2026 after 4 approvals committed without
processing): the plugin fires when the Update **payload carries a decision
value** (`book_bedecision` / `book_newstateapproved` = Approved or Denied)
**and the pre-image shows the record still active**. Deactivation-on-completion
is the "already processed" marker, so this is idempotent — a stuck approval
(value written while the step was disabled) can be re-driven by any save that
carries the value again, instead of being invisible to a pre-image transition
check. There is **no Depth guard and no nesting guard**: bulk approvals (Excel
Online publish, ExecuteMultiple grid edits) arrive nested and must still
process, and — critically — the real-time Business Rules on this table
(`Realignments - SetStateApproval`, `Realignments - LockSameSAGFundField`,
Mode=1) set fields server-side, which issues a nested `book_realignments`
Update the decision save runs *inside*. An ancestor-walk `IsNestedUpdateOf`
guard silently dropped every approval (trace showed "self re-entry — skipping"
with nothing processed). No self re-entry guard is needed: `FinalizeRealignment`
writes only `statecode`/`statuscode`, and this step is filtered on the decision
attributes, so Finalize cannot re-trigger the processor. The payload-only
decision check ensures only the actual decision write processes.

> **Note (approval-PCF work):** retiring the two Business Rules above removes one
> source of nesting, but the guard-free design stays — bulk approvals (Excel
> Online / ExecuteMultiple) still arrive nested, and `RealignmentValidator` now
> stamps the audit fields in the same pre-op write, so the decision save can
> still run nested. Do not add a nesting/Depth guard here.

| # | Message | Primary entity      | Stage           | Mode | Filtering attributes                     | Notes |
|---|---------|---------------------|-----------------|------|------------------------------------------|-------|
| 1 | Update  | `book_realignments` | Post-Operation  | Sync | `book_newstateapproved, book_bedecision, book_ridecision, book_csordecision` | ⚠ `book_ridecision, book_csordecision` added for the National chain — **update the step's filtering attributes in PRT**. Fires when a decision value is in the payload and the record is active. **Requires PreImage** (full image — must include `statecode`; reads many attrs via `GetEffective*` and `TryGetPreImage`). |

### `Checkbook.Plugins.Realignments.RealignmentNameSetter`

Stamps `book_name` on Create when the caller left it blank
(`FY{fy}-Realignment-{yyyyMMdd-HHmmss}` UTC; FY from `book_newfiscalyear`, omitted if unset).
Lets Name stay hidden on the entry form so the initial save the RealignmentBuilder
needs is not blocked. Never overwrites a user-supplied Name. **After registering,
relax `book_name` on `book_realignments` from Business Required to Optional** — the
form-level required check fires before any plugin runs, so the plugin alone does
not fix the save.

| # | Message | Primary entity      | Stage         | Mode | Filtering attributes | Notes |
|---|---------|---------------------|---------------|------|----------------------|-------|
| 1 | Create  | `book_realignments` | Pre-Operation | Sync | *(none)*             | No images. Must be replicated in gov. |

### FY27 multi-line redesign — `book_realignmentitem`

> See [`../docs/Realignment-FY27-Redesign.md`](../docs/Realignment-FY27-Redesign.md).
> A realignment may now carry child `book_realignmentitem` rows, each moving one
> Fund/SAG at **PrioritizationFunding** (State), **RequirementDetailFunding**
> (direct/OPR), or plain **RequirementFunding** granularity. `RealignmentProcessor`
> and `RealignmentValidator` branch on "has active items?" — with items they take
> their shape from the rollup (`book_allsamefundsag` + `book_realignmententrymode`)
> and the processor hands off to `RealignmentExecutor` (`ProcessItems`); without items the legacy
> FY26 single-row path runs unchanged (coexistence, no migration).

**Schema (maker portal / `devtools/sandbox-import/schema/realign_item_schema.py`):**

| Object | Create |
|--------|--------|
| `book_realignmentitem` (new table) | UserOwned; primary name `book_name`. |
| lookups | `book_realignment`→`book_realignments` (Cascade delete), `book_debitprioritizationfunding`→`book_prioritizationfunding`, `book_debitrequirementdetailfunding`→`book_requirementdetailfunding`, `book_debitrequirementfunding`→`book_requirementfunding`, `book_creditrequirementfunding`→`book_requirementfunding`, `book_fund`/`book_pg`/`book_sag`, `book_debitstate`→`book_state`. |
| columns | `book_newamount` (Decimal), `book_samefundandsag` (Two Options). |
| `book_realignments` (existing) | add `book_realignmententrymode` (choice State=0/OPR=1), `book_totalamount` (Decimal), `book_allsamefundsag` (Two Options), `book_itemcount` (Whole Number) — all rollup-maintained. |

#### `Checkbook.Plugins.Realignments.RealignmentItemDerivedFields`

Denormalizes `book_fund`/`book_pg`/`book_sag` (+ `book_debitstate` for the PF path)
from the debit unit's LOA, computes `book_samefundandsag` vs the credit RF, autonames
the row, and XOR-validates the debit source + amount.

| # | Message | Primary entity          | Stage         | Mode | Filtering attributes | Notes |
|---|---------|-------------------------|---------------|------|----------------------|-------|
| 1 | Create  | `book_realignmentitem`  | Pre-Operation | Sync | *(none)*             | |
| 2 | Update  | `book_realignmentitem`  | Pre-Operation | Sync | `book_debitprioritizationfunding, book_debitrequirementdetailfunding, book_debitrequirementfunding, book_creditrequirementfunding, book_newamount` | **PreImage** `PreImage` (the debit/credit lookups + amount). |

#### `Checkbook.Plugins.Realignments.RealignmentRollup`

Maintains parent `book_totalamount` / `book_itemcount` / `book_allsamefundsag` from
active items.

| # | Message | Primary entity          | Stage          | Mode | Filtering attributes | Notes |
|---|---------|-------------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_realignmentitem`  | Post-Operation | Sync | *(none)*             | |
| 2 | Update  | `book_realignmentitem`  | Post-Operation | Sync | `book_newamount, book_samefundandsag, book_realignment, statecode` | **PreImage** `PreImage` (`book_realignment`). |
| 3 | Delete  | `book_realignmentitem`  | Post-Operation | Sync | *(none)*             | **PreImage** `PreImage` (`book_realignment`). |

#### FY27 itemized detail reconciliation — `book_realignmentdetailreduction` / `book_realignmentdetailincrease`

> See [`../docs/Prioritization-Funding-Reconciliation.md`](../docs/Prioritization-Funding-Reconciliation.md) §5.
> A realignment keeps Σ PF ≡ Σ details on each **Itemized** Prioritization it
> touches. The NPM records detail adjustments as child rows, enforced before
> approval. **No plugin steps on either table** — pure data read by
> `RealignmentValidator` (balance gates) and `RealignmentProcessor` (applies them).
> Direct-mode sides carry none.
> - **Debit (Itemized):** reduce details by the amount pulled out —
>   `book_realignmentdetailreduction`.
> - **Credit (Itemized):** increase details by the amount landing on the credit Prio —
>   `book_realignmentdetailincrease`.

**Schema (`realign_detailreduction_schema.py` / `realign_detailincrease_schema.py`):**

| Object | Create |
|--------|--------|
| `book_realignmentdetailreduction` (new table) | UserOwned; primary name `book_name`. |
| `book_realignmentdetailincrease` (new table) | UserOwned; primary name `book_name`. |
| lookups (each) | `book_realignment`→`book_realignments` (Cascade delete), `book_itemizeddetail`→`book_itemizeddetails`. |
| columns (each) | `book_newamount` (Decimal) — the amount to adjust the ItemizedDetail by. |

These two existing steps gained item-aware behavior for this feature (no
registration change — code only):

- **`RealignmentValidator`** (PreOp Update of `book_realignments`, already registered):
  `EnforceItemizedDebitBalance` blocks an approval unless Σ(active detail reductions)
  == Σ(item amounts whose debit PF is on an Itemized Prio); `EnforceItemizedCreditBalance`
  blocks unless Σ(active detail increases) == Σ(all item amounts) when the crediting Prio
  is Itemized. Each adjusted detail must belong to the matching Prio.
- **`RealignmentProcessor`** (PostOp Update of `book_realignments`, already registered),
  ordered: `ProcessItems` (debit frees TDP, bumps credit RF.TDP, skips `UpsertCreditPf`
  for an Itemized credit Prio and rejects a multi-RF one) → `ApplyDetailIncreases` (raise
  credit details; the roll-up + `PrioritizationSingleRfAutoAllocate` sync the credit junction)
  → `ApplyDetailReductions` (lower debit details; authorized-reducer lock bypass).

#### FY27 OPR (RF→RF) Requirement Detail funding — `book_realignmentrdfreduction` / `book_realignmentrdfincrease`

> See [`../docs/Realignment-FY27-Redesign.md`](../docs/Realignment-FY27-Redesign.md) §9.9.
> An OPR realignment is one RF→RF item (`book_debitrequirementfunding` →
> `book_creditrequirementfunding`). The debit RF gives up Withholding first; on a
> **direct-funded** RF (Funded = Σ Requirement Detail Funding) the rest must come out of
> its RDF junctions, recorded as reduction rows. On the credit side the user may fund
> the credit Requirement's details from the landing amount (increase rows); the rest
> stays as Withholding. **No plugin steps on either table.**

**Schema (`realign_rdfadjust_schema.py`):**

| Object | Create |
|--------|--------|
| `book_realignmentrdfreduction` (new table) | UserOwned; `book_name`; `book_newamount` (Decimal); `book_realignment`→`book_realignments` (Cascade delete); `book_requirementdetailfunding`→`book_requirementdetailfunding`. |
| `book_realignmentrdfincrease` (new table) | UserOwned; `book_name`; `book_newamount` (Decimal); `book_realignment`→`book_realignments` (Cascade delete); `book_requirementdetail`→`book_requirementdetails`; `book_requirementfunding`→`book_requirementfunding` (the credit RF). |

Code-only behavior on the existing steps:

- **`RealignmentValidator`**: `EnforceRdfDebitBalance` — per debit RF,
  Σ(RDF reductions) must equal max(0, Σ item amount − RF.Withholding) when the RF has
  active RDFs (none otherwise), each reduction ≤ its RDF funded; a **Prioritization-funded**
  debit RF (PF junctions or FY26 child Prios) may give up at most its Withholding.
  `EnforceRdfCreditBalance` — each increase's RD must belong to its credit RF's
  Requirement, the RF must be credited by an item, and Σ increases ≤ the landing amount.
- **`RealignmentProcessor`**: after the detail steps, `ApplyRdfIncreases` (get-or-create
  RD ↔ credit RF junctions after the credit TDP bump) → `ApplyRdfReductions` (lower the
  debit RDFs; realignment is an authorized ancestor for the RDF funded lock), each
  re-summing the RF and RD totals.

---

## Items

### `Checkbook.Plugins.Items.ItemizedDetailsSynchronizer`

Sets a Prioritization's `book_fundingmode` from whether the parent Requirement
has `book_requirementdetails`, and cleans up Itemized Details that would
otherwise be orphaned (RD deleted) or stale (Prio re-pointed at a different
Requirement). Itemized Details are **user-selected** via the
`ItemizedDetailsGrid` control's Add Items dialog — this plugin never creates
them.

| # | Message | Primary entity         | Stage          | Mode  | Filtering attributes      | Notes |
|---|---------|------------------------|----------------|-------|---------------------------|-------|
| 1 | Delete  | `book_requirementdetails` | Pre-Operation  | Sync  | *(none)*                  | Wipes children before the parent row goes. **Sync** so failure rolls back the Delete. |
| 2 | Create  | `book_prioritization`     | Post-Operation | Async | *(none)*                  | Sets FundingMode = Itemized when the Requirement has Requirement Details; leaves Direct otherwise. No Itemized Details are created. |
| 3 | Update  | `book_prioritization`     | Post-Operation | Async | `book_requirement, book_requirementfunding` | On re-point to a different effective Requirement — direct `book_requirement` edit (FY27+) or RF swap (legacy) — deletes the now-stale Itemized Details and resets FundingMode (Itemized if the new Requirement has RDs, else Direct). **Requires PreImage** (`book_requirement, book_requirementfunding`). |

> **⚠ Step 3 filter widened (2026-08):** originally filtered on
> `book_requirementfunding` only, so editing the direct `book_requirement`
> lookup on the form (the FY27+ shape) never fired the step and
> `book_fundingmode` went stale. In PRT, add `book_requirement` to both the
> step's filtering attributes **and** its PreImage.

> **Migration note (auto-populate retired, 2026-07):** in PRT, after updating
> `Checkbook_Plugins.dll`:
> 1. **Unregister** the old `Create` step on `book_requirementdetails`
>    (Post-Operation, Async — the RD fan-out).
> 2. **Delete** the `book_ReconcileItemizedDetails` Custom API record and the
>    `Checkbook.Plugins.Items.ItemizedDetailsReconciler` plugin type (the class
>    was removed from the assembly, so the stale type must go before the
>    assembly update will register cleanly). Remove any "Sync Itemized
>    Details" ribbon command that called the API if one was wired up.
> 3. The `book_prioritization` Create/Update steps and the
>    `book_requirementdetails` Delete step keep their existing registrations —
>    only behavior changed.

### `Checkbook.Plugins.Items.PrioritizationItemizedRollup`

Rolls Itemized Detail amounts (Requested / Validated / Funded) up onto the
parent Prioritization. Only writes to Itemized-mode Prioritizations; Direct
mode Prios keep their manually entered funding.

| # | Message | Primary entity          | Stage          | Mode | Filtering attributes | Notes |
|---|---------|-------------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_itemizeddetails`  | Post-Operation | Sync | *(none)*             | Recalcs the new parent Prio. |
| 2 | Update  | `book_itemizeddetails`  | Post-Operation | Sync | `book_requestedamount, book_validatedamount, book_fundedamount, book_prioritization, statecode` | Recalcs current parent; if Prio reassigned, also old parent. **Requires PreImage** (`book_prioritization`). |
| 3 | Delete  | `book_itemizeddetails`  | Post-Operation | Sync | *(none)*             | Recalcs the (pre-image) parent. **Requires PreImage** (`book_prioritization`). |

### `Checkbook.Plugins.Items.PrioritizationFundCenterBackfill`

On Prioritization Create, if the parent Requirement is centrally managed
(`book_national = 1`), authoritatively sets `Prio.book_fundcenter` to the
Requirement's FC. Users do not pick FC on Prios for centrally managed work.
Resolves the Requirement from the direct `book_requirement` lookup (FY27+
shape) first, then falls back to `RF → Requirement` (legacy shape).

| # | Message | Primary entity        | Stage          | Mode | Filtering attributes | Notes |
|---|---------|-----------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_prioritization` | Pre-Operation  | Sync | *(none)*             | Rank **10** — MUST run before `PrioritizationNameSetter` (rank 30), which embeds the FC name in `book_name`. See the ordering box below. |

> **⚠ book_prioritization Pre-Op Create ordering.** Four plugins register
> Pre-Operation Sync on `book_prioritization` Create and the order matters:
>
> | Rank | Step | Why this order |
> |------|------|----------------|
> | 1 (default) | `PrioritizationFundingValidator` | Pure validation against parent RF + LOA; reads only Target amounts, so it can safely run first. |
> | 10 | `PrioritizationFundCenterBackfill` | Writes `book_fundcenter` into the Target for centrally managed Requirements. |
> | 20 | `RequirementDetailFundingGuard` (Prio Create step) | Rejects the Prio outright on XOR violation — no point naming a record that will be rejected, but must not run after the name stamp has already paid two retrieves. |
> | 30 | `PrioritizationNameSetter` | Reads `book_fundcenter` from the Target to build `book_name`. If it runs before the backfill (rank 10), centrally managed Prios get a name with a missing/wrong FC segment. |
>
> If ranks were never set in an environment (all default to 1), PRT executes
> same-rank steps in nondeterministic order — fix the ranks, don't rely on
> observed behavior.

### `Checkbook.Plugins.Items.RequirementFundCenterCascade`

When a Requirement's FC or `book_national` flag changes, cascades the new FC
to every active Prioritization linked under the Requirement — directly via
`book_requirement` (FY27+ shape) or via its RFs (legacy shape). Flips from
national → non-national leave existing Prio FCs in place.

| # | Message | Primary entity      | Stage           | Mode | Filtering attributes              | Notes |
|---|---------|---------------------|-----------------|------|-----------------------------------|-------|
| 1 | Update  | `book_requirements` | Post-Operation  | Sync | `book_fundcenter, book_national`  | Cascades to linked Prios. **Requires PreImage** (`book_fundcenter, book_national`). Cascades even to Prios with active Itemized Details — the Itemized-Details FC lock was retired Aug 2026 (see the retirement note in the FY27 schema section). |

### `Checkbook.Plugins.SpendPlans.PrioritizationFundingSpendPlanStamp`

Stamps the spend-plan classification onto a Prioritization Funding from its
parent Requirement + RF: `book_centrallymanaged` (mirror of `book_national`),
`book_spendplanmode` (Central / Breakout / State-Rollup — derived), and
`book_lineofaccounting` (the RF's LOA). The PF becomes the point-in-time
snapshot for its FY. Pre-op so the values land in the same write.

| # | Message | Primary entity              | Stage          | Mode | Filtering attributes | Notes |
|---|---------|-----------------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_prioritizationfunding`| Pre-Operation  | Sync | *(none)*             | Stamps CM / mode / LOA on new PFs. |
| 2 | Update  | `book_prioritizationfunding`| Pre-Operation  | Sync | `book_requirementfunding` | Re-stamps when the RF is re-pointed. **Requires PreImage** (`book_requirementfunding`). |

### `Checkbook.Plugins.SpendPlans.RequirementSpendPlanModeCascade`

When a Requirement's `book_national` or `book_breakout` flips, re-stamps
`book_centrallymanaged` / `book_spendplanmode` on its PFs — **only for FY ≥ the
active planning FY** (RF.`book_newfiscalyear`). Prior-FY PFs are never loaded,
so past FYs stay frozen. Mirrors the stamp plugin's mode derivation.

| # | Message | Primary entity      | Stage          | Mode | Filtering attributes | Notes |
|---|---------|---------------------|----------------|------|----------------------|-------|
| 1 | Update  | `book_requirements` | Post-Operation | Sync | `book_national, book_breakout` | Re-stamps active-FY PFs. **Requires PreImage** (`book_national, book_breakout`). |

### `Checkbook.Plugins.Helpers.RequirementFundingLoaCascade`

When an RF's LOA (`book_lineofaccounting`) changes, pushes it onto the stamped
`book_lineofaccounting` of its PFs so the state rollup keeps reaching the right
Fund/SAG — gated to FY ≥ the active planning FY. The downstream PF update
re-triggers `SpendPlanStateRollup`.

| # | Message | Primary entity              | Stage          | Mode | Filtering attributes | Notes |
|---|---------|-----------------------------|----------------|------|----------------------|-------|
| 1 | Update  | `book_requirementfunding`   | Post-Operation | Sync | `book_lineofaccounting` | Cascades LOA to PFs. **Requires PreImage** (`book_lineofaccounting, book_newfiscalyear`). |

---

## Naming

### `Checkbook.Plugins.Naming.PrioritizationNameSetter`

Stamps `book_name` on `book_prioritization` at PreOperation so the
`book_uniqueprioritizationname` alternate key (on `book_name`) catches
duplicates inside the user's transaction. Replaces the async
"Prioritization - Set Name" workflow. Naming convention, rationale, and the
bulk-rename runbook live in [`Naming/README.md`](Naming/README.md).

| # | Message | Primary entity        | Stage         | Mode | Filtering attributes | Notes |
|---|---------|-----------------------|---------------|------|----------------------|-------|
| 1 | Create  | `book_prioritization` | Pre-Operation | Sync | *(none)*             | Rank **30** — MUST run after `PrioritizationFundCenterBackfill` (rank 10); it reads `book_fundcenter` from the Target to build the name. See the ordering box under PrioritizationFundCenterBackfill. |
| 2 | Update  | `book_prioritization` | Pre-Operation | Sync | `book_state, book_requirementfunding, book_requirement, book_statepriority, book_fundcenter, book_newfiscalyear, book_requirementupdatedon` | Re-stamps on any name-segment change, or when `RequirementUpdatedOnCascade` touches `book_requirementupdatedon` after a parent Requirement / RF rename (names are then re-read from the database). **Requires PreImage** (same attributes; `book_requirementupdatedon` not needed in the image). |

### `Checkbook.Plugins.Naming.RequirementUpdatedOnCascade`

Keeps derived names current after a rename. When a parent's `book_name`
**actually** changes (Target vs PreImage), stamps `book_requirementupdatedon`
= now on every **active** child whose name embeds the parent's name. That
column is a filtering attribute on each child's name builder, so the child
renames itself, and if the child is a parent below, the rename cascades further.

```
Requirement ─┬─► Prioritization (FY27+ name)  ─► Prioritization Funding, LIN Requests, State UFRs
             ├─► Requirement Funding (async wf) ─┬─► Prioritization (FY25/26 name) ─► (same as above)
             │                                   ├─► Prioritization Funding
             │                                   ├─► Requirement Detail Funding
             │                                   └─► Unfunded Requests (FY26 OPR UFRs)
             ├─► Requirement Details (async wf) ───► Requirement Detail Funding
             └─► Unfunded Requests (FY27+ OPR UFRs)
```

Child-name builders that react to the stamp:

| Child table | Name builder | Listens on `book_requirementupdatedon` |
|---|---|---|
| `book_prioritization` | `PrioritizationNameSetter` (plugin) | Update step filter — see the row above |
| `book_requirementfunding` | *Requirement Funding - Create Name* (classic wf, async) | Already in its trigger list |
| `book_requirementdetails` | *Requirement Details - Set Name* (classic wf, async) | Already in its trigger list |
| `book_prioritizationfunding` | `FundingJunctionNameSetter` (plugin) | Step below |
| `book_requirementdetailfunding` | `FundingJunctionNameSetter` (plugin) | Step below |
| `book_linrequests` | *LIN Request - Create Name* (classic wf, async) | **Add it to the workflow's trigger attributes** (maker portal) |
| `book_unfundedrequests` | `UnfundedRequestNameSetter` (plugin) | Step below |

> ⚠ **Every child table must have the `book_requirementupdatedon` column**
> (Date and Time, schema `book_RequirementUpdatedOn`). A stamp on a table without
> it fails the whole cascade job and rolls back every stamp in that job. Create
> the column on `book_linrequests` and `book_unfundedrequests` **before**
> pushing the assembly that cascades to them.

The stamp is written via `ElevatedService.ForDerivedFieldSync` (SYSTEM).
State roles have no Write on `book_prioritizationfunding`, and NPM writes
`book_requirementdetailfunding` at Local depth only, so a calling-user touch
would fail. No other plugin step or active flow filters on
`book_requirementupdatedon`, so the stamp fires nothing but the name builders.

| # | Message | Primary entity              | Stage          | Mode      | Filtering attributes | Notes |
|---|---------|-----------------------------|----------------|-----------|----------------------|-------|
| 1 | Update  | `book_requirements`         | Post-Operation | **Async** | `book_name` | Stamps Prios (direct `book_requirement`), RFs, RDs, UFRs (`book_requirement` — FY27+ OPR UFRs). **Requires PreImage** (`book_name`). |
| 2 | Update  | `book_requirementfunding`   | Post-Operation | **Async** | `book_name` | Stamps Prios (legacy `book_requirementfunding`), PFs, RDFs, UFRs (`book_requirementfunding`). Fires when the async RF name workflow finishes. **Requires PreImage** (`book_name`). |
| 3 | Update  | `book_prioritization`       | Post-Operation | **Async** | `book_name` | Stamps this Prio's PFs (`book_prioritization`), LIN Requests (`book_prioritization`) and State UFRs (`book_prioritization`; FY26 `book_staterequirement`): "when the Prioritization name finishes updating". **Requires PreImage** (`book_name`). |
| 4 | Update  | `book_requirementdetails`   | Post-Operation | **Async** | `book_name` | Stamps RDFs. Fires when the async RD name workflow finishes. **Requires PreImage** (`book_name`). |

> **Why Async:** a Requirement rename can fan out to one Prio per state per FY,
> each renaming its PFs. That is hundreds of writes, too many to hold inside the
> user's save. Names are cosmetic, and the RF/RD legs are already async
> workflows. Trade-off: a rename that collides with the
> `book_uniqueprioritizationname` key fails in the async system job
> (*Settings → System Jobs*) instead of on the user's save.
>
> **The PreImage is load-bearing:** the RF/RD workflows and
> `PrioritizationNameSetter` rewrite `book_name` on every run, even when it is
> unchanged. Without the image every such run cascades (still finite, just wasteful).

### `Checkbook.Plugins.Naming.FundingJunctionNameSetter`

Rebuilds the junction name in the Create-time format used by the guards:
`"{Prio} ↔ {RF}"` on `book_prioritizationfunding` and `"{RD} ↔ {RF}"` on
`book_requirementdetailfunding`. Parent names are always re-read from the database.

| # | Message | Primary entity                  | Stage         | Mode | Filtering attributes | Notes |
|---|---------|---------------------------------|---------------|------|----------------------|-------|
| 1 | Update  | `book_prioritizationfunding`    | Pre-Operation | Sync | `book_requirementupdatedon` | **Requires PreImage** (`book_prioritization, book_requirementfunding`). |
| 2 | Update  | `book_requirementdetailfunding` | Pre-Operation | Sync | `book_requirementupdatedon` | **Requires PreImage** (`book_requirementdetail, book_requirementfunding`). |

> Optional: add the two lookups to each step's filter too, so re-pointing a
> junction also renames it. Today the name is only set on Create.

### `Checkbook.Plugins.Naming.UnfundedRequestNameSetter`

Rebuilds a UFR's name in the generation format: **State** UFRs
(`book_ufrtype` = 0) → `UFR-{Prioritization}` via `book_prioritization` (FY26: `book_staterequirement`);
**FY27+ OPR** UFRs (`book_ufrtype` = 1, `book_fiscalyear` set) → `UFR-FY{FY}-{Requirement}` via
`book_requirement`; **FY26 OPR** UFRs → `UFR-{Requirement Funding}` via
`book_requirementfunding`. The UFR's lookups are re-read from the database. If the naming
parent is missing, the name is left as is.

| # | Message | Primary entity          | Stage         | Mode | Filtering attributes | Notes |
|---|---------|-------------------------|---------------|------|----------------------|-------|
| 1 | Update  | `book_unfundedrequests` | Pre-Operation | Sync | `book_requirementupdatedon` | No images (the row is re-read). |

> A Prioritization rename reaches its State UFR (cascade step 3), a Requirement rename its FY27+
> OPR UFRs (step 1) and an RF rename its FY26 OPR UFRs (step 2).

---

## Unfunded Requests

> **Redesigned 2026-12-22** — see [`2027 Process/2027 UFR.md`](../../2027%20Process/2027%20UFR.md).
> FY27+: **one OPR UFR per Requirement per fiscal year**, **one State UFR per Prioritization**
> under it. A directly funded Requirement gets an OPR UFR with no State UFRs. The earlier
> RF / Prioritization Funding design (PF lookup on the UFR, `PrioritizationFundingUfrRollup`,
> generator steps on `book_prioritizationfunding`) is retired — see *Upgrading from the PF design*
> below. FY26 UFRs stay with the flows and are not touched by any of these plugins.

**Schema / config prerequisites (Dev done 2026-12-22; repeat in each target env):**

- `book_unfundedrequests.book_prioritization` — lookup to Prioritization, FY27+ State UFRs. The older
  `book_staterequirement` lookup stays for FY26 UFRs only.
- `book_unfundedrequests.book_fiscalyear` — Choice, global Fiscal Year choices. Set on FY27+ UFRs
  only; it is what tells the new rows from FY26 / old-flow rows.
- `book_unfundedrequests.book_unfundedamountopr` (*Unfunded Amount OPR*) — plain decimal, written
  by the plugins on FY27+ OPR UFRs.
- `book_unfundedrequests.book_newstateaction` — Choice `book_fy27stateaction` (0 Pending, 1 Accepted, 2 Rejected, 3 OPR UFR Completed).
- `book_unfundedrequests.book_npmunfundedamount`, `book_finalunfundedamount`, `book_npmfundedbaseline` — decimals, 2 places, no default. NPMs need
  update rights on the first, BE and RI on the second; the third is written by the plugin only.
- Formulas on `book_unfundedrequests`:
  - `book_unfundedamount` = `If(IsBlank(book_State), If(IsBlank(book_FiscalYear), book_RequirementFunding.book_newunfundedamount, book_UnfundedAmountOPR), If(IsBlank(book_Prioritization), book_StateRequirement.book_unfundedamount, book_Prioritization.book_unfundedamount))`
  - `book_validatedamount` = `If(IsBlank(book_Prioritization), 0.0, book_Prioritization.book_validatedamount)`
  - `book_oprunfundedamount` = `If(IsBlank(book_Prioritization), If(book_StateRequirement.book_validatedamount - book_StateRequirement.book_newfundedamounttdp <= 0, 0, book_StateRequirement.book_validatedamount - book_StateRequirement.book_newfundedamounttdp), If(book_Prioritization.book_validatedamount - book_Prioritization.book_newfundedamounttdp <= 0, 0, book_Prioritization.book_validatedamount - book_Prioritization.book_newfundedamounttdp))`
- Alternate keys on `book_unfundedrequests` (both **Active**):
  - `book_newrequirementufr` — `book_fiscalyear` + `book_requirement` + `book_ufrtype` (OPR UFR).
    FY27+ State UFRs therefore leave `book_requirement` **empty**; otherwise every sibling would
    share the key values and only the first could be created.
  - `book_prioritizationufr` — `book_staterequirement` + `book_ufrtype` (FY26 State UFR).
  - A second key on `book_prioritization` + `book_ufrtype` (FY27+ State UFR).
  - `book_requirementufr` (`book_keycolumnrequirementfunding` + `book_ufrtype`) — FY26 OPR UFRs
    from the flows. Keep until the FY26 flows are retired.
- Stop the flows from creating FY27 UFRs: turn off *UFR - Generate Request* and *UFR - Generate
  All Requests*, or filter both to legacy fiscal years.

### `Checkbook.Plugins.UnfundedRequests.UnfundedRequestGenerator`

FY27+ UFR generation — replaces the *UFR - Generate Request* / *UFR - Generate All Requests*
flows for FY27+. When a row's unfunded amount is above zero, it gets an active UFR: none yet →
create; inactive → reactivate, **unless closed by a decision**; active → no-op (a State UFR's
parent link is repaired). When a Prioritization's unfunded amount is 0, its active State UFR is
deactivated with no decision recorded, so it reactivates when the amount is above 0 again.

| Source row | Condition | UFR |
|---|---|---|
| `book_prioritization` | Active, FY27+ (any approval status), on an active Requirement, `book_unfundedamount` (Max(0, requested − funded)) > 0 | **State UFR** (`book_ufrtype` 0): `book_prioritization` = the Prioritization, `book_higherlevelufr` = the Requirement's OPR UFR for that FY (created / reactivated first) |
| `book_requirementfunding` | FY27+, its Requirement has **no** active Prioritization in that FY (directly funded), Σ the Requirement's active RFs' Max(0, validated − funded) in that FY > 0 | **OPR UFR** (`book_ufrtype` 1) for the Requirement + FY, no State UFRs. Its `book_unfundedamountopr` is rewritten on every RF change, also when it drops to 0 |

OPR UFR columns: `book_requirement`, `book_fiscalyear`, name `UFR-FY{FY}-{Requirement}`, owner,
priority and justification from the Requirement. State UFR columns: `book_prioritization`,
`book_higherlevelufr`, `book_fiscalyear`, name `UFR-{Prioritization}`, owner, State and State
priority from the Prioritization. **No LOA and no Requirement Funding** on FY27+ UFRs (nothing
reads the UFR's LOA). RF changes on a prioritized Requirement are ignored — its OPR amount
follows the Prioritizations.

"Closed by a decision" (`UfrRules.IsClosedByDecision`): `book_outcome` = Denied / Non-Conduct (2),
or `book_stateaction` = Remove State UFR (1) / Remove from NPM UFR (2), or
`book_npmstaterecommendation` = Unsubstantiated / Reject (1) — what *UFR - Remove State UFR*,
*UFR - NPM State Actions* (deny) and *UFR - OPR Denied* record. Such a UFR stays inactive, and a
Prioritization whose OPR UFR is closed that way gets no State UFR. A denied OPR UFR denies all its
children (*UFR - Update Outcome for State UFR* copies the outcome down).

| # | Message | Primary entity            | Stage          | Mode      | Filtering attributes | Notes |
|---|---------|---------------------------|----------------|-----------|----------------------|-------|
| 1 | Create  | `book_prioritization`     | Post-Operation | **Async** | (none) | No images. |
| 2 | Update  | `book_prioritization`     | Post-Operation | **Async** | `book_newrequestedamount, book_newfundedamounttdp, book_requirement, statecode` | No images — the row is re-read. Fires from the PF / Itemized roll-ups' Prioritization writes too. |
| 3 | Update  | `book_requirementfunding` | Post-Operation | **Async** | `book_newvalidatedamount, book_newfundedamount, statecode` | No images. Acts only for directly funded Requirements. |

Async on purpose: a UFR failure never blocks a save, and each write commits on its own, so when
two jobs race to create the same UFR the loser catches the alternate-key error and reuses the
winner's row.

### `Checkbook.Plugins.UnfundedRequests.UnfundedRequestRollup` / `PrioritizationUfrRollup`

Keep the plugin-written amounts on each **FY27+ OPR UFR** correct (`UfrRollupHelper`):

- `book_unfundedamountopr` — Σ the unfunded amount of every **active** child State UFR (its own
  `book_unfundedamount`, so an amount the NPM lowered counts). A directly funded Requirement's OPR UFR (no children,
  no active Prioritization) gets Σ its active RFs' unfunded amount instead. The OPR UFR's
  `book_unfundedamount` formula shows this column.
- `book_totalvalidatedamount` — Σ the Prioritization validated amount of the same active children
  (0 for a directly funded Requirement). Plain decimal (a double or currency column is accepted).

The same refresh sets the OPR UFR's status: amount 0 → deactivated; above 0 → reactivated, unless it
was closed by a decision or its Requirement is inactive.

A deactivated (funded / removed / denied) State UFR drops out; a reactivated one is added back. FY26
parents and old-flow rows (no `book_fiscalyear`) are never written. Read and written as SYSTEM
(`ElevatedService.ForDerivedFieldSync`) — a State user cannot see other states' child UFRs. An
unchanged amount is not written again. No depth guard: a status write fires step 2 once more for the
OPR UFR, which has no parent, so it stops there.

| # | Plugin | Message | Primary entity | Stage | Mode | Filtering attributes | Notes |
|---|--------|---------|----------------|-------|------|----------------------|-------|
| 1 | `UnfundedRequestRollup` | Create | `book_unfundedrequests` | Post-Operation | Sync | (none) | No images. |
| 2 | `UnfundedRequestRollup` | Update | `book_unfundedrequests` | Post-Operation | Sync | `book_prioritization, book_higherlevelufr, statecode, book_npmunfundedamount, book_finalunfundedamount` | **Requires PreImage** `PreImage` (`book_higherlevelufr`) — the old parent is refreshed too. |
| 3 | `UnfundedRequestRollup` | Delete | `book_unfundedrequests` | Post-Operation | Sync | — | **Requires PreImage** `PreImage` (`book_higherlevelufr`). |
| 4 | `PrioritizationUfrRollup` | Update | `book_prioritization` | Post-Operation | Sync | `book_newrequestedamount, book_newfundedamounttdp, book_validatedamount` | No images. **New class** — replaces `PrioritizationFundingUfrRollup`. |

UFRs that existed before the steps were registered need one refresh:
`devtools/ufr-backfill/ufr-rollup-console.js` (re-writes each FY27+ State UFR's own Prioritization
lookup so step 2 fires).

### `Checkbook.Plugins.UnfundedRequests.UnfundedRequestActions` / `UnfundedRequestActionsLegacy`

State and NPM decisions on a UFR. Replaces the classic workflows *UFR - Remove State UFR* and *UFR - NPM State
Actions*. `UnfundedRequestActions` handles FY27+ through `book_prioritization`; `UnfundedRequestActionsLegacy`
handles FY26 through `book_staterequirement`. A UFR is FY26 when it has neither `book_prioritization` nor
`book_fiscalyear`. The FY26 class can be removed by any edit made after June 1, 2027 (comment at the top of the
file; nothing expires on its own).

**FY27+:** a Reject (1) at State Input, State Approval or NPM Recommendation sets the outcome to Denied with a
narrative and deactivates the State UFR. No Prioritization amounts change, on Accept either.
A Reject (0) in the OPR UFR's NPM Recommendation (`book_npmrecommendation`) closes the OPR UFR the same way.

**FY26:**

| Trigger | Effect |
|---|---|
| State Action = Remove State UFR | Prioritization requested = funded; UFR outcome Denied, narrative, deactivate |
| State Action = Remove from NPM UFR | Requested and validated = funded; UFR outcome Denied, narrative, deactivate |
| NPM Recommendation = Accept | Prioritization validated = its requested amount |
| NPM Recommendation = Reject | UFR outcome Denied, narrative, deactivate |

| # | Plugin | Message | Primary entity | Stage | Mode | Filtering attributes | Notes |
|---|--------|---------|----------------|-------|------|----------------------|-------|
| 1 | `UnfundedRequestActions` | Update | `book_unfundedrequests` | Post-Operation | Sync | `book_staterecommendation, book_stateaction, book_npmstaterecommendation, book_npmrecommendation, book_outcome` | No images. |
| 2 | `UnfundedRequestActionsLegacy` | Update | `book_unfundedrequests` | Post-Operation | Sync | `book_stateaction, book_npmstaterecommendation` | No images. |

**Deactivate both classic workflows when these steps are registered**, so the two never run together.
*Remove State UFR* was also available as an on-demand workflow; the plugin is not.

The effects are written as SYSTEM (`ElevatedService.ForAuthorizedDecision`): State Approvers and NPMs have no
update right on `book_outcome` / `book_outcomenarrative`, nor State Approvers on the Prioritization's
`book_validatedamount`.

### `Checkbook.Plugins.UnfundedRequests.UnfundedRequestProcess`

FY27+ approval process; replaces the business process flows *UFR Acceptance* (State) and *UFR Validation* (OPR).
FY26 UFRs are ignored and keep them. Steps, roles and required columns are in `Helpers/UfrProcess.cs`; the
`UfrApprovalProcess` PCF mirrors them for display.

- **Pre-Operation:** only the decision the UFR is waiting for may be set, by an allowed role, with the step's
  required columns saved. Clearing the latest decisions returns the UFR to that step. `book_stateprocess` /
  `book_oprprocess` are always worked out from the decisions; a value sent by the caller is replaced.
- **State UFR:** each step takes only 0 (Send Forward / Accept) or 1 (Reject). Going forward from State Approval and
  NPM Accept need an active `book_spendplan` row with `book_rowtype` = 3 and an amount above 0. A rejection needs nothing.
- **State UFR, amounts:** NPM and final follow the unfunded amount until the NPM accepts (above 0, at most
  requested − funded). The BE or RI may then set the final amount (0 to the NPM amount) from RI Validation until
  the Outcome. See `2027 Process/2027 UFR.md` → State UFR amounts.
- **OPR UFR, NPM Recommendation and RI Action:** only 3 (Send Forward) or 0 (Reject) can be set.
- **OPR UFR, NPM Recommendation and Outcome:** refused while an active State UFR is not accepted by the NPM. The NPM
  amounts are locked once the OPR UFR has left NPM Input.
- **Outcome:** `book_outcomeamount` = total final amount of the active State UFRs (0 when denied), and
  `UnfundedRequestActions` marks them `book_newstateaction` = 3.
- **State UFR, reactivation:** clears the decisions, outcome and NPM amount as SYSTEM and restarts at State Input as Pending.
- **State UFR, comments:** an NPM rejection and a reactivation clear `book_stateprocessstatecomment`.
- **OPR UFR, last step:** the Outcome (not Awaiting Decision) finishes it and needs Outcome Narrative (Outcome Amount is calculated when there are State UFRs). The Outcome that *UFR - RI Actions* sets after an RI rejection, or `UnfundedRequestActions` after an NPM rejection, is let through.
- **RWG, RCoC, RISC and PPBG-C are left out for now**, so their outcome columns are not in the filter. See
  `2027 Process/2027 UFR.md` → Boards left out for now.

**Prerequisite:** columns `book_stateprocessstatecomment` and `book_stateprocessnpmcomment` (multiple lines of
text), `book_stateprocess` (choice `book_ufrstateprocess`) and `book_oprprocess` (choice
`book_ufroprprocess`) exist **before** the assembly is updated: `UnfundedRequestGenerator` fills them on create.
Give them no default value.

| # | Message | Primary entity | Stage | Mode | Filtering attributes | Notes |
|---|---------|----------------|-------|------|----------------------|-------|
| 1 | Update | `book_unfundedrequests` | **Pre-Operation** | Sync | `book_staterecommendation, book_stateaction, book_npmstaterecommendation, book_npmrecommendation, book_riaction, book_outcome, book_stateprocess, book_oprprocess, book_newstateaction, book_npmunfundedamount, book_finalunfundedamount, book_npmfundedbaseline, statecode` | No images. |

### `Checkbook.Plugins.UnfundedRequests.GenerateUnfundedRequestsPlugin` (Custom API)

One-time FY27+ backfill. Custom API `book_GenerateUnfundedRequests` (Global; allowed custom
processing step type None — the handler itself always runs sync). Modes, in order:
`CreateState` (Prioritizations) →
`CreateOpr` (directly funded Requirements). Create-only (never reactivates). Dry runs page and
list the records to act on; writes take one `RecordId` per call (a Custom API call is one
transaction). New rows come from the same `UfrFactory` as `UnfundedRequestGenerator`. No step
registration — set the Custom API's Plugin Type. Parameters are unchanged from the PF design.
Delete the old-flow FY27 OPR UFRs by hand before running it (see the runbook).
Full definition, browser runner and counter meanings:
[`devtools/ufr-backfill/README.md`](../../devtools/ufr-backfill/README.md).

### Upgrading from the PF design (Dev)

Do these **before** *Update assembly* — PRT refuses an assembly that no longer contains a type
with registered steps:

1. Unregister every step of `PrioritizationFundingUfrRollup`, then the plugin type itself.
2. Unregister `UnfundedRequestGenerator`'s two `book_prioritizationfunding` steps (Create, Update).
   (If left, they only trace "step can be removed" — but remove them.)

After the update:

3. Register `UnfundedRequestGenerator` steps 1–2 on `book_prioritization` (step 3 on
   `book_requirementfunding` stays as is).
4. `UnfundedRequestRollup` step 2: change the filter to `book_prioritization, book_higherlevelufr,
   statecode`; on steps 2 and 3 the PreImage needs only `book_higherlevelufr`.
5. Register `PrioritizationUfrRollup` (step 4).
6. `UnfundedRequestNameSetter`: the PreImage is no longer used and can be removed.
7. Delete the `book_prioritizationfunding` lookup on `book_unfundedrequests` (nothing reads it any
   more; the `book_validatedamount` formula was already switched to the Prioritization).

## Recalculations

All recalc plugins below register **Post-Operation Sync**. Most guard
`context.Depth > 1` (orchestrators call the shared helpers directly instead);
exceptions: `SpendPlanStateRollup`, `SpendPlanActualRollup` and `PrioritizationItemizedRollup` have no
depth guard (they must run nested), `PrioritizationSingleRfAutoAllocate` only stops
at Depth > 8, and `FundingLineTDPRemainingUpdater` enforces at Depth == 1 only.
A Depth > 1 guard also means Excel / bulk imports (which arrive at depth 2) skip
the roll-up — see the deferred depth-guard audit.

### `Checkbook.Plugins.Recalculations.PrioritizationFundingRollup`

Rolls `book_prioritizationfunding` junction amounts up onto **both** the parent
Prioritization's `book_newfundedamounttdp` + `book_validatedamount` **and** the
parent Requirement Funding's `book_fundedamount` + `book_validatedamount`. The
Prio aggregate + update lives in
`Helpers/FundingRollupHelper.RecalculatePrioritizationFunded`; the
RF leg calls `Helpers/FundingRollupHelper.RecalculateRFFunded` directly
(the Prio update this plugin issues runs at depth+1, where the depth-guarded
`PrioritizationRollupToRequirementFunding` early-returns, so it never fires to
refresh the RF). On re-parent it recalcs both the old and new RF.

| # | Message | Primary entity                | Stage           | Mode | Filtering attributes                                                                | Notes |
|---|---------|-------------------------------|-----------------|------|-------------------------------------------------------------------------------------|-------|
| 1 | Create  | `book_prioritizationfunding`  | Post-Operation  | Sync | *(none)*                                                                            | Recalc new parent Prio + new parent RF. |
| 2 | Update  | `book_prioritizationfunding`  | Post-Operation  | Sync | `book_fundedamount, book_validatedamount, book_prioritization, book_requirementfunding, statecode` | Recalc current parent Prio + RF; recalc old parent Prio/RF on re-parent. **Requires PreImage** (`book_fundedamount, book_validatedamount, book_prioritization, book_requirementfunding`). |
| 3 | Delete  | `book_prioritizationfunding`  | Post-Operation  | Sync | *(none)*                                                                            | Recalc pre-image parent Prio + RF. **Requires PreImage** (`book_prioritization, book_requirementfunding`). |

### `Checkbook.Plugins.Recalculations.SpendPlanStateRollup`

Keeps the Mode-C (State-Rollup) bucket funded amount in sync: recomputes
`book_fundedamount` on any existing `book_spendplan` rows for the affected
(State, Fund, SAG, FY) bucket = Σ of that bucket's active State-Rollup PFs'
`book_fundedamount` (PF → LOA for Fund/SAG, PF → Prio for State/FY). A PF that
moves buckets or leaves State-Rollup recomputes both its old and new bucket.
Only buckets that already have spend-plan rows are touched. Never creates rows.

| # | Message | Primary entity                | Stage           | Mode | Filtering attributes | Notes |
|---|---------|-------------------------------|-----------------|------|----------------------|-------|
| 1 | Create  | `book_prioritizationfunding`  | Post-Operation  | Sync | *(none)*             | Recompute the new PF's bucket. |
| 2 | Update  | `book_prioritizationfunding`  | Post-Operation  | Sync | `book_fundedamount, book_spendplanmode, book_lineofaccounting, book_prioritization, statecode` | Recompute old + new bucket. **Requires PreImage** (`book_prioritization, book_lineofaccounting, book_spendplanmode, book_fundedamount, statecode`). |
| 3 | Delete  | `book_prioritizationfunding`  | Post-Operation  | Sync | *(none)*             | Recompute the pre-image bucket. **Requires PreImage** (`book_prioritization, book_lineofaccounting, book_spendplanmode, book_fundedamount, statecode`). |

### `Checkbook.Plugins.Recalculations.SpendPlanActualRollup`

Writes `book_prioritization.book_spendplanactual` = Σ the 12 months of the Prioritization's active
Actual rows (`book_rowtype = 1`). Blank when no month has an amount; an entered 0 counts. Only Breakout
plans have such rows, so State-Rollup, Centrally Managed and FY26 Prioritizations stay blank. A moved
row refreshes both Prioritizations. Runs as SYSTEM for the write. The State UFR shows the amount through
a formula column. Needs `book_spendplanactual` (decimal) on `book_prioritization` **before** the steps are
registered. Actuals entered earlier: `devtools/spendplan-actual-backfill/spendplan-actual-console.js`.

| # | Message | Primary entity   | Stage          | Mode | Filtering attributes | Notes |
|---|---------|------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_spendplan` | Post-Operation | Sync | *(none)* | No images. |
| 2 | Update  | `book_spendplan` | Post-Operation | Sync | `book_newoctober, book_newnovember, book_newdecember, book_newjanuary, book_newfebruary, book_newmarch, book_newapril, book_newmay, book_newjune, book_newjuly, book_newaugust, book_newseptember, book_rowtype, book_prioritization, statecode` | **Requires PreImage** (`book_rowtype, book_prioritization`). |
| 3 | Delete  | `book_spendplan` | Post-Operation | Sync | *(none)* | **Requires PreImage** (`book_rowtype, book_prioritization`). |

### `Checkbook.Plugins.Recalculations.PrioritizationRollupToRequirementFunding`

Rolls child Prioritization funded/validated totals up onto the parent
Requirement Funding. Depth-guarded; depth-1 actors (e.g.
`RealignmentProcessor`, `TurnInApprovalPlugin`) that need the result after
their own nested Prio updates must call `FundingRollupHelper.RecalculateRFFunded`
directly.

| # | Message | Primary entity        | Stage           | Mode | Filtering attributes                                                                                          | Notes |
|---|---------|-----------------------|-----------------|------|---------------------------------------------------------------------------------------------------------------|-------|
| 1 | Create  | `book_prioritization` | Post-Operation  | Sync | *(none)*                                                                                                      | Recalc parent RF. |
| 2 | Update  | `book_prioritization` | Post-Operation  | Sync | `book_newfundedamounttdp, book_validatedamount, book_requirementfunding, statecode`                           | Recalc parent RF. **Requires PreImage** (`book_requirementfunding`). |
| 3 | Delete  | `book_prioritization` | Post-Operation  | Sync | *(none)*                                                                                                      | Recalc pre-image parent RF. **Requires PreImage** (`book_requirementfunding`). |

### `Checkbook.Plugins.Recalculations.PrioritizationSingleRfAutoAllocate`

Auto-allocates a Prioritization's funded/validated total to its **single**
Requirement Funding when the Requirement has exactly **one** active RF for the
Prio's Fiscal Year (FY27+). Removes the "type Funded, then re-type it in Allocate
to RFs" double entry by materializing / syncing the one `book_prioritizationfunding`
junction whenever the NPM sets the Prio total. Covers **both** funding modes —
Direct (NPM types `book_newfundedamounttdp` / `book_validatedamount` in the V&F
editor) and Itemized (`PrioritizationItemizedRollup` sums the details onto the
same two fields) — because both fire this step's filter. It recalculates the
parent RF directly via `FundingRollupHelper.RecalculateRFFunded` (the
junction write lands at depth ≥ 2, where `PrioritizationFundingRollup`
self-guards and won't refresh the RF). No pre-image needed — the post-operation
`Retrieve` reads the committed totals + parents.

**FY26 guard.** A Prio that already funds an RF through the legacy direct
`book_requirementfunding` lookup is skipped outright — that is the FY26 shape,
and the RF roll-up (`FundingRollupHelper.BuildRFFundedUpdate`) UNIONs the
direct-lookup path with the junction path on the assumption they are mutually
exclusive per RF. Materializing a junction for a Prio that also carries the
direct lookup lands it in **both** sums and the RF double-counts it → a spurious
`Funded > TDP` failure on save. The guard keys off the presence of
`book_requirementfunding` (not the Fiscal Year option value), so it holds
whatever the FY picklist integers are.

**Single-RF only.** When the Requirement has 2+ active RFs for the FY it no-ops
and leaves the junctions to the manual "Allocate to RFs" dialog. It also no-ops
below NPM Review (status ≠ 4), so it never collides with the pull-back cleanup.
An idempotent guard (junction already equals the target) is the final backstop
against a roll-up echo. Gated so it never re-points or collapses a hand-built
multi-junction / mismatched-RF layout.

| # | Message | Primary entity        | Stage           | Mode | Filtering attributes                                | Notes |
|---|---------|-----------------------|-----------------|------|-----------------------------------------------------|-------|
| 1 | Create  | `book_prioritization` | Post-Operation  | Sync | *(none)*                                            | Materializes the single junction on a Prio created already funded at NPM Review (rare; import/automation). |
| 2 | Update  | `book_prioritization` | Post-Operation  | Sync | `book_newfundedamounttdp, book_validatedamount`     | Syncs the single junction to the new total. **Rank: after `PrioritizationRollupToRequirementFunding`.** No pre-image. |

### `Checkbook.Plugins.Recalculations.RequirementDetailFundingRollup`

Rolls `book_requirementdetailfunding` junction amounts up onto both the
parent Requirement Detail and the parent Requirement Funding.

| # | Message | Primary entity                   | Stage           | Mode | Filtering attributes                                                                                            | Notes |
|---|---------|----------------------------------|-----------------|------|-----------------------------------------------------------------------------------------------------------------|-------|
| 1 | Create  | `book_requirementdetailfunding`  | Post-Operation  | Sync | *(none)*                                                                                                        | Recalc new parent RD + parent RF. |
| 2 | Update  | `book_requirementdetailfunding`  | Post-Operation  | Sync | `book_fundedamount, book_validatedamount, book_requirementdetail, book_requirementfunding, statecode`           | Recalc current + previous parents on re-parent. **Requires PreImage** (`book_fundedamount, book_validatedamount, book_requirementdetail, book_requirementfunding`). |
| 3 | Delete  | `book_requirementdetailfunding`  | Post-Operation  | Sync | *(none)*                                                                                                        | Recalc pre-image parents. **Requires PreImage** (`book_requirementdetail, book_requirementfunding`). |

### `Checkbook.Plugins.Recalculations.DecisionRollupRecalculator`

Forces the Funding Track's `book_decisiontotal` roll-up to recalc immediately
(via `CalculateRollupFieldRequest`) and refreshes the associated LOA's
TDP / Remaining.

| # | Message | Primary entity   | Stage           | Mode | Filtering attributes | Notes |
|---|---------|------------------|-----------------|------|----------------------|-------|
| 1 | Create  | `book_decision`  | Post-Operation  | Sync | *(none)*             | New decision affects its FT's roll-up. |
| 2 | Update  | `book_decision`  | Post-Operation  | Sync | `book_amount, book_fundingtrack, statecode` | Recalc both old + new FT on re-parent. **Requires PreImage** (`book_fundingtrack`). |
| 3 | Delete  | `book_decision`  | Post-Operation  | Sync | *(none)*             | Recalc pre-image FT. **Requires PreImage** (`book_fundingtrack`). |

### `Checkbook.Plugins.Recalculations.FundingTrackTDPRecalculator`

Recalculates the LOA's TDP whenever a Funding Track is created/updated/deleted
or its LOA/Resource Amount changes.

| # | Message | Primary entity        | Stage           | Mode | Filtering attributes                                            | Notes |
|---|---------|-----------------------|-----------------|------|-----------------------------------------------------------------|-------|
| 1 | Create  | `book_fundingtrack`   | Post-Operation  | Sync | *(none)*                                                                        | Recalc LOA. |
| 2 | Update  | `book_fundingtrack`   | Post-Operation  | Sync | `book_beginningbalancereadonly, book_lineofaccountingloa, book_newresourceamount, statecode` | Recalc current + old LOA on re-link. **Requires PreImage** (`book_lineofaccountingloa`). |
| 3 | Delete  | `book_fundingtrack`   | Post-Operation  | Sync | *(none)*                                                                        | Recalc pre-image LOA. **Requires PreImage** (`book_lineofaccountingloa`). |

> See [`LOAs/REGISTRATION.md`](LOAs/REGISTRATION.md) for the ordering
> contract with `FundingTrackLOASynchronizer` (the synchronizer runs pre-op,
> this recalc runs post-op — together they let the recalc see both the
> pre-image's old LOA and the synchronizer's new LOA).

> **Filtering-attribute gotcha.** `book_newresourceamount` (Resource Amount) is
> a **Power Fx formula column** (`= Sum(book_beginningbalancereadonly,
> book_newdecisiontotal)`) — it is computed on read, never appears in an Update
> `Target`, and so can **never** fire this step. It is listed for documentation
> only; the real writable triggers are `book_beginningbalancereadonly` and
> `statecode`. Decision-driven amount changes roll up via the separate
> `book_decision` step (see `DecisionRollupRecalculator`), not through this one.

> **Bulk load / import (fixed Oct 2026).** Import from Excel/CSV (the Import
> Wizard) writes each row from an async import job at **Depth 2**, where the
> old `Depth > 1` guard skipped the recalc (verified in Blipsnchitz: imported
> Decisions left LOA TDP stale). Web API `$batch` and SDK `ExecuteMultiple`
> run at Depth 1 and were never affected. `FundingTrackTDPRecalculator` and
> `DecisionRollupRecalculator` now opt in to `LOATouchPropagator.RecalcWhenNested`:
> they run at any depth and skip only when an *upstream* ancestor is a write on
> an LOA-touch table (Decision, Funding Track, LOA, Ledger, Requirement Funding)
> or the `book_GenerateLOAs` / `book_RecalculateLOATDP` Custom APIs — the
> recursion brake. Dataverse also chains the operation's own outer context as a
> parent; `Helpers/PipelineAncestryHelper` ignores that (same message + table +
> record). So imported Decisions and Funding Tracks now roll up to LOA TDP.
> The Ledger and Requirement Funding propagators keep the plain `Depth > 1`
> skip (orchestrators write those and recalc themselves).
> `FundingTrackLOASynchronizer` (pre-op) follows the same rule, skipping only
> under an FT/LOA write, so a *bulk grain change* re-links the FT before the
> post-op recalc runs. `book_RecalculateLOATDP` (below) remains the safety net
> for historical drift.

### `Checkbook.Plugins.Recalculations.LOATDPReconciler`

Custom API `book_RecalculateLOATDP` — bulk-reconciles LOA TDP by recomputing
each active LOA from scratch (`Σ active-FT book_newresourceamount + Ledger net
− allocated`) via `TDPCalculationHelper.BatchRecalculateLOATDP`. Run it after
the annual bulk Funding Track load (or any bulk change that lands at Depth ≥ 2
and is skipped by `FundingTrackTDPRecalculator`). Invoked directly it runs at
Depth 1; the LOA writes it issues land at Depth 2 where
`FundingLineTDPRemainingUpdater` allows them. The recompute is idempotent, so
partial runs are safe to re-run.

- Unique name: `book_RecalculateLOATDP`
- Binding type: **Global** (unbound).
- Is function: **No**.
- Allowed custom processing step type: **Async + Sync** (run **Async** for
  large scopes to dodge the 2-minute sync-sandbox limit).
- Plugin type: **`Checkbook.Plugins.Recalculations.LOATDPReconciler`** (set after the assembly is registered).
- Request parameters:
  | Name | Type | Optional | Notes |
  |---|---|---|---|
  | `FiscalYear` | Integer | Yes | LOA `book_fiscalyear` option-set value. `0` or omitted = all FYs. |
  | `BatchSize`  | Integer | Yes | Max LOAs to reconcile this invocation. `0` or omitted = every LOA in scope in one shot. When `> 0`, page with `PageNumber` until `HasMore` is false. |
  | `PageNumber` | Integer | Yes | 1-based page for sliced runs; default `1`. Only meaningful with `BatchSize > 0`; keep `BatchSize` constant across the loop. |
- Response properties:
  | Name | Type | Notes |
  |---|---|---|
  | `TotalInScope` | Integer | Active LOAs matching the scope. |
  | `Processed`    | Integer | LOAs reconciled this invocation. |
  | `HasMore`      | Boolean | More LOAs remain beyond this page (BatchSize runs only). |

> No filtering step — this is a Custom API message handler, not an entity step.
> Per-LOA failures are caught, traced, and skipped inside
> `BatchRecalculateLOATDP`; re-run to pick up any that failed.

> **TDP Remaining non-negative guard.** `TDPCalculationHelper.RecalculateLOATDP`
> / `BatchRecalculateLOATDP` refuse to write a TDP Remaining that would drop
> **below zero and below the LOA's current value**, throwing
> `InvalidPluginExecutionException` (which rolls the transaction back). This is a
> *delta* guard — a corrective edit that improves an already-negative LOA is
> still allowed; only actions that worsen or newly create a deficit are blocked.
> Because every write to `book_newtdpremaining` funnels through these two
> methods, the guard covers **all** paths at once: RF allocation, Funding Track
> reduction/delete, Ledger debit, and Realignment / Turn-In / State-Swap
> settlement. No new step registration is needed — the guard rides the existing
> Post-Operation recalc steps and the orchestrator recalc calls.
>
> Exemptions (callers pass `enforceNonNegative: false`): the **intermediate**
> recalc inside `RealignmentProcessor` and `SwapApprovalPlugin` (issued after the
> ledger write but before the paired RF move — a legitimate transient; the final
> recalc in each still enforces), and the **`book_RecalculateLOATDP` reconcile
> API**, which reports the true value on legacy-negative LOAs rather than
> blocking. Not covered: bulk Funding Track edits at Depth ≥ 2, which skip the
> real-time recalc entirely (see the bulk-load caveat above) — reconcile still
> writes their true value.

### `Checkbook.Plugins.Recalculations.LedgerCreateFundingLineUpdater`

On Ledger Create, recalculates the LOA's TDP / Remaining to reflect the new
debit or credit entry.

| # | Message | Primary entity | Stage           | Mode | Filtering attributes | Notes |
|---|---------|----------------|-----------------|------|----------------------|-------|
| 1 | Create  | `book_ledger`  | Post-Operation  | Sync | *(none)*             | Recalcs the LOA referenced on the new Ledger row. |

### `Checkbook.Plugins.Recalculations.FundingLineTDPRemainingUpdater`

Defense-in-depth guard that rejects any direct edit of `book_newtdp` on an
LOA. LOA TDP is strictly derived from `Σ FundingTrack.ResourceAmount + Ledger
net` and maintained by the LOA-touch propagators above; a manual edit would
silently drift until the next propagator run reset it. The form should also
lock `book_newtdp` read-only and field-level security should restrict the
column's write privilege — this plugin is the last line of defense against
WebAPI / Excel / admin edits.

| # | Message | Primary entity      | Stage           | Mode | Filtering attributes | Notes |
|---|---------|---------------------|-----------------|------|----------------------|-------|
| 1 | Update  | `book_fundingline`  | Post-Operation  | Sync | `book_newtdp`        | Throws `InvalidPluginExecutionException` if `book_newtdp` is in the target payload — rolls back the Update transaction. |

### `Checkbook.Plugins.Recalculations.RequirementFundingTDPRemainingUpdater`

When RF TDP / LOA changes (or the RF is created/deleted), recalculates the
LOA's TDP Remaining so the form view doesn't go stale.

| # | Message | Primary entity            | Stage           | Mode | Filtering attributes                       | Notes |
|---|---------|---------------------------|-----------------|------|--------------------------------------------|-------|
| 1 | Create  | `book_requirementfunding` | Post-Operation  | Sync | *(none)*                                   | Recalcs LOA. |
| 2 | Update  | `book_requirementfunding` | Post-Operation  | Sync | `book_newtdp, book_lineofaccounting`          | Recalcs LOA on TDP / LOA change. |
| 3 | Delete  | `book_requirementfunding` | Post-Operation  | Sync | *(none)*                                   | Recalcs pre-image LOA. **Requires PreImage** (`book_lineofaccounting`). |

---

## TurnIns

> **FY27 Turn-Ins (2026-10-15)** — see [`../docs/TurnIn-FY27-Redesign.md`](../docs/TurnIn-FY27-Redesign.md).
> FY27+ State-origin Turn-Ins carry **no header Fund/PG**: each line is a
> Prioritization Funding junction (State) or a Requirement Funding (BE), so one
> Turn-In can span several Fund/SAGs. AFP/Allotment are sized **per item**
> (`TurnInItemAmountCalculator`) and rolled up to the header (`TurnInItemRollup`);
> the header `TurnInAmountCalculator` skips FY27. `TurnInValidator` runs
> `TurnInRules` (per-PF funded, itemized detail reductions, RF Withholding first
> + RDF reductions) and `TurnInApprovalPlugin` runs `TurnInExecutor` (junction
> reductions, Requested lowered, per-debit-LOA ARNG credit, per-Fund/PG
> distributions). FY26 and zero-item Sweep Turn-Ins keep the existing path.
> Branch key: `book_turnin.book_fiscalyear` (`TurnInRules.IsLegacy`, inverted).
> **FY27 RF-level route (2026-10-16):** a Turn-In whose lines are all RF-level is
> created by an NPM and approved in one step by a Resource Integrator / HQ /
> Checkbook Administrator on `book_beapproved`; `TurnInValidator` refuses a State
> approval on it and skips the State-first ordering, and `TurnInApprovalPlugin`
> executes on `book_beapproved` alone. The two-step text below is FY26.

### `Checkbook.Plugins.TurnIns.TurnInAmountCalculator`

Pre-op writer that keeps `book_afpamount` and `book_allotmentamount` in sync
with `book_newamount × current_pct` for **Kind A** Turn-Ins. Skips entirely
when `book_origin = Sweep` — the Generate Distributions sweep owns those
values for Kind B.

Each amount has a sticky manual-override flag — `book_afpoverridden` and
`book_allotmentoverridden`. When a flag is set, that amount is human-entered
and the calculator leaves it untouched (it will **not** be re-derived on a
later TDP/Fund/PG change). The two are independent, so a state can pin AFP
(e.g. to 0 — return TDP without AFP) while Allotment keeps auto-correcting.
Both flags are in the Update filter/pre-image so **clearing** a flag
retriggers a recompute of that amount.

| # | Message | Primary entity | Stage         | Mode | Filtering attributes                                               | Notes |
|---|---------|----------------|---------------|------|--------------------------------------------------------------------|-------|
| 1 | Create  | `book_turnin`  | Pre-Operation | Sync | *(none)*                                                           | Initial AFP/Allotment computation (respects override flags). |
| 2 | Update  | `book_turnin`  | Pre-Operation | Sync | `book_newamount, book_fund, book_pg, book_fundcenter, book_origin, book_afpoverridden, book_allotmentoverridden` | Re-computes on input change or when an override flag is cleared/set. **Requires PreImage** (`book_newamount, book_fund, book_pg, book_fundcenter, book_origin, book_afpoverridden, book_allotmentoverridden`). |

### `Checkbook.Plugins.TurnIns.TurnInValidator`

Pre-op validation of an in-flight Turn-In approval. Idempotency (no
duplicate ledgers), header math, per-item math, aggregated availability per
source, and approval ordering.

> **National chain (FY27+ RF-level, "TARC Requirement (NPM)") — 2026-12-10.**
> NPM Submit (`book_stateapproved`, NPM) → RI Approve (`book_ridecision` = Approved,
> Resource Integrator) → CSOR Approve (`book_csordecision` = Approved, HQ) → BE Approve
> (`book_beapproved`, Budget Executor). Checkbook Administrators pass every gate. Each stage
> requires the previous one; RI / CSOR are rejected on State-chain and FY26 Turn-Ins. RI /
> CSOR denials are role-gated too. The validator stamps `book_ridecisionby/on` and
> `book_csordecisionby/on` when the decision changes. `book_ridecision` / `book_csordecision`
> **must be in the step's filtering attributes** — without them an RI / CSOR save is neither
> role-gated nor stamped (`TurnInApprovalPlugin` still refuses to post until both are Approved).
> State chain (Prioritization): State Submit → BE Approve, unchanged.

> **Two-step approval (RF-only Turn-Ins).** RF-only Turn-Ins (any item with
> no Prioritization) require **both** State and BE approval, granted in two
> separate saves: State approves first (routing the Turn-In to Budget
> Execution), then BE. The validator does **not** demand both flags on every
> save — that deadlocked step one (State-only save rejected for missing BE,
> BE-only save rejected for missing State, so neither side could move). It
> only enforces *ordering*: a save that grants BE approval requires State
> approval to already be effective. The **RF-only "BE before funds move"
> rule itself is enforced by the post-op orchestrator's execution-readiness
> gate** (`TurnInApprovalPlugin` creates no ledgers until RF-only Turn-Ins
> are both State- and BE-approved), not by a hard block here. Mirrors the
> `SwapValidator` / `SwapApprovalPlugin` split.

> **State-only rule (regular states must use a Prioritization).** A regular
> geographic-state user — a member of a `{ABBR} - State Approver` /
> `{ABBR} - State Administrator` owner team whose ABBR is **not** PEC or WTC —
> may **not** turn in items sourced directly from a Requirement Funding; every
> Turn-In Item must carry a Prioritization. PEC and WTC are non-geographic
> entities and stay **exempt** (they may turn in RF-only). Checkbook
> Administrators and Budget Executors hold no such state team and pass. The
> check runs via `StateMembershipHelper.IsRestrictedStateUser` (a name-pattern query
> over the user's team memberships) on the State's approval save. Exempt
> abbreviations live in `TurnInValidator.RfOnlyExemptAbbreviations`; the state
> owner-team suffixes live in `StateMembershipHelper.StateTeamSuffixes`.

Also enforces **role gating** via `UserRoleHelper`: State approval requires
`Book - State Approver`, `Book - State Administrator`, or
`Book - Checkbook Administrator`; BE approval requires `Book - Budget Executor`
or `Book - Checkbook Administrator`. Role names come straight from the
`src/ARNGCheckbook/Roles/*.xml` source of truth — keep in sync if a role is
renamed. The PCF process-bar control mirrors these lists on the UI side.

| # | Message | Primary entity | Stage         | Mode | Filtering attributes                  | Notes |
|---|---------|----------------|---------------|------|---------------------------------------|-------|
| 1 | Update  | `book_turnin`  | Pre-Operation | Sync | `book_stateapproved, book_beapproved, book_ridecision, book_csordecision` | Fires when the payload carries an approval flag = true or an RI / CSOR decision (value-based, not transition-based — so a re-save that re-drives a stuck approval is validated + role-gated like the original). **Requires PreImage** (`book_stateapproved, book_beapproved, book_newamount, book_origin, book_afpamount, book_allotmentamount, book_fiscalyear`) — `book_fiscalyear` picks the FY27 rules (falls back to a Retrieve when missing from the image); origin + AFP/Allotment amounts are needed to evaluate the sweep-origin AFP-only path. If the deployed image is missing `book_newamount`/`book_origin`/`book_afpamount`/`book_allotmentamount`, the plugin falls back to a single Retrieve for the absent columns (guards against pre-image drift that otherwise made the sweep AFP-only guard misfire — reading 0 and rejecting a Turn-In that carried a positive AFP amount). Registering the full image above avoids the extra Retrieve. |

### `Checkbook.Plugins.TurnIns.TurnInApprovalPlugin`

Post-op orchestrator that executes the approved Turn-In: resolves credit
LOA, creates Ledger debit/credit pair, creates AFP/Allotment Distributions,
updates Prios and (for RF-only items) RFs, rolls up parent RFs, recalcs
touched LOAs, and deactivates the Turn-In.

**Owns the execution-readiness gate:** after loading items it computes
`readyToExecute` = RF-only ? (State && BE approved) : State approved, and
returns without side effects when not ready. This is where the RF-only
"BE approval before funds move" rule is enforced (the validator now permits
the intermediate State-only approval so it can route to BE). The value-based
trigger re-drives this orchestrator on the second approval's save, at which
point both flags are effective and it executes once.

Trigger semantics (hardened Jul 2026, same pattern as `RealignmentProcessor`):
fires when the payload carries an approval flag = true **and the pre-image
shows the record still active** (deactivation-on-completion is the "processed"
marker; ledger existence is the durable double-processing barrier). **No
nesting or Depth guard** (removed Aug 2026, preemptively — the ancestor-walk
guard silently dropped every approval on `book_realignments` and
`book_stateswap` once server-side field setters nested the decision save).
The guard protected nothing: the step is filtered on the approval flags, and
both deactivation Updates (step 7's and `TurnInDeactivator`'s) write only
statecode/statuscode, so neither can re-trigger it.

| # | Message | Primary entity | Stage           | Mode | Filtering attributes                  | Notes |
|---|---------|----------------|-----------------|------|---------------------------------------|-------|
| 1 | Update  | `book_turnin`  | Post-Operation  | Sync | `book_stateapproved, book_beapproved` | Fires when an approval flag is in the payload and the record is active; idempotency-guarded via ledger existence. **Requires PreImage** (full image — must include `statecode`; reads `book_stateapproved, book_beapproved, book_newamount, book_fund, book_pg, book_fundcenter, book_origin, book_afpamount, book_allotmentamount`). |

> See [`TurnIns/REGISTRATION.md`](TurnIns/REGISTRATION.md) for the
> `book_TurnInCreditOPR` env var that this plugin reads via
> `TurnInLOAResolver` for FY27+ records.

### `Checkbook.Plugins.TurnIns.TurnInDeactivator`

Post-op handler for the **denied** path: when `book_stateapproved` flips
true → false, deactivates the Turn-In (statecode = Inactive) and stamps
`book_turninstatus` = **Denied** in the same write (all FYs). A denied Turn-In is
final and kept for record keeping — the user creates a new one. The FY27 approval
PCF's BE **Deny** is exactly this: it writes `book_stateapproved = false` +
`book_turninstatus = Denied`, which this step turns into the deactivation (no
registration change — the step filter stays `book_stateapproved`).
FY27+ approval gate (`TurnInApprovalPlugin`): **every** non-legacy Turn-In needs
State **and** BE approval before execution (RF-level too: the NPM submits on
`book_stateapproved`, then BE / RI / CSOR decides); a State / NPM approval stamps `book_turninstatus` = Awaiting BE Approval (no ledgers
yet) and BE approval stamps Approved on completion — ledgers are created only then.
Requires the `book_turninstatus` optionset (Pending 0 / Awaiting BE Approval 1 /
Approved 2 / Denied 3, default Pending). No financial
side effects — `TurnInValidator`'s idempotency guarantees no ledgers exist
when this path runs. Denial detection stays transition-based (a bare false
can't distinguish "denied" from "never approved"). **No nesting or Depth
guard** (removed Aug 2026, preemptively — same rationale as
`TurnInApprovalPlugin` above): the step is filtered on `book_stateapproved`
and the deactivation Updates write only statecode/statuscode, so self
re-entry is impossible; the transition check + already-inactive check are
the idempotency barrier.

| # | Message | Primary entity | Stage           | Mode | Filtering attributes      | Notes |
|---|---------|----------------|-----------------|------|---------------------------|-------|
| 1 | Update  | `book_turnin`  | Post-Operation  | Sync | `book_stateapproved`      | Only acts on true → false transitions. **Requires PreImage** (`book_stateapproved, statecode`). |

### `Checkbook.Plugins.TurnIns.TurnInRequiresBEApprovalRecalc`

Keeps `book_turnin.book_requiresbeapproval` in sync as child Turn-In Items
change. Rule: BE Approval is required only when the Turn-In has **at least one
active item and any active item lacks a Prioritization** (RF-only item — funds
moving at the Requirement/RF level, outside a Prioritization). A zero-item
Turn-In (AFP-only / sweep-origin) is **State-approved only — no BE gate**. The
flag is what the Turn-In BPF branches on to route the BE Approval stage;
`TurnInValidator` enforces the same rule at approval time.

Cross-entity writer (writes `book_turnin`, triggered by `book_turninitems`), so
it does not recurse with the other Turn-In steps. The plugin no-ops the Update
when the flag already matches to avoid noise on the Turn-In sync stack.

| # | Message | Primary entity      | Stage           | Mode | Filtering attributes                          | Notes |
|---|---------|---------------------|-----------------|------|-----------------------------------------------|-------|
| 1 | Create  | `book_turninitems`  | Post-Operation  | Sync | *(none)*                                      | Recalc parent Turn-In. |
| 2 | Update  | `book_turninitems`  | Post-Operation  | Sync | `book_turnin, book_prioritization, statecode` | Recalc parent(s) — also the old parent on reparent. **Requires PreImage** (`book_turnin, book_prioritization, statecode`). |
| 3 | Delete  | `book_turninitems`  | Post-Operation  | Sync | *(none)*                                      | Recalc parent Turn-In. **Requires PreImage** (`book_turnin`). |

### `Checkbook.Plugins.TurnIns.TurnInItemAmountCalculator` *(FY27, new 2026-10-15)*

Sizes `book_turninitems.book_afpamount` / `book_allotmentamount` = item amount ×
current AFP / Allotment percentage for the item LOA's (Fund, PG) — the LOA comes from
the item's PF junction RF, or its own RF for RF-level items. Per-item sticky overrides
`book_afpoverridden` / `book_allotmentoverridden` freeze an amount. No-ops when the
parent Turn-In is FY26.

| # | Message | Primary entity      | Stage         | Mode | Filtering attributes | Notes |
|---|---------|---------------------|---------------|------|----------------------|-------|
| 1 | Create  | `book_turninitems`  | Pre-Operation | Sync | *(none)*             | Rank 1. |
| 2 | Update  | `book_turninitems`  | Pre-Operation | Sync | `book_newturninamount, book_prioritizationfunding, book_requirementfunding, book_turnin, book_afpoverridden, book_allotmentoverridden` | Rank 1. **Requires PreImage** (same columns). |

### `Checkbook.Plugins.TurnIns.TurnInItemRollup` *(FY27, new 2026-10-15)*

Keeps the FY27 header `book_newamount`, `book_afpamount`, `book_allotmentamount` equal
to Σ over the Turn-In's active items (skips FY26, Sweep-origin and inactive Turn-Ins;
no-ops when unchanged). Header writes re-fire `TurnInAmountCalculator`, which skips FY27.

| # | Message | Primary entity      | Stage          | Mode | Filtering attributes | Notes |
|---|---------|---------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_turninitems`  | Post-Operation | Sync | *(none)*             | Rank 2. |
| 2 | Update  | `book_turninitems`  | Post-Operation | Sync | `book_newturninamount, book_afpamount, book_allotmentamount, book_turnin, statecode` | Rank 2. **Requires PreImage** (`book_turnin`). |
| 3 | Delete  | `book_turninitems`  | Post-Operation | Sync | *(none)*             | Rank 2. **Requires PreImage** (`book_turnin`). |

### `Checkbook.Plugins.TurnIns.TurnInLineLock` *(new 2026-10-16, all FYs)*

Freezes a Turn-In's lines once it is past draft: blocks Create / Update / Delete of
`book_turninitems`, `book_turnindetailreduction` and `book_turninrdfreduction` — including
re-parenting a line onto or off such a Turn-In — when the parent Turn-In is **inactive**
(processed or denied), **carries an approval** (`book_stateapproved` or `book_beapproved`),
or **has ledger rows**. Editing or deleting a completed Turn-In's lines does not reverse the
funds already moved, so users must not be able to "undo" one that way. Only exception: the
cascade from deleting the whole Turn-In (ParentContext = Delete of `book_turnin`, e.g. Generate
Distributions removing a spent Sweep tracker). No role bypass.

| # | Message | Primary entity | Stage | Mode | Filtering attributes | Notes |
|---|---------|----------------|-------|------|----------------------|-------|
| 1–3 | Create / Update / Delete | `book_turninitems` | Pre-Operation | Sync | *(none)* | Rank 1. Update + Delete **PreImage** (`book_turnin`). |
| 4–6 | Create / Update / Delete | `book_turnindetailreduction` | Pre-Operation | Sync | *(none)* | Rank 1. Update + Delete **PreImage** (`book_turnin`). |
| 7–9 | Create / Update / Delete | `book_turninrdfreduction` | Pre-Operation | Sync | *(none)* | Rank 1. Update + Delete **PreImage** (`book_turnin`). |

Sandbox registration script: `devtools/sandbox-import/schema/register_turnin_fy27_steps.py`.

---

## State Swaps

The State Swap flow moves funding between two states via paired debit/credit
Prioritizations. Six plugin classes cover derived-fields, roll-up, validation,
auto-sharing, BE-approval orchestration, and denial reset. Design and data-model
detail is in [`../dist/SCHEMA-StateSwap.md`](../dist/SCHEMA-StateSwap.md).

**FY27+ (2026-10-21):** swaps whose `book_newfiscalyear` is FY27 or later are **PF → PF legs**
(`book_debitprioritizationfunding` → `book_creditprioritizationfunding`) with Prio-level itemized
detail adjustments (`book_swapdetailreduction` / `book_swapdetailincrease`). Every plugin below
branches on the FY; FY26 swaps keep the Prio-level path unchanged. A seventh class,
`SwapLineLock`, locks FY27 lines once either state approves. Design:
[`../docs/StateSwap-FY27-Redesign.md`](../docs/StateSwap-FY27-Redesign.md); sandbox registration:
`devtools/sandbox-import/schema/register_swap_fy27_steps.py`; end-to-end check:
`devtools/sandbox-import/data-seed/transactional/fy27_swap_validate.py`.

### `Checkbook.Plugins.StateSwaps.SwapItemDerivedFieldsPlugin`

Pre-op writer on `book_swapitem`. Denormalizes `book_fund`, `book_pg`, and
`book_debitstate` from the debit Prio's LOA + State onto the item. Also
enforces the per-row invariants (both Prios share a Fund + PG; the two Prios
belong to distinct states matching the parent's StateA + StateB; amount > 0).

**FY27+:** the item names PFs instead of Prios. The plugin requires the debit PF, derives
`book_debitprioritization` / `book_creditprioritization` + Fund / PG / Debit State from the PFs
(PF → RF → LOA), and requires each PF to be active, funded and on an NPM Review Prio, the credit
PF's Fund to share the debit Fund's appropriation (first 4 characters of the name) and Fiscal Year
(Fund / PG / SAG may differ), and the two states to be the parent's, one each.

| # | Message | Primary entity   | Stage         | Mode | Filtering attributes                                                                                          | Notes |
|---|---------|------------------|---------------|------|---------------------------------------------------------------------------------------------------------------|-------|
| 1 | Create  | `book_swapitem`  | Pre-Operation | Sync | *(none)*                                                                                                      | Initial derived-field write + invariant enforcement. |
| 2 | Update  | `book_swapitem`  | Pre-Operation | Sync | `book_debitprioritization, book_creditprioritization, book_stateswap, book_newamount, book_debitprioritizationfunding, book_creditprioritizationfunding` | Re-derive on any input change. **Requires PreImage** (same six attributes). The two PF lookups were added for FY27 (2026-10-21). |

### `Checkbook.Plugins.StateSwaps.SwapRollupPlugin`

Post-op cross-entity writer that keeps `book_stateswap.book_totalsentbya`,
`book_totalsentbyb`, `book_isbalanced` and `book_crosssag` in sync as child items change.
Handles reparent (recomputes both old and new parent on Update). `book_crosssag`
(2026-12-10, Two Options, default No) = `SwapRules.CrossesSag`; it only drives the approval
stepper (2 or 3 steps) — the approval plugins recompute it live.

| # | Message | Primary entity  | Stage           | Mode | Filtering attributes                                             | Notes |
|---|---------|-----------------|-----------------|------|------------------------------------------------------------------|-------|
| 1 | Create  | `book_swapitem` | Post-Operation  | Sync | *(none)*                                                         | Recalc parent totals + isbalanced + crosssag. |
| 2 | Update  | `book_swapitem` | Post-Operation  | Sync | `book_stateswap, book_newamount, book_debitstate, statecode, book_debitprioritizationfunding, book_creditprioritizationfunding` | Recalc parent(s) on reparent / amount / activation / landing-line change. **Requires PreImage** (`book_stateswap, book_newamount, book_debitstate, statecode`). The two PF lookups were added 2026-12-10 so picking a landing line refreshes `book_crosssag`. |
| 3 | Delete  | `book_swapitem` | Post-Operation  | Sync | *(none)*                                                         | Recalc former parent. **Requires PreImage** (`book_stateswap`). |

### `Checkbook.Plugins.StateSwaps.SwapValidator`

Pre-op gate on `book_stateswap` approvals / denials. Approval detection is
value-based (fires when the payload carries an approval flag = true, not
only on false → true) so a re-save that re-drives a stuck approval is
validated and role-gated like the original; denial detection stays
transition-based. Enforces
idempotency (no re-processing if ledgers exist), role gating with
**per-state BU scoping** via `StateMembershipHelper` (a State A Approver in the
wrong BU cannot approve the State A side), at-least-one-active-item
(recomputed live from active items — the stored totals are not trusted;
**one-sided swaps are allowed**, there is no both-sides-contribute check
since Aug 2026), overdraw per debit Prio, and the "BE requires both state
approvals" prereq, and (2026-12-10) refuses BE approval on an FY27+ swap with no part
crossing SAG — that swap is posted on the second state approval. Denial transitions skip completeness / overdraw /
BE-prereq checks so an incomplete swap can still be denied.

**FY27+:** completeness / at-least-one-item / overdraw are replaced by `Helpers/SwapRules`:
both PFs set on every item; both PFs active, funded and on an NPM Review Prio; per-item Fund
appropriation + Fiscal Year match; per debit PF Σ legs ≤ Funded; per itemized Prio Σ detail reductions == Σ legs out of it
and Σ detail increases == Σ legs into it (rows on any other Prio rejected).

After validation passes, the validator **stamps the audit fields** for each
approval flag transitioning false → true in the Update:
`book_state[a|b]approvedby/on`, `book_beapprovedby/on` = initiating user +
UtcNow (pre-op target mutation, so the stamp commits with the flag; no extra
registration needed — the existing step filter already covers the flags).
`SwapDenialPlugin` clears the stamps on denial.

Role checks map:
- State A / State B approval: `Book - State Approver` or `Book - State Administrator` **and** user BU matches that state's owning BU. `Book - Checkbook Administrator` bypasses the BU scope.
- BE approval: `Book - Budget Executor` or `Book - Checkbook Administrator`.
- Denial: any of the four approver roles.

| # | Message | Primary entity   | Stage         | Mode | Filtering attributes                                                                | Notes |
|---|---------|------------------|---------------|------|--------------------------------------------------------------------------------------|-------|
| 1 | Update  | `book_stateswap` | Pre-Operation | Sync | `book_stateaapproved, book_statebapproved, book_beapproved, book_denied`             | Fires when an approval flag is in the payload (value-based) or on a denial transition. **Requires PreImage** (`book_stateaapproved, book_statebapproved, book_beapproved, book_denied, book_statea, book_stateb`). |

### `Checkbook.Plugins.StateSwaps.SwapAutoSharePlugin`

Post-op sharing writer. On Create, shares the swap with StateA + StateB's
`{Abbr} - State Approver` and `{Abbr} - State Administrator` owner-teams
(4 teams). On Update, revokes access from an old state's teams and grants
to the new state's teams when `book_statea` or `book_stateb` changes, and
— on any user-initiated save — runs a **backfill sweep** that re-shares
every child item with the current states (repairs items that predate
per-item sharing or were added after the parent's point-in-time cascade;
nested / orchestrated updates skip the sweep). Missing teams are logged and
skipped so environment misconfiguration does not block record creation.

Because the sweep must fire on a plain re-save, the Update step is
registered with **no filtering attributes** (fires on any update); the
internal same-value guard keeps the state revoke/grant a no-op when states
did not change.

| # | Message | Primary entity   | Stage           | Mode | Filtering attributes                | Notes |
|---|---------|------------------|-----------------|------|-------------------------------------|-------|
| 1 | Create  | `book_stateswap` | Post-Operation  | Sync | *(none)*                            | Initial share to StateA + StateB teams. |
| 2 | Update  | `book_stateswap` | Post-Operation  | Sync | *(none)*                            | Rebalance shares on a state change + backfill-sweep child items on any user save. **Requires PreImage** (`book_statea, book_stateb`). |

### `Checkbook.Plugins.StateSwaps.SwapItemAutoSharePlugin`

Post-op sharing writer on the child rows. On Create, reads the parent swap's
`book_statea` + `book_stateb` and shares the new item with all four
`{Abbr} - State Approver` / `{Abbr} - State Administrator` owner-teams.
Closes the cascade gap: the parent 1:N's Share = Cascade All only shares child
rows that exist when the parent is shared, so items a state adds *after* the
swap was first shared (e.g. the crediting state's leg) would otherwise stay
invisible to the counterparty under User-scope Read. Missing teams are logged
and skipped. Runs as the calling user, so the swap drafter's role needs
User-level **Share** on `book_swapitem`.

| # | Message | Primary entity  | Stage           | Mode | Filtering attributes | Notes |
|---|---------|-----------------|-----------------|------|----------------------|-------|
| 1 | Create  | `book_swapitem` | Post-Operation  | Sync | *(none)*             | Share the new item with StateA + StateB teams. |
| 2 | Create  | `book_swapdetailreduction` | Post-Operation | Sync | *(none)* | FY27 (2026-10-21): share the new detail reduction the same way. |
| 3 | Create  | `book_swapdetailincrease`  | Post-Operation | Sync | *(none)* | FY27 (2026-10-21): share the new detail increase the same way. |

### `Checkbook.Plugins.StateSwaps.SwapLineLock`

Pre-op guard (FY27+ swaps only; mirrors `TurnInLineLock`). Blocks Create / Update / Delete of
`book_swapitem`, `book_swapdetailreduction` and `book_swapdetailincrease` (and re-parenting onto /
off such a swap) once the parent swap is inactive, carries any approval (State A, State B or BE),
or has ledgers. A denial clears the approvals and re-opens editing. The cascade from a whole-swap
Delete is allowed. Reads the parent FY itself; no role bypass.

| # | Message | Primary entity | Stage | Mode | Filtering attributes | Notes |
|---|---------|----------------|-------|------|----------------------|-------|
| 1–3 | Create / Update / Delete | `book_swapitem` | Pre-Operation | Sync | *(none)* | Update + Delete **PreImage** `book_stateswap` (falls back to a Retrieve). |
| 4–6 | Create / Update / Delete | `book_swapdetailreduction` | Pre-Operation | Sync | *(none)* | Same. |
| 7–9 | Create / Update / Delete | `book_swapdetailincrease` | Pre-Operation | Sync | *(none)* | Same. |

### `Checkbook.Plugins.StateSwaps.SwapApprovalPlugin`

Post-op orchestrator for a BE-approved State Swap. Fires when the payload
carries `book_beapproved` = true **and the pre-image shows the swap still
active** (hardened Jul 2026, same pattern as `RealignmentProcessor`:
deactivation-on-completion is the "processed" marker, ledger existence is
the durable double-processing barrier). **No nesting or Depth guard**
(Aug 2026, same fix as `RealignmentProcessor`): server-side field setters
on `book_stateswap` can nest the BE-approval save under another
`book_stateswap` Update, and the former `IsNestedUpdateOf` guard silently
dropped every approval (trace showed only "self re-entry — skipping"; no
ledgers/distributions, swap never deactivated). The guard protected
nothing: the step is filtered on `book_beapproved`, and neither the
self-deactivate (statecode/statuscode only) nor `SwapRollupPlugin`'s
parent writes (totals + isbalanced) can re-trigger it. Resolves each item's debit/credit
LOA + parent RF via `SwapLOAResolver`, writes ledger pairs (skipping
same-LOA net-zero items), recalcs touched LOA TDPs, applies net Prio
`FundedAmount` and parent RF `TDP` deltas via `SwapExecutorLegacy`,
recalcs LOA TDPs again as a catch-all, creates AFP/Allotment Distributions
via `SwapDistributionCreator`, and deactivates the swap (statecode
Inactive, statuscode 2 = Approved — labelled "BE Approved" before 2026-12-10).

**Approval chain by SAG (2026-12-10).** `SwapRules.CrossesSag` (recomputed live, never read
from the stored flag) decides which approval posts the swap. A part *crosses SAG* when the
receiving line's LOA SAG differs from the sending line's. When either line has no SAG the
part is compared by **PG** instead (⚠ provisional — subject to change); with neither
comparable it counts as crossing. **No part crosses SAG** (FY27+): State A → State B; the state approval that leaves
both state flags true posts the swap (re-checked here: state approver role + that state's BU,
or Checkbook Administrator), and `SwapValidator` refuses BE approval. **Any part crosses SAG,
or FY26**: State A → State B → BE, BE approval posts as before. Either way the swap ends
Inactive with statuscode 2.

**FY27+** swaps resolve via `SwapLOAResolver.ResolveLegs` (each side's RF / LOA / Prio / Fund
Center from its PF) and run `Helpers/SwapExecutor` instead of the ledger + delta steps: per leg
debit-first (ledger pair when cross-LOA, debit PF down, debit RF TDP down then credit RF TDP up
via `JunctionFundingHelper`), then credit detail increases, then each credit PF set to
*pre-swap Funded − Σ out + Σ in* (absolute — safe with `PrioritizationSingleRfAutoAllocate` and
with a PF on both sides), Direct credit Prio Requested lifted first when the new Funded exceeds
it, then debit detail reductions, re-sums and an enforcing LOA recalc. Distributions and
deactivation are shared with FY26. No registration change.

**Swap Distributions** (added Jul 2026): a swap is modeled as both states
performing a turn-in to A18, with A18 then distributing the agreed amounts
back out. Items are grouped by (giving state FC, receiving state FC, Fund,
PG) — state-level FCs resolved by walking each Prio's FC up to the child of
the holding FC — and each group emits, per funding type with an active
Funding Event, TWO debit/credit pairs: giving state → A18 ("State Swap
Turn-In") and A18 → receiving state ("State Swap Distribution"), amount =
Σ TDP × FundingDetails percentage. All rows carry the `book_stateswap`
lookup (the swap-related Distribution views key off it) and are treated as
immutable by the `book_GenerateDistributions` reconcile. Prerequisites: the
`book_stateswap` lookup on `book_distributions` (maker portal) and the
`book_DistributionHoldingFundCenter` env var.

When a credit pushes a Prio's `FundedAmount` above its `RequestedAmount`,
`SwapExecutorLegacy` raises `RequestedAmount` to match **in the same
Update** — the entity-scoped "Requested vs Funded" business rule on
Prioritization has no ancestor-context bypass and would otherwise block the
swap (same pattern as `RealignmentProcessor`).

The debit side has the mirror-image trap on RF: the "Req Funding - Funded
vs TDP" real-time business rule (entity-scoped, no bypass possible) rejects
any RF write where `FundedAmount` > `TDP`, and the RF's rollup
`FundedAmount` stays stale-high until `SwapExecutorLegacy` recomputes
it (the rollup plugins skip at depth > 1). So the updater writes each debit
RF's reduced `TDP` **and** its rolled-down `FundedAmount`/`ValidatedAmount`
in the same Update (via `FundingRollupHelper.BuildRFFundedUpdate`),
mirroring `RequirementFundingHelper.ApplyDebit`. A TDP-only debit write
would be rejected by the business rule.

Piggybacks on the `IsTriggeredByStateSwap` bypass added to
`RequirementFundingTDPValidator` — RF intermediate states during Prio /
RF delta application would otherwise trip that plugin's TDP-vs-Funded
check (the bypass covers the plugin only, hence the same-Update fold above
for the business rule).

> **⚠ Delta ordering is debit-first (2026-08-06).** `SwapExecutorLegacy`
> applies: (1) debit Prios' Funded down, (2) debit RFs' Funded rolldown +
> TDP cut in one Update, (3) credit RFs' TDP up, (4) credit Prios' Funded
> up, (5) final Funded rollup on every touched RF. Funds are *released
> before they are claimed*, so every intermediate state passes
> single-record validation even without the ancestor bypasses. The original
> credit-first order transiently over-allocated the LOA by the swap amount;
> on a fully-allocated LOA a stale (pre-bypass) validator step blocked a
> same-LOA one-way transfer with "TDP allocation exceeds available funds on
> LOA" — the bypass makes that survivable, the ordering makes it impossible.

| # | Message | Primary entity   | Stage           | Mode | Filtering attributes | Notes |
|---|---------|------------------|-----------------|------|----------------------|-------|
| 1 | Update  | `book_stateswap` | Post-Operation  | Sync | `book_beapproved, book_stateaapproved, book_statebapproved` | Fires when an approval flag = true is in the payload and the swap is active; posts on BE approval (crosses SAG) or on the second state approval (no part crosses SAG); idempotency-guarded. **Requires PreImage** (full image — must include `statecode`; reads `book_beapproved, book_stateaapproved, book_statebapproved, book_statea, book_stateb, book_newfiscalyear`). **Two state flags added 2026-12-10.** |

### `Checkbook.Plugins.StateSwaps.SwapDenialPlugin`

Pre-op denial-lifecycle writer. Three cases on the same Update, all for
user-initiated updates only:

- **A. Denial transition** (`book_denied` false → true): clears all three approval flags + their by/on lookups; preserves `book_denialreason` as history.
- **B. Next save after denial** (`preImage.book_denied = true` + no denial change this update): clears `book_denied` so the swap leaves the denied state.
- **C. Resubmission approval** (state A or state B false → true + `preImage.book_denialreason` had a value): clears `book_denialreason`.

"User-initiated" is detected wrapper-aware (same pattern as
`DeactivationRoleGuard`): bulk wrappers (ExecuteMultiple / Excel Online /
SetState) walk through and count as user-initiated, while any other ancestor
context (e.g. `SwapRollupPlugin`'s nested parent Update, the orchestrator's
self-deactivate) is automated and skipped — so a rollup can't clear
`book_denied` on the drafter's behalf, but a bulk denial still works.

| # | Message | Primary entity   | Stage         | Mode | Filtering attributes                                                     | Notes |
|---|---------|------------------|---------------|------|--------------------------------------------------------------------------|-------|
| 1 | Update  | `book_stateswap` | Pre-Operation | Sync | `book_denied, book_stateaapproved, book_statebapproved`                  | Rank **10** — runs before `SwapValidator` (rank 20). **Requires PreImage** (`book_denied, book_denialreason, book_stateaapproved, book_statebapproved, book_beapproved`). |

---

## LOAs

> Full prerequisites (alternate key, Custom API definition, smoke tests) live
> in [`LOAs/REGISTRATION.md`](LOAs/REGISTRATION.md). The step rows below are
> the canonical registration tables; treat the subfolder doc as the
> "everything else" reference.

### `Checkbook.Plugins.LOAs.LOAGenerator`

Custom API handler `book_GenerateLOAs`. Creates missing LOAs for orphan
Funding Tracks, links FTs to their canonical LOAs, then drives
`TDPCalculationHelper.BatchRecalculateLOATDP` for every touched LOA. Wired
automatically via the Custom API's **Plugin Type** field — no separate Step
registration required beyond that.

### `Checkbook.Plugins.LOAs.LOANameSetter`

Pre-op writer that builds the canonical LOA name from its grain attributes
on Create, and re-builds it on Update when a grain field changes. Used to
enforce the `book_LOAUniqueName` alternate key.

FY27+ names use the GFEBS-aligned format
`{OPR}-{Fund}-{PG or SAG}-{FundedProgram}-{Category}` (Funded Program read
from the Fund's `book_newfundedprogram` lookup, Category from the LOA's
`book_category` choice); FY26 names keep `{OPR}-{Fund}-{BOC}-{DT}-{PG or SAG}-{MDEP}`.

| # | Message | Primary entity      | Stage          | Mode | Filtering attributes | Notes |
|---|---------|---------------------|----------------|------|----------------------|-------|
| 1 | Create  | `book_fundingline`  | Pre-Operation  | Sync | *(none)*             | Sets `book_name` + FY on every new LOA. |
| 2 | Update  | `book_fundingline`  | Pre-Operation  | Sync | `book_disbursingofficial, book_fund, book_newboc, book_newdollartype, book_pg, book_sag, book_mdep, book_category` | Re-names on any grain change so direct LOA edits can't drift from the canonical format (the `book_name` alternate key rejects a rename into a duplicate). **Requires PreImage** (`book_disbursingofficial, book_fund, book_newboc, book_newdollartype, book_pg, book_sag, book_mdep, book_category, book_name, book_fiscalyear`). |

### `Checkbook.Plugins.LOAs.FundingTrackLOASynchronizer`

Pre-op synchronizer that re-links a Funding Track to a different (or new)
LOA when any grain attribute changes. Runs at the same depth as the post-op
`FundingTrackTDPRecalculator` so the recalc sees both old + new LOA.

| # | Message | Primary entity        | Stage          | Mode | Filtering attributes                                                                                             | Notes |
|---|---------|-----------------------|----------------|------|--------------------------------------------------------------------------------------------------------------------|-------|
| 1 | Update  | `book_fundingtrack`   | Pre-Operation  | Sync | `book_disbursingofficial, book_fund, book_boc, book_dollartype, book_pg, book_sag, book_mdep, book_category`   | Re-links to canonical LOA on grain change. **Requires PreImage** (`book_disbursingofficial, book_fund, book_boc, book_dollartype, book_pg, book_sag, book_mdep, book_category, book_ape, book_lineofaccountingloa, owningbusinessunit`). |

---

## Funds

### `Checkbook.Plugins.Funds.FundKeySetter`

Pre-op writer that composes `book_fundkey` — the display string that makes
duplicated Fund names distinguishable in lookups. Replaces the retired
`Fund-CreateKey` XAML workflow (deactivate it before registering this step;
the two would race on the same field).

Format: FY26 and earlier `{Name}-{BOC}-{DollarType}` (identical to the XAML
output); FY27+ `{Name}-{FundedProgram}`.

| # | Message | Primary entity | Stage          | Mode | Filtering attributes                                                       | Notes |
|---|---------|----------------|----------------|------|-----------------------------------------------------------------------------|-------|
| 1 | Create  | `book_fund`    | Pre-Operation  | Sync | *(none)*                                                                    | Sets `book_fundkey` on every new Fund. |
| 2 | Update  | `book_fund`    | Pre-Operation  | Sync | `book_name, book_boc, book_dollartypefundedprogram, book_newfundedprogram` | Recomposes on key-field change. **Requires PreImage** (`book_name, book_boc, book_dollartypefundedprogram, book_newfundedprogram`). |

---

## Distributions

> Full prerequisites (env var, Custom API definition, plugin algorithm, smoke
> tests) live in [`Distributions/REGISTRATION.md`](Distributions/REGISTRATION.md).

### `Checkbook.Plugins.Distributions.GenerateDistributionsPlugin`

Custom API handler `book_GenerateDistributions`. Amend-in-place reconcile
(reworked Jul 2026 — the deactivate-all-and-recreate Phase 1 is retired):
Phases 2 + 3 reconcile Prio + Requirement buckets against their target
`funded × pct`, updating each destination's PENDING credit (no entry
document number) in place, creating it when missing, and deactivating it
when no longer needed; Phase 4 cleans up pending rows whose bucket vanished
and re-syncs the consolidated holding-FC debits. GFEBS-entered, manual, and
Turn-In / State Swap–linked rows are never modified. Overage Sweep Turn-Ins
decay per type; when both AFP and Allotment amounts reach 0 the spent
tracker is **deleted** (Aug 2026 — deactivated zero-amount rows accumulated
as clutter). No role grants Delete on `book_turnin`; the delete relies on
plugins running under the sysadmin super user. Wired via the Custom API's
**Plugin Type** field — no separate Step registration required beyond that.

**Runs Sync** (Allowed custom processing step type: Sync only). The plugin
self-budgets to ~105s of the 120s sandbox ceiling and returns a `NextToken`
when it runs out; the caller (the `book_generateDistributions` web resource
pump) re-invokes with the token until it comes back empty. Do NOT register
it Async — that suppresses the outputs the pump depends on. See
[`Distributions/REGISTRATION.md`](Distributions/REGISTRATION.md) for the
migration note if an env still has an older Async registration.

---

## Admin

Both lock toggles share `Admin/EnvVarToggleBase` (role gate on
`Book - Checkbook Administrator`, direct or team-derived; flip a Boolean
env var via `EnvironmentVariableHelper.ToggleBool`; return `IsLocked`). Each is
wired via its Custom API's **Plugin Type** field — no separate Step registration.

### `Checkbook.Plugins.Admin.ToggleFundedAmountLockPlugin`

Custom API handler `book_ToggleFundedAmountLock`. Flips
`book_LockManualFundedEdits`, read by all five `FundedAmountLockBase` guards
(`PrioritizationFundedAmountLock`, `PrioritizationFundingFundedAmountLock`,
`RequirementFundingFundedAmountLock`, `RequirementDetailFundingFundedAmountLock`,
`ItemizedDetailFundedAmountLock`). Backs the Admin Center "Lock/Unlock Funding"
command button; full setup in
[`../docs/FundedAmountLock-Setup.md`](../docs/FundedAmountLock-Setup.md).

### `Checkbook.Plugins.Admin.ToggleSpendPlanLockPlugin`

Custom API handler `book_ToggleSpendPlanLock`. Flips `book_LockSpendPlanEdits`,
read by `SpendPlanEditLockGuard`. Backs the Admin Center "Spend Plan
Lock/Unlock" command button; full setup in
[`../docs/SpendPlanLock-Setup.md`](../docs/SpendPlanLock-Setup.md).

---

## Tickets

> Full setup (Custom API definition, PCF placement, smoke test) lives in
> [`Tickets/REGISTRATION.md`](Tickets/REGISTRATION.md).

### `Checkbook.Plugins.Tickets.CastVotePlugin`

Custom API handler `book_CastVote`, called by the `TicketVotingGrid` PCF.
Toggles the initiating user's `book_ticketendorsement` row on a ticket
(none → create, same direction → delete, opposite → flip), then recomputes
`book_ticket.book_score` as the sum of all `book_value`s. The voter is stamped
in `book_endorser`; alternate key `book_uniquevote` (`book_endorser`,
`book_ticket`) blocks duplicate votes. The score write relies on plugins
running as the sysadmin super user — voters typically lack Write on others'
tickets. Wired via the Custom API's **Plugin Type** field — no separate Step
registration.

---

## Per-entity pipeline maps

The step tables above are grouped by plugin; this section is the inverse view
for the busiest entities — every step that fires for a given message, in
execution order (stage, then rank, then message order). Use it before adding
a step or changing a rank: the ordering constraints live here.
**Keep this section in sync when you add/move a step.**

> **Global step not shown below:** `DeactivationRoleGuard` is registered on
> Update with no primary entity, so it runs at Pre-Validation before every
> per-entity Update pipeline in these maps (no-op unless the Update sets
> `statecode` to Inactive on a `book_*` table).

### `book_prioritization`

**Create** (in order):

| Order | Stage | Mode | Step | Ordering constraint |
|---|---|---|---|---|
| 1 | Pre-Op (rank 1) | Sync | `PrioritizationFundingApprovalGuard` | Blocks creating a funded Prio below NPM Review; before `PrioritizationFundingValidator` so the approval message wins over a cap error. |
| 2 | Pre-Op (rank 2) | Sync | `PrioritizationFundingValidator` | Reads only Target amounts. |
| 3 | Pre-Op (rank 10) | Sync | `PrioritizationFundCenterBackfill` | Must precede NameSetter (writes `book_fundcenter` into Target). |
| 4 | Pre-Op (rank 20) | Sync | `RequirementDetailFundingGuard` | XOR guard; before NameSetter so rejected Prios skip the naming retrieves. |
| 5 | Pre-Op (rank 30) | Sync | `PrioritizationNameSetter` | Reads `book_fundcenter` from Target — MUST run after the backfill. |
| 6 | Post-Op | Sync | `PrioritizationRollupToRequirementFunding` | Rolls new Prio into parent RF totals. |
| 7 | Post-Op | Sync | `PrioritizationSingleRfAutoAllocate` | Materializes the single PF junction when the Prio is created already funded at NPM Review (FY27 single-RF). |
| 8 | Post-Op | **Async** | `ItemizedDetailsSynchronizer` | Sets FundingMode from the Requirement's RDs (no seeding — Itemized Details are user-selected); async, so it lands after the transaction. |

**Update** (in order):

| Order | Stage | Mode | Step | Filter / constraint |
|---|---|---|---|---|
| 1 | Pre-Op (rank 10) | Sync | `PrioritizationFundedAmountLock` | `book_newfundedamounttdp` — reduction lock runs before other validators so users get the lock message, not a cap error. Increases pass through. |
| 2 | Pre-Op (rank 15) | Sync | `PrioritizationFundingApprovalGuard` | `book_newfundedamounttdp, book_approvalstatus` — blocks funding increases below NPM Review; strips funding on pull-back out of NPM Review. **Requires PreImage** (both attrs). |
| 3 | Pre-Op (rank 20) | Sync | `PrioritizationFundingValidator` | `book_newfundedamounttdp, book_requirementfunding, book_approvalstatus, statecode` |
| 4 | Pre-Op | Sync | `PrioritizationNameSetter` | `book_state, book_requirementfunding, book_requirement, book_statepriority, book_fundcenter, book_newfiscalyear, book_requirementupdatedon` |
| 5 | Post-Op | Sync | `PrioritizationRollupToRequirementFunding` | `book_newfundedamounttdp, book_validatedamount, book_requirementfunding, statecode` |
| 6 | Post-Op | Sync | `PrioritizationSingleRfAutoAllocate` | `book_newfundedamounttdp, book_validatedamount` — after the RF roll-up; syncs the single FY27 PF junction to the new total. |
| 7 | Post-Op | Sync | `PrioritizationPullbackFundingCleanup` | `book_approvalstatus` — deactivates FY27 junction rows on pull-back out of NPM Review. PreImage `book_approvalstatus`. |
| 8 | Post-Op | **Async** | `ItemizedDetailsSynchronizer` | `book_requirement, book_requirementfunding` (re-point to a different Requirement deletes stale details + resets FundingMode) |
| 9 | Post-Op | **Async** | `RequirementUpdatedOnCascade` | `book_name` — stamps `book_requirementupdatedon` on the Prio's PFs when the name really changed. PreImage `book_name`. |

**Delete**: Post-Op Sync `PrioritizationRollupToRequirementFunding` (recalcs the pre-image parent RF).

Also touches this entity from other entities: `RequirementFundCenterCascade`
(FC cascade from `book_requirements`), `RequirementUpdatedOnCascade`
(`book_requirementupdatedon` touch from `book_requirements` / `book_requirementfunding` renames), `PrioritizationItemizedRollup` /
`PrioritizationFundingRollup` / `SpendPlanActualRollup` (rollups from child tables), Turn-In / Swap /
Realignment updaters (funding moves), `book_GenerateDistributions` (reads).

### `book_turnin` — Update

| Order | Stage | Mode | Step | Filter |
|---|---|---|---|---|
| 1 | Pre-Op | Sync | `TurnInAmountCalculator` | `book_newamount, book_fund, book_pg, book_fundcenter, …` |
| 2 | Pre-Op | Sync | `TurnInValidator` | `book_stateapproved, book_beapproved` — role gate + idempotency + availability. |
| 3 | Post-Op | Sync | `TurnInApprovalPlugin` | `book_stateapproved, book_beapproved` — writes ledgers/distributions. |
| 4 | Post-Op | Sync | `TurnInDeactivator` | `book_stateapproved` — acts only on true → false. |

### `book_stateswap` — Update

| Order | Stage | Mode | Step | Filter |
|---|---|---|---|---|
| 1 | Pre-Op (rank 10) | Sync | `SwapDenialPlugin` | `book_denied, book_stateaapproved, book_statebapproved` — MUST precede SwapValidator. |
| 2 | Pre-Op (rank 20) | Sync | `SwapValidator` | `book_stateaapproved, book_statebapproved, book_beapproved, book_denied` |
| 3 | Post-Op | Sync | `SwapApprovalPlugin` | `book_beapproved, book_stateaapproved, book_statebapproved` — writes ledgers (on BE approval when the swap crosses SAG, else on the second state approval). |
| 4 | Post-Op | Sync | `SwapAutoSharePlugin` | *(no filter)* — re-shares with state teams on state change; backfill-sweeps child items on any user save. |

---

## Verification checklist

After registration, in PRT click into the `(Assembly) Checkbook_Plugins`
node and confirm every row below is present and enabled. The fastest way is
to sort the right pane by **Message** then by **Primary Entity**.

### Validation
- [ ] `Checkbook.Plugins.Validation.FundingEventValidator`
  - [ ] Create + Update of `book_fundingevent` — Pre-Op Sync, Update has PreImage
  - [ ] Create + Update of `book_fundingdetails` — Pre-Op Sync, Update has PreImage
- [ ] `Checkbook.Plugins.Validation.PrioritizationFundedAmountLock`
  - [ ] Update of `book_prioritization` — Pre-Op Sync, **Rank 10**, PreImage, filter `book_newfundedamounttdp`
- [ ] `Checkbook.Plugins.Validation.PrioritizationFundingApprovalGuard`
  - [ ] Create of `book_prioritization` — Pre-Op Sync, before `PrioritizationFundingValidator`
  - [ ] Update of `book_prioritization` — Pre-Op Sync, **Rank 15**, PreImage, filter `book_newfundedamounttdp, book_approvalstatus`
- [ ] `Checkbook.Plugins.Validation.PrioritizationFundingValidator`
  - [ ] Create + Update of `book_prioritization` — Pre-Op Sync, Update has PreImage
- [ ] `Checkbook.Plugins.Validation.PrioritizationFundingGuard`
  - [ ] Create + Update of `book_prioritizationfunding` — Pre-Op Sync, Update has PreImage
- [ ] `Checkbook.Plugins.Validation.PrioritizationPullbackFundingCleanup`
  - [ ] Update of `book_prioritization` — Post-Op Sync, PreImage `book_approvalstatus`, filter `book_approvalstatus`
- [ ] `Checkbook.Plugins.Validation.RealignmentValidator`
  - [ ] Update of `book_realignments` — Pre-Op Sync, PreImage, filter `book_newstateapproved, book_bedecision, book_ridecision, book_csordecision` (⚠ `book_ridecision, book_csordecision` added Dec 2026 — National chain; add them to **both** the filter and the PreImage)
- [ ] `Checkbook.Plugins.Validation.RequirementDetailFundingGuard`
  - [ ] Create + Update of `book_requirementdetailfunding` — Pre-Op Sync, Update has PreImage
  - [ ] Create of `book_prioritization` — Pre-Op Sync, **Rank 20** (after `PrioritizationFundCenterBackfill` at 10, before `PrioritizationNameSetter` at 30)
- [ ] `Checkbook.Plugins.Validation.RequirementDetailFundingFundedAmountLock`
  - [ ] Update of `book_requirementdetailfunding` — Pre-Op Sync, **Rank 10**, PreImage, filter `book_fundedamount`
- [ ] `Checkbook.Plugins.Validation.RequirementFundingFundedAmountLock`
  - [ ] Update of `book_requirementfunding` — Pre-Op Sync, **Rank 10**, PreImage, filter `book_newfundedamount`
- [ ] `Checkbook.Plugins.Validation.RequirementFundingTDPValidator`
  - [ ] Create + Update of `book_requirementfunding` — Pre-Op Sync, Update has PreImage

### Realignments
- [ ] `Checkbook.Plugins.Realignments.SetSameFundSagFlagPlugin`
  - [ ] Create + Update of `book_realignments` — Pre-Op Sync, Update has PreImage
- [ ] `Checkbook.Plugins.Realignments.RealignmentProcessor`
  - [ ] Update of `book_realignments` — Post-Op Sync, PreImage (incl. `statecode`), filter `book_newstateapproved, book_bedecision, book_ridecision, book_csordecision` (⚠ `book_ridecision, book_csordecision` added Dec 2026 — National chain; filter only, no new PreImage column needed)

### Items
- [ ] `Checkbook.Plugins.Items.ItemizedDetailsSynchronizer`
  - [ ] Delete of `book_requirementdetails` — Pre-Op, Sync
  - [ ] Create of `book_prioritization` — Post-Op, Async
  - [ ] Update of `book_prioritization` — Post-Op, Async, filter `book_requirement, book_requirementfunding`, PreImage `book_requirement, book_requirementfunding` (filter widened 2026-08 — see the step-3 note in the Items section)
  - [ ] **No** Create step on `book_requirementdetails` and **no** `book_ReconcileItemizedDetails` Custom API remain (retired 2026-07 — see the migration note in the Items section)
- [ ] `Checkbook.Plugins.Items.PrioritizationItemizedRollup`
  - [ ] Create / Update / Delete of `book_itemizeddetails` — Post-Op Sync; Update + Delete have PreImage
- [ ] `Checkbook.Plugins.Items.PrioritizationFundCenterBackfill`
  - [ ] Create of `book_prioritization` — Pre-Op Sync, **Rank 10** (before `RequirementDetailFundingGuard` at 20 and `PrioritizationNameSetter` at 30)
- [ ] `Checkbook.Plugins.Naming.PrioritizationNameSetter`
  - [ ] Create of `book_prioritization` — Pre-Op Sync, **Rank 30** (after backfill + guard)
  - [ ] Update of `book_prioritization` — Pre-Op Sync, PreImage, filter `book_state, book_requirementfunding, book_requirement, book_statepriority, book_fundcenter, book_newfiscalyear, book_requirementupdatedon`
- [ ] `Checkbook.Plugins.Naming.RequirementUpdatedOnCascade`
  - [ ] Update of `book_requirements` — Post-Op **Async**, filter `book_name`, PreImage `book_name`
  - [ ] Update of `book_requirementfunding` — Post-Op **Async**, filter `book_name`, PreImage `book_name`
  - [ ] Update of `book_prioritization` — Post-Op **Async**, filter `book_name`, PreImage `book_name`
  - [ ] Update of `book_requirementdetails` — Post-Op **Async**, filter `book_name`, PreImage `book_name`
- [ ] `Checkbook.Plugins.Naming.FundingJunctionNameSetter`
  - [ ] Update of `book_prioritizationfunding` — Pre-Op Sync, filter `book_requirementupdatedon`, PreImage `book_prioritization, book_requirementfunding`
  - [ ] Update of `book_requirementdetailfunding` — Pre-Op Sync, filter `book_requirementupdatedon`, PreImage `book_requirementdetail, book_requirementfunding`
- [ ] `Checkbook.Plugins.Naming.UnfundedRequestNameSetter`
  - [ ] Update of `book_unfundedrequests` — Pre-Op Sync, filter `book_requirementupdatedon`, no images
- [ ] UFR schema: `book_fiscalyear` (choice), `book_unfundedamountopr` (decimal), `book_unfundedamount` + `book_validatedamount` formulas read the Prioritization / `book_UnfundedAmountOPR`, lookup `book_prioritization`, keys `book_newrequirementufr` + `book_prioritizationufr` (FY26) + Prioritization/UFR Type (FY27) Active; FY27 generation flows off
- [ ] PF design removed: `PrioritizationFundingUfrRollup` + generator `book_prioritizationfunding` steps unregistered **before** the assembly update; UFR `book_prioritizationfunding` lookup deleted after
- [ ] `Checkbook.Plugins.UnfundedRequests.UnfundedRequestGenerator`
  - [ ] Create of `book_prioritization` — Post-Op **Async**, no images
  - [ ] Update of `book_prioritization` — Post-Op **Async**, filter `book_newrequestedamount, book_newfundedamounttdp, book_requirement, statecode`
  - [ ] Update of `book_requirementfunding` — Post-Op **Async**, filter `book_newvalidatedamount, book_newfundedamount, statecode`
- [ ] `Checkbook.Plugins.UnfundedRequests.UnfundedRequestRollup`
  - [ ] Create of `book_unfundedrequests` — Post-Op Sync, no images
  - [ ] Update of `book_unfundedrequests` — Post-Op Sync, filter `book_prioritization, book_higherlevelufr, statecode`, PreImage `PreImage` (`book_higherlevelufr`)
  - [ ] Delete of `book_unfundedrequests` — Post-Op Sync, PreImage `PreImage` (`book_higherlevelufr`)
- [ ] `Checkbook.Plugins.UnfundedRequests.PrioritizationUfrRollup`
  - [ ] Update of `book_prioritization` — Post-Op Sync, filter `book_newrequestedamount, book_newfundedamounttdp, book_validatedamount`, no images
  - [ ] Then run `devtools/ufr-backfill/ufr-rollup-console.js` once (after the backfill)
- [ ] `Checkbook.Plugins.UnfundedRequests.UnfundedRequestActions` and `UnfundedRequestActionsLegacy` (one step each)
  - [ ] Update of `book_unfundedrequests` — Post-Op Sync, filter `book_stateaction, book_npmstaterecommendation`, no images
  - [ ] Deactivate *UFR - Remove State UFR* and *UFR - NPM State Actions* at the same time
- [ ] `Checkbook.Plugins.UnfundedRequests.UnfundedRequestProcess` (columns `book_stateprocess`, `book_oprprocess` first)
  - [ ] Update of `book_unfundedrequests` — Pre-Op Sync, filter `book_staterecommendation, book_stateaction, book_npmstaterecommendation, book_npmrecommendation, book_riaction, book_outcome, book_stateprocess, book_oprprocess`, no images
- [ ] Custom API `book_GenerateUnfundedRequests` → `Checkbook.Plugins.UnfundedRequests.GenerateUnfundedRequestsPlugin` (Global, allowed step type None; request `Mode`, `DryRun`, `RecordId`, `FiscalYear`, `PageSize`, `NextToken`; response `Summary`, `NextToken`); old-flow FY27 OPR UFRs deleted by hand first; backfill modes `CreateState` → `CreateOpr` — see `devtools/ufr-backfill/README.md`
- [ ] *LIN Request - Create Name* workflow trigger attributes include `book_requirementupdatedon` (maker portal)
- [ ] `Checkbook.Plugins.Items.RequirementFundCenterCascade`
  - [ ] Update of `book_requirements` — Post-Op Sync, filter `book_fundcenter, book_national`, PreImage

### Recalculations
- [ ] `Checkbook.Plugins.Recalculations.SpendPlanActualRollup`
  - [ ] Create / Update / Delete of `book_spendplan` — Post-Op Sync; Update + Delete have PreImage `book_rowtype, book_prioritization`
- [ ] `Checkbook.Plugins.Recalculations.PrioritizationFundingRollup`
  - [ ] Create / Update / Delete of `book_prioritizationfunding` — Post-Op Sync; Update + Delete PreImage include `book_requirementfunding` (rolls up to both parent Prio and parent RF)
- [ ] `Checkbook.Plugins.Recalculations.PrioritizationRollupToRequirementFunding`
  - [ ] Create / Update / Delete of `book_prioritization` — Post-Op Sync; Update + Delete have PreImage
- [ ] `Checkbook.Plugins.Recalculations.RequirementDetailFundingRollup`
  - [ ] Create / Update / Delete of `book_requirementdetailfunding` — Post-Op Sync; Update + Delete have PreImage
- [ ] `Checkbook.Plugins.Recalculations.DecisionRollupRecalculator`
  - [ ] Create / Update / Delete of `book_decision` — Post-Op Sync; Update + Delete have PreImage
- [ ] `Checkbook.Plugins.Recalculations.FundingTrackTDPRecalculator`
  - [ ] Create / Update / Delete of `book_fundingtrack` — Post-Op Sync; Update + Delete have PreImage
- [ ] `Checkbook.Plugins.Recalculations.LedgerCreateFundingLineUpdater`
  - [ ] Create of `book_ledger` — Post-Op Sync
- [ ] `Checkbook.Plugins.Recalculations.FundingLineTDPRemainingUpdater`
  - [ ] Update of `book_fundingline` — Post-Op Sync, filter `book_newtdp`
- [ ] `Checkbook.Plugins.Recalculations.RequirementFundingTDPRemainingUpdater`
  - [ ] Create / Update / Delete of `book_requirementfunding` — Post-Op Sync; Delete has PreImage

### TurnIns
- [ ] `Checkbook.Plugins.TurnIns.TurnInAmountCalculator`
  - [ ] Create + Update of `book_turnin` — Pre-Op Sync, Update has PreImage
- [ ] `Checkbook.Plugins.TurnIns.TurnInValidator`
  - [ ] Update of `book_turnin` — Pre-Op Sync, PreImage, filter `book_stateapproved, book_beapproved`
- [ ] `Checkbook.Plugins.TurnIns.TurnInApprovalPlugin`
  - [ ] Update of `book_turnin` — Post-Op Sync, PreImage, filter `book_stateapproved, book_beapproved`
- [ ] `Checkbook.Plugins.TurnIns.TurnInDeactivator`
  - [ ] Update of `book_turnin` — Post-Op Sync, PreImage, filter `book_stateapproved`
- [ ] `Checkbook.Plugins.TurnIns.TurnInRequiresBEApprovalRecalc`
  - [ ] Create of `book_turninitems` — Post-Op Sync
  - [ ] Update of `book_turninitems` — Post-Op Sync, PreImage, filter `book_turnin, book_prioritization, statecode`
  - [ ] Delete of `book_turninitems` — Post-Op Sync, PreImage
- [ ] `Checkbook.Plugins.TurnIns.TurnInItemAmountCalculator` (FY27)
  - [ ] Create + Update of `book_turninitems` — Pre-Op Sync, Update has PreImage
- [ ] `Checkbook.Plugins.TurnIns.TurnInItemRollup` (FY27)
  - [ ] Create / Update / Delete of `book_turninitems` — Post-Op Sync rank 2, Update + Delete PreImage `book_turnin`
- [ ] `Checkbook.Plugins.TurnIns.TurnInLineLock`
  - [ ] Create / Update / Delete of `book_turninitems`, `book_turnindetailreduction`, `book_turninrdfreduction` — Pre-Op Sync rank 1, Update + Delete PreImage `book_turnin`

### State Swaps
- [ ] `Checkbook.Plugins.StateSwaps.SwapItemDerivedFieldsPlugin`
  - [ ] Create of `book_swapitem` — Pre-Op Sync
  - [ ] Update of `book_swapitem` — Pre-Op Sync, PreImage, filter `book_debitprioritization, book_creditprioritization, book_stateswap, book_newamount`
- [ ] `Checkbook.Plugins.StateSwaps.SwapRollupPlugin`
  - [ ] Create of `book_swapitem` — Post-Op Sync
  - [ ] Update of `book_swapitem` — Post-Op Sync, PreImage, filter `book_stateswap, book_newamount, book_debitstate, statecode`
  - [ ] Delete of `book_swapitem` — Post-Op Sync, PreImage
- [ ] `Checkbook.Plugins.StateSwaps.SwapValidator`
  - [ ] Update of `book_stateswap` — Pre-Op Sync, PreImage, filter `book_stateaapproved, book_statebapproved, book_beapproved, book_denied`
- [ ] `Checkbook.Plugins.StateSwaps.SwapAutoSharePlugin`
  - [ ] Create of `book_stateswap` — Post-Op Sync
  - [ ] Update of `book_stateswap` — Post-Op Sync, PreImage (`book_statea, book_stateb`), **no filtering attributes** (fires on any save for the backfill sweep)
- [ ] `Checkbook.Plugins.StateSwaps.SwapItemAutoSharePlugin`
  - [ ] Create of `book_swapitem` — Post-Op Sync
- [ ] `Checkbook.Plugins.StateSwaps.SwapApprovalPlugin`
  - [ ] Update of `book_stateswap` — Post-Op Sync, full PreImage, filter `book_beapproved`
- [ ] `Checkbook.Plugins.StateSwaps.SwapDenialPlugin`
  - [ ] Update of `book_stateswap` — Pre-Op Sync, **Rank 10** (before `SwapValidator` at rank 20), PreImage, filter `book_denied, book_stateaapproved, book_statebapproved`

### LOAs
- [ ] Custom API `book_GenerateLOAs` exists with Plugin Type = `Checkbook.Plugins.LOAs.LOAGenerator`
- [ ] `Checkbook.Plugins.LOAs.LOANameSetter`
  - [ ] Create of `book_fundingline` — Pre-Op Sync
  - [ ] Update of `book_fundingline` — Pre-Op Sync, PreImage, filter on grain attrs (incl. `book_category`)
- [ ] `Checkbook.Plugins.LOAs.FundingTrackLOASynchronizer`
  - [ ] Update of `book_fundingtrack` — Pre-Op Sync, PreImage, filter on grain attrs (incl. `book_category`)

### Funds
- [ ] `Checkbook.Plugins.Funds.FundKeySetter`
  - [ ] Create of `book_fund` — Pre-Op Sync
  - [ ] Update of `book_fund` — Pre-Op Sync, PreImage, filter `book_name, book_boc, book_dollartypefundedprogram, book_newfundedprogram`
- [ ] Classic workflow **`Fund-CreateKey`** is deactivated (FundKeySetter owns `book_fundkey` now)

### Distributions
- [ ] Custom API `book_GenerateDistributions` exists with Plugin Type = `Checkbook.Plugins.Distributions.GenerateDistributionsPlugin`
- [ ] The Custom API / its step run **Sync** (the caller pumps `NextToken`; Async suppresses outputs — see [`Distributions/REGISTRATION.md`](Distributions/REGISTRATION.md))

### Admin
- [ ] Custom API `book_ToggleFundedAmountLock` exists with Plugin Type = `Checkbook.Plugins.Admin.ToggleFundedAmountLockPlugin`, output `IsLocked` (Boolean)

### Schema + env vars
- [ ] `book_turnin` has the four new columns (`book_origin`, `book_afpamount`, `book_allotmentamount`, `book_requiresbeapproval`)
- [ ] FY27 fund model (all nullable — FY26 rows never carry them):
  - [ ] Table `book_fundedprogram` exists (primary name `book_name`)
  - [ ] `book_fund` has lookup `book_newfundedprogram` → `book_fundedprogram` (the plain `book_fundedprogram` logical name is taken by a legacy picklist on `book_fund`)
  - [ ] Global choice `book_category` exists and is published (its English option labels go into FY27+ LOA names)
  - [ ] `book_fundingtrack` has choice column `book_category`
  - [ ] `book_fundingline` has choice column `book_category`
- [ ] Env var `book_DistributionHoldingFundCenter` is defined and set to the A18 record's GUID
- [ ] Env var `book_TurnInCreditOPR` is defined and set to the BE OPR's record GUID (required for FY27+ Turn-Ins)
- [ ] Env var `book_LockManualFundedEdits` (Yes/No) is defined, default `false`
- [ ] `book_stateswap` and `book_swapitem` tables exist per [`../dist/SCHEMA-StateSwap.md`](../dist/SCHEMA-StateSwap.md)
- [ ] `book_stateswap` → `book_swapitem` 1:N has **Share cascade = Cascade All**
- [ ] `book_ledger` has new lookup `book_stateswap`
- [ ] `book_ledgertype` option-set value `2` relabeled from **Add** to **Swap**
- [ ] Owner teams `{Abbr} - State Approver` and `{Abbr} - State Administrator` exist for each state that will participate in swaps

---

## Smoke tests

Each subfolder doc carries a domain-specific smoke test sequence:

- **Itemized Details sync** — see "Smoke test" further down in the
  ItemizedDetailsSynchronizer section above (deleting Requirement Details,
  user-adding Itemized Details from the grid, and swapping RF).
- **Funding Event + Turn-In financial flow** — see the existing
  "Smoke tests (financial flow)" section below.
- **LOA generation** — see [`LOAs/REGISTRATION.md`](LOAs/REGISTRATION.md) §
  "Smoke test sequence".
- **Generate Distributions** — see
  [`Distributions/REGISTRATION.md`](Distributions/REGISTRATION.md) §
  "Smoke test sequence".

### ItemizedDetailsSynchronizer smoke test

1. Create a Prioritization under a Requirement that **has** Requirement
   Details. Within ~30 seconds (async step) `book_fundingmode` should flip to
   Itemized; **no** Itemized Details are created, and Requested Amount stays
   locked and empty on the form.
2. On that Prioritization, use the ItemizedDetailsGrid's **Add Items** dialog
   to select two Requirement Details — two `book_itemizeddetails` rows appear.
   Enter Requested amounts; the Prio's Requested Amount becomes their sum
   (rollup).
3. Remove one row with the grid's per-row remove — the rollup drops
   accordingly.
4. Delete one Requirement Detail (`book_requirementdetails`) that has linked
   Itemized Details — the linked rows should be gone and the rollup recalced.
5. Create a Prioritization under a Requirement **without** Requirement
   Details — FundingMode stays Direct and Requested Amount is editable.
6. On a Prioritization currently itemized against Requirement **A**, change
   `book_requirementfunding` to an RF that points to Requirement **B**. Within
   ~30 seconds the Itemized Details linked to A's RDs should be gone; the
   FundingMode should be Itemized if B has RDs (user re-selects from the
   grid) or Direct if it has none.
7. Repeat step 6 but change the direct `book_requirement` lookup on the form
   instead (FY27+ shape) — from a Requirement with RDs to one **without**.
   Same expectation: stale Itemized Details deleted, FundingMode flips to
   Direct.

If step 4 leaves an orphan, the **Delete / Pre-Operation / Sync** step is
missing or mis-registered. If step 6 or 7 leaves stale Itemized Details or a
stale FundingMode, the **Update of book_prioritization** step is missing, or
its filter/PreImage lacks one of `book_requirement` /
`book_requirementfunding`.

### Funding Event + Turn-In financial flow smoke tests

1. **Non-overlap (A)** — create a second active AFP Funding Event whose
   `[StartDate, EndDate]` intersects an existing AFP event's range; save
   should fail with "overlaps another active AFP event."
2. **Allotment ≤ AFP (B)** — set an Allotment Funding Detail to a pct > the
   AFP pct for the same (Fund, PG/SAG) in the same date range; save should
   fail naming the offending segment.
3. **Kind A AFP/Allotment calculation** — create a new state-submitted
   Turn-In (`Origin = State`) with TDP = $100, Fund/PG that has AFP pct = 50
   and Allotment pct = 30 today; `book_afpamount` should auto-fill to $50,
   `book_allotmentamount` to $30.
4. **Kind A approval** — approve the Turn-In from (3); two Distribution
   pairs should appear (one AFP, one Allotment), each at the pre-computed
   amount with `book_fundingevent` populated so `book_fundingtype` resolves.
5. **Sweep overage detection** — invoke `book_GenerateDistributions` against
   a bucket whose existing AFP credits exceed target by $40; an
   `Origin = Sweep` Turn-In should appear with `book_afpamount = 40` and
   `book_allotmentamount = 0`.
6. **Sweep decay** — raise the AFP Funding Detail pct so target catches up
   to existing; re-run `book_GenerateDistributions`; the Sweep Turn-In's
   `book_afpamount` should drop. When it (and Allotment amount) reach 0,
   the Turn-In is **deleted** (spent trackers used to deactivate and pile
   up as zero-amount clutter).

---

## Adding more plugins to this doc

When a new plugin class is wired into PRT, append a new `###` section in the
right domain folder above with the same table shape, then add a corresponding
bullet group to the verification checklist. Keep the table columns identical
so a reader can scan the whole doc top-to-bottom.

Also:

1. Update the **plugin class count** in the intro (and the assembly-registration
   step 5 count).
2. If the step lands on an entity in **Per-entity pipeline maps**, insert it
   there in execution order — and set an explicit Rank if order matters.
3. If it reads an env var or backs a Custom API, add rows to those tables.
