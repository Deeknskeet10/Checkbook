# Checkbook UI/UX Upgrade

Tracks the rollout of the Checkbook design standard
([Design Documentation.md](Design%20Documentation.md)) across the PCF controls in
[`pcf/`](pcf/).

**Progress: 7 of 29 PCFs upgraded · 4 in progress · 18 not started**
*(last updated 2026-12-17)*

---

> **2026-12-17, shared icon swap (requested, outside the one-PCF rule):** the old `save-floppy` Save icon (license unknown) was replaced by Phosphor `Floppy Disk Bold` (MIT) in every `designSystem.tsx` copy. Icon only, no other styling. Bumped the controls that show it: PrioritizationFundingGrid 0.2.29, RealignmentBuilder 0.3.27, SwapBuilder 0.2.37, TurnInBuilder 0.2.23. ItemizedDetailsGrid, RequirementFundingTab and SpendPlanGrid carry the icon but don't use it, so no bump.
> **2026-12-18, Funding Lock (functional, requested, outside the one-PCF rule):** PrioritizationFundingGrid 0.2.30, ValidateAndFundGrid 0.1.9, ValidateAndFundRequirementDetailsGrid 0.1.2 and RequirementDetailFundingGrid 0.1.5 show a banner and make Funded read-only when `book_fundinglock` is on (copied `fundingLock.ts`, keep identical). No restyle.

> **2026-12-31, OPR UFR Send Forward / Reject (functional, requested):** UfrApprovalProcess 0.2.4 offers only Send
> Forward and Reject at NPM Input and RI Validation. The Fund Internal and Validated but Unfunded buttons are gone.
> 0.2.5: decisions open a dialog with their required fields, missing ones with a red label and border; text boxes 64px.
> 0.2.6: the dialog's Spend Plan is two compact six-month tables with abbreviated amounts.
> UnfundedRequestsGridOpr 0.4.4: the same in its Accept window, with Actual and "NPM accepts" columns.
> 0.4.5: short names in the Unresourced Actions chip.

> **2026-12-30, UFR life cycle proof of concept (functional, requested):** UfrApprovalProcess 0.2.3 renames the
> amount to NPM Unfunded Amount; UnfundedRequestsGridOpr 0.4.3 adds NPM / Final Unfunded columns; BE / RI
> type the final amount in the grid. Requested: unfunded amounts in orange (lighter once a later one differs), Risk
> and Unresourced Actions chips instead of Fund Center and Mode, no Outcome or Risk column, 100px see-through action panel
> with a 2px left border and white buttons.

> **2026-12-30, State UFR Accept / Reject (functional, requested):** UfrApprovalProcess 0.2.1 and UnfundedRequestsGridOpr 0.3.0 offer only Send Forward / Accept and Reject. Accept opens an amounts window (Requested, Validated, Funded, and an editable Unfunded, one row per UFR in the grid). Concur / Non-Conduct, the Remove actions and Return to State are gone; an inactive UFR that was not rejected no longer shows as Denied.

> **2026-12-29, State UFR Spend Plan (functional, requested, outside the one-PCF rule):** New control **UfrSpendPlanGrid** 0.1.0 shows a one-row plan against the Unfunded amount on the State UFR form, in PrioritizationSpendPlanGrid's styling. UnfundedRequestsGridOpr adds a **State Comment** column, a **With State** label, **View Spend Plan** (new in-house icon), the "Incomplete Spend Plan" mark and a gray **Return to State** button. UfrApprovalProcess adds **Return to State** for NPMs; its return buttons are now gray with the new Return icon. Both ask for a comment on Reject and Return to State, UfrApprovalProcess also on the State's Send Forward. 2026-12-30: UfrApprovalProcess 0.1.10 and UnfundedRequestsGridOpr 0.2.7: dialogs keep their styling in Dataverse without scrolling the form (Design Documentation §9, Mount), and look like the Risk Statement modal.

> **2026-12-17, link icon swap:** the unsourced "external link" icon (`LinkIcon`, used by `HyperlinkLabel`) was replaced by SVG Repo "External Link" (Mt Web Interface Icons, moneytree, Public Domain) in every `designSystem.tsx` copy. Only ItemizedDetailsGrid shows it: bumped to 0.4.18.

## Rollout rule: one component at a time

> **Upgrade one PCF at a time.** Finish, ship and UX-test a component with a
> limited set of users before starting the next one. Don't restyle other
> controls "while you're in there", even when the change is small or shared
> code makes it easy.

Why: each upgrade changes how people work in that part of the app. Shipping
controls one by one keeps each round of UX testing small and clear: feedback
maps to one control, and a problem can be rolled back without undoing others.

In practice:

- Exactly **one** PCF is *In progress* at a time.
- Changes stay inside that control's folder. A shared fix (for example to
  `designSystem.tsx`) is copied into other controls only when **their** turn comes.
- A control is **Upgraded** when it passes the
  [§12 Review checklist](Design%20Documentation.md#12-review-checklist), has
  shipped, and has been through a round of UX testing.
- Pick the next control only after testing feedback on the current one is
  handled.

**Exception: related controls.** When controls are related and a change to the
current one requires a change in another (for example, a builder and the
approval control on the same form that must show matching wording or styles),
both can be edited in the same session. Change only what that link needs in
the other control, note it against that control in the Status table, and ship
and UX-test them together.

---

## Status

| Status | Meaning |
|---|---|
| ✅ Upgraded | Passes §12, shipped, UX-tested |
| 🔄 In progress | The one control being upgraded now |
| ⬜ Not started | Pre-standard styling |

### Upgraded (7)

| PCF | Notes |
|---|---|
| ✅ ItemizedDetailsGrid | Baseline for the standard (§13). Shared `designSystem.tsx` + `checkbookTheme`. |
| ✅ PrioritizationFundingGrid | Shared `designSystem.tsx` + `checkbookTheme`, §6.2 money boxes. |
| ✅ TurnInBuilder | Shared `designSystem.tsx` (TurnIn copy adds `SaveIcon` color + TDC/MDEP chip hues) + `checkbookTheme`. |
| ✅ RealignmentBuilder | Marked upgraded on request 2026-12-07. Work log below. |
| ✅ RealignmentApprovalProcess | Marked upgraded on request 2026-12-07, with RealignmentBuilder. New §8 Approval process stepper (v0.1.8), then Approve / Deny buttons, banners and `checkbookTheme` (v0.1.9), red Confirm denial (v0.1.10), Deny dialog behaviour per §9 "Dialog styling" (v0.1.11). Waiting panel matches §8; Deny-reason box has the §6 editable style. Approved / Denied outcome overlay and red denial banner (v0.1.12). Tinted outcome overlay (green approved), Denial Reason dialog, nothing below the bar (v0.1.14). Outcome overlay covers the panel padding (v0.1.16). |
| ✅ SwapBuilder | Marked upgraded on request 2026-12-07. Work log below. |
| ✅ StateSwapApprovalProcess | Marked upgraded on request 2026-12-07, with SwapBuilder (same form). §8 Approval process stepper, Approved / Denied outcome overlay, Approve / Deny buttons, Deny dialog, banners and `checkbookTheme` (v0.2.4). Tinted outcome overlay (green approved), Denial Reason dialog, nothing below the bar (v0.2.6). Outcome overlay covers the panel padding (v0.2.8). §5 bordered + colored-hover on Approve, Deny, Cancel, Close, Denial Reason and Return to editing (v0.2.10). |

### In progress (4)

| PCF | Notes |
|---|---|
| 🔄 RequirementFundingTab | 2026-12-16. Own `designSystem.tsx` (PrioritizationFundingGrid copy + `CollapsiblePanel` from SwapBuilder) + `checkbookTheme`. Requirement Details, Requirement Fundings, Funding by Prioritizations and Funding by Requirement Details are §8 collapsible panels, **all open by default**; open / closed is kept in the tab so it survives the reload after every save. Only the first load of a Requirement shows the spinner and hides the panels; later reloads update in place, so the Prioritization grid's Allocate dialog stays open through Save / Add / Delete (Requirement Details and Requirement Detail Funding are keyed on a data version so they still rebuild with fresh rows). Requirement Fundings is a §7 table, compact on request (40px header band, **24px** minimum cell height with `6px 16px` padding (rows come to about 32px) instead of the spacious 56px / `12px 16px`, hairlines, numbers right-aligned, `Link as="button"` record links). Toolbar: §6 Fiscal Year picker, summary chips. §8 waiting panel. Not upgraded: the grids inside the panels (Requirement Details rank list, Requirement Detail Funding grid) keep their own styling; PrioritizationFundingGrid is already upgraded. |
| 🔄 SpendPlanGrid | 2026-12-17, requested out of rollout order (v0.2.0; not yet UX-tested). Own `designSystem.tsx` (identical to ItemizedDetailsGrid's) + `checkbookTheme`. §7 table: 40px `#f7f7f7` header band with 11px / 700 / uppercase labels and rounded ends, 56px rows, `#f0f0f0` hairlines, `#fbfbfb` row hover, numbers right-aligned (headers too), Plan column pinned left, 52px sticky Totals row. Plan names are `Link as="button"` (opens the form, then refreshes). Month heat cells and the profile sparkline use brand `#046ce4` (was `#4F6BED`); empty months and the requirement line are muted `#616161`; a total that doesn't match its months turns the §2 red text colour. Title is `Spend Plans (N)` with a §8 label for the grand total; loading shows `Loading Spend Plans…`. Behaviour is unchanged. ESLint fixes only (`??`-style name fallback, empty `catch` / `destroy`) so `npm run build` passes. |
| 🔄 UfrSpendPlanGrid | 2026-12-30, **v0.1.0**, new control (requested): the one-row State UFR plan. Own `designSystem.tsx` (identical to ItemizedDetailsGrid's); cells, chips, toolbar and table styles copied from PrioritizationSpendPlanGrid. |
| 🔄 PrioritizationSpendPlanGrid | 2026-12-30, **v0.10.2**: same code as v0.9.26. The State UFR plan added in v0.10.0-0.10.1 moved to UfrSpendPlanGrid; the higher version makes Dataverse replace those builds. 2026-12-28, **v0.9.26** (requested): only Checkbook Administrators and System Administrators see the **History** button. 2026-12-28, **v0.9.25**, new feature (requested): bordered **History** button on each funding line's header opens a read-only modal (§9 dialog, §6.3 filters, §7 table) of Planned Adjustments and Actual changes from the audit log. The History icon is a Checkbook line icon, local to `historyDialog.tsx`. 2026-12-28, **v0.9.24**, functional change (requested): a Planned Adjustments month locks when it **ends** (Eastern time, grey Lock icon; the current month stays open), as well as when it has an Actual (blue **O**). 2026-12-18, **v0.9.7** (requested): complete lines show an **Unallocated** chip (Planned − sum of Adjusted) in Unplanned's place; **Auto Distribute Adjusted** splits it across empty (cleared) open months only and is disabled when none is empty; a red **Status banner** on the same row asks to allocate a remaining amount; a failed load no longer spins forever. **v0.9.6** (requested): *Not created yet* chip is warning yellow; **Auto Distribute Planned** (unfinished plans; also fills empty months with 0 when nothing is Unplanned) and **Auto Distribute Adjusted** (complete plans; splits the difference to Planned across open months not typed into) stay visible and are disabled when there is nothing to do; banners wrap. **v0.9.5**, functional change (requested): funding lines with no spend plan are tagged *Not created yet* (unfinished ones *Planned not complete*) with a warning banner. Only Planned is editable until it is complete (all 12 months, totalling Funded); Save is disabled with the reason until then for a new plan. A complete Planned row shows locked, and only then do Adjusted and Actual open. The first-day-of-month lock on Planned no longer applies on this grid. Needs the column `book_plannedcompleted`. **v0.9.4** (2026-12-18): Planned cells show locked, and Auto Distribute hides, when `book_ARNGCheckbookLockSpendPlan` is Yes. **v0.9.2, functional change, not a restyle** (requested): new **Adjusted** row between Planned and Actual, and Variance is now **Adjusted − Actual** (green when Adjusted is above Actual = under-executed, red when below = over-executed, plain 0.00 when exact; shown for ended months and for any month with an Actual recorded, total adds those months; the scroll box is clamped to the host width (allocatedWidth) so a wide table scrolls sideways instead of overflowing the form; it was Actual − Planned). Adjusted cells are editable until their month ends (grey Lock icon after), read-only and mirroring Planned until the server has made the Adjusted row. Typed Adjusted amounts are checked live: when the Adjusted total differs from Planned the section shows an *Adjusted ≠ Planned* tag, a warning banner appears and Save is disabled (the server enforces the same rule). Unsaved Planned edits are shown carried into Adjusted, as the server will do. Save sends Planned first, then Adjusted, then Actual. Planned keeps its first-day-of-month lock. 2026-12-17, requested out of rollout order (v0.8.8: bolder Save icon (Phosphor Floppy Disk Bold, MIT). v0.8.7: Auto Distribute right-aligned; Save = blue outline, Discard Changes = red outline; clear message when the old one-row-per-Prioritization key blocks a save. v0.8.6: Auto Distribute button (Split Two icon) above each section's month header; splits Unplanned equally across empty editable Planned months. v0.8.5; not yet UX-tested). v0.8.5: Save uses the new Zest **Floppy Disk** icon (MIT). v0.8.4: new §10 icons: Discard uses the new **Undo** icon, Collapse all / Expand all use the **Collapse all** / **Expand all** icons (local to `dataGrid.tsx`; the FA rotate-left icon is now Reset, for refresh-data actions only). v0.8.3: Planned / Funded are standard §8 chips (dot + "Label: Value"): Planned green, Funded blue, plus an orange **Unplanned** chip (Funded − Planned) hidden when it is 0 (`FundingChips`; this replaces the solid-label chips). v0.8.2: the month names moved out of a table-wide header into each Funding section (first row under the section row, no background, empty first cell). v0.8.1: collapsible Funding headers are white with a 1px `#ddd` top border and `4px 8px 8px` padding, the whole row is the click target and tints light blue on hover, and the table is fixed-layout so its width no longer changes when every section is collapsed. **v0.7.0–v0.8.0: first use of the new §7 Datagrid table type**: `border-collapse: collapse`, 13px text, 32px rows, no row dividers; editable cells are the grey §6 input filling the whole cell with a 1px `#ddd` border (shared with neighbours), non-editable cells white with no border; every currency cell has the bold `$` on the left; empty cells are blank (no em dash); the label column is 72px (was 160px). The input and read-only currency are `GridMoneyInput` and `MoneyText` in the control's own `dataGrid.tsx` (`designSystem.tsx` stays identical to ItemizedDetailsGrid's). Planned / Funded is now two §8 Label | Value chips with a solid brand-blue label, white label text and a lighter-blue border and divider (`PairChip`), with abbreviated money (`moneyShort`: K / M / B / T) and the full amount in the tooltip; a Planned value above Funded turns red. Own `designSystem.tsx` (identical to ItemizedDetailsGrid's) + `checkbookTheme`. §6.2 `MoneyInput` boxes for Planned / Actual (`live`, so totals, the Planned/Funded label and Save track every keystroke), §7 table (40px `#f7f7f7` header band, 56px rows, `#f0f0f0` hairlines, label column pinned left, header pinned top), §5 toolbar buttons (solid Save, bordered Discard / Refresh with icons). **Each Prioritization Funding is a collapsible section**: a chevron toggle on its header row (`aria-expanded`), plus a **Collapse all / Expand all** button when there are 2+ funding lines. All start expanded; a collapsed header still shows its Planned / Funded status (§8 `StatusLabel`: green when they match, amber otherwise) and an *Unsaved changes* label if it holds edits. The title stays visible while the months scroll sideways. Earlier the same day (v0.5.0): Planned locks on the **first day** of its month (current month included) with a grey 16px Lock icon (`#727272`) to the right of the value; Actual is editable at any time for State PM / State Approver / State Administrator / Checkbook Administrator / System Administrator (role lookup via `webAPI`); Variance stays read-only. The Lock icon is local to the control and is in the §10 icon table. StateSpendPlanGrid (v0.1.1) got only the Planned-lock timing so it matches the server. |
| 🔄 RequirementSpendPlanGrid | 2026-12-18, v0.4.8: Planned cells show locked when `book_ARNGCheckbookLockSpendPlan` is Yes (same link, outside the one-PCF rule; `book_stateSpendPlan.html` got the same). v0.4.7, **one-line query fix, no visual change** (outside the one-PCF rule, because the new Adjusted row type would otherwise be read as the Planned row): rows with `book_rowtype = 2` are left out of the spend plan query. 2026-12-17, requested with PrioritizationSpendPlanGrid (v0.4.6: bolder Save icon (Phosphor Floppy Disk Bold, MIT). v0.4.5: Save = blue outline, Discard Changes = red outline. v0.4.4; not yet UX-tested). v0.4.4: Save uses the new Zest **Floppy Disk** icon (MIT). v0.4.3: Discard uses the new **Undo** icon. v0.4.2: same Planned / Funded / Unplanned standard chips as PrioritizationSpendPlanGrid. v0.3.0–v0.4.1 use the §7 Datagrid table type, same as PrioritizationSpendPlanGrid. Own `designSystem.tsx` (identical to ItemizedDetailsGrid's) + `checkbookTheme`. Same §6.2 money boxes (`live`), §7 table, §5 toolbar and §8 `StatusLabel` as PrioritizationSpendPlanGrid; one section per fiscal year's Requirement Funding (not collapsible; collapse was asked for the Prioritization grid only). Planned cells that have locked show the grey Lock icon, as on the Prioritization grid. Actual rules are unchanged: editable once the month has passed. |

### Work log: RealignmentBuilder and SwapBuilder

> Both were marked ✅ on request on 2026-12-07. The unchecked §12 items below
> were open at that point and are kept for reference.

**RealignmentBuilder**

Done:
- [x] §8 "Waiting for data" grey panel: "Save the Realignment first to build its items."
- [x] §6 inputs: pickers (Combobox / Dropdown) and Requirement-name filters use the editable style; listbox capped at 200px with wrapping options.
- [x] §6.2 money boxes for Move amount, Reduce by, Increase by and OPR Amount (`AmountBox` over shared `MoneyInput`, 128px like the grids).
- [x] Shared `designSystem.tsx` copied in (identical to ItemizedDetailsGrid's; this copy adds the TDC / MDEP / Fund / PG / SAG chip hues and a `color` prop on `SaveIcon`).
- [x] State builder re-laid out as Debit | Credit: pickers row, centred "Amount to move" card, then figure cards + Itemized Detail table per side. Chips use `<Label: value>`; the detail tables dropped the checkbox column (every row editable), are capped at 500px with a sticky header, and use §7 header/row styling. Save button is the TurnInBuilder subtle style plus the new global `.larger-10` class (+10% text and icon) in `css/RealignmentBuilder.css`.

Still to do against §12:
- [ ] Wrap in `checkbookTheme` (currently `webLightTheme`).
- [ ] Checkbox / radio per §6.1 (row checkboxes, Realignment type radios).
- [ ] Buttons per §5 (Edit items, Save, Cancel).
- [ ] Debit / credit tables per §7 (header band, row height, numeric alignment).
- [ ] "Balanced" / "left to reduce" indicators per §8 tag tiers.
- [ ] Final §12 pass, ship, UX test.

**SwapBuilder** (0.2.0)

Done:
- [x] Shared `designSystem.tsx` copied in (TurnInBuilder copy + Fund / SAG / PG chip hues from the approved list) and `checkbookTheme`.
- [x] §8 "Waiting for data" grey panel for unsaved swap / no Fiscal Year / FY26 / States not set.
- [x] State panels: a user sees only their own state's panel (business unit match); System Administrator and Checkbook Administrator see State A and State B side by side, 50 / 50. Users outside both states see both read-only. The "Act for" radio is gone.
- [x] Table 1 (Selected Prioritization): Requirement Fundings (name + FUND / SAG chips) · Funded · Sending (§6.2 money boxes, Split / remove-leg buttons).
- [x] Table 2 (Itemized): Item (name + TDC / MDEP chips) · Funded · Requested · Reduced By (Increased By on the receive side), total row with Balanced / left status label.
- [x] §7 tables (header band, hairlines, numeric alignment), §5 subtle buttons (Remove, Split, Save), §6 editable Combobox / Dropdown.
- [x] §5 button classes: every button is bordered + colored-hover so it reads as clickable; Split is add-green throughout (v0.2.4).

Still to do against §12:
- [ ] Final §12 pass, ship, UX test (both panels editable at once for admins: check a save in one panel doesn't surprise them by reloading the other).

**`Book - CSOR` role renamed `Book - HQ`** (2026-12-17, solution 1.11.0.168; role-name strings only, no styling): the role checks in RealignmentApprovalProcess (0.1.27, CSOR Approve button), TurnInBuilder (0.2.21, RF submit roles) and TurnInApprovalProcess (0.1.23, CSOR Approve button) now look for `Book - HQ`. TurnInApprovalProcess is not upgraded; it was touched only for the role name. Plugins: `RoleNames.CSOR` became `RoleNames.HQ` (`Book - HQ`), used by `RealignmentValidator` and `TurnInValidator`; the DLL needs re-registering in PRT. The CSOR approval stage and `book_csordecision` keep their names.

**Amount to move input on grey** (2026-12-17, RealignmentBuilder only; not yet UX-tested): the large money box in the grey Amount to move card (State and OPR) is now white with a `#ddd` border at rest, via `amtInputLarge` in `shared.ts`. Hover / focus / invalid are unchanged. New standard exception in `Design Documentation.md` §6 ("input on a grey surface") with a zebra-table warning. The shared `designSystem.tsx` was not touched, so other controls are unaffected.

**Selected record names** (2026-12-16, requested for TurnInBuilder, RealignmentBuilder and SwapBuilder together, outside the one-at-a-time rule; not yet UX-tested): the selected Prioritization / Requirement Funding name is **16px brand blue** (`CB.brand`) in all three. `RecordLink` (TurnIn and Realignment copies) now uses brand blue 16px instead of dark blue `#1e3a8a` (token `CB.recordLink` removed); Realignment's selected Prioritization Funding name (`selectedName`) and SwapBuilder's picked Receiving line (`pickedLineName`, was 14px black) match. RealignmentBuilder only: `padding: 8px 4px` on `RecordLink` and `selectedName`. The Receiving aquamarine titles in SwapBuilder are unchanged.

**Brand blue is now `#046ce4`** (was `#2086ff`; 2026-12-16, requested for every upgraded control). Hover `#035fc9` and pressed `#0350a9` are darkened to match (were `#1a74e0` / `#1560bd`), and the focus halo is `rgba(4, 108, 228, .18)`. Applied to the `designSystem.tsx` copies in ItemizedDetailsGrid, PrioritizationFundingGrid, RealignmentBuilder, SwapBuilder and TurnInBuilder, to `ui.tsx` in the three ApprovalProcess controls, and to `Design Documentation.md` and `Design/checkbook-design-system.html`. White on the new brand is 4.9:1 (AA). Older version-log entries above still quote `#2086ff`.

### Not started (18)

| PCF | Notes |
|---|---|
| ⬜ DecisionLedgerBalance | |
| ⬜ DistributionsDonut | |
| ⬜ FundingTrackTimeline | |
| ⬜ LedgerBalance | |
| ⬜ LedgersDonut | |
| ⬜ LINRequestsGrid | |
| ⬜ PendingRealignmentsQueue | |
| ⬜ PrioritizationsForRequirement | |
| ⬜ RealignmentsFlow | |
| ⬜ RequirementDetailFundingGrid | One input already has the editable fill; nothing else. |
| ⬜ RequirementDetailsRank | |
| ⬜ SpendPlanCalendar | |
| ⬜ StateSpendPlanGrid | One input already has the editable fill; nothing else. |
| ⬜ TicketVotingGrid | |
| ⬜ TurnInApprovalProcess | New §8 Approval process stepper (v0.1.7), then Approve / Deny buttons, banners and `checkbookTheme` (v0.1.8), then a Deny confirm dialog that saves `book_denialreason` (v0.1.9), red Confirm denial (v0.1.10), requested with RealignmentApprovalProcess; related to TurnInBuilder (same form). The rest of the control is not upgraded. Approved / Denied outcome overlay (v0.1.11), requested 2026-12-04. Tinted outcome overlay (green approved), Denial Reason dialog, nothing below the bar (v0.1.13). Outcome overlay covers the panel padding (v0.1.15). |
| ⬜ UnfundedRequestsRank | |
| ⬜ ValidateAndFundGrid | Has its own older local `MoneyInput`; replace with the shared §6.2 one. |
| ⬜ ValidateAndFundRequirementDetailsGrid | Has its own older local `MoneyInput`; replace with the shared §6.2 one. |

---

## §5 button rules (rolled out 2026-12-05)

Requested for every control that had already received updates, outside the
one-at-a-time rule: bordered + colored-hover outside tables, colored-hover only on
buttons that are part of a table. Not yet UX-tested.

| PCF | Version |
|---|---|
| ItemizedDetailsGrid | 0.4.17 (smaller buttons: 14px, `8px 10px`, 16px icon, 8px gap; old size is `buttons.larger`) · 0.4.16 (header cells `vertical-align: middle; padding: 0 12px`, darker Status label border) |
| PrioritizationFundingGrid | 0.2.26 (smaller buttons: 14px, `8px 10px`, 16px icon, 8px gap; old size is `buttons.larger`; header cells `padding: 0 12px` on every cell (the 44px / 18px first / last insets removed) and `line-height: 16px`; Total TDP / Currently Funded / Withhold are §3 summary money cards; Allocate is bordered + colored hover at minor-action size, 16px icon) · 0.2.25 (same header and Status label change) |
| TurnInBuilder | 0.2.12 (smaller buttons: 14px, `8px 10px`, 16px icon, 8px gap; old size is `buttons.larger`) · 0.2.11 (same header and Status label change) |
| RealignmentBuilder | 0.3.14 (smaller buttons: 14px, `8px 10px`, 16px icon, 8px gap; old size is `buttons.larger`; `.larger-10` renamed `.larger-1`) · 0.3.13 (same header and Status label change) |
| SwapBuilder | 0.2.30 (each state panel shows its own flow first: State A Sending → Receiving, State B **Receiving → Sending**; the second panel (State A Receiving, State B Sending) starts **collapsed**, and stays open across the remount after a save once opened — `CollapsiblePanel` gained `onOpenChange`; same order and default in the read-only summary) · 0.2.27 (Prioritization / package titles 16px — Sending brand blue `#2086ff`, Receiving brand alternative aquamarine `#06ae66` (`CB.brandAlt`); a **strong Separator** (2px, `colorNeutralStroke1`) above every Sending Prioritization and every Receiving package (replaces the package hairline); Receiving: no rule after the last part — Split follows it; Sending header: Itemized tag on its own line under the title, balance label only in the Itemized panel title) · 0.2.26 (Receiving package head: Receiving and Allocated cards 40px apart; Allocated colored dark green `#15803d` when it equals Receiving, dark yellow `#a16207` otherwise (`MoneyCard` `tone`); Sending: a Separator between Prioritizations; Itemized Details always in their own collapsible **Itemized** panel after the lines, its balance label in the panel title and in the Prioritization header; balance label wording "$X left to reduce / increase" → "$X remaining") · 0.2.25 (Itemized Details balance label moved out of every Total row: Sending single-line Prioritization → the line panel's title; Sending multi-line Prioritization and Receiving shared grid (several parts on one Prioritization) → the Prioritization header next to the Itemized tag) · 0.2.24 (Receiving package head: an **Allocated** money card right of Receiving = Σ parts with a landing line picked; the package's "Balanced" label removed — only "left to allocate" / "over" / zero-amount problems still show; **Split** centred and bordered; an inline "Allocate to" panel shows the Itemized Details balance label in its title instead of the Total row, so it stays visible when folded) · 0.2.23 (Receiving split parts: a Separator after every part; "Part N" title 14px with a [🗑 Remove] button on the right, matching the Sending side's Remove; "Allocate: [$]" on its own line under it; a Prioritization another part of the same package lands on is no longer offered; Sending Prioritization picker shows Funded abbreviated, e.g. $1.80M) · 0.2.22 (Confirm Sent Amount → **Send**, Confirm Received Amount → **Allocate**; fixed a side redrawing with pre-save data after Send / Allocate) · 0.2.14 (admin two-panel view: either state panel collapses to a 120px rail showing its `book_abbreviation`, the other fills; never both — collapsing the open one swaps them; collapsed editors stay mounted so unsaved edits survive) · 0.2.13 (smaller buttons: 14px, `8px 10px`, 16px icon, 8px gap; old size is `buttons.larger`; Confirm Sent / Received Amount moved to the bottom of their module below a new Separator; leg sections use the 8px section gap) · 0.2.12 (users outside both states see neither panel; info / warning bars match the error bar) · 0.2.11 (red Total status when an amount is invalid or over; new error bar) · 0.2.10 (Funded is a FUNDED chip; compacted Sending / Receiving card on each line and leg) · 0.2.9 (Pending / Accepted in the Sending and Receiving headers; send lines and receive legs as sections with money cards, no table header; searchable Allocate to with abbreviated amounts; Funded before → after in Itemized Details; Increased By → Allocation) · 0.2.8 (header and Status label change; Sending and Receiving are collapsible panels) · 0.2.7 (red remove-leg ✕; Split and remove-leg lose their v0.2.4 border: they sit in table rows. Split and Remove are the smaller minor-action size) |
| RealignmentApprovalProcess | 0.1.25 (BE Approve green too) · 0.1.24 (Approve labels: State Approve / RI Approve / CSOR Approve / BE Approve; State, RI, CSOR Approve green text, transparent with green hover tint) · 0.1.23 (National chain: Approve buttons for RI / CSOR are green and read just "Approve"; Approved overlay shows the solid flag instead of the check; State cross-SAG chain is State Approval → BE Approval, NPM Concurrence step removed) · 0.1.22 (FY26-and-earlier RF-to-RF keeps NPM Concurrence → BE Approval → Approved) · 0.1.21 (National chain RI → CSOR → BE (only when Fund/SAG differs) → Completed, with RI / CSOR approve + deny; NPM Concurrence banner hidden; final step uses the solid flag icon, 15px, §8) · 0.1.20 (smaller buttons: 14px, `8px 10px`, 16px icon, 8px gap; old size is `buttons.larger`) · 0.1.19 (borderless, colored hover only) |
| TurnInApprovalProcess | 0.1.20 (Realignment styling + new chains: State = State Submission → BE Approval → Completed; National = NPM Submission → RI Approval → CSOR Approval → BE Approval → Completed; green State Submit / NPM Submit / RI Approve / CSOR Approve / BE Approve; final step solid flag; Approved overlay flag; deny on RI / CSOR / BE; with TurnInValidator) · 0.1.19 (smaller buttons: 14px, `8px 10px`, 16px icon, 8px gap; old size is `buttons.larger`) · 0.1.18 (borderless, colored hover only) |
| StateSwapApprovalProcess | 0.2.16 (Realignment styling, requested with TurnInApprovalProcess: green "{State} Approve" / "BE Approve" buttons, final step "Completed" with the solid flag, Approved overlay flag) · 0.2.14 (stepper, Approve buttons and helper text use the state names — "Maryland Approval" — instead of State A / State B; with SwapBuilder) · 0.2.13 (smaller buttons: 14px, `8px 10px`, 16px icon, 8px gap; old size is `buttons.larger`) · 0.2.12 (borderless, colored hover only) |

---

## Upgrading a control

1. Mark it 🔄 here, and make sure nothing else is 🔄.
2. Copy `designSystem.tsx` from ItemizedDetailsGrid into the control (don't
   import across controls; each PCF bundles its own copy).
3. Work through the [§12 Review checklist](Design%20Documentation.md#12-review-checklist).
4. `npm run build`, rebuild `solution/ARNGCheckbookExtensions`, import.
5. UX-test with the limited user group; fix feedback.
6. Mark it ✅, update the progress count at the top, and pick the next one.
