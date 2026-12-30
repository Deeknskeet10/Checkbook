# Repo map

Separate Power Platform projects that share one git repository:

| Folder | What it is | Instructions |
|---|---|---|
| `Checkbook/` | ARNG Checkbook: budget execution app. Most work happens here. | [Checkbook/CLAUDE.md](Checkbook/CLAUDE.md) |
| `LRC/` | Long Range Calendar: separate app, publisher and tooling | [LRC/CLAUDE.md](LRC/CLAUDE.md) |
| `Shared/` | Reusable PCF controls | [Shared/README.md](Shared/README.md) |

- Read the project's instructions before working in it. Don't carry conventions from one project to another.
- Skip when searching: `node_modules/`, `bin/`, `obj/`, `out/`, `package-lock.json`, `bundle.js`, `*.zip`, `*.msapp`,
  `Checkbook/pcf-reference/` (stale), `Checkbook/archive/`. Glob doesn't skip `node_modules`, so point it at a specific control's source folder.
