# Prioritization Naming

`PrioritizationNameSetter` stamps `book_name` at PreOperation on `book_prioritization` Create/Update so the `book_uniqueprioritizationname` alt key catches duplicates in-transaction.

## Naming convention

| Fiscal Year | Format |
|-------------|--------|
| FY25 / FY26 | `FY{FY}-{State}-{FundCenter}-{StatePriority}-{RequirementFunding}` |
| FY27+       | `FY{FY}-{State}-{FundCenter}-{Requirement}` |

`{State}` is included in both branches to disambiguate centrally managed Prios (`book_requirement.book_national = 1`). Under central management the same FC is cascaded to every state's Prio via `RequirementFundCenterCascade`, so without State two states with the same FC-priority would collide on the alt key.

## Registration

- Message: Create, Update
- Stage: PreOperation, Sync
- Create step Rank: **30** — must run after `PrioritizationFundCenterBackfill` (rank 10) and `RequirementDetailFundingGuard` (rank 20); the name embeds the FC that the backfill writes into the Target. See the ordering box in [`../PLUGIN-REGISTRATION.md`](../PLUGIN-REGISTRATION.md).
- Filtering attributes: `book_state, book_requirementfunding, book_requirement, book_statepriority, book_fundcenter, book_newfiscalyear, book_requirementupdatedon`
- PreImage `PreImage`: same attributes (`book_requirementupdatedon` not needed)

## Rename propagation (`book_requirementupdatedon`)

Names embed parent names, so a parent rename must re-run the child's name builder.
`RequirementUpdatedOnCascade` watches `book_name` on Requirement, Requirement Funding,
Prioritization and Requirement Details. When the name really changes, it stamps
`book_requirementupdatedon` on the active children, and that column is a filter
attribute on each child's name builder:

| Rename of | Re-names | Via |
|---|---|---|
| Requirement | FY27+ Prioritizations | `PrioritizationNameSetter` (re-reads lookup names when the stamp is in the Target) |
| Requirement | Requirement Fundings, Requirement Details | their async classic name workflows |
| Requirement Funding | FY25/26 Prioritizations, Prioritization Fundings, Requirement Detail Fundings | `PrioritizationNameSetter`, `FundingJunctionNameSetter` |
| Requirement Funding | OPR Unfunded Requests (`UFR-{RF}`) | `UnfundedRequestNameSetter` |
| Prioritization | Prioritization Fundings | `FundingJunctionNameSetter` |
| Prioritization | LIN Requests | *LIN Request - Create Name* workflow (`book_requirementupdatedon` added to its triggers) |
| Prioritization | State Unfunded Requests (`UFR-{Prio}`) | `UnfundedRequestNameSetter` |
| Requirement Details | Requirement Detail Fundings | `FundingJunctionNameSetter` |

Step tables: [`../PLUGIN-REGISTRATION.md`](../PLUGIN-REGISTRATION.md) → Naming.

Every child table needs the `book_requirementupdatedon` column (Date and Time).
A stamp on a table without it fails the whole cascade job.

## Bulk-renaming existing records

After a naming-convention change, existing rows keep their old names until something touches a filter attribute. A stub PATCH that includes any filter attribute — even set to its current value — will re-fire the plugin because the filter check is on presence in the Update Target, not on value change.

### Recommended: Power Automate flow

Manually-triggered Instant flow:

1. **List rows** (`book_prioritization`)
   - Select columns: `book_prioritizationid, _book_state_value`
   - Filter rows: `statecode eq 0`
   - Pagination: on, threshold `100000`

2. **Apply to each** over `value`
   - Concurrency control: on, degree of parallelism `50`
   - **Update a row** (`book_prioritization`)
     - Row ID: `item()?['book_prioritizationid']`
     - State (Lookup) bind: `book_states(@{item()?['_book_state_value']})`

### Notes

- Test with a `top 1` filter first, then `top 100` at concurrency 5, then the full run.
- ~20k rows at concurrency 50 finishes in 30–60 minutes; Dataverse throttling (6000 req / 5 min per user) will slow it down but flow retries 429s automatically.
- Split by FY (`book_newfiscalyear eq 2026`, then 2025, ...) into separate runs if the flow's 2-hour action timeout bites.
- Genuine data-level duplicates surface as `DuplicateRecord` on Update. Apply-to-each will keep going; review failed items in the run history.
- Downstream flows that trigger on `book_prioritization` update will fire once per row — check `Workflows/` before running.
