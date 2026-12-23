# FY2027 Prioritization ↔ Prioritization Funding Sync (work item)

Status: **proposed, not started (2026-12-21).** Design notes only — no code, plugin, flow or form
changes have been made for this item. · Last updated 2026-12-21

Scope: FY2027 and later Prioritizations and their Prioritization Funding (PF,
`book_prioritizationfunding`) rows. FY26 and earlier (direct `book_requirementfunding` lookup on the
Prioritization) are out of scope.

Related: [2027 UFR.md](2027%20UFR.md) (since 2026-12-22 State UFRs are anchored on the Prioritization, not the PF, so UFRs no longer wait on this item; the PF-based RF–PF pairing stays the ideal once the sync is fixed) ·
[2027 Realignment.md](2027%20Realignment.md) · [2027 Realignment - Handover.md](2027%20Realignment%20-%20Handover.md) ·
[Prioritization-Funding-Reconciliation.md](../Markdown/docs/Prioritization-Funding-Reconciliation.md) (earlier,
unbuilt design) · [PLUGIN-REGISTRATION.md](../Markdown/Plugins/PLUGIN-REGISTRATION.md).

---

## Goal

**One source of transactions.** Once a Prioritization is funded by an RF (has at least one PF), every
money movement on that Prioritization — Validated, Funded, and every later change to them — happens on
the **PF**. The Prioritization's amounts become a read-only roll-up of its PFs.

The one exception: the Prioritization's **initial Requested amount** (`book_newrequestedamount`) is still
entered on the Prioritization. It is the State's ask, before any RF is involved.

```
 Before an RF:   Requested ── entered on the Prioritization (State)
                       │
 RF identified:  PF created (Prioritization ↔ RF)
                       │
 After:          Validated / Funded / changes ── entered on the PF only
                       │
                       ▼
                 Prioritization Validated / Funded = Σ active PFs (read-only)
                 RF Validated / Funded            = Σ active PFs (as today)
                 State UFR unfunded              = PF validated − PF funded (as today)
```

## Why

Today amounts can be entered in three places, and they sync in different directions
depending on funding mode, approval status, RF count and plugin depth. Each sync path has silent skip
cases, so the Prioritization and its PFs drift apart over time with nothing reporting it. Observed:
a Prioritization's Validated raised 87,000 → 90,000 at NPM Review with one RF; the PF did not follow, so
no 3,000 shortfall and no State UFR.

Current sync paths (all plugins, Post-Operation Sync):

| Direction | Plugin | Only when |
|---|---|---|
| Prioritization → PF | `PrioritizationSingleRfAutoAllocate` | NPM Review, exactly 1 active RF, no direct RF lookup, Funded or Validated changed |
| PF → Prioritization | `PrioritizationFundingRollup` → `FundingRollupHelper.RecalculatePrioritizationFunded` | Direct mode, Depth = 1 |
| Itemized Details → Prioritization | `PrioritizationItemizedRollup` | Itemized mode |

Known drift causes:

1. Prioritization edits before NPM Review are never pushed to the PF, and reaching NPM Review does not
   trigger a sync (the step does not filter on `book_approvalstatus`).
2. Pull-back deactivates the PFs (`PrioritizationPullbackFundingCleanup`); the next edit creates a new
   PF. The old inactive PF keeps the State UFR.
3. 2+ RFs: PF edits reach the Prioritization, Prioritization edits never reach the PFs.
4. Itemized mode: PF edits never reach the Prioritization (the roll-up skips Itemized on purpose).
5. PF writes at Depth > 1 (Excel import, bulk edit, other plugins) skip the PF → Prioritization roll-up.
6. Validated is never reconciled; Realignment / Swap raise PF Validated to Funded on their own.
7. Prioritizations with the FY26 direct RF lookup are skipped entirely.
8. The Realignment skip for the auto-allocate plugin (Handover item 4) is not built.

---

## Target rules

| # | Rule |
|---|---|
| R1 | **Requested** stays on the Prioritization, entered by the State. Not mirrored to the PF. |
| R2 | A Prioritization with **no active PF** accepts Validated / Funded on itself only if that is needed before an RF exists (see [Open questions](#open-questions) Q1). Otherwise Validated / Funded stay empty until a PF exists. |
| R3 | A Prioritization with **at least one PF** (active or inactive) has read-only Validated and Funded. Every edit — form, grid, Excel import, Web API, flow, workflow — is rejected server-side with a message pointing to the PF. |
| R4 | Prioritization Validated / Funded = Σ **active** PF Validated / Funded, always, in every funding mode and at every depth. |
| R5 | Every orchestrator (Realignment, Turn-In, State Swap, pull-back) moves money by writing PFs, then recalculates the Prioritization. None writes the Prioritization's amounts directly. |
| R6 | Pull-back and return to NPM Review **reactivate** the existing PF for the same Prioritization / RF pair instead of creating a new one, so the State UFR stays attached. |
| R7 | A mismatch (Prioritization ≠ Σ active PFs) is detectable: a report or a check flags it. |

The single-RF auto-allocate (Prioritization → PF) goes away under R3: there is nothing to copy, because
the amount is entered on the PF in the first place. Its "zero extra effort" benefit has to come from the
UI instead (see [Limitations](#limitations-and-what-the-current-system-does-not-permit) L3).

---

## Limitations and what the current system does not permit

These are the places where the current design conflicts with the target. Each needs a decision or a
change before the rule can be enforced. **None of them has been changed.**

### L1. Itemized mode makes the Itemized Details the authoritative total

The reconciliation design (decision 1, 2026-10-06) says per-detail Funded is the NPM's input and the
Prioritization total = Σ Itemized Details. The PFs only distribute that total. Itemized Details
(`book_itemizeddetails`) have **no RF lookup** and PFs have **no detail lookup**, so a detail amount
cannot be routed to a PF.

Options:
- **A.** PF becomes the transaction source for the **total per RF**; Itemized Details remain a breakdown
  that must sum to Σ PF (reverse of today). The detail grid becomes a distribution, not an input.
- **B.** Add an RF (or PF) lookup on Itemized Details, so each detail transaction lands on one PF. Bigger
  schema change; conflicts with the 2026-10-06 requirement "we do not need to know which RF funds which
  detail".
- **C.** Exclude Itemized Prioritizations from R3 and keep today's behaviour for them. Leaves drift
  causes 4 and 6 open.

This is the main design conflict. It reverses an earlier user decision, so it needs business sign-off.

### L2. Validated is entered before an RF exists

States and NPMs validate during State / Fund Center review; the PF is only created at NPM Review
(funding guard) or when the RF is identified. If Validated must live on the PF, either:
- the PF must be created earlier (at validation time, which requires the RF to be known then — today's
  guard `FundingRequiresRequirementFundingGuard` already requires ≥1 RF before Validated/Funded are
  populated, which helps), or
- Validated stays on the Prioritization until the first PF exists, then moves to the PF (R2). The hand-off
  moment must be defined: who splits an existing Validated across 2+ RFs?

### L3. The NPM's entry screens write the Prioritization directly

| Surface | Writes today | Change needed |
|---|---|---|
| `ValidateAndFundGrid` PCF (V&F editor) | Prioritization `book_validatedamount` / `book_newfundedamounttdp` | Edit the PF rows instead (one per RF), or a single-RF shortcut that writes the one PF |
| `PrioritizationFundingGrid` PCF | Itemized Details amounts; *Allocate to RFs* popup writes PFs | Keep the popup as the main input; detail rows depend on L1 |
| `ItemizedDetailsGrid` PCF | Itemized Details | Depends on L1 |
| Prioritization main form | Amount fields editable | Lock Validated / Funded when a PF exists |
| Excel import / bulk edit | Any field | Server guard (R3) is the only reliable block |

Also reference the amount fields (`book_validatedamount` / `book_newfundedamounttdp` /
`book_fundedamount`) and must be checked — whether they write the **Prioritization** or only a junction /
RF / detail is not yet verified: `ValidateAndFundRequirementDetailsGrid`, `RequirementFundingTab`,
`RequirementDetailFundingGrid`, `LINRequestsGrid`, `RealignmentBuilder`, `SwapBuilder` (`SendSide`),
`TurnInBuilder` (`StateTurnIn`).

Without a UI change the single-RF case gets harder for the NPM (one more screen). Not verified: whether
canvas pages or dashboards write these fields.

### L4. Classic workflows and flows write the Prioritization

| Process | Write | Conflict |
|---|---|---|
| *UFR - Remove State UFR* | Prioritization requested = funded; validated = funded | Writes Validated on the Prioritization via `book_staterequirement`, which FY27 State UFRs do not even set ([2027 UFR.md → Note 3](2027%20UFR.md#note-3-remove--accept-workflows-write-to-the-prioritization-fy27-risk-not-verified)). Must write the PF instead. |
| *UFR - NPM State Actions* (Accept) | Prioritization validated = the UFR's requested amount | Same — must write the PF. |
| *RequirementFunding - Deactivation* (flow) | Touches Prioritization `book_validatedamount` | Review; likely must deactivate / zero PFs instead. |
| *Prioritization - Lock Funding*, *Lock Funding Fields for Itemized*, *Requested vs Funded* (business rules) | Lock / compare amount fields on the form | Replace with the R3 lock; *Requested vs Funded* compares against a roll-up. |
| *Notifications - Funded Amount Altered*, *LIN - Aggregate Funding* (flows) | Read Prioritization amounts | Read only — keep working if R4 holds. |

### L5. Pull-back strips funding on the Prioritization

`PrioritizationFundingApprovalGuard` zeroes `book_newfundedamounttdp` on pull-back (Pre-Op) and
`PrioritizationPullbackFundingCleanup` deactivates the PFs (Post-Op). Under R3 the zeroing must be the
**roll-up result** of deactivating the PFs, not a direct write. R6 (reactivate on return) also conflicts
with today's behaviour of creating a new PF.

The guard also keys on `book_newfundedamounttdp` *increases* to enforce "funding only at NPM Review". Under
R3 that check must move to the PF (`PrioritizationFundingGuard` already gates PF increases at NPM Review).

### L6. Depth guards

`PrioritizationFundingRollup` returns at Depth > 1 so orchestrators can batch writes and recalculate
once. R4 ("at every depth") needs either the guard removed (risk: repeated recalculation and loops with
other roll-ups) or every nested writer — including Excel import and bulk edit, which arrive at depth 2 —
to recalculate explicitly. Deferred depth-guard audit noted in PLUGIN-REGISTRATION.md.

### L7. Orchestrators already mix both paths

- `RealignmentExecutor`: Direct credit → `UpsertPrioritizationFunding` (PF). Itemized credit → raises
  details and **relies on** `PrioritizationSingleRfAutoAllocate` to sync the PF. Removing the
  auto-allocate (R3) breaks the Itemized credit path until it writes the PF itself.
- `UpsertPrioritizationFunding` raises PF Validated to Funded; State Swap does the same. Under the target
  that is a PF transaction, so fine, but the Prioritization roll-up must then run for Itemized
  Prioritizations too (today it is skipped).
- `TurnInExecutor`, `SwapExecutor` call `RecalculatePrioritizationFunded`, which no-ops in Itemized
  mode.

### L8. Existing data is already out of step

Before any lock, existing FY27 Prioritizations must be reconciled, or R3 freezes a wrong total. Needs a
report (Prioritization vs Σ active PFs, with likely cause) and a decision per mismatch: which side is
right. Inactive duplicate PFs from pull-backs (L5) must be merged or explained, and State UFRs on inactive
PFs re-linked.

### L9. 2+ RFs: who splits the money

R3 makes the NPM enter each RF's share explicitly. That is today's *Allocate to RFs* behaviour, but it
becomes mandatory for every change, including small Validated corrections. Today's "Σ PF ≠ target" warning
in the popup is soft; the hard block from the reconciliation design was never built.

### L10. FY26 shape on FY27 rows

Prioritizations with the direct `book_requirementfunding` lookup are treated as FY26 by the plugins even
when their FY is 2027. They must be found and converted to PFs (or explicitly excluded) before R3.

---

## Proposed phases

| Phase | Work | Changes behaviour? |
|---|---|---|
| 0 | **Report**: browser-console script listing FY27 Prioritizations where amounts ≠ Σ active PFs, with cause tags (status, RF count, mode, inactive / duplicate PF, direct lookup). | No |
| 1 | **Decide** L1 (Itemized) and L2 (Validated before an RF) with the business. | — |
| 2 | **Reconcile** existing data from the Phase 0 report; re-link State UFRs on inactive PFs. | Data only |
| 3 | **Writers**: point V&F editor, UFR workflows, RF Deactivation flow, Realignment Itemized credit path at the PF. Make pull-back reactivate PFs. | Yes |
| 4 | **Roll-up**: Prioritization = Σ active PFs in all modes; handle nested depth. | Yes |
| 5 | **Lock (R3)**: server-side guard on Prioritization Validated / Funded when a PF exists; form lock; retire `PrioritizationSingleRfAutoAllocate`. Last, so nothing in use breaks. | Yes |
| 6 | **Monitor**: keep the Phase 0 report as a periodic check (R7). | No |

## Open questions

| # | Question |
|---|---|
| Q1 | Can a Prioritization hold a Validated amount before any RF / PF exists? If yes, how is it handed to the PF(s)? |
| Q2 | Itemized mode: option A, B or C (L1)? |
| Q3 | Should Requested also be split per PF later (e.g. for State UFR requested amounts), or stay Prioritization-only? |
| Q4 | Pull-back: reactivate the PF with its old amounts, or reactivate at zero? |
| Q5 | Are there Production-only screens, flows or Power BI reports that write Prioritization amounts? (Repo-only check so far.) |
