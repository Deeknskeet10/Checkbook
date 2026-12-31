# Checkbook Design Documentation

The design standard for every **PCF component** (`pcf/`) and **HTML Web
Resource** (`src/ARNGCheckbook/WebResources/`, `webresources/`) in ARNG
Checkbook. All new components, and any existing ones being restyled, follow
this document.

| | |
|---|---|
| **Baseline component** | Itemized Details Grid: [pcf/ItemizedDetailsGrid/ItemizedDetailsGrid/components/ItemizedDetailsGridApp.tsx](pcf/ItemizedDetailsGrid/ItemizedDetailsGrid/components/ItemizedDetailsGridApp.tsx) |
| **Visual + code reference** | [Design/checkbook-design-system.html](Design/checkbook-design-system.html): 8.5in, printable to PDF, has live samples, the HTML CSS kit, and the raw SVG icon library |
| **UI framework (PCF)** | Fluent UI v9 (`@fluentui/react-components`), `checkbookTheme` (= `webLightTheme` with brand `#046ce4`, §2), `makeStyles` |
| **UI framework (HTML)** | Plain HTML/CSS using the `checkbook-kit` style block from the reference HTML |
| **Version** | 1.11 (December 2026): **Selectable chip** for multi-select (§8). 1.10 (December 2026): **Priority** icon and icon-only column headers (§7, §10), white select-all box on the header band (§6.1). First used by `UnfundedRequestsGridOpr`. 1.9 (December 2026): **Page tabs** (§9), **Filter bar**, **Toggle filter** and HTML **Combo box** (§6.3), **Expandable row** (§7), Fund / PG / SAG chip hues (§8), HTML `cb-tag-label` class. First used by the BE Approval Queue mock-up (`Design/be-approval-queue.html`). 1.8: **Status banner** and **Waiting-for-data panel** named (§8), Spend Plan **Unallocated** chip and two Auto Distribute buttons (§7, §8). 1.7: **Datagrid** table type (§7) and the **Label | Value chip with a solid label** (§8). 1.6 (December 2026): inputs on a grey surface go white with a `#ddd` border (§6.1 exception). 1.5 (November 2026): three-tier tags (chip / status label / badge), no table legend, borderless numeric box at rest. 1.4: numeric box (grey fill, bold `$` / `#` prefix), Quantity subtype. 1.3: spacious tables, 11px bold uppercase headers, status pills. 1.2: money / currency inputs (§6.2). 1.1: brand blue `#046ce4`, checkbox / radio / switch restyled |

> **About the `Design/` folder**
> - `checkbook-design-system.html` is the **Checkbook** reference. Open it in a
>   browser, then use **Print / Save as PDF** (Letter) to get a handout.
> - `gaps-style-demo.html` comes from a different product. It is kept **only as
>   a format example** (one printable page that showcases each element). Do
>   **not** use its colors, fonts, or components in Checkbook.

When this document and the HTML reference disagree, **this document wins**. Fix
the HTML in the same change.

---

## 1. Principles

1. **Quiet chrome, loud data.** Borderless buttons inside tables, soft input fills, and muted
   context text. The figures and the user's edits are what stand out.
2. **Color carries meaning, never decoration.** Green = add/success, red =
   delete/error, blue = brand/interactive, grey = neutral. A color is never
   reused for a different meaning.
3. **Affordance on hover.** Inputs rest at a grey fill and turn white with a
   blue border on hover. Buttons outside tables carry a border at rest; every button
   tints with its own color on hover.
4. **State without layout shift.** Sticky header and totals stay put, disabled
   controls keep their size, and an action badge appears inline after the item
   name, in a cell that already wraps. Nothing jitters while a user works.
5. **Disabled = desaturated.** A disabled control keeps its color identity at
   0 saturation and 70% opacity, so users still recognize it.
6. **Tokens over hex.** PCF uses Fluent `tokens.*`. HTML uses `--cb-*`
   variables. A hex literal not listed in §2 is a review flag.

---

## 2. Color tokens

Use the **Fluent token** in PCF and the **CSS variable** in HTML. If a value
has no Fluent token, the literal is approved as-is. Keep these literals in a
shared `const` (see §9) instead of repeating them inline.

### Text & surfaces

| Role | CSS variable | Fluent v9 (PCF) | Value |
|---|---|---|---|
| Text | `--cb-text` | `tokens.colorNeutralForeground1` | `#242424` |
| Text secondary | `--cb-text-secondary` | `tokens.colorNeutralForeground2` | `#424242` |
| Text muted (context, meta, empty) | `--cb-text-muted` | `tokens.colorNeutralForeground3` | `#616161` |
| Surface / sticky header | `--cb-surface` | `tokens.colorNeutralBackground1` | `#ffffff` |
| Surface alt / totals row | `--cb-surface-alt` | `tokens.colorNeutralBackground2` | `#fafafa` |
| Row hover | `--cb-row-hover` | literal | `#fbfbfb` |
| Input resting fill | `--cb-input-fill` | literal | `#f7f7f7` |
| Button hover / pressed | `--cb-hover` / `--cb-pressed` | `colorSubtleBackgroundHover` / `…Pressed` | `#f5f5f5` / `#e0e0e0` |
| Divider / strong border | `--cb-border` / `--cb-border-strong` | `colorNeutralStroke2` / `colorNeutralStroke1` | `#e0e0e0` / `#d1d1d1` |
| Input hover border (2px) | `--cb-input-hover` | literal | `#b2c3f4` |
| Input on a grey surface: fill / resting border | `--cb-input-on-grey-fill` / `--cb-input-on-grey-line` | literal | `#ffffff` / `#dddddd` |
| Brand / focus | `--cb-brand` | `tokens.colorBrandBackground` (via `checkbookTheme`) | `#046ce4` |
| Brand hover / pressed | `--cb-brand-hover` / `--cb-brand-pressed` | `colorBrandBackgroundHover` / `…Pressed` | `#035fc9` / `#0350a9` |
| Brand light (§8 Approval process) | `--cb-brand-light` | `CB.brandLight` | `#78b6ff` — fill of a completed step |
| Brand dark (§8 Approval process) | `--cb-brand-dark` | `CB.brandDark` | `#104079` — text/icon on `brandLight` (4.9:1) |
| Inactive step (§8 Approval process) | `--cb-step-idle` | `tokens.colorNeutralBackground4` | `#f0f0f0` — text `colorNeutralForeground3` `#616161` (5.4:1) |

### Action & semantic

| Role | CSS variable | Fluent v9 (PCF) | Value |
|---|---|---|---|
| Add icon | `--cb-add` | literal | `#16ca92` |
| Delete icon + destructive label | `--cb-danger` | literal | `#9f151e` |
| Neutral icon (Refresh, Edit, Close…) | `--cb-icon-neutral` | literal | `#727272` |
| In-field icon (Search) | `--cb-icon-subtle` | literal | `#989898` |
| Load more / hover | `--cb-link` / `--cb-link-hover` | literal | `#5b9bd5` / `#2e5f8a` |
| Success text | `--cb-success-text` | `tokens.colorPaletteGreenForeground1` | `#0e700e` |
| Invalid-input border | `--cb-error` | literal | `#d13438` |
| Inline error text | `--cb-error-text` | `tokens.colorPaletteRedForeground1` | `#bc2f32` |
| Error / warning banner bg | `--cb-error-tint` / `--cb-warn-tint` | `colorPaletteRedBackground1` / literal | `#fdf3f4` / `#fff9e6` |

### Choice controls (checkbox / radio / switch)

| Role | CSS variable | PCF | Value |
|---|---|---|---|
| Checked fill, radio ring/dot, switch on, hover label | `--cb-brand` | `colorCompoundBrand*` (via `checkbookTheme`) | `#046ce4` |
| Unchecked checkbox / radio border | `--cb-control-line` | `CB.controlLine` | `#d9d9d9` |
| Control row hover background | `--cb-control-hover-bg` | `CB.controlHoverBg` | `#f1f6ff` |

### Tags: chip, status label, badge (§8)

| Role | CSS variable | PCF | Value |
|---|---|---|---|
| Chip border | `--cb-chip-line` | `CB.chipLine` | `#d1d5db` |
| Chip label / value | `--cb-chip-label` / `--cb-chip-value` | `CB.chipLabel` / `CB.chipValue` | `#4b5563` (7.6:1) / `#111827` (17.7:1) |
| `+N` border / text | `--cb-chip-more-line` / `--cb-chip-more-text` | `CB.chipMoreLine` / `CB.chipMoreText` | `#6b7280` / `#374151` (10.3:1) |
| Chip dot hues, in order | `--cb-hue-category` · `-qtytype` · `-class` · `-origin` · `-phase` · `-priority` · `-fundingmode` · `-lin` · `-country` | `CHIP_HUES` map | `#16a34a` · `#2563eb` · `#7c3aed` · `#d97706` · `#0d9488` · `#db2777` · `#4f46e5` · `#0891b2` · `#65a30d` |
| Chip dot hue, Fund Center | (not in the HTML yet) | `CHIP_HUES.fundCenter` | `#92400e` |
| Chip dot hues, funding attributes (v1.9) | `data-type=fund` · `pg` · `sag` | `CHIP_HUES.fund` / `.pg` / `.sag` | `#2563eb` · `#16a34a` · `#d97706` |
| Selectable chip fill, neutral / hover (v1.11) | `--cb-select-bg` / `--cb-select-bg-hover` | `CB.selectBg` / `CB.labelBgHover` | `#e0e0e0` with text `#424242` (7.6:1) / `#d3e6ff` with text `#104079` (8.1:1) |
| Saved / Error badge | `--cb-badge-saved` / `--cb-badge-error` | `CB.badgeSaved` / `CB.badgeError` | `#15803d` (5.0:1) / `#b91c1c` (6.5:1), white text |
| Label / hyperlink label fill, hover | `--cb-label-bg` / `--cb-label-bg-hover` | `CB.labelBg` / `CB.labelBgHover` | `#e8f2ff` / `#d3e6ff`, text `CB.brandPressed` `#0350a9` |
| Status success | `--cb-status-success-bg` / `-fg` | `STATUS.success` | `#e2fcdc` / `#14532d` (8.3:1) |
| Status warning | `--cb-status-warning-bg` / `-fg` | `STATUS.warning` | `#fef3c7` / `#78350f` (8.2:1) |
| Status danger | `--cb-status-danger-bg` / `-fg` | `STATUS.danger` | `#fee2e2` / `#7f1d1d` (8.2:1) |
| Status info | `--cb-status-info-bg` / `-fg` | `STATUS.info` | `#dbeafe` / `#1e3a8a` (8.5:1) |
| Status neutral | `--cb-status-neutral-bg` / `-fg` | `STATUS.neutral` | `#f3f4f6` / `#374151` (9.4:1) |

Every text color passes 4.5:1 on its fill. **Do not lighten any of them.**

### Numeric box (money / quantity)

| Role | CSS variable | PCF | Value |
|---|---|---|---|
| Box border | n/a | n/a | `transparent` at rest. Hover `#b2c3f4`, focus `#046ce4` |
| `$` / `#` prefix (bold) | `--cb-adornment` | `CB.adornment` | `#5c5875` (6.3:1 on the grey fill) |
| Focus halo | `--cb-focus-ring` | `CB.focusRing` | `rgba(4, 108, 228,.18)` |
| Invalid border / halo | `--cb-error` / `--cb-error-ring` | `CB.error` / `CB.errorRing` | `#d13438` / `rgba(209,52,56,.15)` |

### Table

| Role | CSS variable | PCF | Value |
|---|---|---|---|
| Header band | `--cb-table-head` | `CB.tableHead` | `#f7f7f7` |
| Row divider | `--cb-row-line` | `CB.rowLine` | `#f0f0f0` |
| Selected row | `--cb-row-selected` | `CB.rowSelected` | `#f5f9ff` |
| Idle sort chevrons | `--cb-sort-idle` | `CB.sortIdle` | `#8a8a8a` (3.2:1 on the header band) |
| Standard switch, false | `--cb-switch-off` | `CB.switchOff` | `#c8c8c8` |
| `goodbad` switch, true | `--cb-switch-good` | `CB.switchGood` | `#22b35e` |
| `goodbad` switch, false | `--cb-switch-bad` | `CB.switchBad` | `#e5484d` |

### Brand theme (PCF)

Fluent's `webLightTheme` brand is `#0f6cbd`. Every PCF wraps its UI in
`<FluentProvider theme={checkbookTheme}>` so primary buttons, focus, links and
checked controls pick up the softer `#046ce4`:

```tsx
import { webLightTheme, Theme } from "@fluentui/react-components";

const BRAND = "#046ce4", BRAND_HOVER = "#035fc9", BRAND_PRESSED = "#0350a9";

export const checkbookTheme: Theme = {
  ...webLightTheme,
  colorBrandBackground: BRAND,
  colorBrandBackgroundHover: BRAND_HOVER,
  colorBrandBackgroundPressed: BRAND_PRESSED,
  colorBrandBackgroundSelected: BRAND_HOVER,
  colorBrandForeground1: BRAND,
  colorBrandForeground2: BRAND_HOVER,
  colorBrandForegroundLink: BRAND,
  colorBrandForegroundLinkHover: BRAND_HOVER,
  colorBrandForegroundLinkPressed: BRAND_PRESSED,
  colorBrandStroke1: BRAND,
  colorBrandBackground2: "#e8f2ff",
  colorBrandBackground2Pressed: "#b3d4ff",
  // Checkbox, Radio and Switch read the "compound brand" tokens
  colorCompoundBrandBackground: BRAND,
  colorCompoundBrandBackgroundHover: BRAND_HOVER,
  colorCompoundBrandBackgroundPressed: BRAND_PRESSED,
  colorCompoundBrandStroke: BRAND,
  colorCompoundBrandStrokeHover: BRAND_HOVER,
  colorCompoundBrandStrokePressed: BRAND_PRESSED,
  colorCompoundBrandForeground1: BRAND,
  colorCompoundBrandForeground1Hover: BRAND_HOVER,
  colorCompoundBrandForeground1Pressed: BRAND_PRESSED,
};
```

> **Contrast:** white 14px text on `#046ce4` is about **4.9:1**, which passes
> WCAG AA's 4.5:1 for normal text. Keep primary-button labels semibold (600).
> Don't use `#046ce4` for long runs of body text.

**Retire these:** Fluent **v8** hex values are hardcoded across many current
PCFs and `book_stateSpendPlan.html`: `#605e5c`, `#323130`, `#a19f9d`,
`#edebe9`, `#f3f2f1`, `#a4262c`, `#0078d4`. Replace them with the v9 tokens
above when you next touch those files.

---

## 3. Typography

- **Family:** Segoe UI stack (`tokens.fontFamilyBase`). No other font — except
  the *proposed* abbreviated-money and summary-card text below, which uses
  `sans-serif`.
- **Sizes:** 10.5px action badges, **11px table headers**, 12px meta, chips and `+N`
  (`fontSizeBase200`), 13px status labels, **14px** body, cells and buttons (`fontSizeBase300`),
  20px dialog title.
- **Weight:** 400 normal (chip labels), **600** for emphasis (titles, totals,
  item names, chip values, status labels). **700 in only three places**: table
  headers (11px / 700 / UPPERCASE / `.05em`), action badges (10.5px / 700 /
  UPPERCASE / `.05em`) and the `$` / `#` prefix of numeric boxes (§6.2).
  Never 700+ anywhere else.
- **Numbers:** `fontVariantNumeric: "tabular-nums"`, right-aligned, currency
  via `value.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: 2 })`.
- **Copy:** Title Case for buttons and headers (*Add Items*, *Delete Selected*),
  sentence case for messages, counts in parentheses (*Itemized Details (24)*),
  and loading text ending in an ellipsis (*Loading Itemized Details…*).

### Abbreviated money & summary cards *(proposed — experimental)*

> **Status: trialled in SwapBuilder** (v0.2.9) **and PrioritizationFundingGrid's summary
> cards** (v0.2.26: Total TDP, Currently Funded, Withhold (Available)), both on request:
> `moneyShort()` and `MoneyCard` in their `designSystem.tsx`. PrioritizationSpendPlanGrid
> and the Spend Plan tables in the UfrApprovalProcess and UnfundedRequestsGridOpr dialogs use it too, on request. Don't add it to other controls
> until it is promoted out of "proposed". It is being trialled for readability on large
> amounts (e.g. a $1,667,707.16 total). SwapBuilder's interim rules: two decimals,
> under $1,000 shows the full amount, negatives as `-$1.25M`, and a value that
> rounds up to the next unit takes it (`$999,995` → `$1.00M`). Its cards use a white
> fill with a `colorNeutralStroke2` border, since they carry no success/danger meaning.

**BE Approval Queue amount cells** (mock-up): the abbreviation sits above the full amount
(`span.money-abbr`: 20px / 600 `monospace`, its own line; full amount 12px / 400). Same rounding rules as SwapBuilder.

**Money abbreviation.** Large amounts are shortened with a unit suffix:

| Suffix | Unit | Example |
|---|---|---|
| `T` | trillions (≥ 1,000,000,000,000) | `$1.25T` |
| `B` | billions (≥ 1,000,000,000) | `$2.40B` |
| `M` | millions (≥ 1,000,000) | `$1.67M` |
| `K` | thousands (≥ 1,000) | `$850.00K` |

- Abbreviated money text: **16px**, `font-family: sans-serif` (not monospace).
  Weight is inherited from its context (e.g. 600 in a totals row).
- Examples above show two decimals, taken from the mock-ups (`$850.00K`,
  `$1.67M`). The exact rounding rule, the sub-1,000 behaviour and negative
  values are **not yet decided**.
- The abbreviation is a reading aid, not the value: show the full amount
  (`$1,667,707.16`) alongside it, as in the card below.

**Summary card text.** Three styles for a cost summary card (e.g. *Withhold
(Available)* with `$850.00K` over `$850,000.00`):

| Part | Font size | Weight | Other |
|---|---|---|---|
| **Card title** | `var(--fontSizeBase200)` (12px) | 600 | `opacity: 0.8` |
| **Big money** (abbreviated) | 28px | 600 | `font-family: sans-serif` |
| **Small money** (full amount) | 16px | 400 | — |

**Compacted card** (`MoneyCard compacted`): for a panel header or a section's
heading row, where the full card is too tall. No frame or fill, right-aligned,
4px between lines:

| Part | Font size | Line height |
|---|---|---|
| **Card title** | 11px | 1.1 |
| **Big money** (abbreviated) | 18px | 1 |
| **Small money** (full amount) | 12px | 1 |

Weights, `opacity: 0.8` on the title and `sans-serif` on the big money are as above.

The cards keep the tinted fills of the existing stat cards (success / danger,
§8 colors; PCF: `MoneyCard tone="good" | "bad"`, neutral is white with a `colorNeutralStroke2` border). Since the text color on a tinted card is the dark shade of its
hue, the title's `opacity: 0.8` softens it without introducing a new color.

## 4. Spacing & shape

Scale: **2 · 4 · 6 · 8 · 10 · 12 · 16 · 24 px**.

| Where | Value |
|---|---|
| Component root | `padding: 8px` |
| Toolbar | `padding: 4px 2px 8px 2px`, button gap `8px`, title-group gap `10px` |
| Table cell | `padding: 12px 16px`, min row height `56px`, `max-width: 220px`. Header band `40px`, `padding: 0 16px`. Compact (dialogs only): `8px 12px`, `44px` rows |
| Empty state | `padding: 16px` |
| Radius | `4px` controls and badges · `6px` chips, `+N` and numeric boxes · `8px` dialogs · full pill for status labels · `50%` dots |
| Icons | `16px` in buttons (`20px` on `.larger`) · `16px` in search fields |
| Section | Collapsible and plain sections are flex columns with an **8px** gap (top and bottom). A **separator** adds 8px margin each side, so 16px on each side of the line (§8 *Separator*) |

---

## 5. Buttons

**Two standard rules.** They apply to every button unless a design directs otherwise.

| Where the button is | Classes | Resting look |
|---|---|---|
| **Outside a table row** (toolbars, panel headers, footers, message bars, dialogs, approval bars) | **bordered + colored-hover** | Border in the label color |
| **Part of a table** (row actions, expand chevrons, in-cell buttons, sortable headers, Load more, `+N` chips) | **colored-hover** only. Never add a border | No border |

Every button starts from `<Button appearance="subtle" size="small" icon={<XIcon />}>`
(dialog footers may keep `primary` / `secondary`).

### Button size

| Size | Spec | PCF |
|---|---|---|
| **Normal** (default) | 14px label, `padding: 8px 10px`, 16 × 16px icon, **8px** between icon and label | `buttonSize`, spread into every sized variant (`action`, `destructive`, `add`, `solid`) |
| **.larger** | The previous normal size: `padding: 10px 14px`, 20 × 20px icon, 6px gap | `buttons.larger`, merged after the variant |
| **.larger-1** | `.larger` + 10% (15.4px label, 22px icon) | Global CSS class in RealignmentBuilder (was `.larger-10`) |
| **minor-action** | 12px label, `padding: 6px 10px`, 16px icon | `buttons.minorAction` (below) |

The 8px icon gap is `column-gap` on the button, so an icon-only button stays centred.
Fluent's own icon margin (`margin-right` 4–6px on the icon slot) is zeroed in every
size rule (`marginLeft: 0, marginRight: 0` on `.fui-Button__icon`), so `column-gap`
is the **only** space between icon and label. Without that the real gap was 12–14px.
A button that sets no `column-gap` gets 0 gap, so give it one if it has an icon and a label.

### Button classes

| Class | Spec |
|---|---|
| **bordered** | 1px border in the same color as the label and icon, at rest, hover and pressed. The icon takes the label color |
| **colored-hover** | Hover background is a tint of the button's own color: 10% on hover, 18% pressed (`color-mix(in srgb, currentColor …, transparent)`). A blue button hovers blue-tinted, a red one red-tinted |
| **minor-action** | Smaller size for a button that adds or removes an item within the main component: `padding: 6px 10px`, 12px label, 16 × 16px icon container and icon. Size only: color, border and hover still follow the two standard rules. PCF: `buttons.minorAction`, merged last |
| **solid** | No border. Filled with the button color, white label and icon. Darker on hover (85% color + black), much darker pressed (62%). Brand blue by default; red for destructive. Filled `primary` dialog buttons count as solid and take no border |

A bordered button always gets colored-hover too, unless directed otherwise.

**Exception: approval bars** (the three Approval Process controls) are borderless
with colored-hover only, including their dialog Cancel / Close and the outcome
buttons. Confirm denial stays solid.

**When to use minor-action:** if a button adds or removes an item within the
main component (Split, remove a block or line), it is a minor action. Buttons
that act on the whole component (Save, Confirm, Approve, Refresh) keep the
standard size. Applied in SwapBuilder (Split, Remove) and PrioritizationFundingGrid
(**Allocate** in a row: bordered + colored-hover at minor-action size, brand blue).

```tsx
const buttons = useButtonStyles();
const bordered = borderedClass(buttons);          // bordered + colored-hover

<Button appearance="subtle" className={mergeClasses(buttons.action, bordered)} />          // outside a table
<Button appearance="subtle" className={mergeClasses(buttons.icon, buttons.redTone,         // in a table row
                                                   buttons.coloredHover)} />
```

`borderedClass(buttons, false)` gives the border alone. `solid` is
`buttons.solid`, plus `buttons.solidDanger` for red.

### Variants

| Variant | Use for | Spec |
|---|---|---|
| **Action** (default) | Toolbar commands | `buttons.action`: 14px `#242424` label, `padding: 8px 10px`, 16px icon before the label |
| **Add** | Add / Split | `buttons.add`: label and icon in `CB.addText` `#0f7a58` (the lighter add green is too faint for text) |
| **Destructive** | Delete / Remove / Clear | `buttons.destructive`: label in `#9f151e` with a red trash icon. **Always** confirm in a dialog. |
| **Icon-only** | Row actions, close, inline edit | `buttons.icon`, no label, **required** `aria-label` + `<Tooltip relationship="label">` (HTML: `title` + `aria-label`). Add `buttons.redTone` for delete so it tints red |
| **Primary** | Dialog confirm **only** | `appearance="primary"` (solid), one per dialog, rightmost |
| **Destructive confirm** | A dialog confirm that destroys or closes something (Confirm denial) | Primary shape filled `#9f151e` (hover `#861219`, pressed `#6e0f15`), white label + icon. Applied to the approval controls |
| **Secondary** | Dialog cancel/back **only** | `appearance="secondary"` + bordered, left of primary |
| **Load more** | Grid paging row | Full width, 40px, 600 weight 15px `#5b9bd5` → `#2e5f8a` on hover; colored-hover |

**Disabled (all variants):** `opacity: 0.7; filter: saturate(0); cursor: not-allowed`,
and no hover tint. Do **not** swap the color. The `filter` also greys out the
icon's hard-coded SVG fill, which a `color` change cannot reach.

```tsx
// Shared button styles (pcf/<Control>/…/styles or the shared module in §9)
toolbarButton: {
  ...buttonSize,                              // 14px, 8px 10px, 16px icon, 8px gap
  color: tokens.colorNeutralForeground1,
  ":disabled": { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" },
},
destructiveButton: {
  ...buttonSize,
  color: CB.danger,                          // #9f151e
  ":disabled": { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" },
},
```

```tsx
// Labeled action
<Button size="small" appearance="subtle" className={styles.toolbarButton}
        icon={<AddIcon />} disabled={dataset.loading} onClick={openAddDialog}>
  Add Items
</Button>

// Icon-only: tooltip + aria-label are mandatory
<Tooltip content="Delete Itemized Detail" relationship="label">
  <Button size="small" appearance="subtle" icon={<DeleteIcon />}
          aria-label="Delete Itemized Detail" onClick={() => setPendingRemove(row)} />
</Tooltip>
```

---

## 6. Inputs

| Rule | Spec |
|---|---|
| **Editable** | Fluent `appearance="filled-lighter"`, `backgroundColor: "#f7f7f7"`, `border: "2px solid transparent"`. On `:hover`, `#fff` background + `2px solid #b2c3f4` border (`!important` is needed to beat Fluent's own hover rule). |
| **Numbers** (other numerics: percent, rank, year) | **Money and quantity use the numeric box in §6.2 instead.** `type="number"`, right-aligned and tabular via the `input` slot, spin buttons hidden (`MozAppearance: "textfield"` + `::-webkit-*-spin-button { WebkitAppearance: none }`) |
| **Read-only** | No fill, no hover border, `cursor: default`, `tabIndex={-1}`. Long text uses a `readOnly` Textarea so it wraps and scrolls. |
| **Control locked** (`isDisabled`) | Render values as **plain muted text**, not disabled inputs |
| **Saving** | Commit on `onBlur` / `onOptionSelect`, never per keystroke |
| **Long reference lists** | `Combobox` (type-to-filter). Cap the listbox at `maxHeight: 200px`, `overflowY: auto`, and let option text wrap. |
| **Search** | `appearance="outline"`, `size="small"`, `contentBefore={<SearchIcon />}`, placeholder lists the searchable fields ("Search Item, Fund Center, Country, LIN") |
| **Widths** | Qty 80px · Amount 100px · Dropdown 100–160px (height 30px) · Comment 150–200px · Toolbar search 180–400px |

```tsx
editableField: {
  backgroundColor: CB.inputFill,             // #f7f7f7
  border: "2px solid transparent",
  ":hover": { backgroundColor: "#fff", border: `2px solid ${CB.inputHover} !important` },
},
```

**Exception: input on a grey surface.** A text input (including the §6.2
numeric box) placed on a **grey background**, such as a grey card or a grey
table cell, is **not** filled `#f7f7f7`. Grey on grey disappears, so the input
takes a **white `#ffffff` fill and a 1px `#ddd` border at rest** instead.
Hover (`#b2c3f4`) and focus (`#046ce4` + halo) are unchanged, and the
Invalid, Read-only and Disabled rules still apply. It applies to any surface
that is itself grey (roughly `#fafafa` and darker), not only `#f7f7f7`.

```tsx
inputOnGrey: {
  backgroundColor: "#fff",
  border: "1px solid #ddd",   // same key as the numeric box's border so mergeClasses replaces it
},
```

First used by the **Amount to move** card in RealignmentBuilder.

> **Warning: zebra tables.** Don't give a table alternating grey rows (zebra
> striping) without checking this exception first. Inputs in the grey rows would
> need the white-fill treatment above while inputs in the white rows keep the
> `#f7f7f7` fill, so the same field looks different row to row. That conflicts
> with the design standard's consistency. The standard table (§7) separates rows
> with hairline dividers and no stripes. If a design really calls for zebra
> striping, raise it with the design owner first and use it only for read-only
> tables with no inputs.

### 6.1 Checkbox, radio & switch

Light grey outline at rest, solid `#046ce4` when on. **On hover, the row gets
a soft `#f1f6ff` background and the label text turns blue**, and an unchecked
checkbox/radio outline turns blue too. See
the live samples in [the HTML reference §6](Design/checkbook-design-system.html).

| Control | Spec |
|---|---|
| **Checkbox** | 18px square, radius `4px`, 1.5px `#d9d9d9` border on white. Checked = `#046ce4` fill + white check. Mixed (select-all) = blue fill + white dash. **In a grid header** the unchecked and mixed box is filled **white** explicitly (Fluent leaves it transparent, so the `#f7f7f7` header band shows through); mixed there is a blue square on white. |
| **Radio** | 18px circle, 1.5px `#d9d9d9` border. Checked = 2px `#046ce4` ring + 11px blue dot. Groups stack vertically, 10px apart. |
| **Switch: standard** (no class) | 40×24 pill, 18px white knob inset 3px, with a soft shadow. **True = blue `#046ce4`, false = gray `#c8c8c8`.** |
| **Switch: `goodbad`** | Same shape. **True = green `#22b35e`, false = red `#e5484d`.** Use only when *both* states mean something (Valid / Invalid, Funded / Unfunded). Plain on/off settings use standard. |
| **Hover** | The whole row gets a `#f1f6ff` background, the label turns `#046ce4`, and an unchecked checkbox/radio border turns `#046ce4`. No hover effect when disabled. |
| **Label / row** | 14px `#242424`, 10px gap after the control. The row has `5px` padding and a `5px` radius, so the hover background frames control + label. Always give a visible label, or an `aria-label` inside grid cells. |
| **Disabled** | Same as buttons: `opacity: .7; filter: saturate(0)`, `cursor: not-allowed`. |
| **Switch vs checkbox** | A switch takes effect immediately (it saves on toggle). A checkbox is a selection or a form value that is saved later. |

**PCF:** Fluent's `Checkbox`, `Radio` and `Switch`, with `checkbookTheme` for
the blue plus these slot styles. They override Fluent's grey resting colors,
so they need `!important` in a few places.

```tsx
// Shared row: 5px padding, 5px radius, #f1f6ff on hover (none when disabled)
const choiceRow = {
  padding: "5px",
  borderRadius: "5px",
  transitionProperty: "background-color",
  transitionDuration: "120ms",
  ":hover": { backgroundColor: CB.controlHoverBg },
  ":has(input:disabled):hover": { backgroundColor: "transparent" },
} as const;

export const useChoiceStyles = makeStyles({
  // Root classes: row tints, label turns blue on hover, unchecked outline turns blue
  checkbox: {
    ...choiceRow,
    ":hover .fui-Checkbox__label": { color: CB.brand },
    ":hover .fui-Checkbox__input:enabled:not(:checked) ~ .fui-Checkbox__indicator": {
      borderColor: `${CB.brand} !important`,
    },
  },
  radio: {
    ...choiceRow,
    ":hover .fui-Radio__label": { color: CB.brand },
    ":hover .fui-Radio__input:enabled:not(:checked) ~ .fui-Radio__indicator": {
      borderColor: `${CB.brand} !important`,
    },
  },
  switch: { ...choiceRow, ":hover .fui-Switch__label": { color: CB.brand } },

  // Indicator slots
  checkboxBox: { width: "18px", height: "18px", borderRadius: "4px", border: `1.5px solid ${CB.controlLine}` },
  radioRing:   { width: "18px", height: "18px", border: `1.5px solid ${CB.controlLine}` },
  switchTrack: {
    width: "40px", height: "24px", border: "none !important",
    backgroundColor: CB.switchOff,          // false; Fluent's :checked rule applies the brand blue
    color: "#fff !important",               // knob
    padding: "0 3px",                       // knob inset 3px
    "& svg": { fontSize: "18px", width: "18px", height: "18px", filter: "drop-shadow(0 1px 2px rgba(0,0,0,.3))" },
  },

  // Switch subclass: true = green, false = red
  goodbad: {
    "& .fui-Switch__input ~ .fui-Switch__indicator": { backgroundColor: `${CB.switchBad} !important` },
    "& .fui-Switch__input:checked ~ .fui-Switch__indicator": { backgroundColor: `${CB.switchGood} !important` },
  },
});
```

```tsx
const c = useChoiceStyles();

<Checkbox label="Carbonara" className={c.checkbox} indicator={{ className: c.checkboxBox }} />

<RadioGroup value={fruit} onChange={(_, d) => setFruit(d.value)}>
  <Radio value="apple" label="Apple" className={c.radio} indicator={{ className: c.radioRing }} />
</RadioGroup>

<Switch label="Active" className={c.switch} indicator={{ className: c.switchTrack }} />                      {/* standard */}
<Switch label="Valid"  className={mergeClasses(c.switch, c.goodbad)} indicator={{ className: c.switchTrack }} /> {/* goodbad */}
```

**HTML:** wrap the input in its label so the whole row is hoverable and clickable:

```html
<label class="cb-checkbox"><input type="checkbox"><span>Carbonara</span></label>
<label class="cb-radio"><input type="radio" name="fruit" checked><span>Apple</span></label>
<label class="cb-switch"><input type="checkbox" role="switch" checked><span>Active</span></label>
<label class="cb-switch goodbad"><input type="checkbox" role="switch"><span>Valid</span></label>
```

### 6.2 Numeric inputs: Money (`$`) and Quantity (`#`)

Two subtypes of numeric input share one look and one behavior. In Dataverse
both are usually **Double** columns that store a plain number. The symbol is
part of the *box*, never part of the value.

| Subtype | Use for | Prefix |
|---|---|---|
| **Money** | any column the form calls Money, Currency or an amount (Requested, Validated, Funded, Obligated…). Checkbook only deals in US dollars. | `$` |
| **Quantity** | any count of items (Quantity, Qty Requested, # of Personnel…) | `#` |

See the live states in [the HTML reference, *Money & quantity*](Design/checkbook-design-system.html).

**The box** (both subtypes)

| Part | Spec |
|---|---|
| Box | 32px tall, **grey `#f7f7f7` fill** and **no visible border at rest** (1px transparent, so nothing shifts), the same as other editable inputs, **6px radius**, `0 10px` padding, 8px gap |
| Prefix | On the **left**. 14px, **bold (700)**, `#5c5875` (`--cb-adornment`), not selectable. Clicking it focuses the input. |
| Value | 14px `#242424`, **right-aligned**, `tabular-nums` |
| Hover | Fill turns white, border `#b2c3f4` |
| Focus | Fill white, border `#046ce4` + 3px halo `rgba(4, 108, 228,.18)` |
| Invalid | Border `#d13438` + 3px red halo until the next focus. PCF also sets the row **Error** badge (§8). |
| Disabled | `opacity: .7; filter: saturate(0)`, `#fafafa` fill |
| Width | Money 120–140px · Quantity 88–110px |

**Behavior**

| State | Money `$` | Quantity `#` |
|---|---|---|
| **Unfocused** | `1,250.50`: always 2 decimals, comma separators, negatives `-4,800.00` | `1,200`: comma separators, no forced decimals |
| **Focused** | Raw `1250.50` (or `1250`), **all text selected** for fast overwrite | Raw `1200`, all text selected |
| **Empty** | Muted `0.00` placeholder. Saves *null*, never 0. | Muted `0` placeholder. Saves null. |
| **Allowed** | Any number, rounded to cents | ≥ 0. Whole numbers unless the column allows decimals (`decimals` prop / `data-decimals`). Extra decimals are **invalid**, not rounded. |
| **Typing** | Only digits, `.` and `-` are kept. A pasted `$2,000` becomes `2000`. | Same |
| **Commit** | Blur or **Enter**, only if the number changed. **Esc** reverts. | Same |
| **Input type** | `type="text" inputMode="decimal"` | `type="text" inputMode="numeric"` (`decimal` if decimals allowed) |
| **Read-only / locked** | Plain text **`$1,250.50`**: the `$` joins the text, with no box | Plain text `1,200` |

`type="number"` is **not** used for either subtype. It can't show separators,
and `select()` doesn't work on it.

**PCF:** one shared `NumericInput` in `designSystem.tsx`, plus thin
`MoneyInput` / `QuantityInput` wrappers:

```tsx
type NumericKind = "money" | "quantity";

const fmt = new Map<string, Intl.NumberFormat>();
const nf = (min: number, max: number) => {
  const k = `${min}:${max}`;
  if (!fmt.has(k)) fmt.set(k, new Intl.NumberFormat("en-US", { minimumFractionDigits: min, maximumFractionDigits: max }));
  return fmt.get(k)!;
};
const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "$1,250.50": read-only text and totals (no box). */
export const formatMoney = (n: number | null) => (n === null ? "" : USD.format(n));
/** Unfocused text inside the box: "1,250.50" / "1,200". */
export const formatInBox = (kind: NumericKind, n: number | null, decimals: number) =>
  n === null ? "" : nf(kind === "money" ? 2 : 0, decimals).format(n);
/** Focused text: "1250.50" / "1200". */
export const rawNumber = (kind: NumericKind, n: number | null) =>
  n === null ? "" : kind === "money" && !Number.isInteger(n) ? n.toFixed(2) : String(n);
/** null = empty, NaN = invalid. */
export const parseNumber = (kind: NumericKind, text: string, decimals: number): number | null => {
  const c = text.replace(/[^0-9.\-]/g, "");
  if (c === "") return null;
  const n = Number(c);
  if (!Number.isFinite(n)) return NaN;
  const f = 10 ** decimals;
  if (kind === "quantity") return n < 0 || Math.round(n * f) / f !== n ? NaN : n; // reject, don't round
  return Math.round(n * f) / f;                                                    // money: round to cents
};

export const useNumericStyles = makeStyles({
  box: {
    backgroundColor: CB.inputFill,                        // #f7f7f7
    border: "1px solid transparent",                     // no border at rest
    borderRadius: "6px",
    minHeight: "32px",
    paddingLeft: "10px", paddingRight: "10px", columnGap: "8px",
    ":hover": { backgroundColor: "#fff", borderColor: `${CB.inputHover} !important` },
    ":focus-within": { backgroundColor: "#fff", borderColor: `${CB.brand} !important`, boxShadow: `0 0 0 3px ${CB.focusRing}` },
    "::after": { display: "none" },                       // hide Fluent's focus underline
    "& input": { textAlign: "right", fontVariantNumeric: "tabular-nums", paddingLeft: 0, paddingRight: 0 },
  },
  invalid: { borderColor: `${CB.error} !important`, boxShadow: `0 0 0 3px ${CB.errorRing}` },
  prefix: { color: CB.adornment, fontSize: "14px", fontWeight: 700, userSelect: "none" },
});

export interface NumericInputProps {
  value: number | null;
  onCommit: (value: number | null) => void;   // only called when the number changed
  onInvalid?: () => void;                     // e.g. set the row's "error" save state
  decimals?: number;                          // quantity only; money is always 2
  disabled?: boolean;
  className?: string;
  live?: boolean;                             // also commit each valid keystroke; Esc restores the focus-time value
  "aria-label"?: string;
}

export const NumericInput: React.FC<NumericInputProps & { kind: NumericKind }> = ({
  kind, value, onCommit, onInvalid, decimals, disabled, className, ...aria
}) => {
  const s = useNumericStyles();
  const dec = kind === "money" ? 2 : decimals ?? 0;
  const [focused, setFocused] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);
  const cancel = React.useRef(false);
  const justFocused = React.useRef(false);

  return (
    <Input
      {...aria}
      type="text"
      inputMode={kind === "money" || dec > 0 ? "decimal" : "numeric"}
      appearance="outline"
      className={mergeClasses(s.box, invalid && s.invalid, className)}
      contentBefore={<span className={s.prefix} aria-hidden="true">{kind === "money" ? "$" : "#"}</span>}
      disabled={disabled}
      placeholder={kind === "money" ? "0.00" : "0"}
      value={focused ? draft : formatInBox(kind, value, dec)}
      onFocus={(e) => {
        const el = e.currentTarget;
        setInvalid(false);
        setDraft(rawNumber(kind, value));
        setFocused(true);
        justFocused.current = true;
        requestAnimationFrame(() => {                    // after the raw value renders;
          if (el.ownerDocument.activeElement === el) el.select(); // select() also focuses, so a fast blur must win
        });
      }}
      onMouseUp={(e) => {                               // keep the click-focus selection
        if (justFocused.current) { e.preventDefault(); justFocused.current = false; }
      }}
      onChange={(_e, d) => setDraft(d.value.replace(/[^0-9.\-]/g, ""))}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") { cancel.current = true; e.currentTarget.blur(); }
      }}
      onBlur={() => {
        setFocused(false);
        justFocused.current = false;
        if (cancel.current) { cancel.current = false; return; }
        const n = parseNumber(kind, draft, dec);
        if (Number.isNaN(n)) { setInvalid(true); onInvalid?.(); return; }
        if (n !== value) onCommit(n);
      }}
    />
  );
};

export const MoneyInput: React.FC<Omit<NumericInputProps, "decimals">> = (p) => <NumericInput kind="money" {...p} />;
export const QuantityInput: React.FC<NumericInputProps> = (p) => <NumericInput kind="quantity" {...p} />;
```

```tsx
// In a grid row
<QuantityInput aria-label="Quantity" className={styles.qtyBox}
  value={row.quantity} onCommit={(v) => commit(row, "quantity", v)}
  onInvalid={() => setSaveState(row.recordId, "error")} />
<MoneyInput aria-label="Requested amount" className={styles.moneyBox}
  value={row.requestedAmount} onCommit={(v) => commit(row, "requestedAmount", v)}
  onInvalid={() => setSaveState(row.recordId, "error")} />

// Read-only and totals: plain text, symbol joins the text
<span className={styles.amountBodyRight}>{formatMoney(row.fundedAmount)}</span>
```

**HTML:** copy the `<script id="checkbook-numeric">` block from the reference
HTML together with the `checkbook-kit` style. It handles focus, blur, Enter,
Esc and paste for every `.cb-money` / `.cb-qty` input, including rows added
later. Use a `<label>` wrapper, so clicking the prefix focuses the input:

```html
<label class="cb-num" style="width:130px">
  <span class="cb-num-adorn" aria-hidden="true">$</span>
  <input class="cb-money" type="text" inputmode="decimal" data-value="1250.5" aria-label="Requested amount">
</label>

<label class="cb-num" style="width:96px">
  <span class="cb-num-adorn" aria-hidden="true">#</span>
  <input class="cb-qty" type="text" inputmode="numeric" data-value="12" aria-label="Quantity">
</label>
<!-- quantity with decimals: data-decimals="2" inputmode="decimal" -->

<script>
  // dataset.value holds the plain number ("" = empty); never read input.value
  el.addEventListener("cb-num-commit", (e) => save(e.detail.value));   // number | null
  el.addEventListener("cb-num-error",  () => flagRow(el));
  cbNum.set(el, 86000);                       // set from code
  cbNum.refresh(tableBody);                   // after building rows
  cell.textContent = cbNum.formatMoney(80000) // read-only: "$80,000.00"
</script>
```

> **`live`:** batch editors whose totals or Save button must track typing (Edit → Save
> grids, dialogs that reconcile sums) pass `live`, so the value commits on every valid
> keystroke instead of on blur. Without it, a Save button that enables on change can
> swallow the first click. Per-row autosave grids leave it off. See PrioritizationFundingGrid.

### 6.3 Filter bar, toggle filter & combo box *(v1.9)*

A screen that lists records from several places (a queue, a cross-record view) puts a
**filter bar** between its page tabs (§9) and its table. **Each page of the screen keeps its own
filters**: filtering one page never changes another, and switching back restores that page's values.

| Part | Spec |
|---|---|
| **Filter bar** | Column of rows, `12px 0` padding, 10px between rows. Each row wraps, `10px 20px` gap. HTML: `div.cb-filters` > `div.cb-filter-row` |
| **Filter** | A label and its control side by side, 8px gap. Label 12px / 600, `#424242`. Wrap both in a `<label>` (`label.cb-filter` > `span.cb-filter-label`) so clicking the label focuses the control |
| **Toggle filter** | Joined buttons in one 1px `#d1d1d1` frame, 4px radius, 1px divider between them. Each button is 30px, `0 12px`, 14px `#424242` on white. **Pressed** (`aria-pressed="true"`): fill `#0350a9`, white text at 600. A **white circle is always there**, so pressing never shifts the layout: the check inside is 10px wide with 1px padding (height auto, `viewBox="40 10 560 560"`, stroke width 100). Unpressed, the check is **transparent** and the ring is 1px `#d1d1d1`; pressed, the ring is white and the check brand blue `#046ce4`. The label reserves its bold width (`span[data-text]`). Hover (unpressed) `#f1f6ff` + blue text. **Each button is independent; none pressed = no filter** (all records). A value that doesn't apply to the current page is **disabled** (§5 disabled rule) with a `title` that says why. HTML: `div.cb-toggle[role=group]` > `button[aria-pressed]` |
| **Combo box** | A long reference list (OPR, Fund, Fund Center). The §6 editable input (`#f7f7f7`, hover white + `#b2c3f4`) with a 12px chevron button on the right. Typing filters the list. The list: white, 1px `#e0e0e0`, 8px radius, dialog shadow, 4px padding, `max-height: 200px`, scrolls; options 14px, `6px 8px`, hover `#f1f6ff`, the chosen one `#0350a9` / 600; option text wraps. First option is **"All <things>"** (clears the filter) and is also the placeholder. "No matches" in muted text. Keys: ↑ ↓ move, Enter picks, Esc closes and restores. Width 180px (220px for Fund Center). PCF: Fluent `Combobox`. HTML: `div.cb-combo` > `input.cb-input[role=combobox]` + `button.cb-combo-btn` + `ul.cb-combo-list[role=listbox]` |
| **Free-text filter** | The §6 search field (`cb-search`, Search icon), 400px, placeholder naming what it searches ("Search Requirement name or number"). Filters 200ms after typing stops |
| **Clear Filters** | **Destructive** bordered button with the Close icon: red `#9f151e` border, icon and text, red colored hover; `6px` top and bottom padding. On the **right** of the search row (`div.cb-filter-row.split`, `space-between`). Clears the current page only. **Hidden until a filter is set** |

---

## 7. Data grid

Tables are **spacious by default**: a soft header band, 56px rows, 16px side
padding, and hairline dividers instead of a heavy grid. **Header labels are
always small, bold and uppercase: 11px / 700 / UPPERCASE**, letter-spacing
`.05em`. Write the label in Title Case in code; CSS `text-transform` does the
uppercasing, so screen readers don't spell it out letter by letter.

| Part | Spec |
|---|---|
| **Scroll container** | `width: 100%`, `maxHeight: 560px` (~8 rows), `overflow: auto` (both axes) |
| **Table** | Fluent `<Table size="medium">`, `tableLayout: "auto"` (Fluent defaults to `fixed`, which clips cells) + `minWidth: 760px` |
| **Header** | 40px band, `#f7f7f7`, 8px rounded ends, no bottom border. Label 11px / **700** / UPPERCASE / `.05em`, `#424242`, `line-height: 16px` (set it: the host's is taller). Sticky `top: 0; zIndex: 2`. **Every header cell, in every table: `vertical-align: middle; padding: 0 12px;`** |
| **Sortable header** | Double-chevron Sort icon (12px, §10) **always visible** in `#8a8a8a`. The active direction's chevron darkens to `#242424` via `aria-sort`, and the label darkens on hover. Click handler on the header's **`button` slot**. Don't use Fluent's `sortDirection` prop, because it only draws an arrow on the active column. |
| **Icon header** | A narrow column may show a §10 icon instead of its label. **Priority** uses the 18px grey Priority (bar chart) icon. The header's button keeps the label as `aria-label` and `title`; the sort chevrons stay visible. The cells still show the value. |
| **Numeric columns** | Right-aligned body **and** header (`justifyContent: "end"` on the `button` slot). The sort chevron goes *before* the label. |
| **Row** | Min height **56px**, padding **`12px 16px`**, max-width 220px. Divider 1px `#f0f0f0`. **No zebra striping**: grey alternate rows conflict with the editable-input fill (see the §6 "input on a grey surface" warning). Hover `#fbfbfb`. **Selected** `#f5f9ff` (blue-tinted so `#f7f7f7` inputs stay visible). |
| **Identity (first) column** | Item name (600) with the action **badge** inline right after it, then the **chips** underneath, wrapping onto new lines (§8). Min width **300px**, enough for two chips side by side. This column wraps; other columns are `nowrap`, and context columns are muted. |
| **Status column** | One **status label** per row (§8). It is the column's sort and filter value. |
| **Record links** | `<Link as="button">` + `navigation.openForm(...)` |
| **Selection** | Leading 44px column. The header checkbox is tri-state (`"mixed"`) over **visible** rows. Checked rows get the selected background. Show "● Selected (N)" in the toolbar when N > 0. |
| **Row actions** | Last column, right-aligned, header **Actions**. Icon-only 30px buttons with 16px icons, in the order **Edit · Delete · More (⋯)**. More opens a `Menu` for anything else. Omit the column when read-only. |
| **Load more** | Sticky row `bottom: 52px`, td `padding: 0`, spans all columns. Only shown when `dataset.paging.hasNextPage`. |
| **Totals** | Sticky `bottom: -1px`, **52px** tall, 600 weight, `#fafafa`, 1px `#e0e0e0` top border. Totals must cover **all** records (fetched separately), not just the loaded page. |
| **Compact variant** | 44px rows, `8px 12px` padding, 34px header. **Only** for dialogs and pick-lists, never a main grid. |

```tsx
// Grid styles: spacious defaults
scrollContainer: {
  width: "100%", maxHeight: "560px", overflow: "auto",
  "& th": {
    height: "40px", padding: "0 16px",
    position: "sticky", top: 0, zIndex: 2,
    backgroundColor: CB.tableHead,                     // #f7f7f7
    color: tokens.colorNeutralForeground2,
    fontSize: "11px", fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.05em",
    borderBottom: "none",
  },
  "& th:first-child": { borderRadius: "8px 0 0 8px" },
  "& th:last-child":  { borderRadius: "0 8px 8px 0" },
  "& td": { height: "56px", padding: "12px 16px", maxWidth: "220px" },
  "& tbody tr": { borderBottom: `1px solid ${CB.rowLine}` },   // #f0f0f0 (Fluent default is darker)
  "& tbody tr:hover": { backgroundColor: CB.rowHover },
},
tableAutoLayout: { tableLayout: "auto", minWidth: "760px" },
rowSelected: { backgroundColor: `${CB.rowSelected} !important` }, // <TableRow aria-selected className=…>
totalsRow: {
  fontWeight: 600,
  "& td": { height: "52px", position: "sticky", bottom: "-1px", zIndex: 2,
            backgroundColor: tokens.colorNeutralBackground2, borderTop: `1px solid ${tokens.colorNeutralStroke2}` },
},
loadMoreRow: { "& td": { position: "sticky", bottom: "52px", zIndex: 2, padding: 0,
                         backgroundColor: tokens.colorNeutralBackground1 } },
sortIdle:   { "& path": { stroke: CB.sortIdle } },        // #8a8a8a
sortAsc:    { "& .up":   { stroke: tokens.colorNeutralForeground1 } },
sortDesc:   { "& .down": { stroke: tokens.colorNeutralForeground1 } },
```

```tsx
// Sortable header: Title Case label, CSS uppercases it; aria-sort drives the chevrons
<TableHeaderCell
  aria-sort={sortField === "item" ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}
  button={{ className: styles.sortableHeaderButton, onClick: () => toggleSort("item") }}
>
  Item
  <SortIcon className={mergeClasses(styles.sortIdle,
    sortField === "item" && (sortDirection === "asc" ? styles.sortAsc : styles.sortDesc))} />
</TableHeaderCell>
```

### Expandable row *(v1.9)*

A standard-grid row that opens a **detail panel** under it, for information that doesn't
fit a row (lines, items, parts, Itemized Details). The row stays a normal §7 row.

| Part | Spec |
|---|---|
| **Expand column** | First column, 44px, header empty (screen-reader text "Expand"). Holds an icon-only button (§5, no border) with the **Chevron right** icon; open, it rotates 90° to point down. `aria-expanded`, `aria-controls` = the detail row, `aria-label` / tooltip "Expand <name>" / "Collapse <name>" |
| **Click target** | The **whole row** toggles (`cursor: pointer`), except links and buttons inside it. Keyboard users use the chevron button |
| **Open row** | Keeps its own background; its bottom divider is hidden so row and panel read as one block |
| **Detail row** | One cell spanning every column. Fill `#fafafa` (`colorNeutralBackground2`), padding `4px 16px 16px 60px` (lines up under the identity column), no hover. Content is a column with 12px gaps |
| **Meta line** | A wrapping row of label/value pairs (Fiscal Year, Submitted by, Remarks…): 12px, label muted `#616161`, value 600 `#242424`, `6px 28px` gap |
| **Detail block** | A white card on the grey panel: 1px `#e0e0e0`, 8px radius, `12px 16px` padding, 14px / 600 title with the count in parentheses ("Lines (2)"). Holds a **compact** grid (§7) with its own totals row. Nested header and totals are **not sticky** |
| **Several open** | Allowed. Open rows stay open through sorting and filtering |

HTML: `tr.cb-expandable[.is-expanded]` + `td.exp` > `button.cb-btn.cb-btn-icon.cb-expand-btn`, then
`tr.cb-detail-row` > `td[colspan]` > `div.cb-detail` > `dl.cb-detail-meta` + `section.cb-detail-block`.
PCF: render a second `TableRow` after the open row with one `TableCell colSpan`.

### Row selection & mass Approve / Deny *(v1.9)*

For an approval queue, where one person decides many records at once. First used by the BE Approval Queue mock-up.

| Part | Spec |
|---|---|
| **Checkbox column** | First column (`th.sel` / `td.sel`, 44px), §6.1 checkbox. The header box selects every **visible** row and shows mixed when only some are selected. Selected rows `#f5f9ff` (`tr.is-selected`). Clicking the cell never expands the row. Each page keeps its own selection |
| **Bulk bar** | §9 toolbar above the grid, **always shown** so nothing shifts: "N selected · total amount" left; **BE Approve** (`cb-btn-approve`, green `#107c10`, check-circle icon) and **Deny** (`cb-btn-danger`, X icon) right, 6px top and bottom padding. **Disabled until something is selected** |
| **Confirm** | Both open a dialog that names the count and lists each record, its amount and the total. **Deny** adds an optional reason (`book_denialreason`) and uses the destructive confirm (§5) |
| **Safety** | Actions apply only to rows that are selected **and** visible under the current filters |
| **Result** | Decided records leave the queue; the bulk bar says "N Turn-Ins approved / denied" |

### Datagrid (table type)

A second table type for grids whose main job is **typing numbers into many
cells at once**, such as the Spend Plan (12 months × Planned / Actual). It
reads like a spreadsheet: compact, no row dividers, and the grey input *is* the
cell. Standard grids (everything above) stay spacious; use a Datagrid only
when a screen is mostly editable cells.

| Part | Spec |
|---|---|
| **Table** | **`border-collapse: collapse`**. (A collapsed table ignores `border-radius`, so the header band has square ends here, unlike the standard grid.) |
| **Text** | **13px** body. Header labels keep the §7 look (11px / 700 / UPPERCASE) in **32px**-tall cells. |
| **Column header** | A table with **one** block of rows takes a normal `thead` band (`#f7f7f7`). A table of **sections** (several sub-tables) has **no table-wide header**: each section repeats its column headings as the **first row under its section row**, with **no background color** and an **empty first cell** (the label column). A collapsed section hides its headings with its rows. |
| **Row** | **32px**, no divider lines, no hover fill, **no zebra** (§6 warning) |
| **Editable cell** | The **current editable input look (§6)**: `#f7f7f7` fill, `2px solid transparent` input border; hover white + `#b2c3f4`; focus white + `#046ce4` + a halo. The box **fills the whole cell**: `td` padding `0`, input `width: 100%`, `height: 32px`, **radius 0**, halo **inset** so it can't spill onto neighbours. The **`td` has `border: 1px solid #ddd`**: with collapsed borders, neighbouring editable cells share that one line, so there is **no margin** between them. |
| **Non-editable cell** | **White background, `border: none`**, `0 6px` padding. A locked cell (§10 Lock icon), a Total and a Variance are non-editable. |
| **Currency cells** | **Every** currency cell, editable or not, shows the **bold `#5c5875` `$` on the left** and the number right-aligned, as in the §6.2 money input (`1,250.50`, negatives `-4,800.00`). Editable cells draw the `$` over the cell, and clicks pass through to the input. |
| **Empty cells** | **Blank**, never an em dash. A read-only cell with no value shows nothing (no `$`). An editable cell with no value shows the muted `0.00` placeholder. |
| **Label (first) column** | **Narrow**: as wide as its longest label (72px for Planned / Actual / Variance). Pinned left (`position: sticky; left: 0`) with an opaque white fill. |
| **Number columns** | min width **112px** (fits `$ 9,999,999.99` at 13px), right-aligned, `tabular-nums`. The Total column is 124px, 600 weight. |
| **Section row** | A full-width row with the title and chips. Its content is `position: sticky; left: 8px` so the title stays visible while the months scroll. |
| **Collapsible section row** | Chevron toggle (`aria-expanded`) + title + chips. **White background, `border-top: 1px solid #ddd`**, padding `4px 8px 8px`. The **whole row is the click target** (the toggle button's own click bubbles to the row, so keyboard use still works), `cursor: pointer`, and **hover tints the whole row light blue** (`#f1f6ff`), not just the title. |
| **Auto Distribute row** | Spend Plan only. A row directly **above a section's month header** (white, no border), pinned to the visible area. Its **blue bordered** buttons (Split Two icon + text; text, icon and border `#046ce4`, tinted hover) sit on the **right**; a **Status banner** (§8), when there is one, sits on the **left**. Results are unsaved edits (Save / Discard). |
| **Auto Distribute Planned** | Shown while Planned is **not complete**. Splits **Unplanned** (Funded − Planned) equally across the empty, still-editable Planned cells, in cents, leftover cents on the last month. With Unplanned at 0 it fills them with 0. **Disabled** when no empty month is left, or Planned is over Funded. A typed 0 counts as filled |
| **Auto Distribute Adjusted** | Shown once Planned is **complete**. Splits **Unallocated** (Planned − sum of Adjusted) equally across the **empty (cleared)** Adjusted cells that have not ended. A typed 0 counts as filled. **Disabled** when no cell is empty or nothing is unallocated |
| **Toolbar Save / Discard** | Spend Plan grids: **Save** is a **blue outline** button (white fill; text, Save icon and border `#046ce4`). **Discard Changes** is a **red outline** button (destructive colour, Undo icon). Both disabled until there are unsaved edits |
| **Table width** | `table-layout: fixed` with a `<colgroup>` (72 / 12 × 112 / 124px) and `min-width: 1540px`, so the width comes from the columns and stays the same with every section collapsed. |
| **Money behavior** | §6.2: unfocused `1,250.50`, focused raw value with all text selected, Enter / blur commits, Esc reverts, empty saves null. |

```tsx
// Datagrid cell: the §6 editable input, as large as its <td>
input: {
  display: "block", width: "100%", height: "32px", boxSizing: "border-box", padding: "0 6px 0 18px", // 18px clears the "$"
  backgroundColor: CB.inputFill,                    // #f7f7f7
  border: "2px solid transparent", borderRadius: 0,
  fontSize: "13px", textAlign: "right", fontVariantNumeric: "tabular-nums",
  ":hover": { backgroundColor: "#fff", borderColor: CB.inputHover },
  ":focus": { backgroundColor: "#fff", borderColor: CB.brand, boxShadow: `inset 0 0 0 2px ${CB.focusRing}` },
},
table:  { borderCollapse: "collapse", fontSize: "13px" },
td:     { height: "32px", padding: "0 6px", backgroundColor: "#fff", border: "none" },
tdEdit: { height: "32px", padding: 0,       backgroundColor: "#fff", border: "1px solid #ddd" },
```

Style cells with explicit classes (`td` / `tdEdit` / label / section), not
table-level `td` selectors, so section rows can override them. First used by
the **Spend Plan** grids (PrioritizationSpendPlanGrid, RequirementSpendPlanGrid, UfrSpendPlanGrid):
`GridMoneyInput` and `MoneyText` in each control's `dataGrid.tsx`. Promote them
into `designSystem.tsx` the next time the baseline is synced.

## 8. Tags: chips, status labels, badges · feedback

The items table uses **three kinds of tag, one system**. Each tier has its
own look, so a glance says which kind you're reading. **Never mix the tiers**:
no tinted chips, no outlined statuses, no icons on chips. See them live in
[the HTML reference §8](Design/checkbook-design-system.html).

| Tier | Means | Look | Icon | Where |
|---|---|---|---|---|
| **Chip** | what it *is* | neutral / outlined | **never** (a dot is not an icon) | under the item name. Static, optional, never sortable or clickable |
| **Status label** | where it *stands* | tinted | **always** | its own column. The filter and sort value |
| **Label** | what it *is*, as plain text (e.g. a TDC) | brand-blue tint | **never** | its own column. Static, not clickable |
| **Hyperlink label** | a *link* to a related record | brand-blue tint | **always** (link icon, left) | its own column. Always opens in a **new tab** |
| **Badge** | what just *happened* | solid | **always** | inline after the item name, only while an action result is pending. Clears itself |

### Chip: "Label: Value"

- One chip = one **Label: Value** pair: 24px tall, 6px radius, white fill,
  1px `#d1d5db` border, `0 8px` padding, 12px text, 6px gap.
- Label 400 `#4b5563`. Value **600** `#111827`.
- An **8px dot** before the label is a *scanning aid only*, since the label
  carries the meaning. The dot is `aria-hidden` (HTML: drawn with `::before`).
  Use **one type-to-hue map**, in this order: Category `#16a34a` · Qty Type
  `#2563eb` · Class `#7c3aed` · Origin `#d97706` · Phase `#0d9488` · Priority
  `#db2777` · Funding Mode `#4f46e5` · LIN `#0891b2` · Country `#65a30d` · **Fund blue `#2563eb` ·
  PG green `#16a34a` · SAG orange `#d97706`** (v1.9). New attribute types get the next hue added to the map,
  never an ad-hoc color.
- **Fund / PG / SAG chips** on a record that moves money (Turn-In, Realignment, State Swap): one
  chip per attribute. Several values are joined (`SAG: 113, 131`); a move that changes the value
  reads **from → to** (`SAG: 113 → 131`, `PG: G8 → G8, G1`). Always three chips, so no `+N`.
- Chips sit under the item name and **wrap onto a new line**. Never one chip per line.
- **At most 3 chips.** With more than 3, show the first 2 plus a **+N**
  button: 24px, dashed 1px `#6b7280` border, white, 12px / 600 `#374151`,
  `aria-label="N more attributes"`. It opens a popover listing the rest as
  full chips. Esc or an outside click closes it.
- **No table legend.** Chips label themselves, so remove the old top-right legend.
- **Money summary chips (Spend Plan):** a section's money figures are standard chips,
  not a new kind. The dot hue says which figure it is, using the same hexes as the
  map above: **Planned** green `#16a34a`, **Funded** blue `#2563eb`, **Unplanned**
  orange `#d97706`. **Unplanned = Funded − Planned**, and the chip is **hidden when it
  is 0** (a negative amount, Planned above Funded, still shows). Values use the §3
  abbreviation (`$22.13M`, `$474.00K`), and the tooltip carries the full amount. PCF:
  `FundingChips` in the Spend Plan grids' `dataGrid.tsx`.
- **Unallocated** (PrioritizationSpendPlanGrid): **Planned − sum of Adjusted**, same
  orange dot. It takes Unplanned's place once Planned is complete, and is hidden when 0.
- **Warning label** ("Not created yet"): a text-only pill, `#fef3c7` / `#78350f`,
  24px, 11px / 600, no icon. It is not a status label.

### Label | Value chip with a solid label *(variant, not currently used)*

A chip variant for **summary figures**, where the value matters more than the label.
The Spend Plan grids tried it (December 2026) and went back to the standard chip above. One chip per figure (two
figures = two chips), never one chip holding both. It keeps the chip's size
(24px tall, 6px radius, 12px text), has **no dot**, and splits into two parts:

| Part | Spec |
|---|---|
| **Label** | **Solid fill** (brand `#046ce4`) with **white** text, weight 400, `0 8px` padding. White on `#046ce4` is 4.9:1 (AA). |
| **Value** | White fill, weight **600**, `#111827`, `0 8px` padding |
| **Border and divider** | The chip's 1px outer border **and** the 1px line between label and value are one **lighter shade of the label fill**: `color-mix(in srgb, #046ce4 35%, #fff)` |

- Money values use the **§3 abbreviation** (`T` / `B` / `M` / `K`, two decimals,
  `moneyShort()`), and the chip's `title` carries the **full amount**
  (`$22,132,589.23`), since the abbreviation is only a reading aid.
- The fills never change with state. A value that breaks a rule (Planned above
  Funded) turns its **text** `#d13438`; the label stays solid.
- This is a different tier from the outlined chip above (which is neutral and
  says what something *is*); use it for figures, not attributes.
- PCF: `PairChip` in `dataGrid.tsx` (Spend Plan grids).

### Selectable chip (multi-select) *(v1.11)*

For picking **any number** of short options. It is a **control, not a tag**, so the
three-tier rules above don't apply to it. Never use it to display an attribute.

| State | Background | Text | Icon |
|---|---|---|---|
| **Neutral** | gray `#e0e0e0` | dark gray `#424242` (7.6:1) | white circle |
| **Hover** | light blue `#d3e6ff` | dark blue `#104079` (8.1:1) | white circle |
| **Selected** | brand `#046ce4`, hover `#035fc9` | white (4.9:1) | white checkmark, no circle |
| **Disabled** | same look at `opacity: .7; filter: saturate(0)`, no hover change | | |

- 32px tall, full pill radius, **no border**, padding `0 14px 0 10px`, 14px / **600**
  text, 16px icon, 8px gap inside and between chips. Chips wrap.
- The icon slot and the font weight never change, so selecting doesn't move the neighbors.
- Each chip is a native checkbox inside a `<label>`: Tab moves, Space toggles, and focus
  shows a 2px `#046ce4` ring. Name the group with `role="group"` and `aria-label`.
- HTML: `cb-select-chip` (no script needed). PCF: `SelectChip` (below).

### Status label

Tinted pill: 24px tall, full radius, `0 12px` padding, 11px / **600**, 6px
gap, **14px icon always**. The text is the dark shade of its hue. It also has a
**1px border a shade darker than its fill** (`color-mix(in srgb, <text> 28%, <fill>)`),
so the pill stays visible on an off-white background. Map states by meaning,
never by taste:

| Variant | Meaning | Fill / text | Icon | Example |
|---|---|---|---|---|
| `success` | done, funded, approved | `#e2fcdc` / `#14532d` | check-circle | Funded |
| `warning` | pending, in progress | `#fef3c7` / `#78350f` | clock | Pending |
| `danger` | unfunded, rejected, refunded | `#fee2e2` / `#7f1d1d` | dashed circle | Unfunded |
| `info` | in review, submitted | `#dbeafe` / `#1e3a8a` | dot-circle | In Review |
| `neutral` | draft, closed | `#f3f4f6` / `#374151` | minus-circle | Draft |

### Label (no icon)

A **status label's shape without the icon** — for a fixed attribute of the
record that is not a state, such as a TDC. 24px tall, full radius, `0 10px`
padding, 11px / **600**, fill `#e8f2ff` (`CB.labelBg`), text `#0350a9`
(`CB.brandPressed`, ≈6.8:1 on the fill). Long text ellipsizes inside the pill and
the full text goes in `title`. Component: `TagLabel`.

### Hyperlink label

The **Label plus a 12px link icon on its left** (`currentColor`, SVG Repo
"External Link", Mt Web Interface Icons by moneytree, **Public Domain**), rendered as a `<button>`. Use it when clicking opens a
related record. It **always opens in a new tab** (`navigation.openForm` with
`openInNewWindow: true`), so the user keeps their place in the grid; the icon
is the promise of that. Hover fill `#d3e6ff` (`CB.labelBgHover`); keyboard
focus shows a 2px `#046ce4` ring; `aria-label` = "<text> (opens in a new tab)".
Component: `HyperlinkLabel`. Use `TagLabel` instead when the record has no
link target.

### Record link

The **full name of the record picked in a combo box**, as a link directly under
that box: `#1e3a8a` (`CB.recordLink`), 600, underlined, with the link icon on its
**right**. It is a real `<a href>` to the record's main form and opens in a new
tab. Font size follows its context (16px as a block title). Component:
`RecordLink`. Used for Prioritizations and Requirement Fundings in the
Realignment and Turn-In builders; Prioritization Funding stays plain text.

### Note cell: long free text in a grid

Comments don't get an inline Textarea in a row. The cell is a **read-only
preview capped at 120 × 50px** (11px, line-height 1, no resize, overflow
hidden) and the **whole box is clickable**. A **20px brand-blue (`#046ce4`)
rounded square (6px radius) with a white 12px icon** sits at its bottom-right
and says what clicking does:

| Text is | Icon | Tooltip |
|---|---|---|
| read-only | magnifier | "More" |
| editable (and the form is not locked) | pencil | "Edit" |

Clicking opens a **480 × 300px modal** (18px padding, 15px / 600 title) with a
**drop shadow and no dimming backdrop** — Power Apps' own page chrome makes a
dark overlay look awkward. (A transparent backdrop stays in place to block the
form behind it and catch "click outside to close".) It holds a Textarea
(min-height 120px, 13px, `0.5rem` padding) that is
**white** when read-only and **grey `#f7f7f7`** when editable, with **[Save]**
(editable only, enabled once the text changed) and **[Close]**. Save commits
and closes. Close, Esc or a backdrop click closes it, but with unsaved edits
the footer first asks "Close without saving your changes?" (**Keep editing** /
**Close without saving**). Component: `NoteCell`.

### Badge: action result

- Rendered **only** while a row has a pending action result. While saving,
  show a 12px spinner (`role="status"`, `aria-label="Saving"`) in the same spot.
- Sits **inline right after the item name**.
- Solid fill, white text: **Saved** `#15803d`, **Error** `#b91c1c`. 20px tall,
  4px radius, `0 6px` padding, 10.5px / **700** UPPERCASE, `.05em`
  letter-spacing, **12px icon always** (check / exclamation-in-circle).
- **Clears automatically:** Saved after 3 seconds. Error stays until the row's
  next save succeeds, and carries the tooltip "Save failed — re-check the value".

### Collapsible panel

A section that can be folded away. Use it for a large block inside a component
(SwapBuilder: **Sending** / **Receiving**, each Requirement Funding line being sent, and
a leg's **Allocate to** when it carries Itemized Details), not for a single field.

- **Frame:** `1px solid`, 8px radius, default color `var(--colorNeutralStroke2)`
  (`tokens.colorNeutralStroke2`). A colored panel (below) or the caller may override it.
- **Header (top banner):** grey `colorNeutralBackground2` bar (or the panel's color). Its
  **bottom-left and bottom-right radius is 0** while open; closed, all corners follow the
  frame. 52px min height, `8px 8px 8px 16px`
  padding, 14px / **600** title on the left. An optional **aside** sits right of the
  title (status labels such as **Pending fund allocation** / **Accepted**, or a money card). The
  **chevron on the right** (`ChevronIcon`: down when open, right when closed) is a
  32px `<button>` with `aria-expanded` / `aria-controls` and a colored hover. A click
  anywhere else on the bar also toggles, except on a control inside it. The header
  is not itself a button, so it can hold chips, cards and buttons.
- **Body:** `12px 16px 16px` padding, 8px gap. Actions that belong to the panel
  (such as **Confirm**) sit at the top of the body, left-aligned, not in the header.
- **Closed:** the body is hidden, **not unmounted**, so typed values and pickers
  keep their state.
- **Open by default.** Component: `CollapsiblePanel` (SwapBuilder so far).

#### Colored collapsible panels

Colors the banner and the frame together; the body stays white. Use a color only when it
tells panels apart or carries meaning. PCF: `<CollapsiblePanel tone="blue">` (`PANEL_TONES`).

| Tone | Banner background | Border color | Used for |
|---|---|---|---|
| Blue | `#e8f2ff` | `#c9daee` | SwapBuilder **Sending** |
| Aquamarine | `#e4fbf2` | `#c4e2d7` | SwapBuilder **Receiving** |
| Yellow | `#fff8e1` | `#ecdcaa` | *Defined, not used yet* |
| Green | `#edf9e9` | `#cbe3c3` | *Defined, not used yet* |
| Red | `#fdf0f1` | `#ecccd0` | *Defined, not used yet* |

### Separator

A **1px**, full-width line (`colorNeutralStroke2`) between groups inside a section, with
**8px margin top and bottom**. Sections are flex columns with an 8px gap, so the line sits
16px from the element above and 16px from the element below. Decorative
(`aria-hidden`). PCF: `Separator` (SwapBuilder `designSystem.tsx`); HTML: `.cb-separator`.

**Module footer:** a module's Confirm button goes at the **bottom**, below a separator,
with its hint text and error bar between the separator and the button (SwapBuilder:
*Send*, *Allocate*).

### Line section: name + money card (SwapBuilder)

Where a table row needs more room than a row gives (a line with its legs, a leg with
its picker and Itemized Details), drop the table header and lay each row out as a
section: **name (600) with its Label: Value chips** on the left, a **compacted money
card** on the right, vertically centered (§3 *Abbreviated money & summary cards*).
The card holds the amount the section is *about* (what the line is **Sending**, what
the leg is **Receiving**); context amounts such as the line's Funded go in a chip
(`FUNDED: $636.88K`, abbreviated, listed first). Sections are divided by the 1px
`#f0f0f0` row line, or are collapsible panels.

### Funded: before → after

In an Itemized Details table where an amount is entered against each detail, the
Funded cell shows the current amount and, **only when the entry is above zero**, the
change and the result underneath:

```
$1,143,960.00
(−$1.23)          ← change, colored
$1,143,958.77     ← new amount, colored, bold
```

| Side | Change | Color |
|---|---|---|
| Receiving (allocation) | `(+$x)` | green `CB.addText` `#0f7a58` |
| Sending (reduction) | `(−$x)` | blue `CB.brandPressed` `#0350a9` |
| Sending more than the detail's Funded | `(−$x)` | red `CB.danger` `#9f151e` (change and new amount) |

### Components (PCF)

Put these in `designSystem.tsx` and use them everywhere. **No inline styles per row.**

```tsx
// ── Tokens ───────────────────────────────────────────────────────────────
export const CHIP_HUES: Record<string, string> = {   // type → dot hue, in this order
  category: "#16a34a", qtyType: "#2563eb", class: "#7c3aed", origin: "#d97706", phase: "#0d9488",
  priority: "#db2777", fundingMode: "#4f46e5", lin: "#0891b2", country: "#65a30d",
};
export type StatusKind = "success" | "warning" | "danger" | "info" | "neutral";
export const STATUS: Record<StatusKind, { bg: string; fg: string; Icon: React.FC }> = {
  success: { bg: "#e2fcdc", fg: "#14532d", Icon: CheckCircleIcon },
  warning: { bg: "#fef3c7", fg: "#78350f", Icon: ClockIcon },
  danger:  { bg: "#fee2e2", fg: "#7f1d1d", Icon: DashedCircleIcon },
  info:    { bg: "#dbeafe", fg: "#1e3a8a", Icon: DotCircleIcon },
  neutral: { bg: "#f3f4f6", fg: "#374151", Icon: MinusCircleIcon },
};
// Status/badge icons use currentColor (paths: HTML reference §13), e.g.
// export const ClockIcon: React.FC = () => (<svg viewBox="0 0 640 640" aria-hidden="true">…</svg>);

const useTagStyles = makeStyles({
  chips: { display: "flex", flexWrap: "wrap", gap: "6px", marginTop: "6px" },
  chip: {
    display: "inline-flex", alignItems: "center", columnGap: "6px", height: "24px", padding: "0 8px",
    boxSizing: "border-box", backgroundColor: "#fff", border: `1px solid ${CB.chipLine}`, borderRadius: "6px",
    fontSize: "12px", fontWeight: 400, lineHeight: 1, whiteSpace: "nowrap", color: CB.chipLabel,
  },
  chipValue: { fontWeight: 600, color: CB.chipValue },
  dot: { width: "8px", height: "8px", borderRadius: "50%", flexShrink: 0 },
  more: {
    height: "24px", padding: "0 8px", backgroundColor: "#fff", border: `1px dashed ${CB.chipMoreLine}`,
    borderRadius: "6px", fontSize: "12px", fontWeight: 600, color: CB.chipMoreText, cursor: "pointer",
    ":hover": { backgroundColor: tokens.colorSubtleBackgroundHover },
  },
  popover: { display: "flex", flexWrap: "wrap", gap: "6px", maxWidth: "300px", padding: "10px" },
  badge: {
    display: "inline-flex", alignItems: "center", columnGap: "4px", height: "20px", padding: "0 6px",
    borderRadius: "4px", color: "#fff", fontSize: "10.5px", fontWeight: 700, textTransform: "uppercase",
    letterSpacing: "0.05em", lineHeight: 1, whiteSpace: "nowrap",
    "& svg": { width: "12px", height: "12px", flexShrink: 0 },
  },
  status: {
    display: "inline-flex", alignItems: "center", columnGap: "6px", height: "28px", padding: "0 12px",
    borderRadius: "999px", fontSize: "13px", fontWeight: 600, lineHeight: 1, whiteSpace: "nowrap",
    "& svg": { width: "14px", height: "14px", flexShrink: 0 },
  },
  itemName: { display: "flex", alignItems: "center", flexWrap: "wrap", gap: "4px 8px", fontWeight: 600 },
});

// ── Chip ─────────────────────────────────────────────────────────────────
export interface ChipData { type: keyof typeof CHIP_HUES | string; label: string; value: string }

export const Chip: React.FC<ChipData> = ({ type, label, value }) => {
  const s = useTagStyles();
  return (
    <span className={s.chip}>
      <span className={s.dot} style={{ backgroundColor: CHIP_HUES[type] ?? "#9ca3af" }} aria-hidden="true" />
      {label}: <span className={s.chipValue}>{value}</span>
    </span>
  );
};

/** Max 3 chips; with more, the first 2 + a "+N" button that opens a popover with the rest. */
export const ChipList: React.FC<{ chips: ChipData[] }> = ({ chips }) => {
  const s = useTagStyles();
  if (chips.length === 0) return null;
  const visible = chips.length > 3 ? chips.slice(0, 2) : chips;
  const rest = chips.slice(visible.length);
  return (
    <div className={s.chips}>
      {visible.map((c) => <Chip key={c.type} {...c} />)}
      {rest.length > 0 && (
        <Popover positioning="below-start">
          <PopoverTrigger disableButtonEnhancement>
            <button type="button" className={s.more} aria-label={`${rest.length} more attributes`}>
              +{rest.length}
            </button>
          </PopoverTrigger>
          <PopoverSurface className={s.popover} aria-label="More attributes">
            {rest.map((c) => <Chip key={c.type} {...c} />)}
          </PopoverSurface>
        </Popover>
      )}
    </div>
  );
};

// ── Selectable chip (multi-select) ───────────────────────────────────────
// Wrap in <div role="group" aria-label="…" style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>.
const useSelectChipStyles = makeStyles({
  chip: {
    display: "inline-flex", alignItems: "center", columnGap: "8px", height: "32px", padding: "0 14px 0 10px",
    boxSizing: "border-box", borderRadius: "999px", backgroundColor: CB.selectBg, color: tokens.colorNeutralForeground2,
    fontSize: "14px", fontWeight: 600, lineHeight: 1, whiteSpace: "nowrap", cursor: "pointer", userSelect: "none",
    ":hover": { backgroundColor: CB.labelBgHover, color: "#104079" },
    ":focus-within:has(input:focus-visible)": { outline: `2px solid ${CB.brand}`, outlineOffset: "2px" },
  },
  on: {
    backgroundColor: CB.brand, color: "#fff",
    ":hover": { backgroundColor: tokens.colorBrandBackgroundHover, color: "#fff" },
  },
  disabled: { opacity: 0.7, filter: "saturate(0)", pointerEvents: "none" },
  input: {
    appearance: "none", display: "grid", placeItems: "center", flexShrink: 0, width: "16px", height: "16px",
    margin: 0, border: "none", borderRadius: "50%", backgroundColor: "#fff", outline: "none", cursor: "inherit",
  },
  inputOn: {
    backgroundColor: "transparent",
    "::after": {
      content: '""', boxSizing: "border-box", width: "13px", height: "7px", marginTop: "-4px",
      borderLeft: "2px solid #fff", borderBottom: "2px solid #fff", transform: "rotate(-45deg)",
    },
  },
});

export const SelectChip: React.FC<{
  label: string; checked: boolean; disabled?: boolean; onChange: (checked: boolean) => void;
}> = ({ label, checked, disabled, onChange }) => {
  const s = useSelectChipStyles();
  return (
    <label className={mergeClasses(s.chip, checked && s.on, disabled && s.disabled)}>
      <input type="checkbox" className={mergeClasses(s.input, checked && s.inputOn)} checked={checked}
        disabled={disabled} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
};

// ── Status label ─────────────────────────────────────────────────────────
export const StatusLabel: React.FC<{ kind: StatusKind; children: React.ReactNode }> = ({ kind, children }) => {
  const s = useTagStyles();
  const { bg, fg, Icon } = STATUS[kind];
  return <span className={s.status} style={{ backgroundColor: bg, color: fg }}><Icon />{children}</span>;
};

// ── Badge (action result) ────────────────────────────────────────────────
export const Badge: React.FC<{ result: "saved" | "error" }> = ({ result }) => {
  const s = useTagStyles();
  const badge = result === "saved"
    ? <span className={s.badge} style={{ backgroundColor: CB.badgeSaved }}><BadgeCheckIcon />Saved</span>
    : <span className={s.badge} style={{ backgroundColor: CB.badgeError }}><BadgeAlertIcon />Error</span>;
  return result === "error"
    ? <Tooltip content="Save failed — re-check the value" relationship="description">{badge}</Tooltip>
    : badge;
};
```

```tsx
// Identity cell
<TableCell className={styles.firstCol}>
  <div className={tag.itemName}>
    <span>{itemDisplayName(row)}</span>
    {saveState[row.recordId] === "saving" && <Spinner size="extra-tiny" aria-label="Saving" />}
    {saveState[row.recordId] === "saved" && <Badge result="saved" />}   {/* cleared by a 3s timer */}
    {saveState[row.recordId] === "error" && <Badge result="error" />}   {/* cleared on next success */}
  </div>
  <ChipList chips={[
    { type: "category", label: "Category", value: ctx.category },
    { type: "qtyType",  label: "Qty Type", value: ctx.quantityType },
  ].filter((c) => c.value)} />
</TableCell>

// Status column
<TableCell><StatusLabel kind={statusKindFor(row)}>{row.statusName}</StatusLabel></TableCell>
```

### Approval process (chevron stepper)

> Used by `RealignmentApprovalProcess`, `TurnInApprovalProcess` and `StateSwapApprovalProcess`.
> Preview: `Design/checkbook-design-system.html` → §08 → *Approval process*.

One row of steps showing where a record is in its approval. **Steps touch: no gap
between them.** The row reads as one continuous bar, with the outer ends rounded.

| Part | Spec |
|---|---|
| **Row** | `display: flex`, **`gap: 0`**, `minHeight: 40px`, `width: 100%`. |
| **Step** | `flex: 1 1 0`, `minWidth: 160px`, `padding: 6px 24px 6px 20px`, icon + label, `columnGap: 8px`, label 14px / 600. Each step after the first has `marginLeft: -14px` so its notch meshes with the previous step's point — that is what removes the white wedge between steps. |
| **Middle step** | Chevron both ends: point on the right (14px), notch on the left (14px). Square corners. |
| **First step** | Point on the **right** only. Left edge is flat with **8px radius on the top-left and bottom-left** corners. |
| **Last step** | **No right-hand point**: right edge is flat with **8px radius on the top-right and bottom-right** corners. Keeps the notch on its left. |
| **Only one step** | A plain rounded rectangle (8px on all corners). |
| **Icon** | 20px SVG, **no border/ring on any state**. Exception: the **final "Completed" step** uses the **solid flag** (15 × 15px, `fill="currentColor"`, 2.5px side margin so it keeps the 20px footprint), in every state. Path: `flag-solid-icon.svg` (32 × 32 grid). The outline version `flag-icon.svg` is stored but not used yet. Rolled out to `RealignmentApprovalProcess` only; `TurnInApprovalProcess` and `StateSwapApprovalProcess` keep the dot until they are upgraded. |
| **Corner radius** | 8px, the same as table header ends (§7). |

**Step states**

| State | Background | Text + icon | Icon |
|---|---|---|---|
| **Inactive** (not reached yet) | `colorNeutralBackground4` `#f0f0f0` | `colorNeutralForeground3` `#616161` | small dot, `r="4"` |
| **Current** | brand blue `colorBrandBackground` `#046ce4` | white `#ffffff` | solid dot, **`r="6"`** (was `r="4"` inside a ring) |
| **Completed** | **`CB.brandLight` `#78b6ff`** | **`CB.brandDark` `#104079`** | solid circle `r="9"` with white check (unchanged) |

**Realignment step sets** (`RealignmentApprovalProcess`)

| Shape | Steps |
|---|---|
| National (RF-to-RF), FY27+, same Fund + SAG | Awaiting RI Approval → Awaiting CSOR Approval → Completed |
| National (RF-to-RF), FY27+, different Fund or SAG | Awaiting RI Approval → Awaiting CSOR Approval → Awaiting BE Approval → Completed |
| National (RF-to-RF), FY26 and earlier (or no fiscal year) | NPM Concurrence → BE Approval → Approved (previous chain, unchanged) |
| State (Prioritization), same Fund + SAG | State Approval → Approved (unchanged) |
| State (Prioritization), different Fund or SAG | State Approval → BE Approval → Approved (NPM Concurrence step removed, per leadership guideline) |

Approve buttons are labelled by stage: **State Approve**, **RI Approve**, **CSOR Approve**, **BE Approve**. All four are green (label and icon `#107c10`, transparent background, green tint on hover). Deny is unchanged. Once the realignment is Approved, the outcome overlay shows the solid flag instead of the check. RI, CSOR and BE can each deny; the reason is saved to `book_denialreason`. The
"NPM Concurrence" banner is hidden for now (`SHOW_NPM_CONCURRENCE_BANNER = false`).

**Approved / Denied** — once the outcome is final, keep the stepper but set **every
step to Inactive** (grey, small dot, no current step) and lay the **outcome
overlay** over it:

| Part | Spec |
|---|---|
| **Stage** | Wraps the stepper: `position: relative`, `minHeight: 160px`, stepper centred vertically. It **fills the whole panel**: negative margins cancel the panel's `12px 16px` padding, and `16px` side padding keeps the stepper in place. The bottom padding stays only when a message follows. |
| **Overlay** | Covers the stage at **50% opacity**: Approved success tint `#f1faf1`, Denied error tint `#fdf3f4`. `borderRadius` `borderRadiusMedium` (4px, same as the panel), content centred in a column, `rowGap: 4px`. |
| **Ring** | `60px` circle (`content-box`) with a `4px` border, holding a `50px` icon with `5px` margin (640 grid, `strokeWidth` 64, round caps). |
| **Label** | 18px / 600, "Approved" or "Denied". |
| **Colour** | Ring, icon and label: Approved success green `#107c10` (check); Denied `#d13438` (X). |
| **Denial Reason** | Denied only: a small secondary button (24px, 12px / 600, **no icon**) under the label. Opens a dialog on the same page titled "Denial Reason" with the reason text and one **Close** button. A denied State Swap adds a matching **Return to editing** button beside it. |
| **Nothing below** | A final state is only the stepper and overlay: no banner, sentence or button row under it. |

The label carries `role="status"`; the greyed stepper under the overlay is `aria-hidden`.
The shared component is `OutcomeStage` in each approval control's `components/ui.tsx`.

**Tokens to add** (shared `designSystem.tsx` / `CB`, and the HTML kit):

```tsx
export const CB = {
  // …existing
  brandLight: "#78b6ff", // completed step fill
  brandDark:  "#104079", // text + icon on brandLight — 4.9:1
} as const;
```

**Contrast:** `#104079` on `#78b6ff` = 4.9:1 (AA). White on `#046ce4` = 4.9:1 (AA), so keep
the label 600 weight.
`#616161` on `#f0f0f0` = 5.4:1.

**Geometry.** Round the corners with `borderRadius`, and shape the points/notches
with `clipPath`. The two combine (the background is rounded first, then clipped),
so no SVG shapes are needed. `P` = 14px:

```tsx
chevronRow: { display: "flex", alignItems: "stretch", minHeight: "40px", columnGap: 0 },
step: {
  display: "flex", alignItems: "center", columnGap: "8px",
  flex: "1 1 0", minWidth: "160px", padding: "6px 24px 6px 20px",
  fontWeight: 600, marginLeft: "-14px",
  backgroundColor: tokens.colorNeutralBackground4, color: tokens.colorNeutralForeground3,
  // middle: point right, notch left
  clipPath: "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%, 14px 50%)",
},
stepFirst: {
  marginLeft: 0, borderRadius: "8px 0 0 8px",            // top-left + bottom-left
  clipPath: "polygon(0 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 0 100%)",
},
stepLast: {
  borderRadius: "0 8px 8px 0",                           // top-right + bottom-right
  clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%, 14px 50%)",   // no right point
},
stepCurrent:   { backgroundColor: tokens.colorBrandBackground, color: "#fff" },
stepCompleted: { backgroundColor: CB.brandLight, color: CB.brandDark },
```

```tsx
// Icons (viewBox 0 0 20 20). No stroke/ring anywhere.
const IconCompleted = () => (<svg …><circle cx={10} cy={10} r={9} fill="currentColor" />
  <path d="M6 10.5l2.5 2.5L14 7" fill="none" stroke="#fff" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" /></svg>);
const IconCurrent   = () => (<svg …><circle cx={10} cy={10} r={6} fill="currentColor" /></svg>);   // was r=4 + ring
const IconInactive  = () => (<svg …><circle cx={10} cy={10} r={4} fill="currentColor" /></svg>);
```

The old 2px `outline` on the current step is **removed** (it would be clipped by the
`clipPath` anyway). Denied states are covered by decision 3. Mark the current step
`aria-current="step"`.

**Actions and messages under the stepper**

| Element | Spec |
|---|---|
| **Approve / Submit** | `appearance="subtle"`, Badge check icon (20px) on the left, label and icon brand blue `#046ce4` (hover `#035fc9`, pressed `#0350a9`), 14px / 600, `8px 10px`, 16px icon |
| **Deny** | Same shape as Approve with the X icon, label and icon `#9f151e` |
| **Fund Internal to OPR** (UFR; not used since 2026-12-31) | Same shape as Approve with the Dollar icon, label and icon brand blue `#046ce4` |
| **Validated but Unfunded** (UFR; not used since 2026-12-31) | Same shape with the Dollar crossed out icon, label and icon orange `#bc4b09` (hover `#a34107`, pressed `#8a3706`) |
| **Unsubstantiated / Reject** (UFR) | Same as Deny: X icon, `#9f151e` |
| **Dialog footer** | Secondary Cancel, then **Confirm denial** as a destructive confirm: solid `#9f151e` (hover `#861219`, pressed `#6e0f15`), white label and X icon (§5) |
| **Deny confirmation** | Deny always opens a dialog first: what denial does, an optional reason (editable textarea, saved to `book_denialreason`), Cancel / Confirm denial. The denied view shows the reason behind its Denial Reason button |
| **Messages** | The `cb-banner` style (`Banner`), not `MessageBar`: info (NPM Concurrence, "complete building", State Swap not ready), error (update blocked) |

**Decisions** (confirmed 2026-12-03)

1. **Inactive step icon:** a small solid dot, `r="4"`, in the muted text colour.
2. **Approved** (confirmed 2026-12-04, replaces the solid blue "Done" bar): the grey
   stepper under the green check overlay, with nothing below it.
3. **Denied** (confirmed 2026-12-04): the same layout with the red X overlay. The reason
   opens from the **Denial Reason** button instead of a banner.
4. **Inactive** (not yet reached) steps are the `#f0f0f0` ones.
5. **Realignment stages** that finish together (NPM and BE) stay separate steps.

Controls without a shared `designSystem.tsx` (both approval controls today) run on
`webLightTheme`, whose brand token is a different blue, so they declare `BRAND`
`#046ce4`, `BRAND_LIGHT` and `BRAND_DARK` as local constants.

### Feedback

- **Loading:** `<Spinner label="Loading X…" />` replaces the grid. Never show an
  empty table while loading.
- **Empty:** one muted sentence that names the fixing action ("Use **Add Items**
  to…"). Use a separate message for "No X match your search."
- **Errors:** inline `colorPaletteRedForeground1` text in dialogs. A **Status banner**
  for component-level problems. Never `alert()`.
- **Status banner** (formal name of this element; formerly "Error bar". Code:
  `ErrorBar` in SwapBuilder, `statusBanner` in PrioritizationSpendPlanGrid; replaces
  Fluent's `MessageBar intent="error"`): full width, `10px 14px` padding, 6px radius,
  pale red fill `#fdf3f4`, **3px left rule `#d13438`**, 14px text `#b91c1c` (5.9:1),
  **no icon**, `role="alert"`. When it shares a row with an action button, it sits on
  the left at its content width and the button stays right. Info and warning banners
  stay Fluent `MessageBar`s.
- **Balance status in a Total row:** **Balanced** is `success`; **"$x left to …"** is
  `warning` (incomplete, not wrong); anything **invalid** is `danger`: a total over
  what's required ("$x over"), or any single amount out of range (negative, or above
  that row's limit). An out-of-range amount with an otherwise matching total reads
  "Invalid amount".
- **Waiting-for-data panel** (waiting for data, disabled control): when a whole PCF can't work yet because
  the record is missing data it needs (unsaved record, Fiscal Year or Fund Center
  not set, a record type the control doesn't handle), it renders **one style
  only**: a plain sentence on a soft grey panel. Don't use a `MessageBar`, an
  icon or a border for this, and don't vary the style between controls.

  | Property | Value |
  |---|---|
  | Background | `colorNeutralBackground2` (`#fafafa`) |
  | Padding | `12px 16px` |
  | Radius | `borderRadiusMedium` (4px) |
  | Width | `100%` of the control |
  | Text | `<Text>`, 14px, `colorNeutralForeground1`, one sentence |

  The sentence names what's missing and what to do: "Save the Turn-In first
  to see the approval process." Controls that sit on the same form use matching
  wording, so they read as a set:

  | Control | Message |
  |---|---|
  | Realignment Approval Process | "Save the Realignment first to see the approval process." |
  | Realignment Builder (Funding Details) | "Save the Realignment first to build its items." |

  Use the same panel when there's nothing to do
  on this record (for example "This is a Sweep Turn-In… It has no lines to build.").
  Real problems are different: a failed load is a **Status banner**, and a locked
  record stays a warning banner.

  ```tsx
  awaiting: {
    width: "100%", boxSizing: "border-box",
    ...shorthands.padding("12px", "16px"),
    backgroundColor: tokens.colorNeutralBackground2,
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
  },
  // …
  <div className={styles.awaiting}><Text>Save the Turn-In first to see the approval process.</Text></div>
  ```

## 9. Toolbar & dialogs

**Toolbar order (left → right):** Title (count) · Selected (N) ‖ Search ·
Destructive · Create · **Refresh** (always last, always shown, even when
read-only). There is **no color legend**, because chips label themselves (§8). Edit actions are **hidden** when `isDisabled`.

### Page tabs *(v1.9)*

Underline tabs across the top of a screen that holds **several pages of the same kind** (Turn-Ins /
Realignments / State Swaps). One page shows at a time; the tab says how many records it holds. Tabs have
**no fill at rest**: the Dataverse background is white, so a white selected tab would not stand out.

![Page tabs: Turn-Ins selected, Realignments and State Swaps unselected](../Design/page-tabs.png)

| Part | Spec |
|---|---|
| **Tab bar** | Left-aligned row, **8px** between tabs, scrolls sideways if it runs out of room. **1px `#e0e0e0` line** under the whole row |
| **Tab** | 40px tall, `0 12px`, no fill at rest, no side or top border, top corners 4px. 16px **icon**, 8px gap, 14px label in Title Case, 8px gap, **count** (tabular figures) |
| **Unselected** | Text and count `#424242` / **400**, icon `#727272`. Bottom border **1px transparent** |
| **Selected** | Text and count `#242424` / **600**, icon **brand blue `#046ce4`**, **`border-bottom: 4px solid #046ce4`**, set on the selected tab only, over the grey line. No hover change |
| **Hover (unselected)** | **Very light grey fill `#f5f5f5`**, text and icon **black `#242424`**, bottom border **1px `#e0e0e0`** (the same grey as the tab bar line), no blue |
| **Icons** | Turn-Ins: **Turn-In** · Realignments: **Shuffle** · State Swaps: **Transfer / Swap** (§10). All `currentColor` |
| **Count** | Records on that page **after that page's filters**, so a filter that empties a page shows 0 |
| **Accessibility** | `role="tablist"` / `tab` (`aria-selected`, roving `tabindex`) / `tabpanel`; ← → move between tabs; focus ring 2px `#046ce4` inset; icons `aria-hidden` |

HTML: `div.cb-tabs[role=tablist]` > `button.cb-tab[role=tab]` > `svg` + label + `span.cb-tab-count`. PCF: Fluent
`TabList` (its underline indicator), colored to this spec.

**Dialogs:**
- `DialogSurface` max width `640px`. Scrollable lists capped at `360px`.
  A full-width search box comes first.
- Count line ("Adding: **N** Items", number in `colorPaletteGreenForeground1`)
  on its own row between `DialogContent` and `DialogActions`.
- Footer: `[Back] [Cancel]` secondary → `[Next / Add / Delete]` primary.
- While busy, disable every button and block dismiss:
  `onOpenChange={(_, d) => { if (!busy) setOpen(d.open); }}`.
- Every destructive action confirms, naming what will be removed.

### Dialog styling

Use Fluent `Dialog` inside the control's `FluentProvider theme={checkbookTheme}`.
Keep Fluent's surface defaults; style only what is listed here.

**UFR windows** (UfrApprovalProcess, UnfundedRequestsGridOpr) use the look of the Risk Statement modal (`NoteCell`,
§8) instead of the surface, backdrop, title and text input below: 480px wide (View Spend Plan 820px), 18px padding,
15px / 600 title, 13px text, drop shadow and no dimming. A window with a text box is at least 300px tall. The text box is
`appearance="outline"`, `#f7f7f7`, white on hover and focus. Cancel and Close are bordered. The footer order and
the destructive confirm follow the table.

| Part | Spec |
|---|---|
| **Surface** | `DialogSurface`: white, 8px radius, `24px` padding. Fluent's default max width (600px) for confirms; up to `640px` for selection dialogs |
| **Backdrop** | Fluent default (`rgba(0,0,0,.4)`) |
| **Mount** | On `<body>`, inside its own provider: `<Portal><FluentProvider theme={checkbookTheme}><div ref={setPortalRoot} /></FluentProvider></Portal>`, then `mountNode={portalRoot}` and `zIndex: 1000000` on the surface and backdrop. In Dataverse, a dialog Fluent opens on `<body>` by itself loses the theme (no surface, no button colours), and one inside the form makes the form scroll when it takes the focus. A local test page shows neither. See `ModalRoot` in UfrApprovalProcess |
| **Title** | `DialogTitle`, 20px / 600. Verb + record: "Deny Turn-In", "Deny Realignment" |
| **Body** | `DialogContent`, 14px `<Text>`. Blocks stack in a column with an `8px` gap. The first sentence says what the action does and whether it can be undone |
| **Text input** | `Textarea appearance="filled-lighter"` with the §6 editable style (`#f7f7f7`; white + 2px `#b2c3f4` on hover), `rows={4}`, full width, an `aria-label`, and a placeholder that says whether it is required |
| **Footer** | `DialogActions`, right-aligned, `8px` gap. Order: `[Back] [Cancel]` → confirm, rightmost |
| **Cancel / Back** | `appearance="secondary"`: white, 1px `#d1d1d1` border, 600 |
| **Confirm** | `appearance="primary"`: brand `#046ce4`, white label |
| **Destructive confirm** | Primary shape filled `#9f151e` (hover `#861219`, pressed `#6e0f15`), white label and icon. The label names the action ("Confirm denial"), never "OK" or "Yes" |

**Behaviour**

- The button that opens a destructive dialog is the subtle red button (§5). Nothing
  is saved until the confirm button is clicked.
- While saving, disable both footer buttons and block dismiss (Esc, backdrop).
- On success, close the dialog and clear the input. On failure, show the error on
  the control (`Banner kind="error"`) and **keep what the user typed**.
- Disabled buttons follow §5: `opacity: .7; filter: saturate(0)`, no color swap.

**Destructive confirm (reference: the Deny dialogs in the approval controls)**

```tsx
<Dialog open={open} onOpenChange={(_, d) => { if (!busy) setOpen(d.open); }}>
  <DialogTrigger disableButtonEnhancement>
    <Button appearance="subtle" className={buttons.deny} icon={<CloseIcon />}>Deny</Button>
  </DialogTrigger>
  <DialogSurface>
    <DialogBody>
      <DialogTitle>Deny Turn-In</DialogTitle>
      <DialogContent>
        <div className={styles.reasonBlock}>
          <Text>Denial closes this Turn-In. The reason is recorded on the record. Create a new Turn-In to resubmit.</Text>
          <Textarea appearance="filled-lighter" className={styles.editable} rows={4} aria-label="Reason for denial"
                    placeholder="Reason for denial (optional but recommended)"
                    value={reason} onChange={(_, d) => setReason(d.value)} />
        </div>
      </DialogContent>
      <DialogActions>
        <Button appearance="secondary" disabled={busy} onClick={() => setOpen(false)}>Cancel</Button>
        <Button appearance="primary" className={buttons.confirmDeny} icon={<CloseIcon />}
                disabled={busy} onClick={() => void confirm()}>Confirm denial</Button>
      </DialogActions>
    </DialogBody>
  </DialogSurface>
</Dialog>
```

```tsx
reasonBlock: { display: "flex", flexDirection: "column", rowGap: "8px", width: "100%" },
// Add to appearance="primary" on a destructive confirm.
confirmDeny: {
  backgroundColor: "#9f151e", color: "#fff", "& .fui-Button__icon": { color: "#fff" },
  ":hover":        { backgroundColor: "#861219", color: "#fff", "& .fui-Button__icon": { color: "#fff" } },
  ":hover:active": { backgroundColor: "#6e0f15", color: "#fff", "& .fui-Button__icon": { color: "#fff" } },
  ":disabled":     { backgroundColor: "#9f151e", color: "#fff", opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" },
},
```

---

## 10. Icons

The full library with copy-ready raw SVG is in
[Design/checkbook-design-system.html §13](Design/checkbook-design-system.html).
Rules:

- **Grid:** `viewBox="0 0 640 640"`. Rendered at 20px (Refresh 18px, in-field 16px).
- **Source of record:** Font Awesome **Free 7, Solid**. Keep the license
  comment (`<!--!Font Awesome Free … License - https://fontawesome.com/license/free …-->`).
  FA Free icons are CC BY 4.0.
- **Checkbook line icons** (Edit, Close, Check, Warning, Lock, Filter, Download, More, Sort,
  Open record, Chevrons) are stroke glyphs drawn for this system at stroke width
  48–64 with round caps. Replace one with its FA Free 7 equivalent whenever you
  add that icon to the repo.
- **SVG Repo icons** (Allocate / Split, Shuffle, Save) were drawn on a 32-unit grid. Their paths are kept
  unchanged and wrapped in `transform="scale(20)"` to fit the 640 viewBox. **Undo** (1024-unit grid,
  `scale(0.625)`) and **Collapse all** / **Expand all** (24-unit grid, `scale(26.6667)`) are wrapped the
  same way, with their fill set to `#727272`. SVG Repo licenses vary per icon, so **check the license
  on svgrepo.com before shipping any of them**
  ([SVG Repo licensing](https://www.svgrepo.com/page/licensing/)):
  - **MIT** (and other permissive licenses): allowed. **Keep the copyright / license notice** in a
    comment right above the icon in code (e.g. `/* SVG Repo "collapse" — Eva Icons, MIT, © Akveo */`).
  - **SVG Repo License** (the site default): allowed in Checkbook. No attribution required; the icon
    can't be resold or redistributed as is (as an icon set). Still note the license in the comment.
  - **GPL**: **not allowed.** Checkbook is closed source, and GPL requires derived work to stay
    open source and its changes to be documented. Pick another icon.
  - **Unknown license**: don't ship it until the license is confirmed on the icon's svgrepo.com page.
- **Undo vs Reset vs Refresh:** the **Undo** icon reverts the user's own unsaved edits (Discard, Undo).
  The Font Awesome rotate-left icon (formerly "Undo / Reset") is now **Reset**, for **refresh-data
  actions only** (reload or reset data from the server); never use it to undo edits. The Refresh
  button keeps the Refresh icon.
- **Exception:** status-label and badge icons use `currentColor`, so they always match their tag's text.
  Page-tab icons also use `currentColor`; the tab sets grey or brand blue.
- **Color is baked into the fill/stroke** from §2 (Add green, Delete red,
  neutral grey, Search light grey, Info/Transfer brand blue). Disabled state
  comes from the button's `saturate(0)` filter.
- Always `aria-hidden="true"` on the SVG. The **button** carries the label.

| Icon | Color | Use |
|---|---|---|
| Add | `#16ca92` | Create / Add Items |
| Delete | `#9f151e` | Delete, Remove, Delete Selected |
| Refresh | `#727272` | Reload data + totals |
| Search | `#989898` | Search field `contentBefore` |
| Info | `#046ce4` | Help tooltip trigger |
| Reset (FA rotate-left, formerly "Undo / Reset") | `#727272` | **Refresh-data actions only**: reload or reset data. Not for undoing edits. |
| Undo | `#727272` | Revert the user's unsaved edits: **Discard**, Undo. SVG Repo `Undo` (General Purpose Icons With 24x24 Grid), SVG Repo License |
| Collapse all | `#727272` | Toolbar button that closes every collapsible section. SVG Repo `collapse`, Eva Icons, MIT (© Akveo) |
| Expand all | `#727272` | Toolbar button that opens every collapsible section (the same button, after a Collapse all). SVG Repo `Expand View`, Neuicons, MIT (© Neuicons) |
| Split Two | `#727272` (takes the button colour on a coloured button) | Auto Distribute: split an amount into equal parts. SVG Repo `Split Two`, Zest Interface Icons, MIT (© zest) |
| Transfer | `#046ce4` | State Swap; State Swaps page tab (grey until selected) |
| Turn-In | `#727272`, `#046ce4` when selected | Turn-Ins page tab. SVG Repo `turn-in`, **SVG Repo License** |
| Calendar | `#727272` | Dates, Spend Plan periods |
| Lock | `#727272` | A locked value, 16px, to the **right** of the value (Spend Plan months that have passed) |
| Edit, Close, Filter, Download, Open record, Chevrons | `#727272` | As named |
| More (⋯) | `#424242` | Row overflow menu, always the last row action |
| Priority (bar chart) | `#727272` | Header of a **Priority** column, 18px, in place of the label (§7 Icon header). `PriorityIcon`. SVG Repo `bar-chart`, **Public Domain** (no notice required). 18-unit viewBox (`3 3 18 18`), wrapped in `scale(35.5556) translate(-3 -3)` |
| Sort | `#8a8a8a` idle, `#242424` active half | Sortable table headers, 12px. Colored by CSS via `aria-sort` |
| Check-circle · Clock · Dashed circle · Dot-circle · Minus-circle | `currentColor` | Status label icons (success · warning · danger · info · neutral), 14px |
| Badge check · Badge alert | `currentColor` (white) | Saved / Error badge icons, 12px. Badge alert at 18px in orange `#bc4b09` replaces a row's checkbox when the row is incomplete (UFR list, "Incomplete Spend Plan") |
| Save (floppy disk) | `#727272` (takes the button colour on a coloured button) | Save buttons. SVG Repo `Floppy Disk Bold`, Phosphor Bold Icons, **MIT** (© Phosphor Icons). Bold weight so it reads at 16px; replaced the thinner Zest `Floppy Disk` and the old `save-floppy` (license unknown) in **every** control. `SaveIcon` takes an optional `color` (default `#727272`) |
| Allocate / Split | `#727272` | One amount splitting into two (distributions, allocations). Row action **Allocate to RFs** in PrioritizationFundingGrid. SVG Repo `Alt Split`, Batch Interface Oval Icons, **MIT (© Adam Whitcroft)** |
| Dollar | `#046ce4` (`currentColor`) | **Fund Internal to OPR** (UFR approval). `DollarIcon`. SVG Repo `dollar`, **Public Domain** (no notice required). 19-unit viewBox (`-5 0 19 19`), wrapped in `scale(33.6842) translate(5 0)` |
| Dollar crossed out | `#bc4b09` (`currentColor`) | **Validated but Unfunded** (UFR approval). `DollarNoIcon`. SVG Repo `dollar-no`, **MIT**. 24-unit grid, wrapped in `scale(26.6667)`; stroke 2 instead of 1.5 so it reads at 16px |
| Return (arrow back to the left, turning up) | `#727272` (`currentColor`) | **Return to State** and the other Return buttons (UFR approval, State UFR list): sends a record back to an earlier step. `ReturnIcon`. Checkbook line icon, stroke 56. Not for undoing edits or refreshing |
| Spend Plan (calendar with a dollar sign) | `#727272` (`currentColor`) | **View Spend Plan** row button (UnfundedRequestsGridOpr). `SpendPlanIcon`. **Built in-house, no license needed.** 24-unit grid, wrapped in `scale(26.6667)` |
| Shuffle | `#727272` | Realignments page tab (reassign between targets); brand blue when selected. SVG Repo `Shuffle`, File Management Line Icons, **SVG Repo License** |
| Check | `#107c10` | Approve / validated |
| Warning | `#8a5c00` | Warnings |
| Lock | `#727272` | Funding / Spend Plan lock |

### Shared module (recommended for new work)

The Itemized Details Grid defines its icons and literals inline. New
components should **not** copy-paste them. Each PCF project builds on its own,
so keep one canonical copy per control in `<Control>/components/designSystem.tsx`,
copied from the snippet below, until a shared npm workspace exists:

```tsx
// designSystem.tsx — Checkbook design tokens + icons (Design Documentation.md §2, §10)
import * as React from "react";

export const CB = {
  rowHover:   "#fbfbfb",
  inputFill:  "#f7f7f7",
  inputHover: "#b2c3f4",
  add:        "#16ca92",
  danger:     "#9f151e",
  iconNeutral:"#727272",
  iconSubtle: "#989898",
  link:       "#5b9bd5",
  linkHover:  "#2e5f8a",
  brand:      "#046ce4",
  controlLine:"#d9d9d9",
  controlHoverBg: "#f1f6ff",
  adornment:  "#5c5875",
  chipLine:   "#d1d5db",
  chipLabel:  "#4b5563",
  chipValue:  "#111827",
  chipMoreLine: "#6b7280",
  chipMoreText: "#374151",
  selectBg:   "#e0e0e0",
  badgeSaved: "#15803d",
  badgeError: "#b91c1c",
  focusRing:  "rgba(4, 108, 228, .18)",
  error:      "#d13438",
  errorRing:  "rgba(209, 52, 56, .15)",
  switchOff:  "#c8c8c8",
  switchGood: "#22b35e",
  switchBad:  "#e5484d",
  tableHead:  "#f7f7f7",
  rowLine:    "#f0f0f0",
  rowSelected:"#f5f9ff",
  sortIdle:   "#8a8a8a",
} as const;
// checkbookTheme (§2) and useChoiceStyles (§6.1) also live in this file.

const Svg: React.FC<{ size?: number; children: React.ReactNode }> = ({ size = 20, children }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width={size} height={size} aria-hidden="true">
    {children}
  </svg>
);

/* Font Awesome Free 7 — https://fontawesome.com/license/free (CC BY 4.0) */
export const AddIcon: React.FC = () => (
  <Svg><path fill={CB.add} d="M352 128C352 110.3 337.7 96 320 96C302.3 96 288 110.3 288 128L288 288L128 288C110.3 288 96 302.3 96 320C96 337.7 110.3 352 128 352L288 352L288 512C288 529.7 302.3 544 320 544C337.7 544 352 529.7 352 512L352 352L512 352C529.7 352 544 337.7 544 320C544 302.3 529.7 288 512 288L352 288L352 128z" /></Svg>
);
// DeleteIcon, RefreshIcon (size 18), SearchIcon … paths: copy from the HTML reference §13.
```

---

## 11. HTML Web Resources

HTML web resources can't use Fluent React, so they use the CSS kit instead:

1. Copy the `<style id="checkbook-kit">` block from
   [Design/checkbook-design-system.html](Design/checkbook-design-system.html)
   into the web resource's `<head>`. Every web resource is a standalone file
   in Dataverse, so inline the kit rather than linking a shared CSS file.
2. Add `class="cb-root"` to `<body>`.
3. Build with the kit classes. They map 1:1 to the PCF rules above:

| Need | Classes |
|---|---|
| Action / add / destructive / icon-only button | `cb-btn` · `cb-btn cb-btn-add` · `cb-btn cb-btn-danger` · `cb-btn cb-btn-icon`. Bordered by default; inside a `table.cb-table` the border drops automatically |
| Solid button | `cb-btn cb-btn-solid` (add `cb-btn-danger` for red) |
| Minor action (add / remove an item) | add `cb-btn-minor` |
| Dialog buttons | `cb-btn cb-btn-primary` · `cb-btn cb-btn-secondary` |
| Inputs | `cb-input` · `cb-input cb-input-number` (other numerics) · `cb-select` · `cb-textarea` · `cb-search` wrapper |
| Money / quantity | `label.cb-num` > `span.cb-num-adorn` (`$` / `#`) + `input.cb-money` / `input.cb-qty`, plus the `checkbook-numeric` script (§6.2) |
| Checkbox / radio / switch | `label.cb-checkbox` · `label.cb-radio` (group: `cb-radio-group`, add `.inline` for horizontal) · `label.cb-switch` · `label.cb-switch.goodbad`. Mixed state: set `input.indeterminate = true` in script. |
| Grid | `cb-table-scroll` > `table.cb-table` (add `.compact` in dialogs). Cells: `num`, `ctx`, `sel`, `act`. Rows: `is-selected`, `cb-loadmore`, `cb-totals`. Sortable header: `th.sortable[aria-sort]` + the Sort icon with class `cb-sort` |
| Chips | `div.cb-chips` > `span.cb-chip[data-type=category\|qtytype\|class\|origin\|phase\|fund\|pg\|sag]` with `Label: <b>Value</b>`. Overflow: `button.cb-chip-more` + `div.cb-chip-popover` and the `checkbook-chips` script |
| Selectable chips | `div.cb-select-chips[role=group][aria-label]` > `label.cb-select-chip` > `input[type=checkbox]` + `span` |
| Status label | `span.cb-status.cb-status-success\|warning\|danger\|info\|neutral` with its icon first |
| Badge | `div.cb-item-name` > name + `span.cb-badge.cb-badge-saved\|error` with its icon first |
| Feedback | `cb-loading` + `cb-spinner` · `cb-empty` · `cb-banner cb-banner-error\|warn\|success` (error = Status banner; add `cb-banner-row` beside a button) · `cb-awaiting` |
| Layout | `cb-toolbar` > `cb-toolbar-left` / `cb-toolbar-right`, `cb-title`, `cb-selected` |
| Label (no icon) | `span.cb-tag-label` |
| Page tabs | `div.cb-tabs[role=tablist]` > `button.cb-tab[role=tab][aria-selected]` > `svg` + label + `span.cb-tab-count` |
| Filter bar | `div.cb-filters` > `div.cb-filter-row` > `label.cb-filter` > `span.cb-filter-label` + control. Toggle filter: `div.cb-toggle` > `button[aria-pressed]`. Combo box: `div.cb-combo` (+ `.is-open`) > `input.cb-input` + `button.cb-combo-btn` + `ul.cb-combo-list` |
| Expandable row | `tr.cb-expandable` + `td.exp` > `button.cb-expand-btn[aria-expanded]`; `tr.cb-detail-row` > `div.cb-detail` > `dl.cb-detail-meta`, `section.cb-detail-block` > `h3.cb-detail-title` |

Keep `formContext` / `Xrm.WebApi` usage per the review guidelines in
[CLAUDE.md](../CLAUDE.md). This document covers presentation only.

---

## 12. Review checklist

Copy into the PR description for any new or restyled component.

- [ ] PCF wraps in `<FluentProvider theme={checkbookTheme}>`. HTML includes `checkbook-kit` and `cb-root`.
- [ ] No hex outside §2. No Fluent v8 colors.
- [ ] Buttons outside table rows are bordered + colored-hover (§5).
- [ ] Buttons that are part of a table are colored-hover only, no border (§5).
- [ ] Action buttons have an icon.
- [ ] Buttons that add or remove an item within the component are minor-action (§5).
- [ ] Icon-only buttons have an `aria-label` and a tooltip.
- [ ] Disabled = `opacity: .7; filter: saturate(0)`, no color swap.
- [ ] `primary` / `secondary` appearances only in dialog footers.
- [ ] Checkbox / radio / switch per §6.1: `#d9d9d9` outline, `#046ce4` when on, blue label on hover. Switch uses `goodbad` only when both states carry meaning.
- [ ] Editable inputs: `#f7f7f7` fill, `#b2c3f4` 2px hover border. Read-only: no fill. Locked: plain text.
- [ ] Numbers right-aligned (header too), tabular, USD, no spinners.
- [ ] Money (`$`) and quantity (`#`) use the §6.2 numeric box: grey fill, no border at rest (white + border on hover/focus), 6px radius, bold prefix on the left. Formatted unfocused, raw and fully selected on focus, `type="text"`. Esc reverts. Never saves NaN or a blank as 0.
- [ ] Grid is spacious (56px rows, `12px 16px` cells, 40px `#f7f7f7` header band, `#f0f0f0` hairlines). Headers are 11px / 700 / UPPERCASE.
- [ ] Grid: sticky header, sticky all-record totals, Load more, 560px max height, `tableLayout: auto`. Row actions are Edit · Delete · More.
- [ ] Tags follow the three tiers (§8). Chips: outlined `Label: Value`, dot, max 3 then 2 + `+N`, wrapping. Status label: tinted, icon, own column. Badge: solid, icon, inline after the name, clears itself (Error has a tooltip). No table legend. All via the shared `Chip` / `ChipList` / `StatusLabel` / `Badge`.
- [ ] Spinner with label while loading. Guidance empty state plus a separate no-match message.
- [ ] A control waiting for record data (save first, set the Fiscal Year…) shows the single §8 **Waiting-for-data panel**, not a `MessageBar`.
- [ ] Component-level errors use a §8 **Status banner**, not an error `MessageBar`.
- [ ] Page tabs, filter bar, toggle filter and combo box follow §9 / §6.3; tab counts follow the filters.
- [ ] Expandable rows: whole row toggles, chevron button has `aria-expanded` + label, detail panel per §7.
- [ ] Destructive actions confirm. Busy dialogs block dismiss.
- [ ] Icons from §10 (640 viewBox, `aria-hidden`, FA license comment kept).
- [ ] Visible keyboard focus on all interactive elements.

## 13. Changing the standard

1. Propose the change against the Itemized Details Grid baseline (what it does
   today and why it should change).
2. Update **this file and** `Design/checkbook-design-system.html` in the same PR.
3. Bump the version in the header table.
