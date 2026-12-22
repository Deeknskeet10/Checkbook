import * as React from "react";
import {
  FluentProvider,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Link,
  Spinner,
} from "@fluentui/react-components";
import {
  CB,
  checkbookTheme,
  ChipList,
  ChipData,
  ItemName,
  MoneyCard,
  StatusLabel,
  StatusKind,
} from "./designSystem";

type DataSet = ComponentFramework.PropertyTypes.DataSet;
type Navigation = ComponentFramework.Navigation;

export interface StateUnfundedRequestsGridProps {
  dataset: DataSet;
  navigation: Navigation;
}

/** Property-set aliases declared in ControlManifest.Input.xml. */
const ALIAS = {
  name: "name",
  ufrType: "ufrType",
  state: "state",
  priority: "priority",
  outcome: "outcome",
  validatedAmount: "validatedAmount",
  unfundedAmount: "unfundedAmount",
} as const;

const UNFUNDED_REQUESTS_ENTITY = "book_unfundedrequests";

/** book_ufrtype option value for a State UFR (1 = OPR). */
const UFR_TYPE_STATE = 0;

/** One row of the grid = one State UFR. */
interface UfrRow {
  id: string;
  name: string;
  stateName: string | null;
  priority: number | null;
  outcomeLabel: string | null;
  /** The Prioritization Funding's Validated amount; null on FY26 State UFRs (no PF). */
  validated: number | null;
  unfunded: number;
}

// Design Documentation.md §7 (grid), §8 (chips, status labels), §9 (toolbar).
// Same header and cell spec as the other Checkbook grids.
const headBand = {
  backgroundColor: CB.tableHead,
  color: tokens.colorNeutralForeground2,
  fontSize: "11px",
  // Explicit: the 11px label otherwise inherits the host's taller line height.
  lineHeight: "16px",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  whiteSpace: "nowrap",
  textAlign: "left",
  verticalAlign: "middle",
  borderBottomStyle: "none",
} as const;

const useStyles = makeStyles({
  root: {
    ...shorthands.padding("8px"),
    boxSizing: "border-box",
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
  },

  // ── Toolbar (§9): Title (count) only. Read-only, so no buttons. ──
  toolbar: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "12px",
    rowGap: "8px",
    ...shorthands.padding("4px", "2px", "8px", "2px"),
  },
  toolbarLeft: {
    display: "flex",
    alignItems: "center",
    columnGap: "16px",
    rowGap: "8px",
    flexWrap: "wrap",
    flexGrow: 1,
  },
  title: {
    fontSize: tokens.fontSizeBase400,
    fontWeight: tokens.fontWeightSemibold,
  },
  count: {
    color: tokens.colorNeutralForeground3,
    fontWeight: tokens.fontWeightRegular,
    marginLeft: "6px",
  },

  // ── Summary cards (§3) ──
  statStrip: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: "12px",
    rowGap: "12px",
    marginBottom: "12px",
  },
  summaryCard: { flexGrow: 1, flexBasis: 0 },

  // ── Grid (§7). Cell side padding is 8px, rows size to content (20px minimum). ──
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
    minWidth: "760px",
    borderCollapse: "separate",
    borderSpacing: 0,
  },
  th: {
    ...headBand,
    height: "40px",
    ...shorthands.padding("0", "12px"),
    position: "sticky",
    top: 0,
    zIndex: 2,
    // §7: every header cell is `padding: 0 12px`, first and last included.
    ":first-child": { borderTopLeftRadius: "8px", borderBottomLeftRadius: "8px" },
    ":last-child": { borderTopRightRadius: "8px", borderBottomRightRadius: "8px" },
  },
  num: {
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  row: {
    ":hover": { backgroundColor: CB.rowHover },
  },
  td: {
    // Minimum only: a row grows to its tallest cell (name + chips).
    height: "20px",
    ...shorthands.padding("6px", "8px"),
    verticalAlign: "middle",
    borderBottom: `1px solid ${CB.rowLine}`,
    whiteSpace: "nowrap",
  },
  // Identity column: name, chips underneath (§7/§8).
  firstCol: {
    minWidth: "240px",
    whiteSpace: "normal",
    verticalAlign: "top",
  },
  ufrLink: {
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase300,
    textAlign: "left",
  },
  unfunded: {
    color: tokens.colorPaletteRedForeground1,
  },
  muted: {
    color: tokens.colorNeutralForeground3,
  },
  // Footer: 52px, 11px / 600 / capitalized, same as the other Checkbook grids.
  totalsRow: {
    "& td": {
      height: "52px",
      ...shorthands.padding("0", "8px"),
      position: "sticky",
      bottom: "-1px",
      zIndex: 2,
      fontWeight: 600,
      fontSize: "11px",
      textTransform: "capitalize",
      verticalAlign: "middle",
      backgroundColor: tokens.colorNeutralBackground2,
      borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
      whiteSpace: "nowrap",
    },
  },
  empty: {
    ...shorthands.padding("16px"),
    color: tokens.colorNeutralForeground3,
  },
});

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** Blank text counts as missing. */
function nonEmpty(value: string | null | undefined): string | null {
  if (value === null || value === undefined || value === "") return null;
  return value;
}

function formatCurrency(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** book_outcome label → status-label variant, by meaning (§8). */
function outcomeKind(label: string): StatusKind {
  const t = label.toLowerCase();
  if (t.includes("denied") || t.includes("non-conduct")) return "danger";
  if (t.includes("approved")) return "success";
  if (t.includes("awaiting")) return "warning";
  if (t.includes("resource")) return "info";
  return "neutral";
}

export const StateUnfundedRequestsGridApp: React.FC<StateUnfundedRequestsGridProps> = (
  props
) => {
  const { dataset, navigation } = props;
  const styles = useStyles();

  // ---- State UFRs straight from the dataset. The subgrid may also hold the
  // RF's OPR UFR; the UFR Type column keeps only State rows (type 0). ----
  const rows = React.useMemo<UfrRow[]>(() => {
    return dataset.sortedRecordIds
      .map((id) => dataset.records[id])
      .filter((r) => toNumberOrNull(r.getValue(ALIAS.ufrType)) === UFR_TYPE_STATE)
      .map((r) => ({
        id: r.getRecordId(),
        name: nonEmpty(r.getValue(ALIAS.name) as string | null) ?? "(unnamed)",
        stateName: r.getFormattedValue(ALIAS.state) || null,
        priority: toNumberOrNull(r.getValue(ALIAS.priority)),
        outcomeLabel: r.getFormattedValue(ALIAS.outcome) || null,
        validated: toNumberOrNull(r.getValue(ALIAS.validatedAmount)),
        unfunded: toNumberOrNull(r.getValue(ALIAS.unfundedAmount)) ?? 0,
      }))
      // State first (alpha; unknown states sink), then Priority, then name.
      .sort((a, b) => {
        const cmp = (a.stateName ?? "￿").localeCompare(b.stateName ?? "￿");
        if (cmp !== 0) return cmp;
        const pa = a.priority ?? Number.MAX_SAFE_INTEGER;
        const pb = b.priority ?? Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return a.name.localeCompare(b.name);
      });
  }, [dataset.sortedRecordIds, dataset.records]);

  const totals = React.useMemo(() => {
    let validated = 0,
      unfunded = 0;
    for (const r of rows) {
      validated += r.validated ?? 0;
      unfunded += r.unfunded;
    }
    return { validated, unfunded };
  }, [rows]);

  const openUfr = (id: string): void => {
    void navigation.openForm({
      entityName: UNFUNDED_REQUESTS_ENTITY,
      entityId: id,
      openInNewWindow: false,
    });
  };

  return (
    // The form's PCF container is a flexbox, so this provider is a flex item
    // whose default min-width:auto would grow to the table's full width.
    // minWidth: 0 lets it shrink so the table scrolls inside scrollContainer.
    <FluentProvider
      theme={checkbookTheme}
      style={{ minWidth: 0, width: "100%", maxWidth: "100%" }}
    >
      <div className={styles.root}>
        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <span className={styles.title}>
              State Unfunded Requests
              <span className={styles.count}>({rows.length})</span>
            </span>
          </div>
        </div>

        {rows.length > 0 && (
          <div className={styles.statStrip}>
            <MoneyCard
              className={styles.summaryCard}
              title="Validated"
              amount={totals.validated}
            />
            {/* White at $0.00, amber while anything is unfunded (whole-cent compare). */}
            <MoneyCard
              className={styles.summaryCard}
              title="Unfunded"
              amount={totals.unfunded}
              tone={Math.round(totals.unfunded * 100) > 0 ? "warning" : "neutral"}
            />
          </div>
        )}

        {dataset.loading && rows.length === 0 ? (
          <Spinner label="Loading State Unfunded Requests…" />
        ) : rows.length === 0 ? (
          <div className={styles.empty}>
            No State Unfunded Requests under this Requirement Funding yet.
          </div>
        ) : (
          <div className={styles.scrollContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.th}>Unfunded Request</th>
                  <th className={styles.th}>State</th>
                  <th className={styles.th}>Outcome</th>
                  <th
                    className={mergeClasses(styles.th, styles.num)}
                    title="Validated amount of the Prioritization Funding behind the State UFR"
                  >
                    Validated
                  </th>
                  <th className={mergeClasses(styles.th, styles.num)}>Unfunded</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const chips: ChipData[] =
                    row.priority != null
                      ? [{ type: "priority", label: "Priority", value: `#${row.priority}` }]
                      : [];
                  return (
                    <tr key={row.id} className={styles.row}>
                      <td className={mergeClasses(styles.td, styles.firstCol)}>
                        <ItemName
                          name={
                            <Link
                              as="button"
                              className={styles.ufrLink}
                              onClick={() => openUfr(row.id)}
                            >
                              {row.name}
                            </Link>
                          }
                        />
                        <ChipList chips={chips} />
                      </td>
                      <td className={styles.td}>
                        {row.stateName ?? <span className={styles.muted}>—</span>}
                      </td>
                      <td className={styles.td}>
                        {row.outcomeLabel ? (
                          <StatusLabel kind={outcomeKind(row.outcomeLabel)}>
                            {row.outcomeLabel}
                          </StatusLabel>
                        ) : (
                          <span className={styles.muted}>—</span>
                        )}
                      </td>
                      <td className={mergeClasses(styles.td, styles.num)}>
                        {row.validated != null ? (
                          formatCurrency(row.validated)
                        ) : (
                          <span className={styles.muted}>—</span>
                        )}
                      </td>
                      <td
                        className={mergeClasses(
                          styles.td,
                          styles.num,
                          row.unfunded > 0 ? styles.unfunded : styles.muted
                        )}
                      >
                        {formatCurrency(row.unfunded)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className={styles.totalsRow}>
                  <td>Total</td>
                  <td />
                  <td />
                  <td className={styles.num}>{formatCurrency(totals.validated)}</td>
                  <td
                    className={mergeClasses(
                      styles.num,
                      totals.unfunded > 0 ? styles.unfunded : styles.muted
                    )}
                  >
                    {formatCurrency(totals.unfunded)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </div>
    </FluentProvider>
  );
};
