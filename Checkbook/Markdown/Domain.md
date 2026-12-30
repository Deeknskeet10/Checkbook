# Checkbook domain reference

Tables, relationships, approval flow, roles and key fields. Terminology and rules are in [CLAUDE.md](../CLAUDE.md).
Publisher `ARNGCheckbook`, prefix `book`, option-value prefix `74649`. Paths are relative to `Checkbook/`.

## Domain Model

The main tables; `src/ARNGCheckbook/Entities/` has the full list.

#### Financial Structure
| Entity | Schema Name | Purpose |
|--------|-------------|---------|
| **Fund** | `book_Fund` | Fiscal year funding sources |
| **Fund Center** | `book_FundCenter` | Organizational budget units (states/territories) |
| **Funding Line (LOA)** | `book_FundingLine` | Line of Accounting - tracks TDP (Total Dollar Program) allocations |
| **Funding Track** | `book_FundingTrack` | Groups LOAs for resource management |
| **Funding Event** | `book_FundingEvent` | Funding milestones (AFP, distribution events) |
| **Funding Details** | `book_FundingDetails` | Detailed allocation breakdowns |
| **Ledger** | `book_Ledger` | Transaction records for fund movements |
| **Distributions** | `book_Distributions` | Fund distribution records to states |

#### Requirements & Prioritization
| Entity | Schema Name | Purpose |
|--------|-------------|---------|
| **Requirements** | `book_Requirements` | Master requirement records (persist year-over-year) |
| **Requirement Funding** | `book_RequirementFunding` | FY-specific funding for requirements |
| **Prioritization** | `book_Prioritization` | State priority rankings for funding |
| **Spend Plan** | `book_SpendPlan` | Monthly spend allocation by requirement |
| **Prioritization Funding** | `book_PrioritizationFunding` | Funding line joining a Prioritization to a Requirement Funding |
| **Requirement Details** | `book_RequirementDetails` | Detail lines of a requirement |
| **Requirement Detail Funding** | `book_RequirementDetailFunding` | Funding of a requirement detail |
| **Itemized Details** | `book_ItemizedDetails` | Itemized lines |
| **Unfunded Requests (UFR)** | `book_UnfundedRequests` | Requests for additional funding |

#### Budget Execution
| Entity | Schema Name | Purpose |
|--------|-------------|---------|
| **Obligation Authority (OA)** | `book_ObligationAuthority` | Authority to obligate funds |
| **Obligation Periods** | `book_ObligationPeriods` | Obligation timeframes |
| **Realignments** | `book_Realignments` | Fund transfers between LOAs |
| **Realignment Item** | `book_RealignmentItem` | FY27+ realignment lines |
| **Turn-in** | `book_Turnin` | Returned unused funds |
| **Turn-In Items** | `book_TurnInItems` | Turn-in lines |
| **State Swap** | `book_StateSwap` | Funding exchange between states |
| **Swap Item** | `book_SwapItem` | One State Swap Part |
| **Decision Event** | `book_DecisionEvent` | Budget decision tracking |

#### Reference Data
| Entity | Schema Name | Purpose |
|--------|-------------|---------|
| **State** | `book_State` | US states and territories |
| **APE** | `book_APE` | Army Program Elements |
| **MDEP** | `book_MDEP` | Management Decision Packages |
| **LIN** | `book_LIN` | Line Item Numbers (equipment) |
| **BOC** | `book_BOC` | Budget Object Codes |
| **PG** | `book_PG` | Program Groups |
| **SAG** | `book_SAG` | Sub-Activity Groups |
| **TDC** | `book_TDC` | Training and Doctrine Command categories |
| **Country** | `book_Country` | Country reference records, tagged with a `book_ccmd` (Combatant Command) picklist |

## Key Relationships

```
State (1) ──────────────── (N) Fund Center
                               │
Fund Center (1) ───────── (N) Prioritization
                               │
Requirement (1) ───────── (N) Requirement Funding ────── (N) Prioritization
                               │
Requirement Funding (1) ─ (N) Spend Plan
                               │
Funding Line/LOA (1) ──── (N) Requirement Funding
                               │
Funding Line/LOA (1) ──── (N) Ledger (transactions)
```

## Approval Workflows

### Prioritization Approval Flow
```
State Input (0) → FC Review (1) → State Review (2) → State Approved (3) → NPM Review (4)
     ↑                  │                │                    │
     └──────────────────┴────────────────┴────────────────────┘
                        (Rejection loops back)
```

These values are for `book_prioritization.book_approvalstatus`; funded roll-ups count status 4 (`FinalApproved`).
`book_requirements.book_approvalstatus` uses different meanings: 0 State Input, 1 State Review, 2 State Reviewed,
3 State Approved, 4 NPM Review, 5 NPM Validated, 6 RI Validated, 7 BE Approved. Constants for both are in
`Plugins/Constants/OptionSetValues.cs`.

**Roles involved:**
- `Book - State PM` — Creates/edits prioritizations, sends to FC
- `Book - FC Reviewer` — Reviews and approves/rejects to State Review
- `Book - State Approver` — Final state approval, sends to NPM
- `Book - NPM` — National Program Manager review
- `Book - State Administrator` — Admin override capabilities

### Security Roles (14 total)
- APMO roles: `Checkbook Administrator`, `Checkbook User`
- Book roles: `Budget Executor`, `Checkbook Administrator`, `FC Reviewer`, `HQ` (backend blanket role: CSOR plus other roles still to be determined; formerly `CSOR`), `LIN Manager`, `NPM`, `PEC`, `Read Only`, `Resource Integrator`, `State Administrator`, `State Approver`, `State PM`

## Quick Reference

### Common FetchXML Patterns

**Aggregate Prioritization funding:**
```xml
<fetch aggregate="true">
  <entity name="book_prioritization">
    <attribute name="book_fundedamounttdp" alias="total_funded" aggregate="sum"/>
    <filter>
      <condition attribute="book_approvalstatus" operator="eq" value="4"/>
      <condition attribute="statecode" operator="eq" value="0"/>
    </filter>
    <link-entity name="book_requirementfunding" from="book_requirementfundingid" to="book_requirementfunding">
      <filter>
        <condition attribute="book_requirementfundingid" operator="eq" value="{id}"/>
      </filter>
    </link-entity>
  </entity>
</fetch>
```

**Check unique priority:**
```xml
<fetch top="1">
  <entity name="book_prioritization">
    <attribute name="book_statepriority"/>
    <filter>
      <condition attribute="book_newfiscalyear" operator="eq" value="{fy}"/>
      <condition attribute="book_state" operator="eq" value="{stateId}"/>
      <condition attribute="book_fundcenter" operator="eq" value="{fcId}"/>
      <condition attribute="book_statepriority" operator="eq" value="{priority}"/>
      <condition attribute="book_prioritizationid" operator="ne" value="{currentId}"/>
    </filter>
  </entity>
</fetch>
```

### Key Field References

| Entity | Important Fields |
|--------|-----------------|
| `book_RequirementFunding` | `book_tdp`, `book_lineofaccounting`, `book_fundedamount`, `book_validatedamount`, `book_fundingvalidated` |
| `book_Requirements` | `book_appropriation` (picklist), `book_countryrequired` / `book_linrequired` (bit — gate whether Country/LIN must be set on Itemized Details rows) |
| `book_Prioritization` | `book_statepriority`, `book_approvalstatus`, `book_fundedamounttdp`, `book_requirementfunding`, `book_state`, `book_fundcenter`, `book_newfiscalyear`, `book_countryrequired` / `book_linrequired` (formula columns, rolled up from `book_Requirement`) |
| `book_SpendPlan` | `book_total`, `book_january` through `book_december` |
| `book_FundingLine` | `book_tdp` (total available TDP) |
| `book_Ledger` | `book_lineofaccounting`, `book_ledgertype`, `book_amount` |
| `book_ItemizedDetails` | `book_country` / `book_lin` (lookups, populated when required by the parent Requirement), `book_fundcenter` (lookup), `book_key` (nvarchar) |

## Naming

- Tables `book_EntityName`, columns `book_attributename`, web resources `book_descriptiveName`, workflows
  `Entity - Action Description`.
- Dataverse connection reference: `book_sharedcommondataserviceforapps_9388f`.

## Testing

Cover role-based approvals, isolation between states and Fund Centers, fiscal year boundaries (FY26 legacy and FY27+),
and concurrent users setting priorities.

## Known improvements

Carried over from an earlier review; check the code before acting on them.

- `book_requirementFundingValidation` makes synchronous XHR calls on save.
- Role checks fetch the user's teams on every button click; cache them.
- Some catch blocks only log and don't tell the user.
- Many classic XAML workflows could become business rules or modern flows.
