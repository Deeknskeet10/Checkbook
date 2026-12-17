import * as React from "react";
import {
  FluentProvider,
  Spinner,
  Combobox,
  Option,
  Link,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
} from "@fluentui/react-components";

import {
  CB,
  ChipData,
  ChipList,
  CollapsiblePanel,
  checkbookTheme,
} from "./designSystem";

import {
  RequirementDetailsRankApp,
} from "../../../RequirementDetailsRank/RequirementDetailsRank/RequirementDetailsRankApp";
import {
  PrioritizationFundingGridApp,
  PrioRow,
} from "../../../PrioritizationFundingGrid/PrioritizationFundingGrid/components/PrioritizationFundingGridApp";
import {
  RequirementDetailFundingGridApp,
  RDRow,
} from "../../../RequirementDetailFundingGrid/RequirementDetailFundingGrid/components/RequirementDetailFundingGridApp";

export interface RequirementFundingTabAppProps {
  webAPI: ComponentFramework.WebApi;
  navigation: ComponentFramework.Navigation;
  userSettings: ComponentFramework.UserSettings;
  parentRequirementId: string | null;
  isDisabled: boolean;
  allocatedHeight?: number;
  allocatedWidth?: number;
}

const FY_FILTER_ALL = "all" as const;
type FYFilter = number | typeof FY_FILTER_ALL;

const FV = "@OData.Community.Display.V1.FormattedValue";
const RF_ENTITY = "book_requirementfunding";
const PRIO_ENTITY = "book_prioritization";
const RD_ENTITY = "book_requirementdetails";

// Federal FY: Oct–Sept, named for ending year. Oct 2025 = FY 2026.
function currentFiscalYear(now: Date = new Date()): number {
  return now.getMonth() >= 9 ? now.getFullYear() + 1 : now.getFullYear();
}

function stripBraces(s: string | null | undefined): string {
  return (s ?? "").replace(/[{}]/g, "").toLowerCase();
}

function num(v: unknown): number {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function numOrNull(v: unknown): number | null {
  if (v == null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function formatMoney(n: number | null): string {
  if (n == null) return "";
  return n.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 0,
  });
}

interface RFRow {
  id: string;
  name: string;
  tdp: number | null;
  funded: number | null;
  withholding: number | null;
  fiscalYear: number | null;
  fiscalYearLabel: string | null;
}

// Design Documentation.md §7 (spacious grid), §8 (collapsible panel, waiting panel),
// §9 (toolbar). The Prioritization / Requirement Detail grids inside the panels are
// their own controls and keep their own styling.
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
    boxSizing: "border-box",
    overflow: "auto",
    fontFamily: tokens.fontFamilyBase,
    fontSize: tokens.fontSizeBase300,
    color: tokens.colorNeutralForeground1,
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.padding("8px", "12px", "16px", "12px"),
  },

  // Toolbar (§9): title · Fiscal Year picker · summary chips. Sticky so the picker stays
  // reachable while the panels scroll.
  toolbar: {
    position: "sticky",
    top: 0,
    zIndex: 5,
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "16px",
    rowGap: "8px",
    marginBottom: "8px",
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.padding("4px", "2px", "8px", "2px"),
  },
  title: { fontSize: tokens.fontSizeBase400, fontWeight: tokens.fontWeightSemibold },
  fyFilter: {
    display: "flex",
    alignItems: "center",
    columnGap: "8px",
    color: tokens.colorNeutralForeground3,
  },
  // §6 picker: grey fill, 2px blue-grey border on hover.
  combo: {
    minWidth: "140px",
    backgroundColor: CB.inputFill,
    border: "1px solid transparent",
    "::after": { display: "none" },
    ":hover": { backgroundColor: "#fff", ...shorthands.borderColor(`${CB.inputHover} !important`) },
  },
  // ChipList brings its own top margin; the toolbar centres it instead.
  summaryChips: { "& > div": { marginTop: "0" } },

  panels: { display: "flex", flexDirection: "column", rowGap: "16px", minWidth: 0 },

  // §8 "Waiting for data": one plain sentence on a soft grey panel.
  awaiting: {
    width: "100%",
    boxSizing: "border-box",
    ...shorthands.padding("12px", "16px"),
    backgroundColor: tokens.colorNeutralBackground2,
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
  },
  errorText: { color: CB.error },
  empty: { color: tokens.colorNeutralForeground3, ...shorthands.padding("12px", "4px") },

  // Requirement Fundings table (§7).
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
    minWidth: "640px",
    borderCollapse: "separate",
    borderSpacing: 0,
  },
  th: {
    ...headBand,
    height: "40px",
    ...shorthands.padding("0", "16px"),
    position: "sticky",
    top: 0,
    zIndex: 2,
    ":first-child": { borderTopLeftRadius: "8px", borderBottomLeftRadius: "8px" },
    ":last-child": { borderTopRightRadius: "8px", borderBottomRightRadius: "8px" },
  },
  row: { ":hover": { backgroundColor: CB.rowHover } },
  // Compact on request (the §7 spacious default is 56px rows, 12px 16px padding). 24px is the
  // minimum height; with 6px top and bottom around the 20px text line a row is about 32px.
  td: {
    height: "24px",
    ...shorthands.padding("6px", "16px"),
    verticalAlign: "middle",
    whiteSpace: "nowrap",
    borderBottom: `1px solid ${CB.rowLine}`,
  },
  // Identity column: the only one that wraps.
  nameCell: { minWidth: "300px", whiteSpace: "normal", wordBreak: "break-word" },
  recordLink: { textAlign: "left", fontWeight: tokens.fontWeightSemibold },
  context: { color: tokens.colorNeutralForeground3 },
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
});

export const RequirementFundingTabApp: React.FC<RequirementFundingTabAppProps> = (
  props
) => {
  const {
    webAPI,
    navigation,
    userSettings,
    parentRequirementId,
    isDisabled,
    allocatedHeight,
    allocatedWidth,
  } = props;

  // Subgrid PCF: allocatedHeight is the assigned pixel height, or -1 when the
  // host hasn't decided yet (initial render). Treat -1/undefined as "fill".
  const rootStyle: React.CSSProperties = {
    height:
      typeof allocatedHeight === "number" && allocatedHeight > 0
        ? `${allocatedHeight}px`
        : "100%",
    width:
      typeof allocatedWidth === "number" && allocatedWidth > 0
        ? `${allocatedWidth}px`
        : "100%",
  };

  const [prios, setPrios] = React.useState<PrioRow[]>([]);
  const [rds, setRds] = React.useState<RDRow[]>([]);
  const [rfs, setRfs] = React.useState<RFRow[]>([]);
  const [loading, setLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  // Bumped each time fresh data lands. The panels' children that read their rows once, at
  // mount (Requirement Details, Requirement Detail Funding), are keyed on it so they
  // rebuild with the new rows.
  const [dataVersion, setDataVersion] = React.useState(0);
  // Requirement whose data is already on screen. Only its first load shows the spinner and
  // hides the panels: a reload after a save (the grid's `onAfterSave`) updates in place, so
  // the Prioritization grid keeps its state, including an open Allocate dialog.
  const loadedFor = React.useRef<string | null>(null);

  React.useEffect(() => {
    if (!parentRequirementId) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    if (loadedFor.current !== parentRequirementId) setLoading(true);
    setError(null);

    const filter = `_book_requirement_value eq ${parentRequirementId} and statecode eq 0`;

    const prioSelect =
      "?$select=book_prioritizationid,book_name,book_statepriority," +
      "book_approvalstatus,book_newfiscalyear,book_fundingmode," +
      "book_newrequestedamount,book_newfundedamounttdp,book_validatedamount," +
      "_book_requirement_value,_book_state_value&$filter=" + filter;

    const rdSelect =
      "?$select=book_requirementdetailsid,book_name,_book_item_value," +
      "_book_mdep_value,_book_tdc_value,book_priorityorder," +
      "book_fundedamount,book_validatedamount,_book_requirement_value" +
      "&$filter=" + filter;

    const rfSelect =
      "?$select=book_requirementfundingid,book_name,book_newtdp," +
      "book_newfundedamount,book_newwithholding,book_newfiscalyear" +
      "&$filter=" + filter;

    Promise.all([
      webAPI.retrieveMultipleRecords(PRIO_ENTITY, prioSelect),
      webAPI.retrieveMultipleRecords(RD_ENTITY, rdSelect),
      webAPI.retrieveMultipleRecords(RF_ENTITY, rfSelect),
    ])
      .then(([prRes, rdRes, rfRes]) => {
        if (cancelled) return;

        const nextPrios: PrioRow[] = prRes.entities.map(
          (e: Record<string, unknown>) => ({
            id: e.book_prioritizationid as string,
            name: (e.book_name as string) ?? "(unnamed)",
            statePriority: (e.book_statepriority as number | null) ?? null,
            approvalStatus:
              (e[`book_approvalstatus${FV}`] as string | undefined) ?? null,
            fiscalYear: (e.book_newfiscalyear as number | null) ?? null,
            fiscalYearLabel:
              (e[`book_newfiscalyear${FV}`] as string | undefined) ?? null,
            stateName:
              (e[`_book_state_value${FV}`] as string | undefined) ?? null,
            fundingMode: (e.book_fundingmode as number | null) ?? null,
            fundingModeLabel:
              (e[`book_fundingmode${FV}`] as string | undefined) ?? null,
            requestedAmount: num(e.book_newrequestedamount),
            fundedAmount: num(e.book_newfundedamounttdp),
            validatedAmount: num(e.book_validatedamount),
            requirementId: stripBraces(e._book_requirement_value as string),
            requirementName:
              (e[`_book_requirement_value${FV}`] as string | undefined) ?? null,
          })
        );

        const nextRds: RDRow[] = rdRes.entities.map(
          (e: Record<string, unknown>) => ({
            id: e.book_requirementdetailsid as string,
            name: (e.book_name as string) ?? "(unnamed)",
            itemId: stripBraces(e._book_item_value as string) || null,
            itemName:
              (e[`_book_item_value${FV}`] as string | undefined) ?? null,
            mdepName:
              (e[`_book_mdep_value${FV}`] as string | undefined) ?? null,
            tdcName:
              (e[`_book_tdc_value${FV}`] as string | undefined) ?? null,
            priorityOrder: (e.book_priorityorder as number | null) ?? null,
            fundedAmount: numOrNull(e.book_fundedamount),
            validatedAmount: numOrNull(e.book_validatedamount),
            requirementId: stripBraces(e._book_requirement_value as string),
            requirementName:
              (e[`_book_requirement_value${FV}`] as string | undefined) ?? null,
          })
        );

        const nextRfs: RFRow[] = rfRes.entities.map(
          (e: Record<string, unknown>) => ({
            id: e.book_requirementfundingid as string,
            name: (e.book_name as string) ?? "(unnamed)",
            tdp: numOrNull(e.book_newtdp),
            funded: numOrNull(e.book_newfundedamount),
            withholding: numOrNull(e.book_newwithholding),
            fiscalYear: (e.book_newfiscalyear as number | null) ?? null,
            fiscalYearLabel:
              (e[`book_newfiscalyear${FV}`] as string | undefined) ?? null,
          })
        );

        setPrios(nextPrios);
        setRds(nextRds);
        setRfs(nextRfs);
        setDataVersion((v) => v + 1);
        loadedFor.current = parentRequirementId;
        setLoading(false);
        return null;
      })
      .catch((err: { message?: string }) => {
        if (cancelled) return;
        setError(err?.message ?? "Failed to load Requirement Funding data.");
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [parentRequirementId, webAPI, reloadKey]);

  const fyOptions = React.useMemo<{ value: number; label: string }[]>(() => {
    const seen = new Map<number, string>();
    for (const p of prios) {
      if (p.fiscalYear == null) continue;
      if (!seen.has(p.fiscalYear)) {
        seen.set(p.fiscalYear, p.fiscalYearLabel ?? `FY ${p.fiscalYear}`);
      }
    }
    for (const rf of rfs) {
      if (rf.fiscalYear == null) continue;
      if (!seen.has(rf.fiscalYear)) {
        seen.set(rf.fiscalYear, rf.fiscalYearLabel ?? `FY ${rf.fiscalYear}`);
      }
    }
    return Array.from(seen.entries())
      .map(([value, label]) => ({ value, label }))
      .sort((a, b) => b.value - a.value);
  }, [prios, rfs]);

  const [fyFilter, setFyFilter] = React.useState<FYFilter>(FY_FILTER_ALL);
  const fyDefaultApplied = React.useRef(false);

  React.useEffect(() => {
    if (fyOptions.length === 0) return;
    if (!fyDefaultApplied.current) {
      const cur = currentFiscalYear();
      const match = fyOptions.find((o) => o.label.includes(String(cur)));
      setFyFilter(match ? match.value : fyOptions[0].value);
      fyDefaultApplied.current = true;
    } else if (
      fyFilter !== FY_FILTER_ALL &&
      !fyOptions.some((o) => o.value === fyFilter)
    ) {
      setFyFilter(FY_FILTER_ALL);
    }
  }, [fyOptions, fyFilter]);

  const fyLabelFor = (value: number | null): string => {
    if (value == null) return "All";
    return fyOptions.find((o) => o.value === value)?.label ?? `FY ${value}`;
  };

  // Visibility per the spec confirmed with the user:
  // Sec 1: show if RDs exist
  // Sec 2: always show (FY-filtered)
  // Sec 3: show if Prios exist
  // Sec 4: show if RDs exist AND no Prios
  const hasPrios = prios.length > 0;
  const hasRDs = rds.length > 0;
  const showSec1 = hasRDs;
  const showSec3 = hasPrios;
  const showSec4 = hasRDs && !hasPrios;

  const refresh = React.useCallback(() => setReloadKey((k) => k + 1), []);

  const visibleRfs = React.useMemo(() => {
    if (fyFilter === FY_FILTER_ALL) return rfs;
    return rfs.filter((r) => r.fiscalYear === fyFilter);
  }, [rfs, fyFilter]);

  const styles = useStyles();
  // Panel open / closed lives here, not in the panels: every save reloads the data and the
  // panels remount while it loads, so they must come back the way the user left them.
  const [panelOpen, setPanelOpen] = React.useState({ rd: true, rf: true, pf: true, rdf: true });
  const onPanelOpen =
    (key: keyof typeof panelOpen) =>
    (open: boolean): void =>
      setPanelOpen((p) => ({ ...p, [key]: open }));

  const summaryChips: ChipData[] = [
    { type: "prioritization", label: "Prios", value: String(prios.length) },
    { type: "requirementDetail", label: "RDs", value: String(rds.length) },
    { type: "requirementFunding", label: "RFs", value: String(rfs.length) },
  ];

  if (!parentRequirementId) {
    return (
      <FluentProvider theme={checkbookTheme}>
        <div className={styles.root} style={rootStyle}>
          {/* §8 "Waiting for data": one plain sentence on a soft grey panel. */}
          <div className={styles.awaiting}>Save the Requirement to view its funding.</div>
        </div>
      </FluentProvider>
    );
  }

  return (
    <FluentProvider theme={checkbookTheme}>
      <div className={styles.root} style={rootStyle}>
        <div className={styles.toolbar}>
          <span className={styles.title}>Funding</span>
          {fyOptions.length > 0 && (
            <div className={styles.fyFilter}>
              <span>Fiscal Year</span>
              <Combobox
                className={styles.combo}
                aria-label="Fiscal Year"
                value={fyFilter === FY_FILTER_ALL ? "All" : fyLabelFor(fyFilter)}
                selectedOptions={[fyFilter === FY_FILTER_ALL ? FY_FILTER_ALL : String(fyFilter)]}
                onOptionSelect={(_e, data) => {
                  const v = data.optionValue;
                  if (!v || v === FY_FILTER_ALL) setFyFilter(FY_FILTER_ALL);
                  else setFyFilter(Number(v));
                }}
              >
                <Option value={FY_FILTER_ALL} text="All">
                  All
                </Option>
                {fyOptions.map((opt) => (
                  <Option key={opt.value} value={String(opt.value)} text={opt.label}>
                    {opt.label}
                  </Option>
                ))}
              </Combobox>
            </div>
          )}
          <div className={styles.summaryChips}>
            <ChipList chips={summaryChips} />
          </div>
        </div>

        {loading && <Spinner label="Loading funding data…" />}
        {error && <div className={mergeClasses(styles.awaiting, styles.errorText)}>{error}</div>}

        {!loading && !error && (
          <div className={styles.panels}>
            {showSec1 && (
              <CollapsiblePanel
                title="Requirement Details"
                defaultOpen={panelOpen.rd}
                onOpenChange={onPanelOpen("rd")}
              >
                <RequirementDetailsRankApp
                  key={dataVersion}
                  webAPI={webAPI}
                  navigation={navigation}
                  parentRequirementId={parentRequirementId}
                  initialRowsOverride={rds.map((r) => ({
                    id: r.id,
                    name: r.name,
                    priorityOrder: r.priorityOrder,
                    itemId: r.itemId,
                    itemLabel: r.itemName,
                    tdcLabel: r.tdcName,
                  }))}
                  onRefresh={refresh}
                  hideHeader
                />
              </CollapsiblePanel>
            )}

            <CollapsiblePanel
              title={`Requirement Fundings (${visibleRfs.length})`}
              defaultOpen={panelOpen.rf}
              onOpenChange={onPanelOpen("rf")}
            >
              {visibleRfs.length === 0 ? (
                <div className={styles.empty}>
                  No Requirement Fundings
                  {fyFilter !== FY_FILTER_ALL ? ` for ${fyLabelFor(fyFilter)}` : ""}.
                </div>
              ) : (
                <div className={styles.scrollContainer}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th className={styles.th}>Name</th>
                        <th className={styles.th}>FY</th>
                        <th className={mergeClasses(styles.th, styles.num)}>TDP</th>
                        <th className={mergeClasses(styles.th, styles.num)}>Funded</th>
                        <th className={mergeClasses(styles.th, styles.num)}>Withholding</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibleRfs.map((r) => (
                        <tr key={r.id} className={styles.row}>
                          <td className={mergeClasses(styles.td, styles.nameCell)}>
                            <Link
                              as="button"
                              className={styles.recordLink}
                              onClick={() =>
                                void navigation.openForm({
                                  entityName: RF_ENTITY,
                                  entityId: r.id,
                                })
                              }
                            >
                              {r.name}
                            </Link>
                          </td>
                          <td className={mergeClasses(styles.td, styles.context)}>
                            {r.fiscalYearLabel ??
                              (r.fiscalYear != null ? `FY ${r.fiscalYear}` : "")}
                          </td>
                          <td className={mergeClasses(styles.td, styles.num)}>{formatMoney(r.tdp)}</td>
                          <td className={mergeClasses(styles.td, styles.num)}>{formatMoney(r.funded)}</td>
                          <td className={mergeClasses(styles.td, styles.num)}>
                            {formatMoney(r.withholding)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CollapsiblePanel>

            {showSec3 && (
              <CollapsiblePanel
                title="Funding by Prioritizations"
                defaultOpen={panelOpen.pf}
                onOpenChange={onPanelOpen("pf")}
              >
                <PrioritizationFundingGridApp
                  webAPI={webAPI}
                  navigation={navigation}
                  userSettings={userSettings}
                  isDisabled={isDisabled}
                  width={0}
                  prioRowsOverride={prios}
                  fyFilterOverride={fyFilter}
                  hideTitle
                  onAfterSave={refresh}
                />
              </CollapsiblePanel>
            )}

            {showSec4 && (
              <CollapsiblePanel
                title="Funding by Requirement Details"
                defaultOpen={panelOpen.rdf}
                onOpenChange={onPanelOpen("rdf")}
              >
                <RequirementDetailFundingGridApp
                  key={dataVersion}
                  webAPI={webAPI}
                  navigation={navigation}
                  isDisabled={isDisabled}
                  width={0}
                  rdRowsOverride={rds}
                  fyFilterOverride={fyFilter}
                  hideTitle
                  onAfterSave={refresh}
                />
              </CollapsiblePanel>
            )}
          </div>
        )}
      </div>
    </FluentProvider>
  );
};