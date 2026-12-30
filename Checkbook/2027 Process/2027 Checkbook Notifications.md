# FY2027 Checkbook Notifications

Status: **concept only (2026-12-29).** Nothing is designed, decided or built. Last updated 2026-12-29

Goal: one general notification process for all of Checkbook, in place of a separate flow for each event.

Related: [2027 UFR.md](2027%20UFR.md) · [2027 Realignment.md](2027%20Realignment.md)

---

## Events to cover

Add a row here whenever a process needs a notification.

| Process | Event | Who should know | Useful content | Today |
|---|---|---|---|---|
| State UFR | State sends it forward | NPM | State's comment (`book_stateprocessstatecomment`) | Nothing |
| State UFR | NPM returns it to the State | State | NPM's comment (`book_stateprocessnpmcomment`) | Nothing |
| State UFR | NPM rejects it | State | NPM's comment | Nothing |

Until this exists, the comments show only on the UFR itself, so users have to open it to see them.

## What exists today

From the solution export in `src/ARNGCheckbook/Workflows`. The first four create in-app notifications.

| Flow | Sent when | State in the export |
|---|---|---|
| *Notifications - Distribution Sent* | A Distribution gets its entry document number | On |
| *Notifications - Funded Amount Altered* | A Prioritization's funded amount changes | On |
| *Notifications - Realignment Created* | A Realignment is created | On |
| *Notifications - Turn-in Created* | A Turn-In is created | On |
| *Checkbook - Daily Awaiting BE Approval Email* | Weekday mornings: one email listing what waits for the BE | Off |

## Open questions

- In-app, email, or both? Can users choose?
- Right away, or a daily summary?
- How are recipients found: role, State, Fund Center, record owner?
- Do the flows above move into the new process, or stay?
- Does it cover FY26 records?
