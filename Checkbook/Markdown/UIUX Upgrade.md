# Checkbook UI/UX Upgrade

Tracks the rollout of the Checkbook design standard
([Design Documentation.md](Design%20Documentation.md)) across the PCF controls in
[`pcf/`](pcf/).

**Progress: 7 of 29 PCFs upgraded · 0 in progress · 22 not started**
*(last updated 2026-12-07)*

---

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

### In progress (1)

| PCF | Notes |
|---|---|
| 🔄 RequirementFundingTab | 2026-12-16. Own `designSystem.tsx` (PrioritizationFundingGrid copy + `CollapsiblePanel` from SwapBuilder) + `checkbookTheme`. Requirement Details, Requirement Fundings, Funding by Prioritizations and Funding by Requirement Details are §8 collapsible panels, **all open by default**; open / closed is kept in the tab so it survives the reload after every save. Only the first load of a Requirement shows the spinner and hides the panels; later reloads update in place, so the Prioritization grid's Allocate dialog stays open through Save / Add / Delete (Requirement Details and Requirement Detail Funding are keyed on a data version so they still rebuild with fresh rows). Requirement Fundings is a §7 table, compact on request (40px header band, **24px** minimum cell height with `6px 16px` padding (rows come to about 32px) instead of the spacious 56px / `12px 16px`, hairlines, numbers right-aligned, `Link as="button"` record links). Toolbar: §6 Fiscal Year picker, summary chips. §8 waiting panel. Not upgraded: the grids inside the panels (Requirement Details rank list, Requirement Detail Funding grid) keep their own styling; PrioritizationFundingGrid is already upgraded. |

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

**Selected record names** (2026-12-16, requested for TurnInBuilder, RealignmentBuilder and SwapBuilder together, outside the one-at-a-time rule; not yet UX-tested): the selected Prioritization / Requirement Funding name is **16px brand blue** (`CB.brand`) in all three. `RecordLink` (TurnIn and Realignment copies) now uses brand blue 16px instead of dark blue `#1e3a8a` (token `CB.recordLink` removed); Realignment's selected Prioritization Funding name (`selectedName`) and SwapBuilder's picked Receiving line (`pickedLineName`, was 14px black) match. RealignmentBuilder only: `padding: 8px 4px` on `RecordLink` and `selectedName`. The Receiving aquamarine titles in SwapBuilder are unchanged.

**Brand blue is now `#046ce4`** (was `#2086ff`; 2026-12-16, requested for every upgraded control). Hover `#035fc9` and pressed `#0350a9` are darkened to match (were `#1a74e0` / `#1560bd`), and the focus halo is `rgba(4, 108, 228, .18)`. Applied to the `designSystem.tsx` copies in ItemizedDetailsGrid, PrioritizationFundingGrid, RealignmentBuilder, SwapBuilder and TurnInBuilder, to `ui.tsx` in the three ApprovalProcess controls, and to `Design Documentation.md` and `Design/checkbook-design-system.html`. White on the new brand is 4.9:1 (AA). Older version-log entries above still quote `#2086ff`.

### Not started (21)

| PCF | Notes |
|---|---|
| ⬜ DecisionLedgerBalance | |
| ⬜ DistributionsDonut | |
| ⬜ FundingTrackTimeline | |
| ⬜ LedgerBalance | |
| ⬜ LedgersDonut | |
| ⬜ LINRequestsGrid | |
| ⬜ PendingRealignmentsQueue | |
| ⬜ PrioritizationSpendPlanGrid | One input already has the editable fill; nothing else. |
| ⬜ PrioritizationsForRequirement | |
| ⬜ RealignmentsFlow | |
| ⬜ RequirementDetailFundingGrid | One input already has the editable fill; nothing else. |
| ⬜ RequirementDetailsRank | |
| ⬜ RequirementSpendPlanGrid | One input already has the editable fill; nothing else. |
| ⬜ SpendPlanCalendar | |
| ⬜ SpendPlanGrid | |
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
