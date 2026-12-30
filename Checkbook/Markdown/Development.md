# Checkbook development reference

Tooling, delivery details, file types and review checks. Everyday rules are in [CLAUDE.md](../CLAUDE.md); tables and
fields are in [Domain.md](Domain.md). Paths are relative to `Checkbook/`.

## Solutions

| Solution | Location | Prefix | Version | State |
|---|---|---|---|---|
| ARNGCheckbook | `src/ARNGCheckbook/` | `book` | 1.11.0.180 | Main solution |
| ARNGCheckbookExtensions | `solution/ARNGCheckbookExtensions/` | `book` | Bumped by each scripted build | Unmanaged delivery solution for PCF controls |

**Archived:** the older `ARNGCheckbookSupplyCodes` solution (prefix `arsc`, 11 PCF controls, 3 dashboards) was moved to
`archive/` on 2026-12-30, temporarily. Leave it out of searches, reviews and dependency checks. The 1.11.0.180 export has
no `arsc_` references; its controls are all `book_ARNGCheckbook.*`.

## pac CLI

`pac` is not on `PATH`. It is a local dotnet tool pinned in `.config/dotnet-tools.json` (2.4.1).

```bash
dotnet tool restore                 # once, after a fresh clone
dotnet tool run pac -- <args>

# Unpack an export over the existing source
dotnet tool run pac -- solution unpack \
  --zipfile solutions/ARNGCheckbook_1_11_0_180.zip \
  --folder src/ARNGCheckbook --allowDelete true

# Check a zip's version without unpacking
unzip -p solutions/ARNGCheckbook_1_11_0_180.zip solution.xml | grep -oE '<Version>[^<]+'
```

The `devenv.nix` shell (Nix) adds `pp-export`, `pp-unpack`, `pp-pack`, `pp-import`, `pp-diff` and others, and keeps pac
sign-ins in `./.pac`. Don't use `pp-pack` and `pp-import` to ship `src/ARNGCheckbook`; see the delivery rules in
[CLAUDE.md](../CLAUDE.md).

## PCF delivery

- `devtools/build-extensions.ps1` installs npm packages where missing, bumps the solution version so Dataverse treats
  the import as an upgrade, builds, and copies the zip to `solutions/`. `devtools/build-extensions-gui.cmd` is the GUI.
- `dotnet build -c Release` in `solution/ARNGCheckbookExtensions` also copies the zip but doesn't bump the version.
- Add a new control to the delivery solution with `pac solution add-reference`. Controls in `pcf/` that aren't
  referenced in `ARNGCheckbookExtensions.cdsproj` don't ship.
- Controls in the repo-root `Shared/` folder: `devtools/Build-shared-extension.ps1`.

## Plugins

Output is `Plugins/bin/Debug/net462/Checkbook_Plugins.dll`, strong-named with `Checkbook_Plugins.snk`. A solution build
can't package plugin steps, so the DLL and steps are always registered with the Plugin Registration Tool.

| Folder | Contents |
|---|---|
| `Base/` | `PluginBase` |
| `Validation/` | Validators, guards, funded-amount and spend plan locks |
| `Recalculations/` | Roll-ups, `LOATouchPropagator` subclasses |
| `Realignments/`, `TurnIns/`, `StateSwaps/`, `UnfundedRequests/` | One pipeline each, with its own `Helpers/` |
| `Items/`, `SpendPlans/`, `LOAs/`, `Distributions/`, `Funds/`, `Naming/`, `Tickets/`, `Admin/` | Smaller areas; `Admin/` holds the lock toggles |
| `Helpers/` | Shared logic: roll-ups (`FundingRollupHelper`), ledger, distributions, roles, fiscal year, environment variables |
| `Constants/` | Attribute names, option values, role names, environment variable keys |

[PLUGIN-REGISTRATION.md](Plugins/PLUGIN-REGISTRATION.md) is the source of truth for steps, ranks, filters and images, and
has per-entity pipeline maps. More detail: [LOAs](Plugins/LOAs/REGISTRATION.md),
[Distributions](Plugins/Distributions/REGISTRATION.md), [TurnIns](Plugins/TurnIns/REGISTRATION.md),
[Tickets](Plugins/Tickets/REGISTRATION.md), [Naming](Plugins/Naming/README.md).

## Realignment approval chains

| Type | Same Fund + SAG | Different Fund or SAG |
|---|---|---|
| National, FY27+ | RI → CSOR → Complete | RI → CSOR → BE → Complete |
| State | State Approves → Complete | State Approves → BE Approves → Complete |

National in FY26 and earlier keeps the previous chain: NPM Concurrence → BE Approval.

## Legacy components

To be retired, and already hidden from every user. Leave them as they are, and add a row when a component is retired.

| Component | Unique name | Replaced by |
|---|---|---|
| Page - Spend Plan | `book_pagespendplanufr` (the general page, despite "ufr") | Spend plan PCF controls |
| Page - NPM Spend Plan | `book_pagenpmspendplan` | Spend plan PCF controls |
| Page - Generate UFR Modal | `book_pagegenerateufrmodal` | `UnfundedRequestGenerator` plugin (FY27+) |

## Solution file types

Under `src/ARNGCheckbook/`:

- `Entities/<table>/Entity.xml`: table and all its columns. Forms are in `FormXml/`, views in `SavedQueries/`.
- `Workflows/*.json`: Power Automate flows. List actions with `jq '.properties.definition.actions | keys' <file>`.
- `Workflows/*.xaml`: classic workflows.
- `WebResources/*`: content file plus a `*.data.xml` descriptor.
- `CanvasApps/*.msapp`: binary custom pages.
- `Roles/*.xml`: privilege depth 0 none, 1 user, 2 BU, 3 parent BU, 4 org.

## Review checklist

1. **Flows:** hardcoded environment GUIDs, connection references, sensitive data in HTTP actions, external endpoints.
2. **Web resources:** hardcoded org URLs, `Xrm.Page` (use `formContext`), missing null checks.
3. **Tables:** missing descriptions or required levels, unintended cascade delete.
4. **Roles:** org-level (4) privileges on sensitive tables need a reason.
5. **Plugins:** synchronous steps on high-volume tables, unhandled service calls, `RetrieveMultiple` without a column set.
6. **PCF:** hardcoded GUIDs or URLs; manifest properties that don't match the form binding.
