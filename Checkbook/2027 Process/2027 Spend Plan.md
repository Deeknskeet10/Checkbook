# FY2027 Spend Plan: Planned / Planned Adjustments / Actual

Status: **coded; import and registration not confirmed.** Last updated 2026-12-29.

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

State UFRs have their own plan, one row with `book_rowtype` = 3. None of the rules or locks below apply to it: see
[2027 UFR.md → State UFR Spend Plan](2027%20UFR.md#state-ufr-spend-plan).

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

- No negative amounts. A month locks in either of two ways:
  1. **Month ended** (Eastern time): past months are locked for every user, System Administrators
     included, and shown with a grey lock. The current month stays open until the 1st of the next month.
     All plan types.
  2. **Actual entered** (Prioritization plans, next bullet), even before the month ends.
- **Prioritization plans: Actual overrides the adjustment.** A month with an Actual (0 included) has its
  adjustment locked and shown grey with a blue **O**, and the total below counts the Actual instead. Clearing the Actual unlocks
  the month only if it has not ended.
- The 12 months should total the **Funded** amount (not Planned). **Prioritization plans** can be saved with a
  deficit or surplus; the grid warns in orange until the state rebalances (in months still open). Requirement and State plans must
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

- **Spend Plan Actual** (`book_spendplanactual`) on the Prioritization is the total of all Actual months across its
  funding lines, written by `SpendPlanActualRollup`. Blank when nothing is entered, and always blank for
  Requirement and State plans, which do not record Actual per Prioritization. The State UFR shows the same amount.

### Variance (Prioritization grid)

Green when under-executed (positive), red when over-executed (negative). Shown only for months with an
Actual (0 included); a blank Actual has no variance, past months too. Month cutoffs use Eastern time, except the
Actual rules, which use UTC.

### History (Prioritization grid)

An adjustment can still be changed just before its Actual is entered, which makes the variance look better.
That is allowed, but it is visible: the **History** button on each funding line opens a read-only list of
every saved change to Planned Adjustments and Actual (date, user, month, from, to, difference), newest
first, with Month and Line filters. Only Checkbook Administrators and System Administrators see the button
(assigned directly or through a team).

- Source: the Dataverse audit log, through the `audits` table and `RetrieveAuditDetails`. It needs auditing on
  for the environment, the Spend Plan table and its 12 month columns, plus the `prvReadAuditSummary` and
  `prvReadRecordAuditHistory` privileges (all Book roles have both in the repo export).
  Hiding the button does not remove those privileges, so other roles can still read the audit log elsewhere.
- It goes back only as far as auditing has been on and the environment's audit retention allows. The latest
  200 saves per funding line are shown.
- "Starting amount" is the copy of Planned the server made; its user can be a system account.
- Deactivated rows are included. **Deleted rows are not:** see Note 4.

## Lock switches (environment variables, default No)

| Variable | Effect when Yes |
|---|---|
| `book_ARNGCheckbookLockSpendPlan` (Lock Spend Plan) | Users cannot create, edit or delete Planned. New plans cannot be started and unfinished ones cannot be completed. System Administrators exempt |
| `book_LockSpendPlanEdits` (Spend Plan Lock) | Locks every line, except State UFR plans |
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

**Note 2. Plan drift.** Planned Adjustments − Planned is not reported anywhere. Auditing is on for
`book_spendplan`, so the changes themselves are kept (see History).

**Note 3. *Prioritization - Deactivation* flow.** It deactivates only the first spend plan it finds for a
Prioritization, so FY27 rows can be left active. It needs to deactivate all of them.

**Note 4. Deleting an Actual row removes it from History (decided 2026-12-28: no block for now).** Users do not
currently have delete access to Spend Plan, so no plugin block was added. The exported State Administrator and
Checkbook Administrator roles still include Delete on `book_spendplan`; confirm this against the live roles. If
an Actual row is deleted, the audit log keeps the deletion, but the History window cannot find the row. If
delete access is ever needed, block it for Actual rows in `SpendPlanPlannedLockGuard`.

## Rollout

1. Columns: `book_rowtype` value Adjusted = 2, and `book_plannedcompleted` (Yes/No, default No, not on forms).
2. Plugins: `SpendPlanValidator`, `SpendPlanPlannedLockGuard`, `SpendPlanAdjustedSync` (Create and Update),
   `SpendPlanCalendar`. Steps: [PLUGIN-REGISTRATION.md](../Markdown/Plugins/PLUGIN-REGISTRATION.md).
3. Import `solutions/ARNGCheckbookExtensions.zip` (`PrioritizationSpendPlanGrid`, `RequirementSpendPlanGrid`)
   and update the `book_stateSpendPlan.html` web resource. Zip rebuilt 2026-12-23
   (version 1.9.0.126).
4. Run the one-time [cutover flow](../Markdown/docs/SpendPlan-FY27-Cutover-Flow.md), with zero-fill off, so
   existing plans get their Planned Adjustments row.
