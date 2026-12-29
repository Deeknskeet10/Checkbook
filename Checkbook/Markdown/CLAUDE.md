# ARNG Checkbook — Power Platform Development Context

This file gives you the context needed to work with the ARNG Checkbook Power
Platform solution(s) in this folder. It covers the repo layout, tooling, and
review conventions. For deep domain knowledge of the Checkbook solution itself
(entities, workflows, approval flows), see `src/ARNGCheckbook/CLAUDE.md`.

> **Repo layout note:** This `Checkbook/` folder is one of two self-contained
> Power Platform projects under the parent directory; the sibling `../LRC/`
> (Long Range Calendar) is a completely separate application with its own
> publisher, solution, and duplicated `devenv.nix`/`.config`/`.pac` tooling.
> They share only the parent git repository. Everything below is relative to
> this `Checkbook/` folder.

---

## What this repo contains

The **ARNG Checkbook** is the Army National Guard resource management and budget
execution tracking system — a Dataverse/Power Platform application for tracking
requirements, funding allocations, prioritizations, spend plans, and budget
execution across state National Guard units.

The repo holds the **unpacked sources** of the exported Power Platform solutions,
the **C# plugin project**, and the tooling to export/unpack/pack/import.

### Two solutions today — one solution is the goal

| Solution | Unpacked to | Publisher | Prefix | Version |
|----------|-------------|-----------|--------|---------|
| **ARNGCheckbook** | `src/ARNGCheckbook/` | `ARNGCheckbook` | `book` | 1.11.0.144 |
| **ARNGCheckbookSupplyCodes** | `src/ARNGCheckbookSupplyCodes/` | `ArmySupplyCodes` | `arsc` | 2.8.0.2 |

`ARNGCheckbookSupplyCodes` is a separate solution containing the 11 PCF code
components (and 3 dashboards) used by the Checkbook app.

> **Project goal:** consolidate into a **single solution**. The PCF components
> currently belong to the separate `ArmySupplyCodes` publisher (prefix `arsc`)
> and must be brought under the `ARNGCheckbook` publisher (prefix `book`) so
> that one `.zip` ships the whole application. See **"Merging the PCF solution"**
> below before doing this work.

---

## Directory Layout

```
Checkbook/
├── CLAUDE.md                       # This file — repo/tooling context
├── solutions/                      # Raw exported .zip files
│   ├── ARNGCheckbook_1_11_0_144.zip  # current
│   ├── ARNGCheckbook_1_11_0_141.zip  # previous export (retained)
│   └── ARNGCheckbookSupplyCodes_2_8_0_2.zip
├── src/                            # Unpacked solution sources — this is what you edit
│   ├── ARNGCheckbook/               # Main solution (publisher: book)
│   │   ├── CLAUDE.md                # Domain context for the Checkbook solution
│   │   ├── Other/Solution.xml       # Solution metadata (publisher, version)
│   │   ├── Other/Customizations.xml # Root component manifest
│   │   ├── Entities/                # 47 Dataverse tables (book_*)
│   │   │   └── book_requirements/
│   │   │       ├── Entity.xml
│   │   │       ├── Attributes/
│   │   │       ├── FormXml/
│   │   │       └── SavedQueries/
│   │   ├── AppModules/              # Model-driven apps
│   │   ├── AppModuleSiteMaps/
│   │   ├── CanvasApps/              # Custom pages (.msapp — binary)
│   │   ├── Workflows/               # 168 Power Automate flows + classic XAML workflows
│   │   ├── WebResources/            # JS / HTML / images (book_*)
│   │   ├── PluginAssemblies/        # Plugin registration metadata
│   │   ├── SdkMessageProcessingSteps/  # Plugin step registrations
│   │   ├── Roles/                   # 14 security roles
│   │   ├── OptionSets/
│   │   ├── appactions/
│   │   └── environmentvariabledefinitions/
│   └── ARNGCheckbookSupplyCodes/     # PCF solution (publisher: arsc)
│       ├── Other/Solution.xml
│       ├── Controls/                # 11 PCF code components (namespace ARNGCheckbook)
│       │   └── arsc_ARNGCheckbook.<Name>/
│       │       ├── ControlManifest.xml
│       │       ├── bundle.js
│       │       └── css/
│       └── Dashboards/
├── Plugins/                          # C# plugin project (.NET Framework 4.6.2)
├── pcf/                              # Buildable PCF projects (npm + pac pcf) — 29 controls, the ONLY PCF source
│   └── <ControlName>/                # package.json + .pcfproj + index.ts + <Name>App.tsx
├── pcf-reference/                    # ⚠ STALE snapshot of old control source — do not use; slated for deletion
├── solution/                         # pac solution projects → build importable .zip
│   └── ARNGCheckbookExtensions/      # Delivery solution (publisher: book) — bundles new PCF
├── .config/dotnet-tools.json         # pac CLI pinned as a local dotnet tool
└── devenv.nix                        # Dev environment + pp-* helper scripts
```

`pcf/` holds **buildable** PCF projects (each with `package.json` + `.pcfproj`),
distinct from the reference-only `pcf-reference/`. `solution/` holds `pac`
solution projects that package those controls into importable `.zip`s.

---

## Tooling — pac CLI

`pac` (Power Platform CLI) is **not on `PATH`**. It is pinned as a local dotnet
tool in `.config/dotnet-tools.json` (v2.4.1). Run it one of two ways:

```bash
dotnet tool restore                 # one-time, after a fresh clone
dotnet tool run pac -- <args>       # invoke pac
```

The `devenv.nix` shell installs it automatically and exposes helper scripts:

| Script | Does |
|--------|------|
| `pp-export <SolutionName>`  | export from the connected env + unpack into `src/` |
| `pp-unpack <ZipFile> [Out]` | unpack an existing solution zip |
| `pp-pack <SolutionName>`    | pack `src/<Solution>` into `solutions/<Solution>_packed.zip` |
| `pp-import <SolutionName>`  | import a packed zip into the connected env |
| `pp-diff <SolutionName>`    | diff unpacked source against git HEAD |

pac auth tokens are isolated to the project (`PAC_CONFIG_PATH=./.pac`).

### Common commands

```bash
# Unpack a freshly exported zip (overwriting existing source)
dotnet tool run pac -- solution unpack \
  --zipfile solutions/ARNGCheckbook_1_11_0_144.zip \
  --folder src/ARNGCheckbook --allowDelete true

# Pack source back into an importable zip
dotnet tool run pac -- solution pack \
  --zipfile solutions/ARNGCheckbook_packed.zip \
  --folder src/ARNGCheckbook

# Check a solution version without unpacking
unzip -p solutions/ARNGCheckbook_1_11_0_144.zip solution.xml | grep -oP '<Version>[^<]+'
```

---

## C# Plugin Development

Plugins live in `Plugins/` — the `Checkbook_Plugins` project (assembly
`Checkbook_Plugins.dll`, namespace root `Checkbook.Plugins`), targeting
**.NET Framework 4.6.2**, strong-named with `Checkbook_Plugins.snk`, and
referencing `Microsoft.CrmSdk.CoreAssemblies`. It is **already implemented** —
about **65 concrete plugin classes** (list them with
`grep -rn ': PluginBase\|: LOATouchPropagator\|: FundedAmountLockBase\|: EnvVarToggleBase' Plugins --include=*.cs`),
all inheriting `Base/PluginBase.cs`, some via an intermediate abstract base
(`Recalculations/LOATouchPropagator`, `Validation/FundedAmountLockBase`,
`Admin/EnvVarToggleBase`).

**Naming convention:** FY26 code paths carry a `Legacy` suffix
(`TurnInExecutorLegacy`, `RealignmentExecutorLegacy`, `…AvailabilityLegacy`);
current-model (FY27+) code takes the plain name (`TurnInExecutor`,
`RealignmentExecutor`, `TurnInRules`) — never `Fy27` in a name. Registered
plugin classes are **never renamed** (PRT steps bind to the type name).
FY checks go through `FiscalYearHelper.IsLegacyFiscalYear`.

```
Plugins/
├── Checkbook Plugins.sln · Checkbook_Plugins.csproj
├── PLUGIN-REGISTRATION.md           # SOURCE OF TRUTH for step registrations + pipeline maps
├── REGISTRATION-TODO.md             # What still has to be done by hand in PRT
├── Base/PluginBase.cs               # Shared IPlugin base (Execute boilerplate + helpers)
├── Admin/                           # Lock-toggle Custom APIs (EnvVarToggleBase + 2 plugins)
├── Validation/                      # Pre-operation validators + guards (Prio funding, RF TDP,
│                                    #   Realignment, FundingEvent, RD-funding XOR, funded-amount
│                                    #   locks, Spend Plan guards)
├── Naming/                          # PrioritizationNameSetter (see Naming/README.md)
├── TurnIns/                         # Turn-In pipeline; Helpers/TurnInExecutor (items) +
│                                    #   TurnInExecutorLegacy (FY26 / Sweep header path)
├── StateSwaps/                      # State Swap pipeline (FY26 model) + Helpers/
├── Realignments/                    # RealignmentProcessor (orchestrator); Helpers/RealignmentExecutor
│                                    #   (items) + RealignmentExecutorLegacy (FY26 single-row)
├── Recalculations/                  # Roll-up recalculators + LOATouchPropagator subclasses
├── Items/                           # ItemizedDetails sync/rollup, FC backfill + cascade
├── SpendPlans/                      # Spend-plan stamps / mode cascade
├── LOAs/                            # LOA naming/generation (book_GenerateLOAs Custom API)
├── Distributions/                   # GenerateDistributionsPlugin (book_GenerateDistributions Custom API)
├── Funds/                           # FundKeySetter
├── Tickets/                         # Ticket voting (book_CastVote Custom API)
├── Helpers/                         # Shared logic — use these, don't re-implement:
│                                    #   FundingRollupHelper (all funded/validated roll-ups),
│                                    #   RequirementFundingHelper, TDPCalculationHelper,
│                                    #   DistributionWriter, LedgerCreator, FundCenterWalkHelper,
│                                    #   StateMembershipHelper, UserRoleHelper, FiscalYearHelper,
│                                    #   EnvironmentVariableHelper, NumericHelper, AliasedValueHelper …
└── Constants/                       # Per-entity attribute/name/option-value constants;
                                     #   CommonAttributes (statecode/owner/BU), EnvironmentVariableKeys
```

```bash
cd Plugins && dotnet build
# Output → bin/Debug/net462/Checkbook_Plugins.dll
```

A solution build **cannot** package plugin steps (their registration metadata
only exists in a Dataverse environment) — plugins are always delivered by
registering `Checkbook_Plugins.dll` with the Plugin Registration Tool, not via
a solution `.zip`. The solution's own copy of the registration lives under
`src/ARNGCheckbook/PluginAssemblies/` and `SdkMessageProcessingSteps/`.

> **Note:** step registrations are done by hand in the Plugin Registration
> Tool, following [`Plugins/PLUGIN-REGISTRATION.md`](Plugins/PLUGIN-REGISTRATION.md)
> — that doc is the source of truth for every step, rank, filter, and
> pre-image, and includes per-entity pipeline maps and a verification
> checklist. Subfolder deep-dives: `Plugins/LOAs/REGISTRATION.md`,
> `Plugins/Distributions/REGISTRATION.md`, `Plugins/TurnIns/REGISTRATION.md`,
> `Plugins/Naming/README.md`, `docs/FundedAmountLock-Setup.md`. Keep these in
> sync with code changes — they are the handoff docs.

---

## Merging the PCF solution into ARNGCheckbook

The end state is a **single solution `.zip`**. Key facts gathered so far:

- The 11 PCF controls all use the namespace `ARNGCheckbook` (e.g.
  `ARNGCheckbook.LedgerBalance`) but are owned by the **`ArmySupplyCodes`**
  publisher, so their solution-component unique names carry the `arsc_` prefix
  (`arsc_ARNGCheckbook.LedgerBalance`).
- The main `ARNGCheckbook` solution already **references** two of them from
  `Entities/book_Requirements/FormXml/main/` — `arsc_ARNGCheckbook.SpendPlanGrid`
  and `arsc_ARNGCheckbook.PrioritizationsForRequirement` — and lists them as
  dependencies in `Other/Solution.xml`.

Implications to work through before/while merging:

1. A component's publisher prefix is fixed at creation in Dataverse — controls
   cannot simply be "renamed" `arsc_` → `book_`. Confirm whether the controls
   must be re-registered/recreated under the `book` publisher, or whether the
   `ArmySupplyCodes` publisher should instead be retired and its components
   re-owned.
2. Every form/view/dashboard reference to an `arsc_` control must be updated to
   the new unique name in lockstep, or the packed solution will fail to import.
3. The 3 dashboards in the SupplyCodes solution also need a home in the merged
   solution.

Treat this as an in-progress task — do not pack a "merged" solution until the
publisher question above is resolved.

### `pcf-reference/` — source for the rebuilds

`pcf-reference/` holds the **TypeScript/React source** (`*App.tsx`, `index.ts`,
`ControlManifest.Input.xml`, `css/`) for the PCF controls, extracted from a
project archive. It is **reference material only** — not a buildable PCF project
(no `package.json`/`pcfproj`) and not wired into any solution.

The rebuild is **essentially complete**: `pcf/` now holds 29 buildable
projects covering 12 of the 13 reference controls plus new work
(ItemizedDetailsGrid, the FundingGrid family, ApprovalProcess pair, Rank
pair, SpendPlanCalendar, ValidateAndFund* grids, …). Only `SuppliesGrid` was
never rebuilt (dead — exists solely in `pcf-reference/`).

⚠ `pcf-reference/` is now a **stale snapshot** — 2 of its 13 copies
(ValidateAndFundGrid, PrioritizationsForRequirement) have rotted badly out of
sync with the live `pcf/` sources. Never edit or copy from it; treat `pcf/`
as the only source. It is slated for deletion (git history preserves it).

---

## Building & delivering changes

`pcf/` projects build with npm + `pac`; `solution/ARNGCheckbookExtensions`
packages them into an importable `.zip`.

```bash
# Build a PCF control standalone
cd pcf/ItemizedDetailsGrid
npm install                  # required after a fresh clone — node_modules is git-ignored
npm run build

# Build the importable delivery solution — preferred: the script (or the GUI,
# devtools/build-extensions-gui.cmd). It npm-installs where needed, bumps the
# solution version's last number (so Dataverse treats the import as an upgrade),
# builds, and copies the zip into solutions/.
powershell -NoProfile -ExecutionPolicy Bypass -File devtools/build-extensions.ps1

# Reusable controls in the repo-root Shared/ folder (GUI: the Shared tab)
powershell -NoProfile -ExecutionPolicy Bypass -File devtools/Build-shared-extension.ps1

# Plain build (no solution version bump):
cd solution/ARNGCheckbookExtensions
dotnet build -c Release
# → bin/Release/ARNGCheckbookExtensions.zip   (unmanaged, publisher: book)
```

> **Note — the zip to import is `solutions/ARNGCheckbookExtensions.zip`.** Every build
> copies it there after creation: the `CopyZipToSolutions` target in
> `ARNGCheckbookExtensions.cdsproj` runs after any `dotnet build`, and
> `build-extensions.ps1` copies it too. `bin/` is git-ignored; `solutions/` is not.
> Always hand over / import the copy in `solutions/`, and build with the script when
> the import must register as a new solution version.

`ARNGCheckbookExtensions` is an **unmanaged delivery solution** under the
`ARNGCheckbook` publisher (prefix `book`). It is the vehicle for shipping new
work into the Checkbook environment **without** re-importing the full
`ARNGCheckbook` solution — which would overwrite security roles and other edits
made directly in the environment. Add each new PCF control with
`pac solution add-reference`.

How each kind of change reaches an environment:

| Change type | Delivery |
|-------------|----------|
| PCF control | Rebuild the delivery `.zip`, import it |
| Plugin (assembly + steps) | Register the DLL with the Plugin Registration Tool |
| Form / entity metadata | Author in the maker portal — cannot be built from the repo |

Treat the **Dataverse environment as authoritative**: pull changes in via the
delivery solution / PRT, then export the enriched solution back to the repo.
Never repack and re-import the full `src/ARNGCheckbook` source.

---

## File Types — How to Read Them

### `Other/Solution.xml`
Top-level metadata: `UniqueName`, `Version`, and the `<Publisher>` block
(`UniqueName`, `CustomizationPrefix`). Check `Version` when comparing
environments.

### `Entities/<table>/Entity.xml` + `Attributes/`
`Entity.xml` defines the Dataverse table. Note: with `pac` unpack, attribute
definitions are embedded in `Entity.xml` rather than split one-file-per-column.
Forms live under `FormXml/`, views under `SavedQueries/`.

### `Workflows/*.json`
Power Automate flow definitions (Logic Apps schema). Each flow has a paired
`*.data.xml`. Explore with `jq`:
```bash
jq '.properties.definition.triggers' src/ARNGCheckbook/Workflows/<flow>.json
jq '.properties.definition.actions | keys' src/ARNGCheckbook/Workflows/<flow>.json
```

### `Workflows/*.xaml`
Classic CRM workflows (form field logic, naming, status transitions).

### `WebResources/*`
Each web resource is a content file plus a `*.data.xml` descriptor. JS files
hold form scripts, ribbon commands, and business logic.

### `Controls/<control>/ControlManifest.xml`
PCF code component manifest — declares namespace, constructor, properties, and
the `bundle.js` resource.

### `Roles/*.xml`
Security role privilege definitions. Privilege depth bitmask: 0=none, 1=user,
2=BU, 3=parent BU, 4=org.

---

## Terminology — Fund appropriation

The **first 4 characters of a Fund's name are its appropriation**. Funds `2060D2700` and
`2060D2600` have the same appropriation (`2060`); Funds `2060D2700` and `2065D2700` have
different appropriations.

An FY27+ State Swap part may move money to a different Fund, PG or SAG, but the two Funds must
have the same appropriation **and** the same Fiscal Year (`book_fund.book_fiscalyear`).

---

## Terminology — State Swap parts

Say **Part**, never "Leg", for one piece of an FY27+ State Swap (one `book_swapitem`: sending
Prioritization Funding → receiving Prioritization Funding). The **sending** state sends one amount
per funded line and cannot split it. The **receiving** state may split that amount into parts and
decides where each part lands. Some code identifiers and older docs still say "leg".

---

## Terminology — Realignment types

- **National** (formerly "OPR"; NPM initiates): RF-to-RF realignment with no Prioritizations. FY27+ approval:
  same Fund + SAG → RI → CSOR → Complete; different Fund or SAG → RI → CSOR → BE → Complete.
  FY26 and earlier keep the previous chain (NPM Concurrence → BE Approval).
- **State** (State PM initiates): Prioritization path. Same Fund + SAG → State Approves → Complete;
  different Fund or SAG → State Approves → BE Approves → Complete.

Use "National" in user-facing text and approval docs. "OPR" is still the correct term elsewhere
(LOA/UFR naming segment, `book_realignmententrymode` option label, `Opr*` code identifiers) — don't rename those.

---

## Terminology — CSOR role is now HQ

The security role **`Book - CSOR` was renamed `Book - HQ`** (solution 1.11.0.168; `Roles/Book - HQ.xml` replaces
`Roles/Book - CSOR.xml`). Use **HQ** when naming the role in new docs, role checks and test steps.

**HQ is a backend name, not a user-facing job title.** It is one blanket role that covers many real roles: CSOR, plus
other roles that are **not yet determined**. Don't assume "HQ" means only CSOR, and don't tie HQ logic to CSOR-specific
duties. User-facing text keeps the specific stage wording (CSOR Approve, Awaiting CSOR Approval). Once the other roles
are decided, list them here.

"CSOR" is still correct where it names an **approval stage or a field**, because those were not renamed: the
**CSOR Approve** button / **Awaiting CSOR Approval** status, `book_csordecision` (Realignment and Turn-In), and the
"RI → CSOR → BE" chain wording. Don't rename those. `PLUGIN-REGISTRATION.md`, `TurnIn-FY27-Redesign.md` and
`GOV-CUTOVER-FY27.md` were updated to say HQ where they name the role; a bare "CSOR" elsewhere means the approval stage.
Anything that checks the role by name (plugins, web resources, flows) must use `Book - HQ`.

---

## Legacy Components

Components below are **legacy: disregard them going forward.** Don't review, update or extend them, don't
design new work around them, and don't count them as dependencies when assessing a change. They may still
exist in the solution (`src/ARNGCheckbook/`) until they are removed.

| Component (display name) | Unique name | Type | Why legacy | Replaced by |
|---|---|---|---|---|
| Page - Spend Plan | `book_pagespendplanufr` (the unique name says "ufr"; it is the general spend plan page) | Canvas custom page | Spend plan entry moved to PCF controls | Spend-plan PCF components in `pcf/` |
| Page - NPM Spend Plan | `book_pagenpmspendplan` | Canvas custom page | Spend plan entry moved to PCF controls | Spend-plan PCF components in `pcf/` |
| Page - Generate UFR Modal | `book_pagegenerateufrmodal` | Canvas custom page | One button that runs the *UFR - Generate All Requests* flow; not needed once UFRs are created automatically | `UnfundedRequestGenerator` plugin (FY27+, see `2027 Process/2027 UFR.md`) |

All three are already **hidden from every user** and are **to be retired** (removed from the solution and the
app). Until then, leave them as they are.
Add a row when a component is retired.

---

## Review Guidelines

1. **Flows (JSON)** — flag hardcoded environment-specific GUIDs, connection
   references, and sensitive data in HTTP actions. Flag flows calling external
   endpoints.
2. **Web Resources (JS)** — flag hardcoded org URLs, deprecated `Xrm.Page` usage
   (prefer `formContext`), and missing null checks on field values.
3. **Entity XML** — flag columns without descriptions, missing required levels,
   and relationships without intentional cascade-delete behavior.
4. **Security Roles** — org-scoped (depth `4`) privileges on sensitive tables
   must be justified.
5. **Plugins** — flag synchronous plugins on high-volume tables, missing
   try/catch around service calls, and `RetrieveMultiple` without a column set.
6. **PCF Controls** — flag hardcoded GUIDs/URLs in `bundle.js`; confirm the
   `ControlManifest.xml` property bindings match the form usage.

---

## Working Conventions

- Edit files under `src/` — never edit the `.zip`s in `solutions/`.
- After changing source, `pp-pack` to produce an importable zip; don't commit
  generated `_packed.zip` artifacts unless asked.
- The `book` prefix is the canonical publisher prefix for this application.
- **UI/UX upgrades go one PCF at a time** (gradual UX testing with limited user
  groups). Only restyle the control marked 🔄 in `UIUX Upgrade.md`; don't touch
  other controls, even for small shared changes. Exception: if a related control
  must change too (e.g. a builder and its approval control on the same form), edit
  both in the same session, limited to what the link needs, and note it in
  `UIUX Upgrade.md`. Update that file's status as you go.
- When in doubt about Checkbook domain concepts, read `src/ARNGCheckbook/CLAUDE.md`.
