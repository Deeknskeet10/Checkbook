# FY27 UFR backfill — `book_GenerateUnfundedRequests`

One-time backfill of FY27+ Unfunded Requests for rows that were already unfunded before
`UnfundedRequestGenerator` was registered. That plugin only reacts to changes, so those rows
never got a UFR. The OPR UFRs the old flows made do not fit the new design; delete those by hand first (see Modes).

Design: [2027 UFR.md](../../2027%20Process/2027%20UFR.md) — one OPR UFR per Requirement per fiscal
year, one State UFR per Prioritization under it; a directly funded Requirement gets an OPR UFR with
no State UFRs.

Plugin: `Checkbook.Plugins.UnfundedRequests.GenerateUnfundedRequestsPlugin`
([source](../../Plugins/UnfundedRequests/GenerateUnfundedRequestsPlugin.cs)).
New rows are built by the same `UfrFactory` the live generator uses, so backfilled UFRs
are identical to live ones.

| File | Use |
|---|---|
| [`ufr-backfill-console.js`](ufr-backfill-console.js) | Runner — dry run, then (optionally) write. Browser console |
| [`ufr-rollup-console.js`](ufr-rollup-console.js) | One-time refresh of the OPR UFR amounts (`book_unfundedamountopr`, `book_totalvalidatedamount`) from existing State UFRs. Run after the backfill writes. Browser console |
| [`ufr-spendplan-console.js`](ufr-spendplan-console.js) | One-time: creates the missing [State UFR Spend Plan](../../2027%20Process/2027%20UFR.md#state-ufr-spend-plan) on FY27 State UFRs, spreading the unfunded amount over the open months. Run after the backfill writes; dry run first. No Custom API needed. Browser console |
| [`create-api-parameters.js`](create-api-parameters.js) | Creates the Custom API's request parameters + response properties. Browser console |

### Two call shapes

- **Dry run** (`DryRun` true or missing): pages through the mode's rows (loop on
  `NextToken`), returns counters, sample ids and `actionIds` — every record the write would
  act on. Changes nothing.
- **Write** (`DryRun` false): `RecordId` is **required** — one record per call. The record is
  checked again with the same rules, then acted on. One per call because a Custom API runs
  in one database transaction: a failed write rolls back the whole call and can't be caught and
  skipped, so a batch would let one bad record undo the rest. A failed record returns an error
  and changes nothing; the runner retries it once.

## Modes — run in this order

| # | Mode | Rows scanned (= `RecordId`) | Would do |
|---|------|-------------|----------|
| 1 | `CreateState` | Active Prioritizations | Create the State UFR where the Prioritization is FY27+ (any approval status), on an active Requirement, unfunded > 0, and has no State UFR (any status). Creates the parent OPR UFR for the Requirement + FY too when there is none |
| 2 | `CreateOpr` | Active Requirement Fundings (one per Requirement + FY pair is acted on) | Directly funded Requirements only (no active Prioritization in that FY): create the OPR UFR where the Requirement's active RFs in that FY add up to unfunded > 0 and no OPR UFR exists (any status), then write its amount |

**First delete the old-flow FY27 OPR UFRs by hand** (324 in Production). The backfill does not remove
them, and they would sit beside the new Requirement-level OPR UFRs as duplicates. Stop the old flows
creating FY27 UFRs, then filter: UFR Type = OPR, UFR Fiscal Year **empty**, related Requirement Funding
Fiscal Year = **2027**. Keep the last condition: FY26 UFRs also have an empty Fiscal Year. Check the
count before deleting.

**Create-only:** an inactive UFR is never reactivated. The *UFR - Remove State UFR* and
*UFR - NPM State Actions* (deny) workflows deactivate UFRs on purpose. Prioritizations whose
parent OPR UFR is inactive are skipped and reported. Inactive UFRs are counted in two groups —
closed by a decision vs. not — because the live generator treats them differently.

**Decision rule (live generator):** `UnfundedRequestGenerator` never reactivates a UFR that was
closed by a decision — `book_outcome` = Denied / Non-Conduct (2), or `book_stateaction` = Remove
State UFR (1) / Remove from NPM UFR (2), or `book_npmstaterecommendation` = Unsubstantiated /
Reject (1) — and creates no State UFR under an OPR UFR closed that way
(`UfrRules.IsClosedByDecision`). Other inactive UFRs are reactivated.

**Rules = the live generator's** (`UfrRules`):
- State UFR amount = the Prioritization's `book_unfundedamount` (Max(0, requested − funded)).
- OPR UFR amount = Σ its active State UFRs; for a directly funded Requirement, Σ its active RFs'
  Max(0, validated − funded).
- No approval-status gate: a Prioritization gets a UFR as soon as its unfunded amount is above 0.
  Funding is only possible at NPM Review, so before then the UFR shows the full requested amount.
- FY26 and earlier are skipped.

The old flows' exclusions are **not applied**; they are only counted (`With…` counters) so you
can see the volume.

## 1 — Register (per environment)

1. Register the rebuilt `Checkbook_Plugins.dll` (Plugin Registration Tool → Update assembly).
   No step is needed for the Custom API: its Plugin Type field wires the handler.
2. Maker portal → solution → **New → More → Other → Custom API**:

   | Field | Value |
   |---|---|
   | Unique name | `book_GenerateUnfundedRequests` |
   | Name / Display name | Generate Unfunded Requests |
   | Binding type | Global |
   | Is Function | No |
   | Is Private | No |
   | Allowed custom processing step type | **None** (or Async Only). This only controls whether *other* plugins may add steps to the message; the Custom API's own plugin always runs synchronously and returns its outputs |
   | Plugin type | `Checkbook.Plugins.UnfundedRequests.GenerateUnfundedRequestsPlugin` |
   | Execute privilege name | optional; the plugin itself only allows System Administrator / Book - Checkbook Administrator |

3. Run [`create-api-parameters.js`](create-api-parameters.js) in the browser console (it
   creates whatever is missing from the two tables below), then reload the app tab.

   **Request parameters** (unique name = name, exact case, no `book_` prefix):

   | Name | Type | Optional |
   |---|---|---|
   | `Mode` | String | No |
   | `DryRun` | Boolean | Yes (missing = true) |
   | `RecordId` | String | Yes (required by the API when DryRun = false) |
   | `FiscalYear` | Integer | Yes |
   | `PageSize` | Integer | Yes |
   | `NextToken` | String | Yes |

4. **Response properties:**

   | Name | Type |
   |---|---|
   | `Summary` | String |
   | `NextToken` | String |

   Get the names and types right the first time — Dataverse never fully deletes a
   response property (see the `ContinuationToken` note in
   [Distributions/REGISTRATION.md](../../Markdown/Plugins/Distributions/REGISTRATION.md)).
   That is also why the counters come back as one JSON string: new counters need no
   metadata change.

The API's parameters did not change with the 2026-12-22 redesign — only the `Mode` values did.
An environment that already has the Custom API only needs the assembly update.

## 2 — Run from the browser (no Python / PowerShell)

1. Sign in to the Checkbook app (Edge or Chrome) as a System Administrator or
   Checkbook Administrator.
2. **F12 → Console.** The first paste may require typing `allow pasting`.
3. Open `ufr-backfill-console.js`, set `Mode` (and `DryRun`) in the CONFIG block, paste the
   whole file, press **Enter**.
4. **Step 1 — dry run** (always): loops on `NextToken` (≈90 s per call), prints the totals
   and sample record links per counter, and collects the records to act on.
5. **Step 2 — write** (only with `DryRun: false`): asks you to confirm the exact count, then
   writes one record per call, `Concurrency` (4) at a time, and retries the failures once, one
   at a time. Prints the write totals and any records that still failed, with their error.
6. `ufrBackfillDownloadCsv()` saves everything (samples, records acted on, failures, totals)
   as CSV; `window.ufrBackfillResult` holds it too.

**Order — one mode at a time, a dry run before each write:**

| # | Mode | After the write, re-run its dry run and expect |
|---|------|-----------------------------------------------|
| 1 | `CreateState` | `WouldCreate` 0 (or = failures) |
| 2 | `CreateOpr` | `WouldCreate` 0 (or = failures) |

Then run [`ufr-rollup-console.js`](ufr-rollup-console.js) (dry run, then write). Rows the backfill
created already rolled up on their own, so it should find little to do.

**Trial first:** set `MaxWrites: 5` to write only the first 5 records, check them in the app,
then run again with `MaxWrites: null` — the next dry run no longer lists the 5.

Use `FiscalYear: 2027` to limit a run to one FY. Re-running is safe: records that already got
a UFR drop out of the next dry run, and a write call re-checks its record first
(it comes back as `AlreadyHasUfr` or `NotFound`, not a duplicate).

**Parallel `CreateState` writes:** two Prioritizations of the same Requirement can be written at
the same time, and both may try to create the parent OPR UFR. The OPR alternate key
(`book_newrequirementufr`) rejects the second; that call fails and rolls back, and the runner's
one-at-a-time retry then finds the parent and creates the State UFR under it. Expect a few such
first-pass failures on Requirements with many Prioritizations; the retry clears them.

The live generator steps can stay on during the backfill. If one races the backfill to the
same UFR, the alternate key rejects the second create; the runner's retry then sees the row
as `AlreadyHasUfr`.

If DevTools is blocked by policy on the Production machine, the same API can be called
from Power Automate: *Perform an unbound action* with `DryRun = true` in a Do-until on
`NextToken` collecting `actionIds`, then an Apply-to-each over them with `DryRun = false` +
`RecordId`.

## 3 — Reading the counts

Counts are per run (the script adds up the calls). Samples are capped at 25 ids per
counter per call (200 in the script). A write shows the same counters with `Created` /
instead of `WouldCreate`, plus `CreatedParentOpr` (CreateState)
and `NotFound` (the record no longer matches the mode — e.g. already deleted, or deactivated
since the dry run).

| Counter | Mode | Meaning |
|---|---|---|
| `Scanned` | all | Rows read |
| `SkippedLegacyFy` | all | FY26 or earlier — left alone. Retire: **either** RF lookup (current or key column) is FY26 or earlier, or has no FY |
| `Candidates` | all | In scope (Retire: FY27+ old-flow OPR UFRs; Create: unfunded and eligible) |
| `SkippedNoRequirement` | State, Opr | Row has no Requirement |
| `SkippedRequirementInactive` | State, Opr | Requirement inactive (or not found) |
| `NoUnfundedAmount` | State, Opr | Unfunded = 0 — no UFR needed |
| `SkippedSamePair` | Opr | Another RF of the same Requirement + FY was already counted in this call |
| `SkippedPrioritized` | Opr | The Requirement has an active Prioritization in that FY — `CreateState` covers it |
| `AlreadyHasUfr` | State, Opr | Active UFR already there — nothing to do |
| `WouldCreate` | State, Opr | Would get a new UFR |
| `ParentOprMissing` | State | Among `WouldCreate`: the Requirement + FY has no OPR UFR yet, so one is created too |
| `SkippedClosedByDecision` | State, Opr | Only an inactive UFR exists, closed by a decision — stays closed, in the backfill and in the live generator |
| `SkippedInactiveUfr` | State, Opr | Only an inactive UFR exists, no decision recorded. The backfill leaves it; the **live generator reactivates it** on the next change while still unfunded. Review the samples |
| `SkippedParentClosedByDecision` | State | The OPR UFR is inactive and closed by a decision — no State UFR (the live generator does the same) |
| `SkippedParentInactive` | State | The OPR UFR is inactive, no decision recorded — no State UFR from the backfill; the live generator would reactivate the parent and create it on the next change. Review |
| `WithUnapprovedRequirement`, `WithRiskMdep`, `WithAmountUpTo10` | State, Opr | Among `WouldCreate`: rows the old flows would have excluded (`WithAmountUpTo10` is State only) |

Notes:
- `CreateOpr` counts once per Requirement + FY within a call. A pair whose RFs fall on two
  different pages of a dry run is counted on each page as `WouldCreate`; the write for the second
  RF then comes back as `AlreadyHasUfr`.
- Rollback: created rows can be found by `createdon` during the run (created as SYSTEM).
  Deleted old-flow OPR UFRs cannot be restored, but they carried no decisions and are rebuilt by
  `CreateState` / `CreateOpr`. Save the dry run's CSV first if you want a record of them.
- Reads run as SYSTEM, so the counts cover every state regardless of your business unit.

## Prerequisites (from PLUGIN-REGISTRATION.md → Unfunded Requests)

On `book_unfundedrequests`: the `book_fiscalyear` choice column (global Fiscal Year choices), the
`book_unfundedamountopr` decimal column, the `book_unfundedamount` and `book_validatedamount`
formulas updated as in 2027 UFR.md, and the alternate keys `book_newrequirementufr`
(Fiscal Year + Requirement + UFR Type) and `book_prioritizationufr` (Prioritization + UFR Type),
both Active. The FY27 generation flows must be off, and the UFR plugin steps registered as in
PLUGIN-REGISTRATION.md.
