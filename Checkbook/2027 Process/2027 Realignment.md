# FY2027 State Realignment: Prioritization Funding to Prioritization Funding

Status: **builder coded (0.3.9), plugins not yet built; do not deploy yet** · Last updated 2026-12-03

Picking this up on another machine: see [2027 Realignment - Handover.md](2027%20Realignment%20-%20Handover.md).

Scope: **FY2027 State-path realignments only.** This is intended as a temporary change that can be
reverted (see section 3). OPR realignments (RF to RF), FY26 realignments, State Swaps and Turn-Ins
do not change under this plan. Separately, builder 0.3.10 makes every OPR move land on the credit RF
as Withholding (see the handover, section 5).

Background: in FY2027 a Prioritization points to its Requirement. Its money sits on Prioritization
Funding (PF) rows, and each PF row links to one Requirement Funding (RF):
`Prioritization -> Prioritization Funding -> Requirement Funding`.

---

## 1. Original process (current)

### Entry (`RealignmentBuilder`, State mode)

1. Pick the debit Prioritization, then a debit **Requirement Funding** (from its PF rows), then an amount.
2. Pick the credit Prioritization, then a credit **Requirement Funding** (any active RF on that
   Prioritization's Requirement for the fiscal year).
3. If a side is Itemized, balance the Itemized Detail reductions (debit) and increases (credit).
4. Save creates:

| Record | Values |
|---|---|
| `book_realignments` | entry mode State, amount, debit/credit Prioritization, debit/credit RF |
| `book_realignmentitem` | amount, `book_debitprioritizationfunding`, `book_creditrequirementfunding` |
| detail reduction / increase rows | Itemized sides only |

### Approval

| Shape | Chain |
|---|---|
| Every item has the same Fund, PG and SAG on both sides | State approval |
| Any item differs | State approval, then BE decision |

### Execution (`RealignmentProcessor` -> `RealignmentExecutor`)

1. Ledger pair if the two sides are on different LOAs.
2. Debit PF Funded goes down. RF TDP moves from the debit RF to the credit RF.
3. Credit side:
   - **Direct** credit Prioritization: the PF for (credit Prioritization, credit RF) is raised, or
     created if missing. Validated is also raised when it is below the new Funded.
   - **Itemized** credit Prioritization: Itemized Details are raised and
     `PrioritizationSingleRfAutoAllocate` syncs the PF.
4. AFP and Allotment distributions if Fund/SAG differ.
5. Debit Itemized Details are reduced. The realignment is deactivated.

### Limitations

- Approval fails when crediting an Itemized Prioritization that has more than one active PF row.
- An Itemized credit Prioritization with one PF row but 2+ RFs on its Requirement is not blocked,
  yet auto-allocate skips it, so the credit PF is never raised (found by reading the code, not
  reproduced).
- The credit side writes Validated as well as Funded.

---

## 2. New process (Prioritization Funding to Prioritization Funding)

### Rules

1. The credit target must be an **existing, active PF row** on the credit Prioritization. If there
   is none, it cannot be credited.
2. **Only Funded Amount moves on PF.** Validated is never written. Funded greater than Validated is
   an accepted state (Validated: what the state thinks it needs. Funded: what central management
   allocates).
3. State path moves PF to PF. OPR path stays RF to RF. There is no PF to RF mix.

"Only Funded" applies to the PF rows. The records behind them still move so the books balance: RF
TDP and RF Funded, LOA ledger pairs, and distributions.

### Entry

1. Debit Prioritization, then a debit **Prioritization Funding** (Funded above zero), then an amount.
2. Credit Prioritization, then a credit **Prioritization Funding** (any active PF row, including
   zero Funded).
3. Each PF option shows its RF, Fund/SAG and Funded amount. The builder shows whether the move is
   same or cross Fund/SAG, and therefore whether BE approval is needed.
4. One debit PF and one credit PF per realignment, matching today's screen.
5. The multi-RF Itemized restriction is removed from the credit search and Save.

| Record | Change |
|---|---|
| `book_realignmentitem` | adds `book_creditprioritizationfunding`. `book_creditrequirementfunding` is **still filled**, from the credit PF's RF |
| `book_realignments` | debit/credit RF lookups **still filled**, from the PFs' RFs |

### Server

| Component | Change |
|---|---|
| `RealignmentItemDerivedFields` | When a credit PF is set: check it is active, on the parent's credit Prioritization and different from the debit PF; stamp the credit RF from it; derive same Fund/SAG from it |
| `RealignmentExecutor` | **Items with a credit PF take the new path. Items without one run today's code unchanged.** New path: no multi-RF block; credit PF Funded is raised directly (Itemized: after the detail increases) |
| `PrioritizationSingleRfAutoAllocate` | Skips while a PF to PF realignment is executing, so it cannot double-credit or overwrite PF Validated |
| End-of-execution check (new) | For each Itemized Prioritization touched, the gap between total PF Funded and the Prioritization total must not change. Otherwise the whole approval rolls back |
| Shared helpers | `UpsertPrioritizationFunding` and `RaiseItemizedDetails` keep their current behaviour for other callers (State Swap uses the latter) |

Approval chain, Fund/SAG rules, ledger, distributions and the Itemized balance gates are unchanged.

### Itemized Prioritizations

| Side | Behaviour |
|---|---|
| Debit | Debit PF Funded goes down. The user picks detail reductions equal to the amount |
| Credit | Credit PF Funded goes up. The user picks detail increases equal to the amount. Now works with multiple RFs |

Itemized Details have no link to a PF or RF, so the system cannot choose the details. The enforced
rule stays: total details = Prioritization total = total PF (Funded).

On a raised credit detail: Funded goes up, **Validated is not changed**, and Requested is raised
only if it would fall below Funded (an existing rule requires this).

### Fund/SAG

Same Fund, PG and SAG on both PFs: State approval only, no distributions. Any difference: BE
approval, and AFP/Allotment distributions through A18. Different LOAs within the same Fund/SAG
create a ledger pair but need no BE approval.

Known existing quirk: sameness compares Fund, PG and SAG, but distributions use only Fund and PG.
A SAG-only difference produces a distribution round trip that nets to zero.

### Spend plans (revisit later)

As of 2026-12-15, spend plans are paperwork that states submit. Nothing downstream uses them, so a
realignment does not check them.

A realignment can lower a debit PF's Funded below what is already planned against it. Approval does
not warn about this. `SpendPlanValidator` compares Planned with Funded only when a spend plan row
is saved, so the next edit to that plan's Planned amounts may be rejected until they are lowered.

If spend plans start driving execution, decide whether approval should warn or block when Planned
would exceed the remaining Funded. Turn-Ins and State Swaps do not check spend plans either.

---

## 3. Reversion plan

### Why reverting is low-risk

- The executor chooses the path from the item's data (credit PF present or not).
- The old credit RF lookups are still filled, so old code can read every new record.
- The new column is additive. Old code ignores it.

### Level 1: revert the screen only (preferred)

1. Rebuild the previous `RealignmentBuilder` source from git with a **higher** manifest version
   than the one deployed. Do not re-import an old zip. To keep the 0.3.10 OPR change, restore only
   `RealignmentBuilderApp.tsx` and `lookups.ts`, not `OprBuilder.tsx`, and confirm it still builds.
2. Import to the sandbox, test, then gov.
3. Leave the new plugin DLL in place. New drafts use the old shape. Drafts already saved PF to PF
   still approve correctly.

Do not click **Edit items** then Save on a PF to PF draft in the old builder unless you intend to
convert it to the old shape. Saving rebuilds the items without the credit PF.

### Level 2: also revert the plugins

1. First list active, unapproved FY27 realignments that have a credit PF.
2. Approve or deny them. Any that credit an Itemized Prioritization with 2+ PF rows will fail under
   the old code and must be rebuilt or denied.
3. Register the previous DLL with the Plugin Registration Tool. Keep assembly version 1.1.0.0.
   Do not rename or unregister classes.
4. Leave the column and the extra pre-image attribute in place.

### What a revert does not undo

- Executed realignments keep their PF, RF, ledger and distribution results. No migration is needed.
- PF rows with Funded above Validated stay that way. The next old-style credit into one raises
  Validated again.
- If a defect commits wrong amounts, fix the data with a correcting realignment or turn-in, or have
  an admin briefly turn off `book_LockManualFundedEdits`.

---

## 4. Setup checklist (before the code change)

Do these in the **sandbox** first. Repeat 4.2 and 4.3 in gov at cutover.

### 4.1 Save a restore point

- [ ] Commit or discard the pending change to `pcf/RealignmentBuilder/tsconfig.json`.
- [ ] Tag the current commit, for example `git tag pre-pf-realignment`.
- [ ] Keep a copy of the currently deployed `Checkbook_Plugins.dll` and note the deployed
      `RealignmentBuilder` version (repo before this change: 0.3.7).

### 4.2 Create the column

Maker portal, inside an unmanaged `book` publisher solution: table **Realignment Item**
(`book_realignmentitem`), New column.

| Setting | Value |
|---|---|
| Display name | Credit Prioritization Funding |
| Schema name | `book_CreditPrioritizationFunding` (exact casing; the builder binds to it) |
| Data type | Lookup |
| Related table | Prioritization Funding (`book_prioritizationfunding`) |
| Required | Optional (OPR and older items leave it empty) |
| Delete behaviour | Remove link |

- [ ] Column created and published.
- [ ] Column added to the solution you will use to move it to gov.

No other new columns or tables are needed.

### 4.3 Plugin Registration Tool

Step `RealignmentItemDerivedFields`, **Update** of `book_realignmentitem`:

- [ ] Add `book_creditprioritizationfunding` to the filtering attributes.
- [ ] Add `book_creditprioritizationfunding` and `book_realignment` to the `PreImage` attributes.
      The plugin reads the parent from the image, and the exported step does not include it.
- [ ] Edit the existing `PreImage`. Do not register a second image with the same name.

No new steps. The old DLL tolerates both edits.

### 4.4 Check the environment

- [ ] Business rules on Prioritization Funding, Prioritization and Itemized Details: note any that
      block Funded above Validated.
- [ ] Credit Prioritizations you expect to use have an active PF row.
- [ ] List open State realignments that are saved but not approved. They will still approve on the
      old path.
- [ ] Sandbox test data: a Direct pair, an Itemized pair with 2+ PF rows on the credit side, and a
      cross Fund/SAG pair.

### 4.5 Confirm these defaults

| # | Default in this plan |
|---|---|
| 1 | One debit PF and one credit PF per realignment |
| 2 | Cross Fund/SAG moves stay allowed and go to BE approval |
| 3 | Credit detail Validated is not changed; Requested is raised only if it would fall below Funded |
| 4 | Different LOAs with the same Fund/SAG need no BE approval |

---

## 5. Deployment and test order (after the code change)

1. Plugin DLL first. The old builder keeps working with it.
2. `RealignmentBuilder` next (manifest version above 0.3.7), through `ARNGCheckbookExtensions`.
3. Sandbox tests:

| Test | Expected |
|---|---|
| Direct to Direct | Both PF Funded change by the amount; Validated unchanged |
| Itemized to Itemized, credit with 2+ PF rows | Only the chosen PF rises; totals balance |
| Itemized credit with one PF row | Credited once, not twice |
| Same RF on both sides | No RF TDP change, no ledger |
| Cross Fund/SAG | BE approval required; distributions created |
| Old draft with no credit PF | Approves as before |
| OPR realignment | Unchanged |
| Level 1 revert with a PF to PF draft open | Draft still approves |

4. Update `Plugins/PLUGIN-REGISTRATION.md` and the gov cutover checklist.
5. Gov: column and registration edits (4.2, 4.3), then DLL, then builder.
