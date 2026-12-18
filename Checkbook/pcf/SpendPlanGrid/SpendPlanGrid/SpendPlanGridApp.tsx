import * as React from "react";
import {
  FluentProvider,
  Link,
  Spinner,
  Text,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";
import { CB, TagLabel, checkbookTheme } from "./designSystem";

export interface SpendPlanGridProps {
  dataset: ComponentFramework.PropertyTypes.DataSet;
  navigation: ComponentFramework.Navigation;
}

// Fiscal-year order (Oct-Sep)
const MONTHS: { col: string; short: string }[] = [
  { col: "october",   short: "Oct" },
  { col: "november",  short: "Nov" },
  { col: "december",  short: "Dec" },
  { col: "january",   short: "Jan" },
  { col: "february",  short: "Feb" },
  { col: "march",     short: "Mar" },
  { col: "april",     short: "Apr" },
  { col: "may",       short: "May" },
  { col: "june",      short: "Jun" },
  { col: "july",      short: "Jul" },
  { col: "august",    short: "Aug" },
  { col: "september", short: "Sep" },
];

const fmtMoney = (n: number): string => {
  if (Math.abs(n) >= 1_000_000) return `$${(n / 1_000_000).toFixed(1)}M`;
  if (Math.abs(n) >= 10_000) return `$${(n / 1000).toFixed(0)}K`;
  if (Math.abs(n) >= 1000) return `$${(n / 1000).toFixed(1)}K`;
  return n.toLocaleString("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 });
};

function getLookupName(
  r: ComponentFramework.PropertyHelper.DataSetApi.EntityRecord,
  col: string
): string | null {
  const raw: any = r.getValue(col);
  if (!raw) return null;
  const v = Array.isArray(raw) ? raw[0] : raw;
  return v?.name ?? r.getFormattedValue(col) ?? null;
}

function readMonths(r: ComponentFramework.PropertyHelper.DataSetApi.EntityRecord): number[] {
  return MONTHS.map((m) => (r.getValue(m.col) as number | null) ?? 0);
}

function Sparkline({ values, max, color }: { values: number[]; max: number; color: string }): React.ReactElement {
  const w = 110, h = 24, pad = 2;
  if (max <= 0) {
    return <svg width={w} height={h} aria-hidden="true" />;
  }
  const stepX = (w - pad * 2) / (values.length - 1);
  const pts = values.map((v, i) => {
    const x = pad + i * stepX;
    const y = h - pad - (v / max) * (h - pad * 2);
    return `${x},${y}`;
  });
  return (
    <svg width={w} height={h} aria-label="monthly profile">
      <polyline
        points={pts.join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

// Heat tint of Checkbook brand blue (#046ce4 = 4, 108, 228). Opacity 0.06 → 0.34
// keeps the 14px #242424 text above 4.5:1 on the darkest cell.
function cellBgFor(v: number, rowMax: number): string | undefined {
  if (v <= 0 || rowMax <= 0) return undefined;
  const intensity = Math.min(1, v / rowMax);
  const opacity = 0.06 + intensity * 0.28;
  return `rgba(4, 108, 228, ${opacity.toFixed(3)})`;
}

const useStyles = makeStyles({
  root: {
    ...shorthands.padding("8px"),
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    fontFamily: tokens.fontFamilyBase,
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
  },
  toolbar: {
    display: "flex",
    alignItems: "center",
    columnGap: "12px",
    ...shorthands.padding("4px", "2px", "8px", "2px"),
  },
  // Grid (Design Documentation.md §7): 40px header band with 11px / 700 /
  // UPPERCASE labels, 56px rows, hairline dividers. Capped and scrollable both
  // ways; the header, the Plan column and the totals row stay pinned.
  scrollContainer: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    maxHeight: "560px",
    overflowX: "auto",
    overflowY: "auto",
  },
  table: {
    width: "100%",
    minWidth: "1000px",
    borderCollapse: "separate",
    borderSpacing: 0,
    fontSize: tokens.fontSizeBase300,
    fontVariantNumeric: "tabular-nums",
    "& th": {
      height: "40px",
      ...shorthands.padding("0", "12px"),
      verticalAlign: "middle",
      position: "sticky",
      top: 0,
      zIndex: 2,
      backgroundColor: CB.tableHead,
      color: tokens.colorNeutralForeground2,
      fontSize: "11px",
      lineHeight: "16px",
      fontWeight: 700,
      textTransform: "uppercase",
      letterSpacing: "0.05em",
      whiteSpace: "nowrap",
      textAlign: "right", // month + Total columns (numbers are right-aligned, header too)
    },
    // Plan header: pinned in the top-left corner, above the other headers.
    "& th:first-child": {
      textAlign: "left",
      left: 0,
      zIndex: 3,
      borderTopLeftRadius: "8px",
      borderBottomLeftRadius: "8px",
    },
    "& th:last-child": { textAlign: "center", borderTopRightRadius: "8px", borderBottomRightRadius: "8px" },
    "& td": {
      height: "56px",
      ...shorthands.padding("12px"),
      verticalAlign: "middle",
      whiteSpace: "nowrap",
      borderBottom: `1px solid ${CB.rowLine}`,
    },
    "& tbody tr:hover td": { backgroundColor: CB.rowHover },
    // Totals (§7): 52px, sticky to the bottom, 600 weight, soft grey with a top hairline.
    "& tfoot td": {
      height: "52px",
      fontWeight: tokens.fontWeightSemibold,
      position: "sticky",
      bottom: "-1px",
      zIndex: 2,
      backgroundColor: tokens.colorNeutralBackground2,
      borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
      borderBottom: "none",
    },
    "& tfoot td:first-child": { left: 0, zIndex: 3 },
  },
  // Plan column: pinned left. Opaque fill so scrolled month cells don't show through.
  stickyCol: {
    position: "sticky",
    left: 0,
    minWidth: "200px",
    maxWidth: "240px",
  },
  stickyCell: {
    zIndex: 1,
    backgroundColor: tokens.colorNeutralBackground1,
    overflow: "hidden",
    textOverflow: "ellipsis",
  },
  monthCol: { minWidth: "72px", textAlign: "right" },
  monthEmpty: { color: tokens.colorNeutralForeground3 },
  planName: {
    display: "block",
    maxWidth: "100%",
    overflow: "hidden",
    textOverflow: "ellipsis",
    fontWeight: tokens.fontWeightSemibold,
    textAlign: "left",
  },
  planContext: {
    display: "block",
    overflow: "hidden",
    textOverflow: "ellipsis",
    color: tokens.colorNeutralForeground3,
    fontSize: tokens.fontSizeBase200,
  },
  totalCol: { textAlign: "right", fontWeight: tokens.fontWeightSemibold },
  totalMismatch: { color: tokens.colorPaletteRedForeground1 },
  mismatchMark: { marginLeft: "4px" },
  profileCol: { textAlign: "center" },
  empty: {
    ...shorthands.padding("16px"),
    color: tokens.colorNeutralForeground3,
  },
});

export const SpendPlanGridApp: React.FC<SpendPlanGridProps> = (props) => {
  const { dataset, navigation } = props;
  const styles = useStyles();
  const records = dataset.sortedRecordIds.map((id) => dataset.records[id]);

  const rows = records.map((r) => {
    const months = readMonths(r);
    const sum = months.reduce((s, x) => s + x, 0);
    const declaredTotal = (r.getValue("total") as number | null) ?? null;
    const totalMatches = declaredTotal == null ? true : Math.abs(declaredTotal - sum) < 0.5;
    return {
      id: r.getRecordId(),
      name: ((r.getValue("name") as string | null) ?? "") === "" ? "(unnamed)" : (r.getValue("name") as string),
      loa: getLookupName(r, "lineOfAccounting"),
      requirement: getLookupName(r, "requirement"),
      months,
      monthsMax: Math.max(0, ...months),
      sum,
      declaredTotal,
      totalMatches,
      ref: r,
    };
  });

  // Column totals (across all rows for each month)
  const colTotals = MONTHS.map((_, idx) => rows.reduce((s, row) => s + row.months[idx], 0));
  const grandTotal = colTotals.reduce((s, x) => s + x, 0);

  // Color scale: use the max cell value across the grid for cell intensity
  const gridMax = Math.max(0, ...rows.flatMap((r) => r.months));

  const onOpen = (id: string): void => {
    navigation
      .openForm({ entityName: "book_spendplan", entityId: id, openInNewWindow: false })
      .then(() => dataset.refresh())
      .catch(() => undefined);
  };

  return (
    <FluentProvider theme={checkbookTheme}>
      <div className={mergeClasses("arsc-spendplan-grid", styles.root)}>
        <div className={styles.toolbar}>
          <Text weight="semibold">Spend Plans ({rows.length})</Text>
          {rows.length > 0 && <TagLabel title="Sum of every month across all plans">Total {fmtMoney(grandTotal)}</TagLabel>}
        </div>

        {dataset.loading ? (
          <Spinner label="Loading Spend Plans…" />
        ) : rows.length === 0 ? (
          <div className={styles.empty}>No spend plans in scope.</div>
        ) : (
          <div className={styles.scrollContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.stickyCol}>Plan</th>
                  {MONTHS.map((m) => (
                    <th key={m.col}>{m.short}</th>
                  ))}
                  <th>Total</th>
                  <th>Profile</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id}>
                    <td
                      className={mergeClasses(styles.stickyCol, styles.stickyCell)}
                      title={[row.name, row.requirement, row.loa].filter(Boolean).join(" · ")}
                    >
                      <Link as="button" className={styles.planName} onClick={() => onOpen(row.id)}>
                        {row.name}
                      </Link>
                      {row.requirement && <span className={styles.planContext}>{row.requirement}</span>}
                    </td>
                    {row.months.map((v, i) => (
                      <td
                        key={i}
                        className={mergeClasses(styles.monthCol, v <= 0 && styles.monthEmpty)}
                        style={{ backgroundColor: cellBgFor(v, gridMax) }}
                      >
                        {v > 0 ? fmtMoney(v) : "—"}
                      </td>
                    ))}
                    <td
                      className={mergeClasses(styles.totalCol, !row.totalMatches && styles.totalMismatch)}
                      title={
                        row.totalMatches
                          ? undefined
                          : `Sum of months (${fmtMoney(row.sum)}) doesn't match declared total (${fmtMoney(row.declaredTotal ?? 0)})`
                      }
                    >
                      {fmtMoney(row.sum)}
                      {!row.totalMatches && (
                        <span className={styles.mismatchMark} aria-label="Total does not match the months">!</span>
                      )}
                    </td>
                    <td className={styles.profileCol}>
                      <Sparkline values={row.months} max={row.monthsMax} color={CB.brand} />
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <td className={styles.stickyCol}>Totals</td>
                  {colTotals.map((t, i) => (
                    <td key={i} className={styles.monthCol}>
                      {t > 0 ? fmtMoney(t) : "—"}
                    </td>
                  ))}
                  <td className={styles.totalCol}>{fmtMoney(grandTotal)}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </FluentProvider>
  );
};
