# Checkbook UI/UX Upgrade

Tracks the rollout of the Checkbook design standard
([Design Documentation.md](Design%20Documentation.md)) across the PCF controls in
[`pcf/`](pcf/).

**Progress: 3 of 29 PCFs upgraded · 1 in progress · 25 not started**
*(last updated 2026-11-30)*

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

### In progress (1)

**🔄 RealignmentBuilder**

Done:
- [x] §8 "Waiting for data" grey panel: "Save the Realignment first to build its items."
- [x] §6 inputs: pickers (Combobox / Dropdown) and Requirement-name filters use the editable style; listbox capped at 200px with wrapping options.
- [x] §6.2 money boxes for Move amount, Reduce by, Increase by and OPR Amount (`AmountBox` over shared `MoneyInput`, 128px like the grids).
- [x] Shared `designSystem.tsx` copied in (identical to ItemizedDetailsGrid's).
- [x] §12 Feedback banners: every Fluent `MessageBar` (State + OPR builders) replaced by a local `Banner` (`Banner.tsx`) matching `cb-banner cb-banner-error|warn|success`. Adds an `info` variant (brand tag tint) not yet in the spec — fold into the design system if kept.
- [x] Realignment type radios hidden once an entry mode is saved (locked to the saved mode).

Still to do against §12:
- [ ] Wrap in `checkbookTheme` (currently `webLightTheme`).
- [ ] Checkbox / radio per §6.1 (row checkboxes, Realignment type radios).
- [ ] Buttons per §5 (Edit items, Save, Cancel).
- [ ] Debit / credit tables per §7 (header band, row height, numeric alignment).
- [ ] "Balanced" / "left to reduce" indicators per §8 tag tiers.
- [ ] Final §12 pass, ship, UX test.

### Not started (25)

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
| ⬜ RealignmentApprovalProcess | Waiting panel already matches §8. Deny-reason box got the §6 editable style alongside RealignmentBuilder work (related control on the same form, under the exception). |
| ⬜ RealignmentsFlow | |
| ⬜ RequirementDetailFundingGrid | One input already has the editable fill; nothing else. |
| ⬜ RequirementDetailsRank | |
| ⬜ RequirementFundingTab | |
| ⬜ RequirementSpendPlanGrid | One input already has the editable fill; nothing else. |
| ⬜ SpendPlanCalendar | |
| ⬜ SpendPlanGrid | |
| ⬜ StateSpendPlanGrid | One input already has the editable fill; nothing else. |
| ⬜ StateSwapApprovalProcess | |
| ⬜ SwapBuilder | |
| ⬜ TicketVotingGrid | |
| ⬜ TurnInApprovalProcess | |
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
