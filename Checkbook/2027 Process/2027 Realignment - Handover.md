# Handover: FY2027 State Realignment, PF to PF

For: the next agent, working on a different machine. Written 2026-12-03.

Read this first, then [2027 Realignment.md](2027%20Realignment.md) (original process, new process,
reversion plan, setup checklist, tests). Follow the repo rules in `Checkbook/CLAUDE.md` and
`Checkbook/Markdown/Development.md`. Paths below are relative to `Checkbook/`.

## 1. The task

FY2027 **State-path** realignments move money Prioritization Funding (PF) to Prioritization Funding
instead of landing on a Requirement Funding (RF). The user describes this as temporary, so it must
stay easy to revert.

## 2. Rules the user has set

| Rule | Source |
|---|---|
| **Only move Funded Amount: deduct Funded from the debit PF and add Funded to the credit PF. Do not update Validated** | User, confirmed twice |
| The credit target must be an existing PF row | User |
| State path is PF to PF; OPR stays RF to RF; no PF to RF | User |
| Funded greater than Validated is an accepted state (Validated: what the state thinks it needs. Funded: what central management allocates) | User |

"Only Funded" has been read as applying to the money on funding rows. RF TDP and RF Funded, LOA
ledger pairs and distributions still move so the books balance.

## 3. Defaults proposed but not explicitly confirmed

1. One debit PF and one credit PF per realignment (built into the control).
2. Cross Fund/SAG moves stay allowed and go to BE approval.
3. On credit Itemized Details, Validated is not changed, and Requested is raised only if it would
   otherwise fall below Funded.
4. Different LOAs with the same Fund/SAG need no BE approval.

## 4. Status

| Item | State |
|---|---|
| Plan, fallback and setup document | Done, committed (`a708fcc`) |
| Restore point: annotated tag `pre-pf-realignment` at `a708fcc` | Done, pushed |
| `RealignmentBuilder` PCF, version 0.3.9 | **Coded.** `npm run build` and ESLint passed on the code (as 0.3.8); the user then bumped the version and built `solutions/ARNGCheckbookExtensions.zip` (1.9.0.37). User confirmed 2026-12-03 it had not been imported yet and is moving it into the Test environment, ahead of the new plugins |
| `RealignmentBuilder` PCF, version 0.3.10: OPR credit always lands as Withholding (section 5) | **Coded.** `npm run build` and ESLint passed. Delivery zip not rebuilt, not imported, not tested. Not committed |
| Plugins | **Not started** (section 6) |
| Column and `RealignmentItemDerivedFields` Update step (plan 4.2, 4.3) | Done in the environment exported to `solutions/ARNGCheckbookPlugins_1_0_0_3.zip`: filter and `PreImage` include the new column, `PreImage` includes `book_realignment`. Gov not confirmed |
| Duplicate `PreImage` on `SwapItemDerivedFieldsPlugin` Update | Removed in that same export. Gov not confirmed |
| Environment checks (plan 4.4) | Not confirmed |

**Do not import builder 0.3.9 or later into a shared or gov environment until the new plugin DLL is
registered there.** With the old plugins, its drafts approve the old way (Validated gets written),
and a draft crediting an Itemized Prioritization with 2+ PF rows fails at approval, because the
builder no longer hides those. If the new column is missing, Save stops before changing anything.

## 5. What changed in the PCF

Folder `pcf/RealignmentBuilder/RealignmentBuilder/`:

| File | Change |
|---|---|
| `RealignmentBuilderApp.tsx` | Both sides pick a PF row. Debit lists rows with Funded above zero; credit lists every active row. One move amount. Same / cross Fund/SAG banner. Multi-RF Itemized filter and banner removed. Save writes one item with `book_DebitPrioritizationFunding`, `book_CreditPrioritizationFunding` and `book_CreditRequirementFunding`, and fills the parent RF lookups from the two PFs. Summary shows From / To, with a note on drafts that have no credit PF |
| `lookups.ts` | New `loadPrioFunding`: active PF rows with RF name, Funded and Fund / PG / SAG (PF's LOA, else the RF's) |
| `ControlManifest.Input.xml` | Version 0.3.9, description updated |

`OprBuilder.tsx` and `shared.ts` are unchanged in 0.3.9. The control is the one marked in progress in
`UIUX Upgrade.md`; no styling upgrade work was added here.

**0.3.10, OPR path (user request):** the whole move always lands on the credit RF as Withholding.
The credit Requirement Detail increase grid is removed and Save creates no
`book_realignmentrdfincrease` rows. The debit side is unchanged (Withholding first, then Funded;
Prioritization-funded RFs give up Withholding only). No plugin change is needed for this: the
executor raises only the credit RF TDP. The server still accepts increase rows, so a draft saved
earlier with them funds the credit side until it is edited and saved again (the summary warns).

## 6. Remaining work: plugins (`Plugins/`)

**Why only a credit column is new:** `book_debitprioritizationfunding` already exists on
`book_realignmentitem` and the State path already debits it. Only the credit side pointed at an RF.

1. `Constants/RealignmentItemAttributes.cs`: add
   `CreditPrioritizationFunding = "book_creditprioritizationfunding"`.
2. `Realignments/RealignmentItemDerivedFields.cs`: when a credit PF is set, check it is active, on
   the parent's credited Prioritization and not the debit PF; stamp `book_creditrequirementfunding`
   from it; derive `book_samefundandsag` from its LOA (PF's, else RF's, as the debit side does).
   Note that `RealignmentExecutor` takes both LOAs from the RF
   (`RequirementFundingHelper.GetLoa`). If a PF's own LOA can differ from its RF's, settle that
   before relying on sameness.
3. `Realignments/Helpers/RealignmentExecutor.cs`:
   - Add the new column to `GetActiveItems`.
   - **Items with a credit PF take a new path. Items without one run today's code unchanged.**
   - The multi-RF Itemized block in `ProcessItems` must not apply to the new path.
   - New path: `ReduceJunction` on the debit PF (already Funded only), `MoveRfTdp`, then raise the
     credit PF's **Funded only**. Direct credit Prio: immediately. Itemized credit Prio: after
     `ApplyDetailIncreases`, because the guard caps total PF at the Prio total. Then recalculate
     credit RF Funded and the Prio Funded.
   - Do not call `UpsertPrioritizationFunding` on the new path: it raises Validated and can create
     rows. Add a funded-only method.
   - Detail increases on the new path must not write Validated. `RaiseItemizedDetails` does today,
     and `StateSwaps` also uses it, so add a method or flag and leave the default behaviour alone.
   - Debit detail reductions already pass `lowerRequested: false` and write Funded only.
4. `Recalculations/PrioritizationSingleRfAutoAllocate.cs`: skip while a PF to PF realignment is
   executing (for example, find a `book_realignments` Update in the `ParentContext` chain whose
   realignment has an active item with a credit PF). Otherwise it overwrites PF **Validated and**
   Funded from the Prioritization, on single-RF Prios on either side, and can double the credit.
5. New end-of-execution check: for each Itemized Prioritization touched, the gap between total PF
   Funded and the Prioritization total must be the same after execution as before; otherwise throw.
   Compare the change, since some Prios are already out of step.
6. Docs: `Markdown/Plugins/PLUGIN-REGISTRATION.md` (section
   `RealignmentItemDerivedFields`: new filtering attribute and pre-image) and
   `Markdown/docs/Realignment-FY27-Gov-Cutover.md`. Update the status line in the plan document.

`Validation/RealignmentValidator.cs` needed no change for the plan; its balance gates are the same.
No plugin rule rejecting Funded above Validated was found by searching `Plugins/`. Business rules
in the environment have not been checked.

## 7. Known gotchas

- `src/ARNGCheckbook/SdkMessageProcessingSteps` predates the step fixes above; trust the
  `ARNGCheckbookPlugins_1_0_0_3.zip` export.
- An Itemized credit Prioritization with one PF row but 2+ RFs on its Requirement passes today's
  block yet is skipped by auto-allocate, so the credit PF is never raised. Found by reading code,
  not reproduced. The new path avoids relying on auto-allocate.
- Same-Fund/SAG compares Fund, PG and SAG; distributions use only Fund and PG. Existing behaviour.
- Never rename registered plugin classes. Keep assembly version 1.1.0.0.
- Never repack and re-import `src/ARNGCheckbook`. PCFs ship through
  `solution/ARNGCheckbookExtensions`; plugins through the Plugin Registration Tool.
- Raise the PCF manifest version on every import.

## 8. Set up the new machine

```bash
git clone https://github.com/Deeknskeet10/Checkbook.git
cd Checkbook/Checkbook

dotnet tool restore                       # pac CLI

cd pcf/RealignmentBuilder
npm install                               # node_modules is not in git
npm run build

cd ../../Plugins
dotnet build                              # -> bin/Debug/net462/Checkbook_Plugins.dll

cd ../solution/ARNGCheckbookExtensions    # only when ready to deliver the PCF
dotnet build -c Release                   # -> bin/Release/ARNGCheckbookExtensions.zip
```

The previous machine used Windows, Node 26.7.0 and .NET SDK 10.0.302. The delivery solution
references many controls, so each referenced PCF may need `npm install` first. Keep a copy of the
**currently deployed** `Checkbook_Plugins.dll` for rollback; a copy on the old machine does not
travel with git.

## 9. Working with this user

- They ask for analysis before changes ("Planning Mode: Do not make any change yet"). Honour that.
- Commit or push only when asked.
- Deploy order: column and step edit, then plugin DLL, then builder. Sandbox before gov.

## 10. First message to send the new agent

> Continue the FY2027 State Realignment PF to PF change. Read
> `Checkbook/2027 Process/2027 Realignment - Handover.md` and `2027 Realignment.md`. The PCF is
> coded; the plugins are not. Before changing code, confirm with me whether builder 0.3.9 has been
> imported anywhere and whether the defaults in handover section 3 stand. Rule: only move
> Funded Amount; never update Validated.
