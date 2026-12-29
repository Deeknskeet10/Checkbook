# Shared PCF controls

Reusable controls that don't belong to one application. This folder doesn't depend on
`Checkbook/` or `LRC/`; it can be copied to another repository as is.

| Folder | Contents |
|---|---|
| `pcf/` | Control source, one buildable project per control |
| `solution/SharedControls/` | Solution project that packs the controls |
| `solutions/SharedControls.zip` | The zip to import (unmanaged, publisher `ARNGCheckbook`, prefix `book`) |

## Choice Chips

`book_SharedControls.ChoiceChips` edits a Choice or Choices column as selectable chips.

| Property | Type | Behavior |
|---|---|---|
| **Choice column** | Choice or Choices, bound | Multi-select is detected from the column. On a single-select column, picking a chip replaces the value and clicking the selected chip clears it. |
| **Select All** | Yes / No, default No | Yes shows a **Select all** box that selects or clears everything. Ignored on single-select columns. |
| **Prioritized** | Text | Comma-separated **labels**, e.g. `2024,2025`. They form the first block, in the order typed. Entries that aren't in the column are ignored. A label that contains a comma can't be prioritized. |
| **Row Height** | Whole number, 1 to 20, default 5 | Rows of chips shown in the normal section before it scrolls. Out-of-range numbers are clamped. A shorter list takes only the space it needs. |

Colors are CSS variables at the top of `pcf/ChoiceChips/ChoiceChips/css/ChoiceChips.css`.

## Build

In this repository, use the **Shared** tab of `Checkbook/devtools/build-extensions-gui.cmd`, or
run `Checkbook/devtools/Build-shared-extension.ps1`. Both install npm packages where needed,
raise the solution version, build, and write `solutions/SharedControls.zip`. The control
version is raised separately, with **+** in the GUI.

By hand:

```bash
cd pcf/ChoiceChips
npm install                  # once after a fresh clone
cd ../../solution/SharedControls
dotnet build -c Release      # writes solutions/SharedControls.zip
```

Before importing a change built by hand, raise `version` in `ControlManifest.Input.xml` (Dataverse keeps
the old bundle otherwise) and `<Version>` in `solution/SharedControls/src/Other/Solution.xml`.

## Another publisher prefix

The prefix comes from the `<Publisher>` block in `Solution.xml`, not from the control. Change
it there and rebuild. Dataverse treats the result as a **new** control, so forms that use
the `book_` one must be pointed at it.
