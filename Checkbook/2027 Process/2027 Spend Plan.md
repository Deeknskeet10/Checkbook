# FY2027 Spend Plan: Planned / Adjusted / Actual

Status: **release 1 coded and building (2026-12-18); not yet imported or registered.** Release 1 adds the
Adjusted line and keeps Planned working the way states know it. The stricter Planned rules are held back
under [Future Release](#future-release-belayed-features) until you confirm states have had time to finish
their plans. · Last updated 2026-12-18

Scope: FY2027 and later spend plans (rows with `book_rowtype` set). FY26 spend plans stay on the legacy
page and are not touched. Today's grain and modes (Breakout, State-Rollup, Centrally Managed) are
described in [DESIGN-SpendPlanModes.md](../Markdown/dist/DESIGN-SpendPlanModes.md) and do not change.

---

## Future Release (belayed features)

Everything below is **built and compiled but switched off**, or **not built yet**. Nothing here is live in
release 1. The switch for the built part is the environment variable **`book_FreezePlannedSpendPlan`**
(Yes/No, default No; if the variable does not exist it counts as No). Flip it to Yes only after you confirm
State users have had ample time to complete their spend plans.

| # | Feature | Status | Why it was held back |
|---|---|---|---|
| F1 | **Planned is write-once.** After a plan is created, no Planned month, anchor or Fund Center can change, for anyone, System Administrators included. | Built (`SpendPlanPlannedLockGuard`), off | Most states build Planned month by month. Freezing it would break that process before they have finished. |
| F2 | **All 12 months at creation.** Every Planned month must be entered when the plan is created; 0 is valid, blank is not. Reason: some states changed Planned every month to make their estimates look better. | Built (`SpendPlanValidator`), off | Same: it ends month-by-month entry. |
| F3 | **No month lock at creation.** A plan created after the FY has started may fill every month, including months already started. This is what makes F2 workable for late plans. | Built, off (release 1 keeps the first-day-of-month lock) | Only matters once F2 is on. |
| F4 | **Planned amounts cannot be negative.** | Built, off | Part of the F1/F2 tightening. |
| F5 | **Planned rows cannot be deleted or deactivated on their own.** Stops delete-and-recreate or deactivate-and-recreate as a way to change a frozen plan. Deactivation stays allowed when the RF, PF or Prioritization it belongs to is already inactive. | Built, off | Only needed once Planned is frozen. (Adjusted rows are already protected in release 1.) |
| F6 | **Grids change for the freeze.** All three grids must send all 12 Planned months (0 for blank) when creating a plan. Auto Distribute becomes a "fill all 12" helper. Planned cells become read-only once a plan exists. | Not built | Needs F1/F2 confirmed first. |
| F7 | **Adjusted on the Requirement and State pages.** `RequirementSpendPlanGrid` (centrally managed) and the State Spend Plan page (State-Rollup) do not show Adjusted yet. Release 1 only keeps Adjusted rows from being mistaken for Planned there. | Not built | You asked for `PrioritizationSpendPlanGrid` first. |
| F8 | **Cutover flow zero-fill.** The flow can turn blank Planned months into 0. Release 1 should leave this off, because blank still means "not planned yet" (Auto Distribute depends on it). | Built into the flow guide as an option, default No | Belongs with F2. |
| F9 | **Eastern-time month lock for Actual.** The Actual rules still judge month end in UTC. Planned and Adjusted use Eastern time. | Not changed | Not requested. |

### Open notes

#### Note 1. Funded amount changes after Planned is frozen (NO DECISION YET)

Already applies to complete Prioritization plans, and to all plans once F1 is on. **Prevention (added
2026-12-18):** turn on **Funding Lock** (`book_fundinglock`) on the Prioritization or Requirement once its
spend plan is complete, so the funded amount cannot move. It is manual; see `FundingLockGuard` in
[PLUGIN-REGISTRATION.md](../Markdown/Plugins/PLUGIN-REGISTRATION.md). A change that must happen needs
the lock off and then the admin correction below. Planned becomes write-once, but the funded amount it is capped against is not.
Funded can still change after a plan exists:

- A Realignment, Turn-In or State Swap lowers a PF's funded amount below the frozen Planned total.
  Planned can never be lowered, and Adjusted must always total Planned, so the plan is stuck above
  funding.
- A new PF joins a State-Rollup (State, Fund, SAG) bucket and raises its funded amount. The bucket has
  one frozen Planned row, so the new money can never be planned.
- Planned total is only capped at funded (Planned <= Funded). Anything a state leaves unplanned at
  creation stays unplanned.

Options on the table:

1. **Admin re-baseline (leaning toward this).** A Checkbook Administrator can unlock Planned on one
   row, once, with a logged reason. Routine edits stay impossible.
2. Accept stuck plans and fix each case by hand (a data fix by a System Administrator).

Decide this before flipping `book_FreezePlannedSpendPlan` to Yes.

#### Note 2. Analytics on plan deviation (not in the pipeline)

The screen's Variance (Adjusted minus Actual) shows execution against the working plan, so it does not
show drift from the original plan. The drift is Adjusted minus Planned, per month, and it is not shown
anywhere in release 1. Central command could later score how well states stick to their plans from
that figure. No work is planned. One
cheap step for later: turn on Dataverse auditing for `book_spendplan`. The final Adjusted row only
shows the end state. The timing of each adjustment (for example repeated month-end tweaks) is only
recoverable from audit history, and auditing cannot be applied backwards.

#### Note 3. `Prioritization - Deactivation` flow deactivates the wrong spend plan row

That flow lists spend plans with `_book_prioritization_value eq <Prio>` and `$top 1`, then deactivates
that one row. It was written when a Prioritization had one (FY26) spend plan. FY27 Breakout rows now
also carry `book_prioritization` (the stamp), and there are several per Prio, so the flow can pick any
of them, including a Planned or Adjusted row, and leave the rest active. Not caused by this change, but
it is now visible. It needs to deactivate all FY27 rows for the Prio (or be limited to legacy rows).
The lock guard allows this flow's deactivation only while the Prio is already inactive, which it is
when the flow runs.

---

## 1. The model

Four lines per plan, one value per month (Oct through Sep):

| Line | Meaning | Who edits it |
|---|---|---|
| **Planned** | The original plan. | State. Release 1: month by month, until the month starts. Future Release: once, at creation. |
| **Adjusted** | The working plan. Starts equal to Planned. | State, month by month, until the month ends |
| **Actual** | What the state really spent. | State (existing rules, unchanged) |
| **Variance** | Adjusted minus Actual, per month. Computed, never stored. | nobody |

### Rules in release 1

1. **Planned works as before.** Entered month by month (blank months allowed), total capped at funded
   (Planned <= Funded, equality not required). A month locks from its **first day**, so the current
   month and earlier are frozen. January onward stays editable. The lock is now judged in Eastern time
   (it was UTC), so it no longer closes a few hours early on the last evening of the month.
2. **Adjusted is made by the server.** When a Planned row is created, the Adjusted row is created with
   it, equal month for month (blank Planned months become 0), with the same owner so the same people
   can edit it. Users cannot create Adjusted rows themselves.
3. **Adjusted follows Planned while Planned is still being edited.** If a state changes a future
   Planned month, Adjusted for that month moves by the same amount, so any adjustment already made is
   kept and the totals stay equal. If that would push an Adjusted month below zero, the Planned edit is
   rejected with a message to raise the Adjusted amount first.
4. **Adjusted must always total Planned.** The 12 Adjusted months must sum to the 12 Planned months,
   checked every time Adjusted is saved. Actual is not checked against this, so a state can still
   overspend; the rule constrains the plan, not the spending.
5. **Adjusted lock.** A month's Adjusted amount is editable for the current and future months and locks
   when the month ends (Eastern time). The month's bill usually arrives near month end (for example
   March bills on the 29th), so the state only knows then whether it ran over or under.
6. **Variance** = Adjusted - Actual (corrected 2026-12-18; it was briefly Adjusted - Planned). Adjusted
   above Actual means under-executed and shows green; below means over-executed and shows red; exact
   shows a plain 0.00. It is shown for a month once that month has ended, or as soon as an Actual is recorded for it, because a month still in
   progress with no Actual would read as all under-executed. The total column adds up the months that have a variance. The balance rule
   (rule 4) still compares Adjusted with Planned, so it is unchanged.
7. **No negatives on Adjusted.** Adjusted amounts must be zero or more.
8. **Adjusted rows are protected.** They cannot be deleted, moved to another plan, or deactivated on
   their own (deactivation is allowed only along with the RF, PF or Prioritization they belong to).

### Prioritization plans: entered once, then locked (added 2026-12-18)

Applies to Prioritization (breakout) plans only, per funding line. Where it differs, it **replaces** rules
1, 3 and the "blank months allowed" wording above. Requirement (centrally managed) and State plans keep
the release 1 rules.

1. **No plan yet:** the grid tags the line *Not created yet*. Only Planned is editable, in every month,
   including months already started. All 12 months must be filled (0 is valid) and total the line's
   Funded amount. One Save creates Planned; the server creates Adjusted (equal to Planned) and Actual
   (blank).
2. **Complete plan:** Planned is locked. It cannot be edited, deleted or deactivated on its own (System
   Administrators excepted). Adjusted and Actual open, under rules 4 to 8.
3. **Unfinished plan** (made month by month before this rule): tagged *Planned not complete*. Planned
   stays editable in every month, in as many saves as needed, never above Funded. **Adjusted and Actual
   are locked** until it is complete. Meanwhile Adjusted is kept as a copy of Planned.
4. **Complete means** all 12 months hold an amount and they total the Funded amount. The server records
   it in the new column `book_plannedcompleted`, so a later turn-in, realignment or swap does **not**
   reopen a finished plan. A System Administrator can correct Planned if the funding change calls for it
   (see Note 1).

### Planned lock switch (added 2026-12-18)

Upper management has not decided when Planned gets locked, so the lock is a switch that can be
flipped either way without a new release:

**"ARNG Checkbook - Lock Spend Plan"** (`book_ARNGCheckbookLockSpendPlan`, Yes/No, default No)

| Value | Planned line |
|---|---|
| No (or not created) | Normal rules: Prioritization plans as above; other plans month by month, locking on the first day of the month. |
| Yes | Users cannot create, edit or delete Planned. Grids show it locked. Adjusted and Actual are unchanged. |

- Enforced by the plugins (`SpendPlanValidator` for create and edit, `SpendPlanPlannedLockGuard` for
  delete), so the model-driven form and Excel cannot bypass it. System Administrators are exempt.
- While Yes, a **new** spend plan cannot be started, because starting one creates a Planned row. An
  unfinished Prioritization plan cannot be completed either, so its Adjusted and Actual stay locked.
- Before turning it on, run the cutover flow: a Planned row with no Adjusted partner can no longer get
  one from a Planned edit.
- Different from the Spend Plan Lock (`book_LockSpendPlanEdits`), which locks every line, and from the
  Future Release write-once switch (`book_FreezePlannedSpendPlan`), which also forces all 12 months at
  creation and has no grid support yet.

### Worked example

Virginia has 12,000 to spend over 12 months. Planned is 1,000 a month. Actual spending runs 1,200 a
month for the first 10 months.

| | Months 1-10 | Month 11 | Month 12 | Total |
|---|---|---|---|---|
| Planned | 1,000 each | 1,000 | 1,000 | 12,000 |
| Adjusted | 1,200 each | 0 | 0 | 12,000 |
| Actual | 1,200 each | 0 | 0 | 12,000 |
| Variance (Adjusted - Actual) | 0 each | 0 | 0 | 0 |

The state raises each month's Adjusted to the actual near month end, and must pull the last two months
down to 0 so the total still equals Planned. Rule 4 is what forces that. Variance is 0 because the
state adjusted to exactly what it spent. If a state spent 1,300 in month 3 but left Adjusted at 1,200,
month 3 would show -100 in red (over-executed).

---

## 2. Defaults assumed (not yet confirmed)

| Topic | Default |
|---|---|
| Month cutoff time zone | Eastern, not UTC (`SpendPlanCalendar`) |
| Grace period after month end | 0 days |
| Variance colors | Adjusted above Actual (under-executed) = green, below (over-executed) = red |
| Variance for months not yet ended | Blank until an Actual is recorded for that month |
| Fund Center breakout (currently switched off) | If re-enabled, the balance rule applies per (anchor, Fund Center) pair |
| "No exceptions" and admins (Future Release) | Blocked in code for everyone. Unregistering the plugin step in the Plugin Registration Tool is the audited break-glass |

## 3. Rollout pieces and order

1. Schema (maker portal): **Adjusted = 2** added to `book_rowtype`. Done 2026-12-18.
   **Still to do, before the new plugin assembly or grid goes in:** add a column to **Spend Plan**:
   display name `Planned Completed`, schema name `book_plannedcompleted`, type Yes/No, default No. Leave
   it off forms.
2. Optional: create the environment variable `book_FreezePlannedSpendPlan` (Yes/No, default No). It is
   not needed for release 1; a missing variable already counts as No.
3. Plugins (registration steps in
   [PLUGIN-REGISTRATION.md](../Markdown/Plugins/PLUGIN-REGISTRATION.md)): `SpendPlanValidator`,
   `SpendPlanPlannedLockGuard`, `SpendPlanAdjustedSync`, `SpendPlanCalendar`. Register
   `SpendPlanAdjustedSync` on **both** Create and Update.
4. Controls and web resource:
   - `PrioritizationSpendPlanGrid` 0.9.5: *Not created yet* indicator and the enter-once rules above.
     Also the new Adjusted row, Variance = Adjusted - Actual (ended months, or any month with an Actual), balance check before Save.
   - `RequirementSpendPlanGrid` 0.4.7 and `book_stateSpendPlan.html`: only a query change so an
     Adjusted row is not read as Planned.
   Import `solutions/ARNGCheckbookExtensions.zip`. Paste the updated `book_stateSpendPlan.html` into its
   web resource and publish.
5. **Cutover flow** (one time): gives every existing Planned row an Adjusted row. Build guide:
   [SpendPlan-FY27-Cutover-Flow.md](../Markdown/docs/SpendPlan-FY27-Cutover-Flow.md). Leave its
   zero-fill option off in release 1.

Until step 5 is done, the Adjusted row of a plan that already exists mirrors Planned in the grid and is
read-only. New plans get theirs automatically.
