/**
 * Datagrid pieces (Design Documentation.md §7 "Datagrid" table type, the §8 chips,
 * and the §10 Undo / Collapse all / Expand all icons). Used by the two Spend Plan grids.
 *
 * Kept in its own file so designSystem.tsx stays an identical copy of
 * ItemizedDetailsGrid's. Promote these into designSystem.tsx the next time the
 * baseline is synced. This file is identical in PrioritizationSpendPlanGrid and
 * RequirementSpendPlanGrid.
 */
import * as React from "react";
import { makeStyles, shorthands } from "@fluentui/react-components";
import { CB, formatInBox, parseNumber, rawNumber } from "./designSystem";

// ─── Icons (§10): Undo, Collapse all, Expand all, Save ────────────────────────────
// SVG Repo icons, paths unchanged and scaled into the 640 grid (24-unit ×26.667,
// 1024-unit ×0.625). Neutral `#727272`, aria-hidden: the button carries the label.
// SVG Repo licenses vary per icon (https://www.svgrepo.com/page/licensing/). MIT icons must keep
// their copyright notice (below, per icon); GPL icons can't be used (Checkbook is closed source).

const Svg640: React.FC<{ size?: number; children: React.ReactNode }> = ({ size = 20, children }) => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 640" width={size} height={size} aria-hidden="true">
    {children}
  </svg>
);

/* SVG Repo "Undo" (collection: General Purpose Icons With 24x24 Grid) — SVG Repo License
   (https://www.svgrepo.com/page/licensing/): use in a commercial project is allowed, no
   attribution required; the icon may not be resold or redistributed as is. */
/** Undo: revert unsaved edits (Discard). Not for reloading data (that is Refresh). */
export const UndoArrowIcon: React.FC<{ size?: number }> = ({ size }) => (
  <Svg640 size={size}>
    <g transform="scale(0.625)" fill={CB.iconNeutral}>
      <path d="M429.226667 256l-170.666667 170.666667 170.666667 170.666666L384 642.56l-193.28-193.28a32 32 0 0 1 0-45.226667L384 210.773333 429.226667 256z" />
      <path d="M821.333333 597.333333A138.666667 138.666667 0 0 0 682.666667 458.666667H224v-64H682.666667a202.666667 202.666667 0 0 1 0 405.333333h-74.666667v-64H682.666667A138.666667 138.666667 0 0 0 821.333333 597.333333z" />
    </g>
  </Svg640>
);

/* SVG Repo "Split Two" — Zest Interface Icons, MIT License, Copyright (c) zest. Keep this notice. */
/** Split Two: divide an amount into equal parts (Auto Distribute). 24-unit path scaled ×26.667. */
export const SplitTwoIcon: React.FC<{ size?: number }> = ({ size }) => (
  <Svg640 size={size}>
    <g transform="scale(26.6667)" fill={CB.iconNeutral}>
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M6 4C4.34315 4 3 5.34315 3 7V17C3 18.6569 4.34315 20 6 20H18C19.6569 20 21 18.6569 21 17V7C21 5.34315 19.6569 4 18 4H6ZM5 7C5 6.44772 5.44772 6 6 6H11V18H6C5.44772 18 5 17.5523 5 17V7ZM13 18H18C18.5523 18 19 17.5523 19 17V7C19 6.44772 18.5523 6 18 6H13V18Z"
      />
    </g>
  </Svg640>
);

/* SVG Repo "collapse" — Eva Icons, MIT License, Copyright (c) Akveo
   (https://github.com/akveo/eva-icons/blob/master/LICENSE.txt). Confirm on its svgrepo.com page. */
/** Collapse all: close every section. */
export const CollapseAllIcon: React.FC<{ size?: number }> = ({ size }) => (
  <Svg640 size={size}>
    <g transform="scale(26.6667)" fill={CB.iconNeutral}>
      <path d="M19 9h-2.58l3.29-3.29a1 1 0 1 0-1.42-1.42L15 7.57V5a1 1 0 0 0-1-1 1 1 0 0 0-1 1v5a1 1 0 0 0 1 1h5a1 1 0 0 0 0-2z" />
      <path d="M10 13H5a1 1 0 0 0 0 2h2.57l-3.28 3.29a1 1 0 0 0 0 1.42 1 1 0 0 0 1.42 0L9 16.42V19a1 1 0 0 0 1 1 1 1 0 0 0 1-1v-5a1 1 0 0 0-1-1z" />
    </g>
  </Svg640>
);

/* SVG Repo "Expand View" — Neuicons (collection: Neuicons Oval Line Icons), MIT License,
   Copyright (c) Neuicons. Keep this notice (MIT requires it). */
/** Expand all: open every section. */
export const ExpandAllIcon: React.FC<{ size?: number }> = ({ size }) => (
  <Svg640 size={size}>
    <g transform="scale(26.6667)" fill={CB.iconNeutral}>
      <path d="M14.293,9.707a1,1,0,0,1,0-1.414L18.586,4H16a1,1,0,0,1,0-2h5a1,1,0,0,1,1,1V8a1,1,0,0,1-2,0V5.414L15.707,9.707a1,1,0,0,1-1.414,0ZM3,22H8a1,1,0,0,0,0-2H5.414l4.293-4.293a1,1,0,0,0-1.414-1.414L4,18.586V16a1,1,0,0,0-2,0v5A1,1,0,0,0,3,22Z" />
    </g>
  </Svg640>
);

/* SVG Repo "Floppy Disk Bold" — Phosphor Bold Icons by phosphor, MIT License, Copyright (c) Phosphor Icons.
   Keep this notice (MIT requires it). Bold weight: stays legible at 16px (replaced the thinner Zest Floppy Disk). */
/** Save: save the user's edits. 256-unit path ×2.5. On a coloured button the button's CSS takes over the fill. */
export const SaveIcon: React.FC<{ size?: number }> = ({ size }) => (
  <Svg640 size={size}>
    <g transform="scale(2.5)" fill={CB.iconNeutral}>
      <path d="M222.14258,77.17151,178.83105,33.861a19.86751,19.86751,0,0,0-14.14453-5.86133H48a20.02229,20.02229,0,0,0-20,20v160a20.02229,20.02229,0,0,0,20,20H79.82593c.05859.001.11523.00879.17407.00879s.11548-.00781.17407-.00879h95.65186c.05859.001.11523.00879.17407.00879s.11548-.00781.17407-.00879H208a20.02229,20.02229,0,0,0,20-20V91.31409A19.86906,19.86906,0,0,0,222.14258,77.17151ZM164,203.99963H92V156.00842h72Zm40,0H188V152.00842a20.02229,20.02229,0,0,0-20-20H88a20.02229,20.02229,0,0,0-20,20v51.99121H52v-152H163.02832L204,92.97034ZM164,80.0094a12.0006,12.0006,0,0,1-12,12H96a12,12,0,0,1,0-24h56A12.0006,12.0006,0,0,1,164,80.0094Z" />
    </g>
  </Svg640>
);

// ─── Abbreviated money (§3, same rules as SwapBuilder's moneyShort) ─────────

const USD_FULL = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
const MONEY_UNITS: [number, string][] = [
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

/** $3,503,652 → "$3.50M". Two decimals; under $1,000 is the full amount. A reading aid: show the full amount too. */
export function moneyShort(n: number): string {
  const a = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  for (const [unit, suffix] of MONEY_UNITS) {
    // 999,995 rounds up to "$1.00M", not "$1000.00K".
    if (a >= unit * 0.999995) return `${sign}$${(a / unit).toFixed(2)}${suffix}`;
  }
  return USD_FULL.format(n);
}

// ─── Label | Value chip with a solid label (§8) ─────────────────────────────

/** Solid label fill. White 12px text on it is 4.9:1 (AA). */
const CHIP_LABEL_BG = CB.brand;
/** Whole-chip border and label | value divider: a lighter shade of the label fill. */
const CHIP_EDGE = `color-mix(in srgb, ${CB.brand} 35%, #fff)`;

const useChipStyles = makeStyles({
  chip: {
    display: "inline-flex",
    alignItems: "stretch",
    height: "24px",
    boxSizing: "border-box",
    backgroundColor: "#fff",
    border: `1px solid ${CHIP_EDGE}`,
    borderRadius: "6px",
    fontSize: "12px",
    lineHeight: 1,
    whiteSpace: "nowrap",
    overflow: "hidden",
  },
  label: {
    display: "inline-flex",
    alignItems: "center",
    padding: "0 8px",
    fontWeight: 400,
    color: "#fff",
    backgroundColor: CHIP_LABEL_BG,
    borderRight: `1px solid ${CHIP_EDGE}`,
  },
  value: {
    display: "inline-flex",
    alignItems: "center",
    padding: "0 8px",
    fontWeight: 600,
    color: CB.chipValue,
  },
  valueAlert: { color: CB.error },
});

/**
 * One chip, two parts: a solid-filled label with white text | the value (600, dark on
 * white). The chip's border and the divider are a lighter shade of the label fill.
 * Same height and radius as the §8 chip, no dot. `title` carries the full,
 * unabbreviated amount. `alert` turns the value text red.
 */
export const PairChip: React.FC<{
  label: string;
  value: string;
  title?: string;
  alert?: boolean;
}> = ({ label, value, title, alert }) => {
  const s = useChipStyles();
  return (
    <span className={s.chip} title={title}>
      <span className={s.label}>{label}</span>
      <span className={alert ? `${s.value} ${s.valueAlert}` : s.value}>{value}</span>
    </span>
  );
};

// ─── Figure chips: the standard §8 chip (dot + "Label: Value") for money summaries ──

/** Dot hues. The same hexes as the §8 map's Category green, Qty Type blue and Origin orange. */
const FIGURE_HUES = {
  planned: "#16a34a",
  funded: "#2563eb",
  unplanned: "#d97706",
} as const;

const useFigureStyles = makeStyles({
  chip: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: "6px",
    height: "24px",
    padding: "0 8px",
    boxSizing: "border-box",
    backgroundColor: "#fff",
    border: `1px solid ${CB.chipLine}`,
    borderRadius: "6px",
    fontSize: "12px",
    fontWeight: 400,
    lineHeight: 1,
    whiteSpace: "nowrap",
    color: CB.chipLabel,
  },
  value: { fontWeight: 600, color: CB.chipValue },
  dot: { width: "8px", height: "8px", borderRadius: "50%", flexShrink: 0 },
});

const FigureChip: React.FC<{
  label: string;
  value: string;
  title: string;
  hue: string;
}> = ({ label, value, title, hue }) => {
  const s = useFigureStyles();
  return (
    <span className={s.chip} title={title}>
      <span className={s.dot} style={{ backgroundColor: hue }} aria-hidden="true" />
      {label}: <span className={s.value}>{value}</span>
    </span>
  );
};

/**
 * Planned (green) and Funded (blue) chips, plus **Unplanned** (orange) = Funded - Planned.
 * Once a plan is complete, **Unallocated** (Funded - sum of Planned Adjustments) takes Unplanned's
 * place. Either is hidden when it is 0. Values are abbreviated (`moneyShort`); the tooltip
 * carries the full amount.
 */
export const FundingChips: React.FC<{
  planned: number;
  funded: number;
  /** Funded - Planned Adjustments on complete lines; leave out when none is complete. */
  unallocated?: number;
  /** True when Unallocated replaces Unplanned (every line shown is complete). */
  hideUnplanned?: boolean;
}> = ({ planned, funded, unallocated = 0, hideUnplanned }) => {
  const unplanned = Math.round((funded - planned) * 100) / 100;
  return (
    <>
      <FigureChip
        label="Planned"
        value={moneyShort(planned)}
        title={USD_FULL.format(planned)}
        hue={FIGURE_HUES.planned}
      />
      <FigureChip
        label="Funded"
        value={moneyShort(funded)}
        title={USD_FULL.format(funded)}
        hue={FIGURE_HUES.funded}
      />
      {!hideUnplanned && unplanned !== 0 && (
        <FigureChip
          label="Unplanned"
          value={moneyShort(unplanned)}
          title={`${USD_FULL.format(unplanned)} (Funded - Planned)`}
          hue={FIGURE_HUES.unplanned}
        />
      )}
      {unallocated !== 0 && (
        <FigureChip
          label="Unallocated"
          value={moneyShort(unallocated)}
          title={`${USD_FULL.format(unallocated)} (Funded - Planned Adjustments)`}
          hue={FIGURE_HUES.unplanned}
        />
      )}
    </>
  );
};

// ─── Currency text with a left "$" (read-only Datagrid cells) ───────────────

const useMoneyTextStyles = makeStyles({
  wrap: {
    display: "flex",
    alignItems: "center",
    columnGap: "6px",
    width: "100%",
  },
  // Same prefix as the §6.2 money input: bold, `#5c5875`, not selectable.
  prefix: { color: CB.adornment, fontWeight: 700, userSelect: "none", flexShrink: 0 },
  value: { flex: "1 1 auto", textAlign: "right", minWidth: 0 },
  trailing: { display: "inline-flex", alignItems: "center", flexShrink: 0 },
});

/**
 * Read-only currency for a Datagrid cell: `$` on the left, the number
 * right-aligned (`1,250.50`, negatives `-4,800.00`). **A null value is blank**: no `$`,
 * no dash. `trailing` sits after the value (the Lock icon on a locked month).
 */
export const MoneyText: React.FC<{
  value: number | null;
  className?: string;
  title?: string;
  trailing?: React.ReactNode;
}> = ({ value, className, title, trailing }) => {
  const s = useMoneyTextStyles();
  return (
    <span className={className ? `${s.wrap} ${className}` : s.wrap} title={title}>
      {value !== null && (
        <span className={s.prefix} aria-hidden="true">
          $
        </span>
      )}
      <span className={s.value}>{value === null ? "" : formatInBox("money", value, 2)}</span>
      {trailing && <span className={s.trailing}>{trailing}</span>}
    </span>
  );
};

// ─── Datagrid cell input ────────────────────────────────────────────────────

const useCellStyles = makeStyles({
  // `isolation: isolate` keeps the prefix / focused-input z-indexes inside this cell, so
  // they cannot paint over the sticky (z-index 1) band label when the months scroll under it.
  wrap: { position: "relative", display: "block", isolation: "isolate" },
  // The §6.2 "$" prefix, drawn over the left of the cell. Clicks pass through to the input.
  prefix: {
    position: "absolute",
    left: "8px",
    top: 0,
    bottom: 0,
    display: "flex",
    alignItems: "center",
    color: CB.adornment,
    fontSize: "13px",
    fontWeight: 700,
    userSelect: "none",
    pointerEvents: "none",
    zIndex: 2,
  },
  // The §6 editable look (grey `#f7f7f7`, 2px transparent border; hover white +
  // `#b2c3f4`; focus white + `#046ce4`), but the box IS the cell: it fills the
  // whole <td> (whose own 1px `#ddd` border is the grid line), no radius, no
  // margin. The halo is inset so it cannot spill onto the neighbouring cells.
  input: {
    display: "block",
    width: "100%",
    height: "36px", // fills the 36px Spend Plan band row
    boxSizing: "border-box",
    margin: 0,
    ...shorthands.padding("0", "6px", "0", "18px"),
    backgroundColor: CB.inputFill,
    border: "2px solid transparent",
    borderRadius: 0,
    outlineStyle: "none",
    fontFamily: "inherit",
    fontSize: "13px",
    lineHeight: "16px",
    color: "#242424",
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    position: "relative",
    "::placeholder": { color: "#9a9a9a" },
    ":hover": { backgroundColor: "#fff", ...shorthands.borderColor(CB.inputHover) },
    ":focus": {
      backgroundColor: "#fff",
      ...shorthands.borderColor(CB.brand),
      boxShadow: `inset 0 0 0 2px ${CB.focusRing}`,
      zIndex: 1,
    },
  },
  invalid: {
    ...shorthands.borderColor(`${CB.error} !important`),
    boxShadow: `inset 0 0 0 2px ${CB.errorRing}`,
  },
});

/**
 * Money cell for a Datagrid: the §6.2 behavior (unfocused `1,250.50`; focused raw
 * value with everything selected; Enter / blur commits only if the number changed;
 * Esc reverts; digits, `.` and `-` only; empty saves null) in the Datagrid box, with
 * the same bold `$` prefix on the left.
 */
export const GridMoneyInput = ({
  value,
  onCommit,
  live,
  placeholder = "0.00",
  "aria-label": ariaLabel,
}: {
  value: number | null;
  /** Called only when the number changed. */
  onCommit: (value: number | null) => void;
  /** Also commit every valid keystroke (Esc still restores the value the cell had on focus). */
  live?: boolean;
  /** Shown while empty. Pass "" where an empty cell must look empty (it is not a 0). */
  placeholder?: string;
  "aria-label"?: string;
}): JSX.Element => {
  const s = useCellStyles();
  const [focused, setFocused] = React.useState(false);
  const [draft, setDraft] = React.useState("");
  const [invalid, setInvalid] = React.useState(false);
  const cancel = React.useRef(false);
  const startValue = React.useRef<number | null>(value);
  const justFocused = React.useRef(false);

  return (
    <div className={s.wrap}>
    <span className={s.prefix} aria-hidden="true">
      $
    </span>
    <input
      type="text"
      inputMode="decimal"
      className={invalid ? `${s.input} ${s.invalid}` : s.input}
      aria-label={ariaLabel}
      aria-invalid={invalid || undefined}
      placeholder={placeholder}
      value={focused ? draft : formatInBox("money", value, 2)}
      onFocus={(e) => {
        const el = e.currentTarget;
        setInvalid(false);
        startValue.current = value;
        setDraft(rawNumber("money", value));
        setFocused(true);
        justFocused.current = true;
        // After the raw value renders; only select if the cell still has focus.
        requestAnimationFrame(() => {
          if (el.ownerDocument.activeElement === el) el.select();
        });
      }}
      onMouseUp={(e) => {
        // keep the selection made on click-focus
        if (justFocused.current) {
          e.preventDefault();
          justFocused.current = false;
        }
      }}
      onChange={(e) => {
        const next = e.target.value.replace(/[^0-9.-]/g, "");
        setDraft(next);
        if (live) {
          const n = parseNumber("money", next, 2);
          if (!(n !== null && Number.isNaN(n)) && n !== value) onCommit(n);
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
        if (e.key === "Escape") {
          cancel.current = true;
          if (live && value !== startValue.current) onCommit(startValue.current);
          e.currentTarget.blur();
        }
      }}
      onBlur={() => {
        setFocused(false);
        justFocused.current = false;
        if (cancel.current) {
          cancel.current = false;
          return;
        }
        const n = parseNumber("money", draft, 2);
        if (n !== null && Number.isNaN(n)) {
          setInvalid(true);
          return;
        }
        if (n !== value) onCommit(n);
      }}
    />
    </div>
  );
};
