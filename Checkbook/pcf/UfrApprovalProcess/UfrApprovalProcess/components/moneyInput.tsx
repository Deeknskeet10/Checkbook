// Money box (Design Documentation.md §6.2), as in the grids' designSystem.tsx, kept to what this control needs.
import * as React from "react";
import { Input, makeStyles, mergeClasses, shorthands } from "@fluentui/react-components";

const USD = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const IN_BOX = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const formatMoney = (n: number): string => USD.format(n);

const UNITS: [number, string][] = [
  [1e12, "T"],
  [1e9, "B"],
  [1e6, "M"],
  [1e3, "K"],
];

/** $256,356 → "$256.36K" (§3, as in PrioritizationSpendPlanGrid). Under $1,000 is the full amount. Show the full amount too. */
export function moneyShort(n: number): string {
  const size = Math.abs(n);
  for (const [unit, suffix] of UNITS) {
    // 999,995 rounds up to "$1.00M", not "$1000.00K".
    if (size >= unit * 0.999995) return `${n < 0 ? "-" : ""}$${(size / unit).toFixed(2)}${suffix}`;
  }
  return formatMoney(n);
}

/** null = empty or not a number. Rounded to cents. */
const parse = (text: string): number | null => {
  const n = Number(text);
  return text === "" || !Number.isFinite(n) ? null : Math.round(n * 100) / 100;
};

const useStyles = makeStyles({
  box: {
    width: "140px",
    backgroundColor: "#f7f7f7",
    border: "1px solid transparent",
    borderRadius: "6px",
    minHeight: "32px",
    paddingLeft: "10px",
    paddingRight: "10px",
    columnGap: "8px",
    ":hover": { backgroundColor: "#fff", ...shorthands.borderColor("#b2c3f4 !important") },
    ":focus-within": {
      backgroundColor: "#fff",
      ...shorthands.borderColor("#046ce4 !important"),
      boxShadow: "0 0 0 3px rgba(4, 108, 228, 0.18)",
    },
    "::after": { display: "none" },
    "& input": {
      textAlign: "right",
      fontVariantNumeric: "tabular-nums",
      paddingLeft: 0,
      paddingRight: 0,
      minWidth: 0,
    },
  },
  invalid: { ...shorthands.borderColor("#d13438 !important") },
  prefix: { color: "#5c5875", fontSize: "14px", fontWeight: 700, userSelect: "none" },
});

/** Reports every keystroke, so the dialog's button follows what is typed. */
export const MoneyInput: React.FC<{
  value: number | null;
  onChange: (value: number | null) => void;
  disabled?: boolean;
  invalid?: boolean;
  label: string;
}> = ({ value, onChange, disabled, invalid, label }) => {
  const s = useStyles();
  /** Text while the box has focus. */
  const [draft, setDraft] = React.useState<string | null>(null);
  return (
    <Input
      type="text"
      inputMode="decimal"
      appearance="outline"
      className={mergeClasses(s.box, invalid && s.invalid)}
      aria-label={label}
      aria-invalid={invalid}
      contentBefore={
        <span className={s.prefix} aria-hidden="true">
          $
        </span>
      }
      placeholder="0.00"
      disabled={disabled}
      value={draft ?? (value === null ? "" : IN_BOX.format(value))}
      onFocus={(e) => {
        const el = e.currentTarget;
        setDraft(value === null ? "" : String(value));
        requestAnimationFrame(() => {
          if (el.ownerDocument.activeElement === el) el.select();
        });
      }}
      onChange={(_, data) => {
        const text = data.value.replace(/[^0-9.-]/g, "");
        setDraft(text);
        onChange(parse(text));
      }}
      onBlur={() => setDraft(null)}
    />
  );
};
