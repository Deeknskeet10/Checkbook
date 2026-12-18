# Spend Plan FY27 Cutover Flow: build guide

One-time Power Automate flow for the Adjusted-line change (see
[2027 Spend Plan.md](../../2027%20Process/2027%20Spend%20Plan.md)). It does this to every active
FY27 Planned row:

1. **Creates the Adjusted row.** A new `book_spendplan` row with `book_rowtype = Adjusted` and the same
   anchor, owner and 12 months as the Planned row (blank months become 0 on the Adjusted row only).
   Planned rows that already have one are skipped. **This is what release 1 needs.**
2. **Optionally zero-fills blanks on Planned** (input `ZeroFillBlanks`, **leave it No in release 1**).
   Any blank Planned month becomes `0`. That belongs to the Future Release "all 12 months" rule. In
   release 1 a blank Planned month still means "not planned yet", and Auto Distribute fills those
   blanks, so zero-filling would take that away from states.

The flow does **not** lock Planned. Locking is the Future Release switch
(`book_FreezePlannedSpendPlan`), not part of this flow.

Why it is needed at all: a Planned row that existed before the new plugins were registered has no
Adjusted partner. Until it gets one, the grid shows Adjusted as a read-only copy of Planned and the
state cannot adjust. New plans get their Adjusted row from the server automatically.

This is a build guide, not an importable file. The delivery solution (`ARNGCheckbookExtensions`) holds
no flows, and the full `ARNGCheckbook` solution must never be repacked and imported, so the flow is
built by hand in the Maker Portal in the target environment. Allow 45 to 60 minutes.

Safe to re-run: it skips rows already done. It starts in **Dry run** mode, which writes nothing.

---

## 0. Before you build

| # | Check | Why |
|---|---|---|
| 1 | In the Maker Portal, add **Adjusted** to the `book_rowtype` choice on Spend Plan and set its value to **2** (Planned 0, Actual 1). If the portal assigns a different value, put that number in variable `AdjustedRowType` in step 1 below. Publish. | The flow filters and writes on it. Without it the flow fails on its first step, which is the intended gate. |
| 2 | Decide who runs it. Use a **System Administrator** account. | See "Lock during cutover" below. Needs organization-level read, create, write and assign on Spend Plan. State PM roles are not enough. |
| 3 | Plugin order does not matter. The write-once guard (`SpendPlanPlannedLockGuard`) treats null to 0 as "no change", and the Adjusted rows the flow creates match Planned exactly, so they pass `SpendPlanValidator`. | Safe whether the new plugin steps are registered yet or not. |
| 4 | Ask states to stop editing spend plans for the run window. | Rows edited mid-run can fail or be missed. |

### Lock during cutover (recommended)

Turn the spend plan lock **on** (Admin Center, Spend Plan, Spend Plan Lock button) before running, and
off afterwards. `SpendPlanEditLockGuard` blocks direct user writes while the lock is on, but System
Administrators bypass it. A flow run on a System Administrator connection counts as a direct user
write, so it passes, and every state user is held out for the whole run. If the flow owner is **not** a
System Administrator, leave the lock off or every write will fail.

---

## 1. Create the flow

Maker Portal, Solutions, open your working solution, New, Automation, Cloud flow, **Instant**.

- Name: `SpendPlan - FY27 Cutover (one-time)`
- Trigger: **Manually trigger a flow**
- Add two inputs, both **Yes/No**:
  - `DryRun`: "Yes = report only, write nothing".
  - `ZeroFillBlanks`: "Yes = also turn blank Planned months into 0. Leave No in release 1."

Use an existing Dataverse connection reference (the same one your other Checkbook flows use) so the
flow can move between environments.

### Step 1. Variables

Add these **Initialize variable** actions in order, directly after the trigger.

| Name | Type | Value |
|---|---|---|
| `DryRun` | Boolean | the trigger's **DryRun** dynamic content |
| `ZeroFill` | Boolean | the trigger's **ZeroFillBlanks** dynamic content |
| `AdjustedRowType` | Integer | `2` |
| `ZeroFilled` | Integer | `0` |
| `AdjustedCreated` | Integer | `0` |
| `AlreadyDone` | Integer | `0` |
| `Failed` | Integer | `0` |
| `FailureLog` | Array | *(empty)* |

### Step 2. Read the rows

Two **List rows** (Dataverse) actions. In the Advanced options of each, set **Pagination** on and the
threshold to `20000`.

**`ListPlanned`**

- Table name: `Spend Plans`
- Filter rows: `statecode eq 0 and book_rowtype eq 0`
- Select columns (paste exactly):

```
book_name,book_prioritizationfunding,book_requirementfunding,book_state,book_fund,book_sag,book_fundcenter,book_newfiscalyear,book_fundedamount,ownerid,book_newoctober,book_newnovember,book_newdecember,book_newjanuary,book_newfebruary,book_newmarch,book_newapril,book_newmay,book_newjune,book_newjuly,book_newaugust,book_newseptember
```

FY27 rows are the ones with `book_rowtype` set; FY26 rows have it empty, so the filter excludes them.

**`ListAdjusted`**

- Table name: `Spend Plans`
- Filter rows: `statecode eq 0 and book_rowtype eq @{variables('AdjustedRowType')}`
- Select columns: `book_prioritizationfunding,book_requirementfunding,book_state,book_fund,book_sag,book_fundcenter,book_newfiscalyear`

### Step 3. Build the "already has an Adjusted row" list

Add a **Select** action named `AdjustedKeys`.

- From: `outputs('ListAdjusted')?['body/value']`
- Map: switch to text mode and paste:

```
concat(
  coalesce(item()?['_book_prioritizationfunding_value'],'-'),'|',
  coalesce(item()?['_book_requirementfunding_value'],'-'),'|',
  coalesce(item()?['_book_state_value'],'-'),'|',
  coalesce(item()?['_book_fund_value'],'-'),'|',
  coalesce(item()?['_book_sag_value'],'-'),'|',
  coalesce(item()?['_book_fundcenter_value'],'-'),'|',
  string(item()?['book_newfiscalyear'])
)
```

The output is an array of strings, one per existing Adjusted row. A Planned row and its Adjusted row
produce the same string, because they share the same anchor.

### Step 4. Loop over the Planned rows

Add **Apply to each** (rename it `Apply_to_each`).

- Select an output from previous steps: `outputs('ListPlanned')?['body/value']`
- Settings, **Concurrency control**: on, degree **1**. The counters are not safe at higher degrees.

Inside the loop:

**4a. Compose `RowKey`**: same expression as step 3, but with `items('Apply_to_each')` in place of
`item()`:

```
concat(
  coalesce(items('Apply_to_each')?['_book_prioritizationfunding_value'],'-'),'|',
  coalesce(items('Apply_to_each')?['_book_requirementfunding_value'],'-'),'|',
  coalesce(items('Apply_to_each')?['_book_state_value'],'-'),'|',
  coalesce(items('Apply_to_each')?['_book_fund_value'],'-'),'|',
  coalesce(items('Apply_to_each')?['_book_sag_value'],'-'),'|',
  coalesce(items('Apply_to_each')?['_book_fundcenter_value'],'-'),'|',
  string(items('Apply_to_each')?['book_newfiscalyear'])
)
```

**4b. Compose `HasBlank`**:

```
or(
  equals(items('Apply_to_each')?['book_newoctober'],null),
  equals(items('Apply_to_each')?['book_newnovember'],null),
  equals(items('Apply_to_each')?['book_newdecember'],null),
  equals(items('Apply_to_each')?['book_newjanuary'],null),
  equals(items('Apply_to_each')?['book_newfebruary'],null),
  equals(items('Apply_to_each')?['book_newmarch'],null),
  equals(items('Apply_to_each')?['book_newapril'],null),
  equals(items('Apply_to_each')?['book_newmay'],null),
  equals(items('Apply_to_each')?['book_newjune'],null),
  equals(items('Apply_to_each')?['book_newjuly'],null),
  equals(items('Apply_to_each')?['book_newaugust'],null),
  equals(items('Apply_to_each')?['book_newseptember'],null)
)
```

**4c. Scope `Try`** containing the two conditions below. Everything that writes goes in here so one
bad row does not stop the run.

*Condition A, `FillBlanks`*: **both** `variables('ZeroFill')` is equal to `true` **and**
`outputs('HasBlank')` is equal to `true`. With `ZeroFillBlanks = No` this whole condition does nothing.

- If yes:
  1. **Increment variable** `ZeroFilled` by 1.
  2. **Condition** `variables('DryRun')` is equal to `false`. If yes, **Update a row**
     (`UpdatePlanned`):
     - Table name: `Spend Plans`, Row ID: `items('Apply_to_each')?['book_spendplanid']`
     - For each of the 12 month fields, set the value to
       `coalesce(items('Apply_to_each')?['book_newoctober'],0)`, changing the column name per month.

Only the rows that have a blank are updated. Rows that have all 12 values are left alone.

*Condition B, `NeedsAdjusted`*: `contains(body('AdjustedKeys'), outputs('RowKey'))` is equal to `false`.

- If no (the Adjusted row already exists): **Increment variable** `AlreadyDone` by 1.
- If yes:
  1. **Increment variable** `AdjustedCreated` by 1.
  2. **Condition** `variables('DryRun')` is equal to `false`. If yes, run the create branch below.

**Create branch.** The anchor decides which fields are copied. Use nested conditions on the Planned
row:

| Test (in order) | Add a new row (`CreateAdjusted_*`) copies these lookups |
|---|---|
| `_book_prioritizationfunding_value` not empty and `_book_fundcenter_value` empty | `book_PrioritizationFunding` |
| `_book_prioritizationfunding_value` not empty and `_book_fundcenter_value` not empty | `book_PrioritizationFunding`, `book_FundCenter` |
| else `_book_requirementfunding_value` not empty | `book_RequirementFunding` |
| else `_book_state_value` not empty | `book_State`, `book_Fund`, `book_Sag`, plus `book_newfiscalyear` and `book_fundedamount` |
| else | skip, and append `unrecognized anchor: <name>` to `FailureLog` |

Every **Add a new row** action on `Spend Plans` also sets:

| Field | Value |
|---|---|
| Name | `if(contains(items('Apply_to_each')?['book_name'],'Planned'),replace(items('Apply_to_each')?['book_name'],'Planned','Adjusted'),concat(items('Apply_to_each')?['book_name'],' - Adjusted'))` |
| Row Type | custom value `variables('AdjustedRowType')` |
| The 12 months | `coalesce(items('Apply_to_each')?['book_newoctober'],0)`, and so on, one per month |
| Owner | custom value `concat(if(equals(items('Apply_to_each')?['_ownerid_value@Microsoft.Dynamics.CRM.lookuplogicalname'],'team'),'teams','systemusers'),'(',items('Apply_to_each')?['_ownerid_value'],')')` |

Lookup fields use the custom-value form with the entity set name and the Planned row's id. Examples:

| Lookup | Value |
|---|---|
| Prioritization Funding | `book_prioritizationfundings(@{items('Apply_to_each')?['_book_prioritizationfunding_value']})` |
| Fund Center | `book_fundcenters(@{items('Apply_to_each')?['_book_fundcenter_value']})` |
| Requirement Funding | `book_requirementfundings(@{items('Apply_to_each')?['_book_requirementfunding_value']})` |
| State | `book_states(@{items('Apply_to_each')?['_book_state_value']})` |
| Fund | `book_funds(@{items('Apply_to_each')?['_book_fund_value']})` |
| SAG | `book_sags(@{items('Apply_to_each')?['_book_sag_value']})` |

You do **not** need to copy Prioritization or Line of Accounting on Breakout rows. `SpendPlanValidator`
stamps both on Create from the PF.

**Why the Owner is copied.** State users edit rows they own or that sit in their business unit
(State PM read and write on Spend Plan is not organization wide). A row created by the flow owner would
belong to an administrator's business unit, and the state could not edit its own Adjusted row later.
Copying the Planned row's owner keeps each Adjusted row editable by the same people.

**4d. Scope `Catch`**, after `Try`, configured to run after **has failed** and **has timed out**:

1. **Increment variable** `Failed` by 1.
2. **Append to array variable** `FailureLog` with
   `concat(items('Apply_to_each')?['book_name'],' | ',items('Apply_to_each')?['book_spendplanid'])`.

### Step 5. Report

After the loop add **Compose** `Summary`:

```
concat(
  'DryRun=', string(variables('DryRun')),
  ' | ZeroFill=', string(variables('ZeroFill')),
  ' | PlannedRows=', string(length(outputs('ListPlanned')?['body/value'])),
  ' | ZeroFilled=', string(variables('ZeroFilled')),
  ' | AdjustedCreated=', string(variables('AdjustedCreated')),
  ' | AlreadyDone=', string(variables('AlreadyDone')),
  ' | Failed=', string(variables('Failed'))
)
```

Then a **Terminate** action:

- Status: `Failed` if `variables('Failed')` is greater than 0, else `Succeeded` (use a condition with two
  Terminate actions).
- Message: `outputs('Summary')`, and for the failed case also `variables('FailureLog')`.

The run history then shows the counts and the list of rows that need attention.

---

## 2. Run order

1. Lock **on** (see above). Confirm `book_LockSpendPlanEdits` shows Yes.
2. Run with **DryRun = Yes** and **ZeroFillBlanks = No** (release 1). Read `Summary`:
   - `PlannedRows` should match the number of active FY27 Planned rows (check with Advanced Find).
   - `AdjustedCreated` should look plausible, and `ZeroFilled` should be 0. At this point
     `AlreadyDone` should be 0 (or the number of plans created since the plugins went live).
   - `Failed` should be 0.
3. Run with **DryRun = No**. Wait for it to finish.
4. Run with **DryRun = Yes** again. Expected: `ZeroFilled=0`, `AdjustedCreated=0`,
   `AlreadyDone` equal to `PlannedRows`, `Failed=0`.
5. Do the checks below.
6. Make sure the write-once Planned plugin steps are registered (see
   [PLUGIN-REGISTRATION.md](../Plugins/PLUGIN-REGISTRATION.md)), then turn the lock **off**.
7. Turn the flow off. Leave it in place for a week in case a late Planned row needs the same treatment.

### Checks (Advanced Find on Spend Plan)

| Query | Expected |
|---|---|
| Row Type = Planned, Status = Active, any month "Does Not Contain Data" | 0 rows, **only if you ran with ZeroFillBlanks = Yes** (not in release 1) |
| Count of Row Type = Planned, Active, vs Row Type = Adjusted, Active | Equal |
| For a few states, Adjusted months vs Planned months | Identical |
| An Adjusted row opened as a State PM in that state | Editable (confirms the owner copy worked) |

---

## 3. Known limits

- **A Planned row already over funded (only when ZeroFillBlanks = Yes).** The existing `SpendPlanValidator` rejects any Planned update
  where the total exceeds funded. A row that has blanks **and** was pushed over funded by a later
  Realignment, Turn-In or Swap will fail the zero-fill update. It lands in `FailureLog`. Fix it by
  hand (lower the amounts or raise funded), then re-run; the flow skips everything already done.
  This is the funded-amount-changes case in Note 1 of the 2027 Spend Plan note.
- **Inactive rows are ignored.** The filters use `statecode eq 0`. Inactive Planned rows get no
  Adjusted row.
- **Dry run still needs the Adjusted choice.** Step `ListAdjusted` filters on the new row type, so it
  fails if the schema step in section 0 has not been done. That is the intended gate.
- **It does not freeze anything.** Planned stays editable for months that have not started, as before.
  Freezing is the Future Release switch (`book_FreezePlannedSpendPlan`).
- **Past months (only when ZeroFillBlanks = Yes).** The flow does not check whether a month has
  started. Whether past-month blanks should become 0 is for the owner of the Planned numbers to
  confirm before running with zero-fill on.
- **Adjusted copies Planned as it is today.** Blank Planned months become 0 on the Adjusted row.
  Later changes to a not-yet-started Planned month are carried into Adjusted by `SpendPlanAdjustedSync`.
