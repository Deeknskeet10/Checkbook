# Schema — State Swap (FY26)

Cross-state fund exchange between two states, mirrored on the Turn-In /
Realignment approval flow. Two new tables, a small additive change to
`book_ledger`, one new option-set value, and role-team sharing.

FY27 additions (PF → PF legs + itemized detail adjustments) are in **§10**;
design in `docs/StateSwap-FY27-Redesign.md`.

---

## 1. `book_stateswap` (new entity)

Parent record representing an agreed exchange between two states.

**Ownership model:** User-owned (not team-owned), so the initiating
State user owns the record. Owning BU flows from the user, giving StateA
users implicit access under the standard User-scope security. StateB
access is granted via sharing (see §5).

**Publisher:** `book` (main solution).

### Attributes

| Logical name | Type | Required | Description |
|---|---|---|---|
| `book_stateswapid` | Uniqueidentifier | System | Primary key |
| `book_name` | Single Line of Text (100) | System | Primary field. Auto-populated by workflow / plugin as `SWAP-{StateA.abbr}-{StateB.abbr}-{seq}`. Do not require on form. |
| `book_statea` | Lookup → `book_state` | Business Recommended | Initiating state |
| `book_stateb` | Lookup → `book_state` | Business Recommended | Counterparty state |
| `book_newfiscalyear` | Picklist → `goal_fiscalyear` global option set | Business Recommended | Same picklist used everywhere else (see [[fiscalyear-is-picklist]] convention) |
| `book_totalsentbya` | Decimal (2) | System (plugin-maintained) | Σ item amounts where the debit Prio belongs to StateA |
| `book_totalsentbyb` | Decimal (2) | System (plugin-maintained) | Σ item amounts where the debit Prio belongs to StateB |
| `book_isbalanced` | Two Options (Yes/No), default No | System (plugin-maintained) | **Semantic: "ready to approve."** True iff at least one side sends something (`totalsentbya > 0 \|\| totalsentbyb > 0`) AND every active item has both Debit and Credit Prio populated. The name is legacy; the equal-totals rule and the both-sides-contribute rule were both retired — a state may trade unevenly (2-for-1) or one-way (a pure transfer, as long as both states approve). |
| `book_stateaapproved` | Two Options (Yes/No), default No | Optional | StateA sign-off. Written by PCF / plugin only. |
| `book_stateaapprovedby` | Lookup → `systemuser` | Optional | Plugin-set on transition |
| `book_stateaapprovedon` | Date/Time | Optional | Plugin-set on transition |
| `book_statebapproved` | Two Options (Yes/No), default No | Optional | StateB sign-off |
| `book_statebapprovedby` | Lookup → `systemuser` | Optional | Plugin-set on transition |
| `book_statebapprovedon` | Date/Time | Optional | Plugin-set on transition |
| `book_beapproved` | Two Options (Yes/No), default No | Optional | Budget Execution final approval — required only when `book_crosssag` = Yes (and on every FY26 swap); refused otherwise |
| `book_crosssag` | Two Options (Yes/No), default No | Optional | *Crosses SAG* (2026-12-10). Plugin-set (`SwapRollupPlugin`): Yes when a part lands on a different SAG than it is sent from (no SAG on a line → compared by PG, provisional). Drives the approval stepper; the plugins recompute it live |
| `book_beapprovedby` | Lookup → `systemuser` | Optional | Plugin-set on transition |
| `book_beapprovedon` | Date/Time | Optional | Plugin-set on transition |
| `book_denied` | Two Options (Yes/No), default No | Optional | Any approver can deny; resets state approvals so the drafter can revise |
| `book_denialreason` | Multiple Lines of Text (2000) | Optional | Free text when `book_denied = true` |
| `book_notes` | Multiple Lines of Text (2000) | Optional | Free-text negotiation notes |
| `statuscode` | Status Reason | System | Draft / State A Approved / State B Approved / BE Pending / Approved / Denied. See §7. |

### Form layout suggestions

- **Header:** `book_name`, PCF approval-process bar (new PCF, mirrors
  `TurnInApprovalProcess`), `book_isbalanced` (read-only), totals
  read-only (sent-by-A, sent-by-B).
- **Body — Overview:** StateA, StateB, FiscalYear, Notes.
- **Body — Items:** editable subgrid of `book_swapitem` (see §2). If we
  want inline editing with same-Fund/PG guard, a small PCF grid could
  replace the subgrid later — not required for v1.
- **Body — Approvals:** read-only approver + timestamp fields;
  denial fields visible when denied.

---

## 2. `book_swapitem` (new entity)

Child of `book_stateswap`. One row = one paired exchange leg. Per-row
constraint: debit Prio's Fund/PG must match credit Prio's Fund/PG.

**Ownership model:** Inherit ownership from parent via cascade (§4).
Sharing cascades from parent per Share = Cascade All for items present
at share time; later-added items are shared per-row by
`SwapItemAutoSharePlugin` (§5.2).

**Publisher:** `book`.

### Attributes

| Logical name | Type | Required | Description |
|---|---|---|---|
| `book_swapitemid` | Uniqueidentifier | System | Primary key |
| `book_name` | Single Line of Text (100) | System | Auto-populated `SWAPITEM-{parent.name}-{seq}` |
| `book_stateswap` | Lookup → `book_stateswap` | Required | Parent |
| `book_debitprioritization` | Lookup → `book_prioritization` | Business Required | Giving side. Belongs to one of the two states named on the parent. Entered by the debiting state at draft time. |
| `book_creditprioritization` | Lookup → `book_prioritization` | **Optional** | Receiving side. Belongs to the *other* state on the parent. Left blank at draft time — the credited state fills this in later. Completeness (every item paired) is enforced by [[SwapValidator]] at approval, not at Save. |
| `book_newamount` | Decimal (2) | Business Required | Positive amount to move for this row. Named `book_newamount` to match `LedgerAttributes.Amount`. Entered with the debit Prio. |
| `book_fund` | Lookup → `book_fund` | System (plugin-derived) | Denormalized from debit Prio |
| `book_pg` | Lookup → `book_pg` | System (plugin-derived) | Denormalized from debit Prio |
| `book_debitstate` | Lookup → `book_state` | System (plugin-derived) | Owning state of debit Prio; used to bucket parent totals |
| `statuscode` | Status Reason | System | Standard Active / Inactive |

### Form layout suggestions

- Two-column: **Debit side** (StateA implicit, debit Prio, amount) and
  **Credit side** (StateB implicit, credit Prio). Fund/PG shown read-only
  after debit Prio is selected.
- Prio lookup filters:
  - `book_debitprioritization`: restrict to Prios owned by StateA whose
    Fund/PG matches (nothing yet if picking debit first). Enforced by
    plugin regardless.
  - `book_creditprioritization`: restrict to Prios owned by StateB whose
    Fund/PG matches the debit Prio's Fund/PG.

---

## 3. Additive changes to `book_ledger`

Existing entity — do NOT remove or rename fields.

### New attributes

| Logical name | Type | Required | Description |
|---|---|---|---|
| `book_stateswap` | Lookup → `book_stateswap` | Optional | Source-record FK when `book_ledgertype = StateSwap`. Peer of `book_turnin` and `book_realignment`. |

### `book_ledgertype` option-set relabel

Current values:

| Value | Label | Status |
|---|---|---|
| `0` | Realignment | keep |
| `1` | Turn-in | keep |
| `2` | Add | **relabel → `Swap`** |
| `3` | Cut | keep (unused) |

Value `2` stays; only the label changes from `Add` to `Swap`. No new
option value needed. Constants file will get `LedgerTypeValues.Swap = 2`.

---

## 4. Relationships

### `book_stateswap` 1:N `book_swapitem`

- Relationship name: `book_stateswap_book_swapitem`
- Lookup on child: `book_stateswap`
- **Cascade config:**
  - Assign: **Cascade All**
  - Share: **Cascade All** ← required so item sharing follows parent
  - Unshare: **Cascade All**
  - Reparent: **Cascade None** (items don't reparent)
  - Delete: **Cascade All**
  - Merge: **N/A** (Merge not enabled on custom entities)

### `book_ledger` N:1 `book_stateswap`

- Relationship name: `book_stateswap_book_ledger`
- Lookup on ledger: `book_stateswap`
- Cascade: **Restrict Delete** (mirror `book_turnin` → `book_ledger`)

### `book_prioritization` 1:N `book_swapitem` (two lookups)

- `book_prioritization_book_swapitem_debit` — via `book_debitprioritization`
- `book_prioritization_book_swapitem_credit` — via `book_creditprioritization`
- Both: Referential, Restrict Delete

### `book_state` 1:N `book_stateswap` (two lookups)

- `book_state_book_stateswap_a` — via `book_statea`
- `book_state_book_stateswap_b` — via `book_stateb`
- Both: Referential, Restrict Delete

### Derived-field lookups on `book_swapitem`

- `book_fund_book_swapitem` (via `book_fund`) — Referential
- `book_pg_book_swapitem` (via `book_pg`) — Referential
- `book_state_book_swapitem_debit` (via `book_debitstate`) — Referential

---

## 5. Security & sharing

### Privileges to grant on the two new entities

Grant on `book_stateswap` and `book_swapitem` in these roles:

| Role | Create | Read | Write | Delete | Append | AppendTo | Assign | Share |
|---|---|---|---|---|---|---|---|---|
| `Book - State Approver` | User | User | User | User | User | User | None | User |
| `Book - State Administrator` | User | User | User | User | User | User | User | User |
| `Book - Budget Executor` | None | Organization | User | None | User | Organization | None | None |
| `Book - Checkbook Administrator` | Organization | Organization | Organization | Organization | Organization | Organization | Organization | Organization |
| `Book - Read Only` | None | Organization | None | None | None | Organization | None | None |

User-scope means "own + shared." That's why sharing (§5.2) matters —
without a share, a StateB user with User-scope Read cannot see StateA's swap.

### Sharing model — named per-state teams

Owner teams exist per (state, role) with the naming pattern:

```
{StateAbbreviation} - {Role Name}
```

Two teams per state, matching the two roles that gate this feature:

- `{Abbr} - State Approver` — e.g. `AL - State Approver`, `AK - State Approver`
- `{Abbr} - State Administrator` — e.g. `AL - State Administrator`

State Abbreviation comes from `book_state.book_abbreviation`.

### What the auto-share plugin does

Fires **post-op on Create** of `book_stateswap` (and post-op Update —
registered with no filter — for state-change rebalancing plus the
item backfill sweep below):

For each of the four teams (StateA-Approver, StateA-Administrator,
StateB-Approver, StateB-Administrator):

1. Resolve `state.book_abbreviation`.
2. Look up `team` by name `"{abbr} - {role}"`.
3. Grant `ReadAccess | WriteAccess | AppendToAccess` via
   `GrantAccessRequest`.

Share cascade to `book_swapitem` happens automatically via the
relationship Share = Cascade All (§4) **for items that already exist
when the swap is shared**. The cascade is point-in-time — it does NOT
retroactively share items added *after* the parent share (e.g. the
crediting state's leg entered later). `SwapItemAutoSharePlugin` covers
that gap: it fires **post-op on Create of `book_swapitem`**, reads the
parent swap's StateA/StateB, and grants the same four teams
`ReadAccess | WriteAccess | AppendToAccess` on the new item. Because it
runs as the calling user, the swap drafter's role needs User-scope
**Share** on `book_swapitem` (§5.1) — they own the item they just created,
so User scope suffices. BE and Checkbook Admin roles have
Organization-scope Read (see privilege table above) so they see
everything without needing shares.

**Backfill sweep (Update):** on any user-initiated save of the swap,
`SwapAutoSharePlugin` also re-shares every child `book_swapitem` with
the current StateA/StateB teams (`ShareAllItemsForStates`). This repairs
items that predate `SwapItemAutoSharePlugin` or were added after the
parent's point-in-time cascade fired — so a plain re-save of a swap
header fixes its items. Nested / orchestrated updates (e.g. the approval
writer deactivating the swap) skip the sweep, and re-granting an existing
share is a no-op, so it is safe to run on every save. To backfill existing
swaps after deploying this change, re-save each swap header once.

If a team is missing at share time, log a trace and continue —
missing teams should not block record creation. Sharing can be
re-run by re-saving the record after the team is created.

---

## 6. Option sets

### New global option-set value on `book_ledgertype`

Already covered in §3.

### `book_stateswap` `statuscode` values

| Value | Label | State |
|---|---|---|
| `1` | Draft | Active |
| `100000000` | State A Approved | Active |
| `100000001` | State B Approved | Active |
| `100000002` | BE Pending | Active |
| `2` | Approved *(was "BE Approved"; relabelled 2026-12-10 — a same-SAG swap ends here without BE)* | Inactive |
| `100000003` | Denied | Active |

Rationale: values `1` and `2` are the Dataverse defaults for Active /
Inactive — keep them for OOB compatibility. Custom transitions use the
100000000+ range.

### `book_swapitem` `statuscode` values

Standard Active (`1`) / Inactive (`2`) only.

---

## 7. Business rules / calculated fields

None at the entity layer for v1 — everything goes through plugins so the
logic stays in one place. Do **not** add real-time (Mode = 1) Business
Rules that set fields on `book_stateswap`: server-side field setters nest
the approval save under another `book_stateswap` Update, which is exactly
the re-entry shape that silently broke approvals on `book_realignments`
(and forced the nesting-guard removal in `SwapApprovalPlugin`, Aug 2026).
`book_isbalanced` is plugin-maintained by `SwapRollupPlugin` ("ready to
approve": at least one side sends, all items fully paired) — do not
replace it with a formula field.

---

## 8. Design decisions (all resolved)

1. **Team naming:** `{StateAbbreviation} - {Role Name}`, two roles per
   state (State Approver, State Administrator). See §5.
2. **`book_ledgertype` value for Swap:** `2` — relabel the existing
   `Add` value. See §3.
3. **Denial workflow:** any approver can deny; sets `book_denied = true`,
   resets both state approvals so the drafter can revise; on next
   save the plugin clears `book_denied` but preserves
   `book_denialreason` as history until the swap is resubmitted.

---

## 9. Delivery notes

- Add both entities + the `book_ledger` additions to the **main
  `ARNGCheckbook` solution** (`src/ARNGCheckbook/`), not the delivery
  solution.
- After the entities exist and are published, PCF ships via
  `solution/ARNGCheckbookExtensions/` per convention.
- Plugin steps register via the Plugin Registration Tool — see
  `Plugins/PLUGIN-REGISTRATION.md` (to be extended with the swap steps
  once code lands).

---

## 10. FY27 additions (PF → PF legs)

Design: `docs/StateSwap-FY27-Redesign.md`. Sandbox scripts:
`devtools/sandbox-import/schema/swap_fy27_schema.py` (schema) and `swap_fy27_security.py`
(privileges). Both idempotent; replicate in gov via the maker portal / Security Roles.

### 10.1 `book_swapitem` (existing) — new lookups

| Logical name | Type | Relationship | Delete | Description |
|---|---|---|---|---|
| `book_debitprioritizationfunding` | Lookup → `book_prioritizationfunding` | `book_debitprioritizationfunding_book_swapitem` | RemoveLink | FY27 debit unit: the giving state's PF (Prio ↔ RF). Must be active, Funded > 0, on a FinalApproved Prio. |
| `book_creditprioritizationfunding` | Lookup → `book_prioritizationfunding` | `book_creditprioritizationfunding_book_swapitem` | RemoveLink | FY27 credit unit: the receiving state's PF. Its Fund must share the debit Fund's appropriation (first 4 characters of the name) and Fiscal Year; Fund / PG / SAG may differ. Same rules otherwise. |

On FY27 swaps `book_debitprioritization` / `book_creditprioritization` are derived from these
by `SwapItemDerivedFieldsPlugin`; FY26 swaps keep setting the Prio lookups directly.

### 10.2 `book_swapdetailreduction` / `book_swapdetailincrease` (new, UserOwned)

Same shape. One row = one Itemized Detail lowered (reduction) or raised (increase) so an
itemized Prio the swap debits / credits keeps Σ details ≡ Prio total ≡ Σ PF. Prio-level and
PF-agnostic: per itemized Prio, Σ rows on its details == Σ legs out of (reduction) / into
(increase) it.

| Logical name | Type | Required | Description |
|---|---|---|---|
| `book_swapdetailreductionid` / `book_swapdetailincreaseid` | Uniqueidentifier | System | Primary key |
| `book_name` | Text (200) | None | Primary name |
| `book_stateswap` | Lookup → `book_stateswap` | None | Parent. Relationship `book_stateswap_book_swapdetailreduction` / `book_stateswap_book_swapdetailincrease`: **Cascade** Delete / Assign / Reparent / Share / Unshare (same as `book_swapitem`). |
| `book_itemizeddetail` | Lookup → `book_itemizeddetails` | None | The detail adjusted. RemoveLink. |
| `book_newamount` | Decimal (2) | None | Amount to lower / raise the detail's Funded by (> 0). |

### 10.3 Privileges

Every `Book -` root role gets on both new tables the same verbs + depths it holds on
`book_swapitem` (see `swap_fy27_security.py`; sandbox depths listed in the design doc §4).
