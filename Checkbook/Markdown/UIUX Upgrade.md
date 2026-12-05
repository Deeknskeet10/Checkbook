# Checkbook UI/UX Upgrade

Tracks the rollout of the Checkbook design standard
([Design Documentation.md](Design%20Documentation.md)) across the PCF controls in
[`pcf/`](pcf/).

**Progress: 3 of 29 PCFs upgraded · 2 in progress · 24 not started**
*(last updated 2026-12-05)*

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

### Upgraded (3)

| PCF | Notes |
|---|---|
| ✅ ItemizedDetailsGrid | Baseline for the standard (§13). Shared `designSystem.tsx` + `checkbookTheme`. |
| ✅ PrioritizationFundingGrid | Shared `designSystem.tsx` + `checkbookTheme`, §6.2 money boxes. |
| ✅ TurnInBuilder | Shared `designSystem.tsx` (TurnIn copy adds `SaveIcon` color + TDC/MDEP chip hues) + `checkbookTheme`. |

### In progress (2)

> SwapBuilder was started on request while RealignmentBuilder is still 🔄, an exception to
> the one-at-a-time rule. Ship and UX-test them as separate rounds.

**🔄 RealignmentBuilder**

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

**🔄 SwapBuilder** (0.2.0)

Done:
- [x] Shared `designSystem.tsx` copied in (TurnInBuilder copy + Fund / SAG / PG chip hues from the approved list) and `checkbookTheme`.
- [x] §8 "Waiting for data" grey panel for unsaved swap / no Fiscal Year / FY26 / States not set.
- [x] State panels: a user sees only their own state's panel (business unit match); System Administrator and Checkbook Administrator see State A and State B side by side, 50 / 50. Users outside both states see both read-only. The "Act for" radio is gone.
- [x] Table 1 (Selected Prioritization): Requirement Fundings (name + FUND / SAG chips) · Funded · Sending (§6.2 money boxes, Split / remove-leg buttons).
- [x] Table 2 (Itemized): Item (name + TDC / MDEP chips) · Funded · Requested · Reduced By (Increased By on the receive side), total row with Balanced / left status label.
- [x] §7 tables (header band, hairlines, numeric alignment), §5 subtle buttons (Remove, Split, Save), §6 editable Combobox / Dropdown.

Still to do against §12:
- [ ] Final §12 pass, ship, UX test (both panels editable at once for admins: check a save in one panel doesn't surprise them by reloading the other).

### Not started (24)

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
| ⬜ RealignmentApprovalProcess | New §8 Approval process stepper (v0.1.8), then Approve / Deny buttons, banners and `checkbookTheme` (v0.1.9), red Confirm denial (v0.1.10), Deny dialog behaviour per §9 "Dialog styling" (v0.1.11), alongside RealignmentBuilder under the related-control exception; the rest of the control is not upgraded. Waiting panel already matches §8. Deny-reason box got the §6 editable style alongside RealignmentBuilder work (related control on the same form, under the exception). Approved / Denied outcome overlay and red denial banner (v0.1.12), requested 2026-12-04. Tinted outcome overlay (green approved), Denial Reason dialog, nothing below the bar (v0.1.14). Outcome overlay covers the panel padding (v0.1.16). |
| ⬜ RealignmentsFlow | |
| ⬜ RequirementDetailFundingGrid | One input already has the editable fill; nothing else. |
| ⬜ RequirementDetailsRank | |
| ⬜ RequirementFundingTab | |
| ⬜ RequirementSpendPlanGrid | One input already has the editable fill; nothing else. |
| ⬜ SpendPlanCalendar | |
| ⬜ SpendPlanGrid | |
| ⬜ StateSpendPlanGrid | One input already has the editable fill; nothing else. |
| ⬜ StateSwapApprovalProcess | §8 Approval process stepper, Approved / Denied outcome overlay, Approve / Deny buttons, Deny dialog, banners and `checkbookTheme` (v0.2.4), requested 2026-12-04 outside the one-at-a-time rollout. Not yet through the §12 pass. Tinted outcome overlay (green approved), Denial Reason dialog, nothing below the bar (v0.2.6). Outcome overlay covers the panel padding (v0.2.8). |
| ⬜ SwapBuilder | |
| ⬜ TicketVotingGrid | |
| ⬜ TurnInApprovalProcess | New §8 Approval process stepper (v0.1.7), then Approve / Deny buttons, banners and `checkbookTheme` (v0.1.8), then a Deny confirm dialog that saves `book_denialreason` (v0.1.9), red Confirm denial (v0.1.10), requested with RealignmentApprovalProcess; related to TurnInBuilder (same form). The rest of the control is not upgraded. Approved / Denied outcome overlay (v0.1.11), requested 2026-12-04. Tinted outcome overlay (green approved), Denial Reason dialog, nothing below the bar (v0.1.13). Outcome overlay covers the panel padding (v0.1.15). |
| ⬜ UnfundedRequestsRank | |
| ⬜ ValidateAndFundGrid | Has its own older local `MoneyInput`; replace with the shared §6.2 one. |
| ⬜ ValidateAndFundRequirementDetailsGrid | Has its own older local `MoneyInput`; replace with the shared §6.2 one. |

---

## Upgrading a control

1. Mark it 🔄 here, and make sure nothing else is 🔄.
2. Copy `designSystem.tsx` from ItemizedDetailsGrid into the control (don't
   import across controls; each PCF bundles its own copy).
3. Work through the [§12 Review checklist](Design%20Documentation.md#12-review-checklist).
4. `npm run build`, rebuild `solution/ARNGCheckbookExtensions`, import.
5. UX-test with the limited user group; fix feedback.
6. Mark it ✅, update the progress count at the top, and pick the next one.
