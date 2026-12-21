# FY27 UFR backfill — `book_GenerateUnfundedRequests`

One-time backfill of State / OPR Unfunded Requests for FY27+ funding rows that were
already unfunded before `UnfundedRequestGenerator` was registered. That plugin only
reacts to changes, so those rows never got a UFR.

Plugin: `Checkbook.Plugins.UnfundedRequests.GenerateUnfundedRequestsPlugin`
([source](../../Plugins/UnfundedRequests/GenerateUnfundedRequestsPlugin.cs)).
New rows are built by the same `UfrFactory` the live generator uses, so backfilled UFRs
are identical to live ones.

| File | Use |
|---|---|
| [`ufr-backfill-console.js`](ufr-backfill-console.js) | Runner — dry run, then (optionally) write. Browser console |
| [`ufr-rollup-console.js`](ufr-rollup-console.js) | One-time refresh of `book_totalvalidatedamount` on existing OPR UFRs (run after the backfill writes). Browser console |
| [`create-api-parameters.js`](create-api-parameters.js) | Creates the Custom API's request parameters + response properties. Browser console |

### Two call shapes

- **Dry run** (`DryRun` true or missing): pages through the mode's rows (loop on
  `NextToken`), returns counters, sample ids and `actionIds` — every record the write would
  act on. Changes nothing.
- **Write** (`DryRun` false): `RecordId` is **required** — one record per call. The record is
  checked again with the same rules, then created / adopted. One per call because a Custom
  API runs in one database transaction: a failed write rolls back the whole call and can't
  be caught and skipped, so a batch would let one bad record undo the rest. A failed record
  returns an error and changes nothing; the runner retries it once.

## Modes — run in this order

| # | Mode | Scans | Would do |
|---|------|-------|----------|
| 0 | `AdoptLegacy` | FY27+ State UFRs from the old flows (anchored on `book_staterequirement`, PF lookup empty), any state | Link each to its PF (same Prioritization + RF). None / several matches, or the PF already has a State UFR → review list |
| 1 | `CreateOpr` | Active FY27+ Requirement Fundings | Create the OPR UFR where unfunded > 0 and no OPR UFR exists (any state) |
| 2 | `CreateState` | Active PFs on active FY27+ RFs | Create the State UFR where unfunded > 0, no State UFR on the PF (any state), no old-flow UFR on its Prioritization + RF; parent OPR UFR too when missing |

**Create-only:** an inactive UFR is never reactivated. The *UFR - Remove State UFR* and
*UFR - NPM State Actions* (deny) workflows deactivate UFRs on purpose. PFs whose parent
OPR UFR is inactive are skipped and reported. Inactive UFRs are counted in two groups —
closed by a decision vs. not — because the live generator treats them differently.

**Decision rule (live generator, 2026-12-20):** `UnfundedRequestGenerator` no longer
reactivates a UFR that was closed by a decision — `book_outcome` = Denied / Non-Conduct (2),
or `book_stateaction` = Remove State UFR (1) / Remove from NPM UFR (2), or
`book_npmstaterecommendation` = Unsubstantiated / Reject (1) — and creates no State UFR under
an OPR UFR closed that way. Other inactive UFRs are still reactivated
(`UfrRules.IsClosedByDecision`). So adopting an inactive old-flow UFR that the State removed
keeps it closed: the generator finds it on the PF and leaves it alone.

**Rules = the live generator's** (`UfrRules`): unfunded = Max(0, validated − funded),
FY26 and earlier skipped. The old flows' exclusions are **not applied** (decision
2026-12-20); they are only counted (`With…` counters) so you can see the volume.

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
| 0 | `AdoptLegacy` | `WouldAdopt` 0; only `Review…` rows left |
| 1 | `CreateOpr` | `WouldCreate` 0 (or = failures) |
| 2 | `CreateState` | `WouldCreate` 0; `ParentOprMissing` 0 |

Then `CreateState`'s `SkippedLegacyAnchor` should only cover the old-flow UFRs left for review.

**Trial first:** set `MaxWrites: 5` to write only the first 5 records, check them in the app,
then run again with `MaxWrites: null` — the next dry run no longer lists the 5.

Use `FiscalYear: 2027` to limit a run to one FY. Re-running is safe: records that already got
a UFR drop out of the next dry run, and a write call re-checks its record first (an already
adopted / created record comes back as `AlreadyHasUfr` or `NotFound`, not a duplicate).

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
`Adopted` instead of `WouldCreate` / `WouldAdopt`, plus `CreatedParentOpr` (CreateState)
and `NotFound` (the record no longer matches the mode — e.g. already adopted, or deactivated
since the dry run).

| Counter | Meaning |
|---|---|
| `Scanned` | Rows read |
| `SkippedLegacyFy` | FY26 or earlier — left to the old flows |
| `NoUnfundedAmount` | Unfunded = 0 — no UFR needed |
| `Candidates` | In scope and unfunded (Adopt: in-scope old-flow UFRs) |
| `AlreadyHasUfr` | Active UFR already there — nothing to do |
| `WouldCreate` | Would get a new UFR |
| `SkippedClosedByDecision` | Only an inactive UFR exists, closed by a decision (State removed it / NPM denied it) — stays closed, in the backfill and in the live generator |
| `SkippedInactiveUfr` | Only an inactive UFR exists, with no decision recorded (deactivated by hand or by a cleanup). The backfill leaves it; the **live generator reactivates it** the next time that row's funding changes while still unfunded. Review the samples |
| `SkippedNoRequirementFunding` | PF (or old-flow UFR) with no RF |
| `SkippedRfMissingOrInactive` | PF's RF is inactive |
| `SkippedLegacyAnchor` | PF already covered by an old-flow State UFR — `AdoptLegacy` handles it. Should be ~0 after Adopt runs for real |
| `SkippedParentClosedByDecision` | PF's OPR UFR is inactive and closed by a decision — no State UFR (the live generator does the same) |
| `SkippedParentInactive` | PF's OPR UFR is inactive with no decision recorded — no State UFR from the backfill; the live generator would reactivate the OPR UFR and create it on the next funding change. Review |
| `ParentOprMissing` | Among `WouldCreate`: the RF has no OPR UFR yet, so one is created too. After `CreateOpr` runs, these are RFs that net to 0 while one PF is short |
| `WithUnapprovedRequirement`, `WithRiskMdep`, `WithNoLoa`, `WithAmountUpTo10` | Among `WouldCreate`: rows the old flows would have excluded. `WithNoLoa` rows may fail at create time if the UFR's LOA is required |
| `WouldAdopt` | Old-flow UFR with exactly one matching PF — would be linked |
| `AdoptInactiveUfr` | Among `WouldAdopt`: the UFR is inactive (linking keeps the PF from getting a new one) |
| `ReviewNoMatchingPf`, `ReviewSeveralMatchingPfs`, `ReviewPfAlreadyHasUfr` | Old-flow UFRs left for manual review |

Notes:
- `ReviewPfAlreadyHasUfr` dedupes within one call only; two old-flow UFRs that match the
  same PF in different calls both show as `WouldAdopt` in a dry run. In the write, the second
  one fails on the PF + type alternate key and is listed as a failure — review it by hand.
- Rollback: backfilled rows are plain UFRs. Created ones can be found by `createdon` during
  the run (created as SYSTEM); adopted ones by `modifiedon` with `book_prioritizationfunding`
  set and `book_staterequirement` set.
- Reads run as SYSTEM, so the counts cover every state regardless of your business unit.

## Prerequisites (from PLUGIN-REGISTRATION.md → Unfunded Requests)

`book_prioritizationfunding` lookup on UFR, the PF + UFR Type alternate key (Active), the
UFR `book_unfundedamount` formula reading the PF, and the FY27 generation flows off.
