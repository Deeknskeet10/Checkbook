# ARNG Checkbook

Dataverse / Power Platform app for Army National Guard budget execution: requirements, funding, prioritizations, spend
plans, realignments, turn-ins, state swaps and unfunded requests (UFRs). Publisher `ARNGCheckbook`, prefix `book`.
**Current solution version: 1.11.0.180.** Paths below are relative to `Checkbook/`.

## Layout

| Path | Contents |
|---|---|
| `Plugins/` | C# plugins (`Checkbook_Plugins`, .NET Framework 4.6.2) |
| `pcf/<Control>/` | PCF controls (React / TypeScript). The only PCF source; never use `pcf-reference/` (stale) |
| `webresources/` | Form scripts maintained in the repo; wiring is in `Markdown/webresources/WIRING.md` |
| `src/ARNGCheckbook/` | Unpacked solution export: tables, forms, flows, roles. Can lag the current version; check `Other/Solution.xml` |
| `solution/ARNGCheckbookExtensions/` | Delivery solution that ships the PCF controls |
| `solutions/` | Exported and built zips. Never edit |
| `archive/` | Archived, not in use (`ARNGCheckbookSupplyCodes`). Ignore: don't search, review or count as a dependency |
| `devtools/` | Build scripts, sandbox import, backfills |
| `Markdown/`, `2027 Process/` | Documentation |

## Build and deliver

```powershell
# Plugins, from Plugins/
dotnet build
# One PCF control, from pcf/<Control>/ (npm install first if node_modules is missing)
npm run build
# Delivery zip, from Checkbook/: bumps the solution version, writes solutions/ARNGCheckbookExtensions.zip
powershell -NoProfile -ExecutionPolicy Bypass -File devtools/build-extensions.ps1
```

- **PCF controls:** import `solutions/ARNGCheckbookExtensions.zip`.
- **Plugins:** register the DLL and steps by hand in the Plugin Registration Tool (PRT).
- **Tables, columns, forms:** author in the maker portal.
- **The Dataverse environment is authoritative.** `src/ARNGCheckbook` mirrors it; never repack and import it, because
  that overwrites roles and other edits made in the environment.

## Rules

**Plugins**
- FY26 code has a `Legacy` suffix (`TurnInExecutorLegacy`). FY27+ code has the plain name; never put `Fy27` in a name.
- Never rename a registered plugin class: PRT steps bind to the type name.
- Check the fiscal year with `FiscalYearHelper.IsLegacyFiscalYear`.
- Inherit `Base/PluginBase.cs`. Look in `Helpers/` and `Constants/` before writing new logic or literals.
- When a step, filter or image changes, update `Markdown/Plugins/PLUGIN-REGISTRATION.md`.

**PCF**
- Restyle one control at a time: only those marked 🔄 in `Markdown/UIUX Upgrade.md`, and update its status there.
  Exception: a related control that must change too (such as a builder and its approval control). Change only what the
  link needs and note it in that file.
- Follow `Markdown/Design Documentation.md` for UI work.

**Legacy: ignore** the canvas pages `book_pagespendplanufr`, `book_pagenpmspendplan` and `book_pagegenerateufrmodal`.
Don't review, extend or count them as dependencies.

## Terminology

- **Appropriation:** the first 4 characters of a Fund's name (`2060D2700` → `2060`).
- **State Swap Part**, never "Leg": one `book_swapitem`. The sending state sends one amount per funded line; only the
  receiving state can split it. Both Funds need the same appropriation and Fiscal Year (FY27+).
- **Realignments** are **National** (NPM initiates, no Prioritizations) or **State** (State PM initiates). Say "National"
  in user-facing text, but don't rename `Opr*` identifiers or the LOA/UFR "OPR" segment.
- **HQ** is the security role `Book - HQ` (formerly `Book - CSOR`); role checks must use that name. It covers more than
  CSOR and isn't a user-facing title. "CSOR" stays correct for the approval stage, its buttons and statuses, and
  `book_csordecision`.

## Read when needed

Read only what the task needs. For files marked **large**, search the headings and read one section.

| Working on | Read |
|---|---|
| Tables, fields, roles, approval flow | `Markdown/Domain.md` |
| pac CLI, solution export, file types, review checklist, realignment approval chains | `Markdown/Development.md` |
| Plugin steps, pipelines | `Markdown/Plugins/PLUGIN-REGISTRATION.md` (**large**, one `##` per area) |
| Manual registration still to do | `Markdown/Plugins/REGISTRATION-TODO.md` |
| UI standard | `Markdown/Design Documentation.md` (**large**) |
| UFRs | `2027 Process/2027 UFR.md` (**large**) |
| Spend plans | `2027 Process/2027 Spend Plan.md`, `Markdown/docs/SpendPlan*.md` |
| Realignments | `2027 Process/2027 Realignment.md`, `Markdown/docs/Realignment-FY27-Redesign.md` |
| Turn-Ins | `Markdown/docs/TurnIn-FY27-Redesign.md` |
| State Swaps | `Markdown/docs/StateSwap-FY27-Redesign.md` |
| Funded amount lock | `Markdown/docs/FundedAmountLock-Setup.md` |
| Form scripts | `Markdown/webresources/WIRING.md` |

Older docs may cite paths from before the move into `Markdown/`: if `docs/X` or `Plugins/X.md` is missing, look for it
under `Markdown/`.
