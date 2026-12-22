import * as React from "react";
import {
  FluentProvider,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Link,
  MessageBar,
  MessageBarBody,
  Spinner,
} from "@fluentui/react-components";
import {
  CB,
  checkbookTheme,
  ChipList,
  ChipData,
  ItemName,
  MoneyCard,
} from "./designSystem";

type DataSet = ComponentFramework.PropertyTypes.DataSet;
type WebApi = ComponentFramework.WebApi;
type Navigation = ComponentFramework.Navigation;

export interface RelatedPrioritizationFundingsGridProps {
  dataset: DataSet;
  webAPI: WebApi;
  navigation: Navigation;
  /** The Requirement Funding the form is open on (drives the TDP / Withhold cards). */
  requirementFundingId?: string;
}

/** Property-set aliases declared in ControlManifest.Input.xml. */
const ALIAS = {
  prioritization: "prioritization",
  validatedAmount: "validatedAmount",
  fundedAmount: "fundedAmount",
  unfundedAmount: "unfundedAmount",
} as const;

const PRIORITIZATION_ENTITY = "book_prioritization";
const PRIORITIZATION_FUNDING_ENTITY = "book_prioritizationfunding";
const REQUIREMENT_FUNDING_ENTITY = "book_requirementfunding";

const FV = "@OData.Community.Display.V1.FormattedValue";

/** Prioritization ids per `$filter` request, so the URL stays well under the limit. */
const PRIO_CHUNK = 40;

/** One row of the grid = one Prioritization Funding (a Prioritization allocated to this RF). */
interface FundingRow {
  /** book_prioritizationfunding id, the record the name links to. */
  id: string;
  prioritizationId: string;
  /** Prioritization name. Starts as the dataset lookup's display name. */
  name: string;
  stateName: string | null;
  statePriority: number | null;
  fundingModeLabel: string | null;
  /** The Prioritization's own Requested amount (it is not split per RF). */
  requested: number;
  validated: number;
  funded: number;
  unfunded: number;
}

interface PrioDetail {
  name: string;
  stateName: string | null;
  statePriority: number | null;
  fundingModeLabel: string | null;
  requested: number;
}

// Design Documentation.md §7 (grid), §8 (chips), §9 (toolbar). Same header and
// cell spec as PrioritizationFundingGrid.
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

  // ── Toolbar (§9): Title (count) ──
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
  banner: {
    marginBottom: "12px",
  },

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
  prioLink: {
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
  footNote: {
    marginTop: "8px",
  },
});

function stripBraces(id: string): string {
  return id.replace(/[{}]/g, "").toLowerCase();
}

function extractLookupId(value: unknown): string | null {
  if (!value) return null;
  const v = value as { id?: { guid?: string } | string; guid?: string };
  const raw = (typeof v.id === "object" ? v.id?.guid : v.id) ?? v.guid ?? null;
  return raw ? stripBraces(String(raw)) : null;
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function num(value: unknown): number {
  return toNumberOrNull(value) ?? 0;
}

function formatCurrency(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export const RelatedPrioritizationFundingsGridApp: React.FC<
  RelatedPrioritizationFundingsGridProps
> = (props) => {
  const { dataset, webAPI, navigation, requirementFundingId } = props;
  const styles = useStyles();

  // ---- Prioritization Fundings straight from the dataset (the junction rows) ----
  const dsRows = React.useMemo(() => {
    return dataset.sortedRecordIds.map((id) => {
      const r = dataset.records[id];
      const validated = num(r.getValue(ALIAS.validatedAmount));
      const funded = num(r.getValue(ALIAS.fundedAmount));
      // The junction's own formula column; derive it when the column is not bound.
      const unfunded =
        toNumberOrNull(r.getValue(ALIAS.unfundedAmount)) ?? Math.max(validated - funded, 0);
      return {
        id: r.getRecordId(),
        prioritizationId: extractLookupId(r.getValue(ALIAS.prioritization)) ?? "",
        lookupName: r.getFormattedValue(ALIAS.prioritization) ?? "",
        validated,
        funded,
        unfunded,
      };
    });
  }, [dataset.sortedRecordIds, dataset.records]);

  // ---- Prioritization details (name, State, priority, mode, Requested) ----
  const [prioDetails, setPrioDetails] = React.useState<Record<string, PrioDetail>>({});
  const [loadingPrios, setLoadingPrios] = React.useState(false);
  const [prioError, setPrioError] = React.useState<string | null>(null);

  const prioIdsKey = Array.from(
    new Set(dsRows.map((r) => r.prioritizationId).filter((id) => id))
  )
    .sort()
    .join("|");

  React.useEffect(() => {
    let cancelled = false;
    const ids = prioIdsKey ? prioIdsKey.split("|") : [];
    if (ids.length === 0) {
      setPrioDetails({});
      setLoadingPrios(false);
      return;
    }
    setLoadingPrios(true);
    setPrioError(null);

    void (async () => {
      try {
        const out: Record<string, PrioDetail> = {};
        for (let i = 0; i < ids.length; i += PRIO_CHUNK) {
          const filter = ids
            .slice(i, i + PRIO_CHUNK)
            .map((id) => `book_prioritizationid eq ${id}`)
            .join(" or ");
          const res = await webAPI.retrieveMultipleRecords(
            PRIORITIZATION_ENTITY,
            "?$select=book_name,_book_state_value,book_statepriority,book_fundingmode," +
              `book_newrequestedamount&$filter=${filter}`
          );
          for (const e of res.entities) {
            out[stripBraces(e.book_prioritizationid as string)] = {
              name: (e.book_name as string) ?? "",
              stateName: (e[`_book_state_value${FV}`] as string) ?? null,
              statePriority: toNumberOrNull(e.book_statepriority),
              fundingModeLabel: (e[`book_fundingmode${FV}`] as string) ?? null,
              requested: num(e.book_newrequestedamount),
            };
          }
        }
        if (cancelled) return;
        setPrioDetails(out);
      } catch {
        if (!cancelled) setPrioError("Could not load Prioritization details.");
      } finally {
        if (!cancelled) setLoadingPrios(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [prioIdsKey, webAPI]);

  const rows = React.useMemo<FundingRow[]>(() => {
    return dsRows
      .map((r) => {
        const p = prioDetails[r.prioritizationId];
        return {
          id: r.id,
          prioritizationId: r.prioritizationId,
          name: p?.name || r.lookupName || "(unnamed)",
          stateName: p?.stateName ?? null,
          statePriority: p?.statePriority ?? null,
          fundingModeLabel: p?.fundingModeLabel ?? null,
          requested: p?.requested ?? 0,
          validated: r.validated,
          funded: r.funded,
          unfunded: r.unfunded,
        };
      })
      // State first (alpha; unknown states sink), then State Priority, then name.
      .sort((a, b) => {
        const cmp = (a.stateName ?? "￿").localeCompare(b.stateName ?? "￿");
        if (cmp !== 0) return cmp;
        const pa = a.statePriority ?? Number.MAX_SAFE_INTEGER;
        const pb = b.statePriority ?? Number.MAX_SAFE_INTEGER;
        if (pa !== pb) return pa - pb;
        return a.name.localeCompare(b.name);
      });
  }, [dsRows, prioDetails]);

  // ---- Requirement Funding TDP + Withhold (the funding pool) ----
  const [tdp, setTdp] = React.useState<number | null>(null);
  const [withhold, setWithhold] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!requirementFundingId) return;
    let cancelled = false;
    void (async () => {
      try {
        const rec = await webAPI.retrieveRecord(
          REQUIREMENT_FUNDING_ENTITY,
          stripBraces(requirementFundingId),
          "?$select=book_newtdp,book_newwithholding"
        );
        if (cancelled) return;
        setTdp(num(rec.book_newtdp));
        setWithhold(num(rec.book_newwithholding));
      } catch {
        if (cancelled) return;
        setTdp(null);
        setWithhold(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [requirementFundingId, webAPI]);

  const totals = React.useMemo(() => {
    let requested = 0,
      validated = 0,
      funded = 0,
      unfunded = 0;
    for (const r of rows) {
      requested += r.requested;
      validated += r.validated;
      funded += r.funded;
      unfunded += r.unfunded;
    }
    return { requested, validated, funded, unfunded };
  }, [rows]);

  // Whole-cent comparison, so a float-sum epsilon never flags an exact match.
  const overAllocated =
    tdp != null && Math.round(totals.funded * 100) > Math.round(tdp * 100);

  const openFunding = (id: string): void => {
    void navigation.openForm({
      entityName: PRIORITIZATION_FUNDING_ENTITY,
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
        {/* Toolbar (§9): Title (count) only. Read-only: no Edit, Save or Refresh buttons. */}
        <div className={styles.toolbar}>
          <div className={styles.toolbarLeft}>
            <span className={styles.title}>
              Prioritization Fundings
              <span className={styles.count}>({rows.length})</span>
            </span>
          </div>
        </div>

        {tdp != null && (
          <div className={styles.statStrip}>
            <MoneyCard className={styles.summaryCard} title="TDP" amount={tdp} />
            <MoneyCard
              className={styles.summaryCard}
              title="Currently Funded"
              amount={totals.funded}
              tone={overAllocated ? "bad" : "neutral"}
            />
            {/* White at $0.00, amber while anything is unfunded (whole-cent compare). */}
            <MoneyCard
              className={styles.summaryCard}
              title="Unfunded"
              amount={totals.unfunded}
              tone={Math.round(totals.unfunded * 100) > 0 ? "warning" : "neutral"}
            />
            <MoneyCard
              className={styles.summaryCard}
              title="Withhold (Available)"
              amount={withhold ?? 0}
              tone={withhold != null && withhold < 0 ? "bad" : "good"}
            />
          </div>
        )}

        {prioError && (
          <MessageBar intent="error" className={styles.banner}>
            <MessageBarBody>{prioError}</MessageBarBody>
          </MessageBar>
        )}

        {dataset.loading && rows.length === 0 ? (
          <Spinner label="Loading Prioritization Fundings…" />
        ) : rows.length === 0 ? (
          <div className={styles.empty}>
            No Prioritization Fundings under this Requirement Funding yet.
          </div>
        ) : (
          <div className={styles.scrollContainer}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.th}>Prioritization</th>
                  <th className={styles.th}>State</th>
                  <th
                    className={mergeClasses(styles.th, styles.num)}
                    title="Requested for the whole Prioritization (not split by Requirement Funding)"
                  >
                    Requested
                  </th>
                  <th className={mergeClasses(styles.th, styles.num)}>Validated</th>
                  <th className={mergeClasses(styles.th, styles.num)}>Funded</th>
                  <th
                    className={mergeClasses(styles.th, styles.num)}
                    title="Validated minus Funded for this allocation"
                  >
                    Unfunded
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const chips: ChipData[] = [
                    row.statePriority != null
                      ? { type: "priority", label: "Priority", value: `#${row.statePriority}` }
                      : null,
                    row.fundingModeLabel
                      ? { type: "fundingMode", label: "Mode", value: row.fundingModeLabel }
                      : null,
                  ].filter((c): c is ChipData => c !== null);
                  return (
                    <tr key={row.id} className={styles.row}>
                      <td className={mergeClasses(styles.td, styles.firstCol)}>
                        <ItemName
                          name={
                            <Link
                              as="button"
                              className={styles.prioLink}
                              onClick={() => openFunding(row.id)}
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
                      <td className={mergeClasses(styles.td, styles.num)}>
                        {formatCurrency(row.requested)}
                      </td>
                      <td className={mergeClasses(styles.td, styles.num)}>
                        {formatCurrency(row.validated)}
                      </td>
                      <td className={mergeClasses(styles.td, styles.num)}>
                        {formatCurrency(row.funded)}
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
                  <td className={styles.num}>{formatCurrency(totals.requested)}</td>
                  <td className={styles.num}>{formatCurrency(totals.validated)}</td>
                  <td className={mergeClasses(styles.num, overAllocated && styles.unfunded)}>
                    {formatCurrency(totals.funded)}
                  </td>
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

        {loadingPrios && rows.length > 0 && (
          <div className={styles.footNote}>
            <Spinner size="tiny" label="Loading Prioritization details…" labelPosition="after" />
          </div>
        )}
      </div>
    </FluentProvider>
  );
};
