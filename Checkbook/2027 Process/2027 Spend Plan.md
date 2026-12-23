# FY2027 Spend Plan: Planned / Planned Adjustments / Actual

Status: **coded; import and registration not confirmed.** Last updated 2026-12-23.

Scope: FY2027 and later spend plans (rows with `book_rowtype` set). FY26 plans stay on the legacy page. Plan
grain and modes (Breakout by Prioritization, Centrally Managed by Requirement, State-Rollup) are unchanged:
[DESIGN-SpendPlanModes.md](../Markdown/dist/DESIGN-SpendPlanModes.md).

---

## Lines

One value per month, October to September.

| Line | Meaning |
|---|---|
| **Planned** | The original plan |
| **Planned Adjustments** (`book_rowtype` = 2, "Adjusted") | The working plan. The server creates it equal to Planned |
| **Actual** | What the state spent |
| **Variance** | Planned Adjustments − Actual. Calculated, not stored |

## Rules

### Planned, Prioritization plans (per funding line)

- **New plan:** all 12 months are entered at once, including months already started (0 is valid, blank is
  not), totalling the Funded amount. The server then creates Planned Adjustments and Actual.
- **Complete plan** (12 months totalling Funded): Planned is locked and cannot be deleted or deactivated on
  its own. System Administrators are exempt. `book_plannedcompleted` records it, so a later funding change
  does not reopen the plan.
- **Unfinished older plan:** Planned stays editable in every month, up to Funded. Planned Adjustments and
  Actual stay locked until it is complete.

### Planned, Requirement and State plans

Entered month by month, blanks allowed, total no more than Funded. A month locks on its first day (Eastern
time). A change to a Planned month moves the same month of Planned Adjustments by the same amount.

### Planned Adjustments

- Any month can be edited, past months included. No negative amounts.
- **Prioritization plans: Actual overrides the adjustment.** A month with an Actual (0 included) has its
  adjustment locked and shown grey with a blue **O**, and the total below counts the Actual instead. Clearing the Actual unlocks
  the month.
- The 12 months should total the **Funded** amount (not Planned). **Prioritization plans** can be saved with a
  deficit or surplus; the grid warns in orange until the state rebalances. Requirement and State plans must
  match on every save. A yellow notice shows when only Planned is out of step with Funded.
- The row cannot be deleted, moved, or deactivated on its own.

### Actual

- Past months: anyone with write access. Future months: State PM, State Approver, State Administrator,
  Checkbook Administrator or System Administrator.
- Prioritization plans only: no single month may exceed Funded. The total is not limited.
- Prioritization grid: a typed Actual that differs from its adjustment turns both cells yellow, and a yellow
  banner lists the months and differences (Actual − adjustment) until it is saved.
- Prioritization grid: once the Actual total equals the Planned Adjustments total and both match Funded, Save puts 0 in the remaining blank
  Actual months.

### Variance (Prioritization grid)

Green when under-executed (positive), red when over-executed (negative). Shown only for months with an
Actual (0 included); a blank Actual has no variance, past months too. Month cutoffs use Eastern time, except the
Actual rules, which use UTC.

## Lock switches (environment variables, default No)

| Variable | Effect when Yes |
|---|---|
| `book_ARNGCheckbookLockSpendPlan` (Lock Spend Plan) | Users cannot create, edit or delete Planned. New plans cannot be started and unfinished ones cannot be completed. System Administrators exempt |
| `book_LockSpendPlanEdits` (Spend Plan Lock) | Locks every line |
| `book_FreezePlannedSpendPlan` | Future release, below. Leave at No |

## Future release

`book_FreezePlannedSpendPlan` gives Requirement and State plans the enter-once behaviour: all 12 months at
creation, no negatives, no month lock at creation, then no edits for anyone. It is built in the plugins but
their grids do not support it yet.

Also not built:
- Planned Adjustments on the Requirement grid and State Spend Plan page. The Requirement grid's Variance is
  still Actual − Planned.
- Eastern-time cutoff for Actual.

## Open notes

**Note 1. Funding changes after a plan is frozen (no decision).** Planned stays at the old amount. Planned
Adjustments can be rebalanced, but Requirement and State pages do not show it yet. Decide before turning on
`book_FreezePlannedSpendPlan`. Preferred option: a Checkbook Administrator unlocks one row once, with a logged
reason. Funding Lock (`book_fundinglock`) on the Prioritization or Requirement prevents the change.

**Note 2. Plan drift.** Planned Adjustments − Planned is not reported anywhere. Turning on auditing for
`book_spendplan` now would keep the history for later analysis.

**Note 3. *Prioritization - Deactivation* flow.** It deactivates only the first spend plan it finds for a
Prioritization, so FY27 rows can be left active. It needs to deactivate all of them.

## Rollout

1. Columns: `book_rowtype` value Adjusted = 2, and `book_plannedcompleted` (Yes/No, default No, not on forms).
2. Plugins: `SpendPlanValidator`, `SpendPlanPlannedLockGuard`, `SpendPlanAdjustedSync` (Create and Update),
   `SpendPlanCalendar`. Steps: [PLUGIN-REGISTRATION.md](../Markdown/Plugins/PLUGIN-REGISTRATION.md).
3. Import `solutions/ARNGCheckbookExtensions.zip` (`PrioritizationSpendPlanGrid`, `RequirementSpendPlanGrid`)
   and update the `book_stateSpendPlan.html` web resource. Zip rebuilt 2026-12-23
   (version 1.9.0.126).
4. Run the one-time [cutover flow](../Markdown/docs/SpendPlan-FY27-Cutover-Flow.md), with zero-fill off, so
   existing plans get their Planned Adjustments row.
