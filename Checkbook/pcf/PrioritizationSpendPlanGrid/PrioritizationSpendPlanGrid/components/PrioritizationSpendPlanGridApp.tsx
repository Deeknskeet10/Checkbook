import * as React from "react";
import {
  FluentProvider,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Button,
  Spinner,
  Text,
} from "@fluentui/react-components";
import {
  CB,
  ChevronIcon,
  RefreshIcon,
  TagLabel,
  borderedClass,
  buttonSize,
  checkbookTheme,
  formatMoney,
  useButtonStyles,
} from "./designSystem";
import {
  FundingChips,
  GridMoneyInput,
  MoneyText,
  UndoArrowIcon,
  SaveIcon,
  CollapseAllIcon,
  ExpandAllIcon,
  SplitTwoIcon,
} from "./dataGrid";
import { ConfirmCreateDialog, PlanToCreate } from "./confirmCreateDialog";
import { HistoryDialog, HistoryIcon } from "./historyDialog";

type DataSet = ComponentFramework.PropertyTypes.DataSet;
type WebApi = ComponentFramework.WebApi;

export interface PrioritizationSpendPlanGridProps {
  dataset: DataSet;
  webAPI: WebApi;
  isDisabled: boolean;
  width: number;
  /** Id of the parent Prioritization record (the form's record). */
  prioritizationId: string | null;
  /** The signed-in user; used to look up roles (who may record Actual any time). */
  userId: string;
  /** Org URL for the audit history calls; empty = same origin. */
  clientUrl: string;
}

/** Property-set aliases declared in ControlManifest.Input.xml. */
const ALIAS = {
  requirementFunding: "requirementFunding",
  fundedAmount: "fundedAmount",
  validatedAmount: "validatedAmount",
  spendPlanMode: "spendPlanMode",
} as const;

/** book_spendplanmode option values (mirror of the C# SpendPlanModeValues). */
const MODE_BREAKOUT = 0;

/**
 * Fund Center breakout is disabled for now: funding lines are planned at the
 * Prioritization Funding level only, with a single Planned/Actual/Variance
 * band each. Flip to true to restore the per-Fund-Center breakout driven by
 * the Prio's Itemized Details (the expandable bands and the ID crosscheck).
 */
const ENABLE_FC_BREAKOUT = false;

const SPEND_PLAN_ENTITY = "book_spendplan";
const PRIORITIZATION_ENTITY = "book_prioritization";
const ITEMIZED_DETAILS_ENTITY = "book_itemizeddetails";

/** Admin edit-lock toggle; mirrors SpendPlanEditLockGuard / book_spendPlanLock.js. */
const LOCK_ENV_VAR = "book_LockSpendPlanEdits";
/** "ARNG Checkbook - Lock Spend Plan": Yes = the Planned line is read-only for everyone here. */
const PLANNED_LOCK_ENV_VAR = "book_ARNGCheckbookLockSpendPlan";
/**
 * Roles that may record Actual for ANY month, including months that have not
 * finished (Actual = what the state really spent). Mirrors
 * SpendPlanValidator.ActualAnytimeRoles on the server, which is the real gate.
 */
const ACTUAL_ANYTIME_ROLES = [
  "Book - State PM",
  "Book - State Approver",
  "Book - State Administrator",
  "Book - Checkbook Administrator",
  "System Administrator",
];
/** Roles that see the History button. Display only: Dataverse's audit privileges are the real gate. */
const HISTORY_ROLES = ["Book - Checkbook Administrator", "System Administrator"];

const FV = "@OData.Community.Display.V1.FormattedValue";

/** Federal FY months in order, with their FY27+ decimal column names. */
const MONTHS: { label: string; col: string }[] = [
  { label: "Oct", col: "book_newoctober" },
  { label: "Nov", col: "book_newnovember" },
  { label: "Dec", col: "book_newdecember" },
  { label: "Jan", col: "book_newjanuary" },
  { label: "Feb", col: "book_newfebruary" },
  { label: "Mar", col: "book_newmarch" },
  { label: "Apr", col: "book_newapril" },
  { label: "May", col: "book_newmay" },
  { label: "Jun", col: "book_newjune" },
  { label: "Jul", col: "book_newjuly" },
  { label: "Aug", col: "book_newaugust" },
  { label: "Sep", col: "book_newseptember" },
];

const ROW_TYPE_PLANNED = 0;
const ROW_TYPE_ACTUAL = 1;
/**
 * Planned Adjustments: the working plan. The server creates it with each Planned row (equal to it,
 * month for month); the state then edits any month that has not ended and has no Actual. A month
 * locks when it ends (Eastern time). A month with an Actual (0 included) is overridden: locked, and counted at its Actual. That total (Actual where there is
 * one, else the adjustment) must equal the Prioritization Funding's Funded amount (not Planned:
 * Funded can drift from Planned after the plan is created).
 */
const ROW_TYPE_ADJUSTED = 2;
type RowType =
  | typeof ROW_TYPE_PLANNED
  | typeof ROW_TYPE_ACTUAL
  | typeof ROW_TYPE_ADJUSTED;

/** book_rowtype value → RowType (anything unrecognised is treated as Planned, as before). */
const toRowType = (v: number | null): RowType =>
  v === ROW_TYPE_ACTUAL
    ? ROW_TYPE_ACTUAL
    : v === ROW_TYPE_ADJUSTED
      ? ROW_TYPE_ADJUSTED
      : ROW_TYPE_PLANNED;

/**
 * True once the FY month (0 = Oct … 11 = Sep) is over, in Eastern time; the current month is not.
 * Mirrors SpendPlanCalendar.MonthHasEnded on the server, which is the real gate.
 */
const monthHasEnded = (fiscalYear: number, idx: number): boolean => {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "numeric",
  }).formatToParts(new Date());
  const part = (type: string): number =>
    Number(parts.find((p) => p.type === type)?.value);
  const calYear = idx < 3 ? fiscalYear - 1 : fiscalYear;
  const monthNum = ((idx + 9) % 12) + 1; // Oct=10 … Sep=9
  return part("year") * 12 + part("month") > calYear * 12 + monthNum;
};

const round2 = (n: number): number => Math.round(n * 100) / 100;

/** book_approvalstatus value for the final (NPM Review) state. */
const APPROVAL_FINAL = 4;
/** First fiscal year that uses this grid; earlier FYs keep the legacy page. */
const MIN_FISCAL_YEAR = 2027;

/** One Prioritization Funding row (per allocated Requirement Funding). */
interface PfRow {
  id: string;
  rfName: string;
  funded: number;
  /** book_spendplanmode; only Breakout (0) rows are planned on this grid. */
  mode: number | null;
}

/** A Fund Center band under a PF section. Key "" = state level / rollup. */
interface FcBucket {
  key: string;
  name: string;
  /** Sum of Itemized Detail funded amounts routed at this FC (Prio-wide). */
  idFunded: number;
}

/** A stored book_spendplan row (FY27 shape). */
interface SpRecord {
  id: string;
  pfId: string;
  fcKey: string;
  rowType: RowType;
  months: (number | null)[];
  /** book_plannedcompleted (Planned rows): set by the server once the plan is complete. */
  completed: boolean;
}

interface PrioInfo {
  fiscalYear: number | null;
  approvalStatus: number | null;
  fundCenterName: string;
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
    justifyContent: "space-between",
    flexWrap: "wrap",
    rowGap: "8px",
    columnGap: "12px",
    ...shorthands.padding("4px", "2px", "8px", "2px"),
  },
  toolbarTitle: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "12px",
    rowGap: "4px",
  },
  toolbarButtons: {
    display: "flex",
    columnGap: "8px",
    alignItems: "center",
  },
  // Action buttons (§5): subtle, borderless, icon + 14px label.
  toolbarButtonText: {
    color: tokens.colorNeutralForeground1,
    ...buttonSize,
    ":disabled": { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" },
  },
  banner: {
    ...shorthands.padding("6px", "10px"),
    marginBottom: "8px",
    borderRadius: tokens.borderRadiusMedium,
    fontSize: tokens.fontSizeBase200,
    whiteSpace: "normal",
    overflowWrap: "break-word",
  },
  bannerError: {
    backgroundColor: tokens.colorPaletteRedBackground1,
    color: tokens.colorPaletteRedForeground1,
  },
  bannerSuccess: {
    backgroundColor: tokens.colorPaletteGreenBackground1,
    color: tokens.colorPaletteGreenForeground1,
  },
  bannerWarn: {
    backgroundColor: tokens.colorPaletteYellowBackground1,
    color: tokens.colorPaletteYellowForeground1,
  },
  // Datagrid (Design Documentation.md §7 "Datagrid"): a compact, spreadsheet-style
  // table, `border-collapse: collapse`. 13px text; editable cells are the grey §6
  // input filling the whole cell, outlined by a 1px `#ddd` border (shared with
  // their neighbours); every other cell is plain white with no border. The
  // header and the narrow label column stay pinned; scrolls both ways.
  // Holds the grid and its busy overlay.
  gridWrap: { position: "relative" },
  // Translucent white over the grid, above its sticky cells (z-index 1-2), with a centred
  // spinner; it also catches clicks so nothing is edited mid-save.
  busyOverlay: {
    position: "absolute",
    inset: 0,
    zIndex: 10,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "rgba(255, 255, 255, 0.7)",
    cursor: "progress",
  },
  scrollContainer: {
    width: "100%",
    maxWidth: "100%",
    minWidth: 0,
    maxHeight: "640px",
    overflowX: "auto",
    overflowY: "auto",
  },
  table: {
    width: "100%",
    minWidth: "1564px", // 96 label + 12 x 112 months + 124 total
    // Fixed layout + <colgroup>: the width comes from the columns, never from the rows
    // showing (so it stays the same with every section collapsed).
    tableLayout: "fixed",
    borderCollapse: "collapse",
    fontSize: "13px",
    lineHeight: "16px",
    fontVariantNumeric: "tabular-nums",
  },
  // Month header: repeated inside each funding section (no table-wide header). No
  // fill; 11px / 700 / UPPERCASE as in §7. The empty first cell is pinned left like the
  // row labels so the months scroll under it.
  subHead: {
    height: "32px",
    ...shorthands.padding("0", "6px"),
    verticalAlign: "middle",
    backgroundColor: "#fff",
    border: "none",
    color: tokens.colorNeutralForeground2,
    fontSize: "11px",
    lineHeight: "16px",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    whiteSpace: "nowrap",
    textAlign: "right",
  },
  subHeadLabel: {
    position: "sticky",
    left: 0,
    zIndex: 1,
  },
  // Non-editable cell: white, no border. Band rows are 36px for breathing room.
  cell: {
    height: "36px",
    ...shorthands.padding("0", "6px"),
    verticalAlign: "middle",
    whiteSpace: "nowrap",
    textAlign: "right",
    backgroundColor: "#fff",
    border: "none",
  },
  // Editable cell: no padding, the input is the cell. The 1px `#ddd` border is the grid line.
  cellEdit: {
    height: "36px",
    ...shorthands.padding("0"),
    verticalAlign: "middle",
    backgroundColor: "#fff",
    border: "1px solid #ddd",
  },
  // Band label (Planned / Planned Adjustments / Actual / Variance): narrow, pinned left, opaque so
  // month cells do not show through while scrolling. Long labels wrap onto two lines
  // ("Planned / Adjustments"), which the 36px row holds.
  labelCell: {
    position: "sticky",
    left: 0,
    zIndex: 1,
    width: "96px",
    minWidth: "96px",
    textAlign: "left",
    whiteSpace: "normal",
    color: tokens.colorNeutralForeground2,
    fontWeight: tokens.fontWeightSemibold,
  },
  labelIndent: { paddingLeft: "20px" },
  // Planned Adjustments row while its total is not the Funded amount: orange, a warning that
  // does not block Save.
  warnCell: {
    backgroundColor: "#ffe3c7",
    "& input:not(:hover):not(:focus)": { backgroundColor: "#ffe3c7" },
  },
  warnLabel: { color: "#9a3412" },
  // An Actual above Funded, which cannot be saved: the error banner's pink (inputs too, until
  // hovered / focused).
  alertCell: {
    backgroundColor: "#fce8ea",
    "& input:not(:hover):not(:focus)": { backgroundColor: "#fce8ea" },
  },
  // A month whose typed Actual differs from its Planned Adjustment: both cells turn yellow.
  mismatchCell: {
    backgroundColor: "#fff4c2",
    "& input:not(:hover):not(:focus)": { backgroundColor: "#fff4c2" },
  },
  // Blue note above the Distribute row; sticky left like the status banner.
  lockNote: {
    position: "sticky",
    left: "8px",
    boxSizing: "border-box",
    maxWidth: "calc(100vw - 48px)",
    textAlign: "left",
    color: CB.brand,
    fontSize: "14px",
    lineHeight: "20px",
    whiteSpace: "normal",
  },
  totalCell: { fontWeight: tokens.fontWeightSemibold },
  // Prioritization Funding header row: white, a 1px `#ddd` line on top, and a click
  // target across the whole row. Hover tints the whole row light blue.
  sectionRow: {
    cursor: "pointer",
    ":hover td": { backgroundColor: CB.controlHoverBg },
  },
  // Row above a section's month header holding Auto Distribute (right-aligned): white, no border.
  autoCell: {
    height: "36px",
    paddingTop: "0",
    paddingBottom: "4px",
    paddingLeft: "8px",
    paddingRight: "8px",
    verticalAlign: "middle",
    textAlign: "right",
    backgroundColor: "#fff",
    border: "none",
  },
  // Pinned to the right edge of the visible area, so it stays in view while the months scroll.
  autoInner: {
    marginLeft: "auto",
    position: "sticky",
    right: "8px",
    display: "inline-flex",
    columnGap: "8px",
  },
  // Status banner (Design Documentation §8 Feedback), orange warning tone, on the Distribute row.
  // Sticky left, sized to the visible grid (bannerStyle) so it stays in view while the
  // months scroll sideways.
  statusBanner: {
    position: "sticky",
    left: "8px",
    boxSizing: "border-box",
    maxWidth: "calc(100vw - 48px)", // fallback before the grid has been measured
    textAlign: "left",
    ...shorthands.padding("10px", "14px"),
    ...shorthands.borderRadius("6px"),
    backgroundColor: "#fff1e3",
    borderLeft: "3px solid #ea580c",
    color: "#9a3412",
    fontSize: "14px",
    lineHeight: "20px",
    whiteSpace: "normal",
  },
  // Same banner in yellow: Funded changed since the plan was created, or a typed Actual
  // differs from its adjustment.
  statusBannerWarn: {
    backgroundColor: "#fffbeb",
    borderLeft: "3px solid #d97706",
    color: "#78350f",
  },
  // Banner on the left, Distribute buttons on the right.
  autoRow: {
    display: "flex",
    alignItems: "center",
    columnGap: "12px",
  },
  // The Unplanned chip's orange dot, inline in a sentence.
  unplannedDot: {
    display: "inline-block",
    width: "8px",
    height: "8px",
    marginRight: "4px",
    ...shorthands.borderRadius("50%"),
    backgroundColor: "#d97706",
  },
  // "Unbalanced Planned Adjustments and Funded": the same pill in the warning orange.
  unbalancedChip: {
    display: "inline-flex",
    alignItems: "center",
    height: "24px",
    ...shorthands.padding("0", "10px"),
    boxSizing: "border-box",
    ...shorthands.borderRadius("999px"),
    ...shorthands.border("1px", "solid", "#fdba74"),
    backgroundColor: "#fff1e3",
    color: "#9a3412",
    fontSize: "11px",
    fontWeight: 600,
    lineHeight: 1,
    whiteSpace: "nowrap",
  },
  // "Not created yet": the TagLabel pill in the §8 warning yellow.
  notCreatedChip: {
    display: "inline-flex",
    alignItems: "center",
    height: "24px",
    ...shorthands.padding("0", "10px"),
    boxSizing: "border-box",
    ...shorthands.borderRadius("999px"),
    backgroundColor: "#fef3c7",
    color: "#78350f",
    fontSize: "11px",
    fontWeight: 600,
    lineHeight: 1,
    whiteSpace: "nowrap",
  },
  // Blue outline button: white fill; text, icon and border take the brand colour (Save, Auto Distribute).
  brandButton: {
    color: CB.brand,
    ":hover": { color: CB.brand },
    ":hover:active": { color: CB.brand },
  },
  sectionCell: {
    height: "40px",
    paddingTop: "4px",
    paddingBottom: "8px",
    paddingLeft: "8px",
    paddingRight: "8px",
    verticalAlign: "middle",
    textAlign: "left",
    backgroundColor: "#fff",
    border: "none",
    borderTop: "1px solid #ddd",
  },
  // Pinned left inside the full-width cell so the title stays visible while the
  // months scroll sideways.
  sectionInner: {
    position: "sticky",
    left: "8px",
    display: "inline-flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "8px",
    rowGap: "4px",
    maxWidth: "calc(100vw - 80px)",
  },
  sectionToggle: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: "6px",
    ...shorthands.padding("4px", "6px"),
    ...shorthands.border("0"),
    ...shorthands.borderRadius("6px"),
    backgroundColor: "transparent",
    color: tokens.colorNeutralForeground1,
    fontFamily: tokens.fontFamilyBase,
    fontSize: "13px",
    fontWeight: tokens.fontWeightSemibold,
    cursor: "pointer",
    ":focus-visible": { outline: `2px solid ${CB.brand}`, outlineOffset: "1px" },
  },
  fcHeaderCell: {
    height: "32px",
    ...shorthands.padding("0", "8px", "0", "28px"),
    verticalAlign: "middle",
    textAlign: "left",
    backgroundColor: tokens.colorNeutralBackground2,
  },
  lockedCell: {
    color: tokens.colorNeutralForeground3,
  },
  lockIcon: { flexShrink: 0 },
  // The "O" that marks an adjustment overridden by its month's Actual.
  overriddenMark: { color: CB.brand, fontWeight: 700, flexShrink: 0 },
  // Legend at the top of a section; sticky left like the note under it.
  legend: {
    position: "sticky",
    left: "8px",
    boxSizing: "border-box",
    maxWidth: "calc(100vw - 48px)",
    display: "flex",
    flexWrap: "wrap",
    columnGap: "16px",
    marginBottom: "4px",
    color: tokens.colorNeutralForeground2,
    fontSize: "12px",
    lineHeight: "20px",
  },
  legendItem: { display: "inline-flex", alignItems: "center", columnGap: "6px" },
  srOnly: {
    position: "absolute",
    width: "1px",
    height: "1px",
    overflow: "hidden",
    clip: "rect(0 0 0 0)",
    whiteSpace: "nowrap",
  },
  // Adjusted − Actual below zero: over-executed, red.
  varianceOver: {
    color: CB.error,
  },
  // Adjusted − Actual above zero: under-executed, green.
  varianceUnder: {
    color: CB.addText,
  },
  empty: {
    ...shorthands.padding("16px"),
    color: tokens.colorNeutralForeground3,
  },
});

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function num(value: unknown): number {
  return toNumber(value) ?? 0;
}

function formatCurrency(value: number): string {
  return value.toLocaleString(undefined, {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: 2,
  });
}

function stripGuid(value: unknown): string | null {
  if (typeof value !== "string" || value === "") return null;
  return value.replace(/[{}]/g, "").toLowerCase();
}

function extractLookupId(value: unknown): string | null {
  if (!value) return null;
  const v = value as { id?: { guid?: string } | string; guid?: string };
  const raw = (typeof v.id === "object" ? v.id?.guid : v.id) ?? v.guid ?? null;
  return raw ? stripGuid(raw) : null;
}

/**
 * Reads the fiscal year from the raw option value; goal_fiscalyear values are
 * the calendar year itself, but fall back to parsing the label in case an
 * environment uses coded values.
 */
function parseFiscalYear(raw: unknown, label: string): number | null {
  const v = toNumber(
    typeof raw === "object" && raw !== null
      ? (raw as { Value?: number }).Value
      : raw
  );
  if (v !== null && v >= 1990 && v <= 2200) return v;
  const m = /(\d{4})/.exec(label);
  return m ? Number(m[1]) : null;
}

/**
 * Lock: Checkbook line icon (Design Documentation §10): 640 grid, round-capped
 * stroke, neutral grey `#727272`, 16px in-field size. Decorative; the cell
 * carries the "Locked" text for screen readers.
 */
const LockIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    className={className}
    width={16}
    height={16}
    viewBox="0 0 640 640"
    fill="none"
    stroke="#727272"
    strokeWidth={56}
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
    focusable="false"
  >
    <rect x="160" y="288" width="320" height="256" rx="48" />
    <path d="M224 288 V224 a96 96 0 0 1 192 0 V288" />
  </svg>
);

const cellKey = (
  pfId: string,
  fcKey: string,
  rowType: RowType,
  monthIdx: number
): string => `${pfId}|${fcKey}|${rowType}|${monthIdx}`;

const groupKey = (pfId: string, fcKey: string, rowType: RowType): string =>
  `${pfId}|${fcKey}|${rowType}`;

const nearlyEqual = (a: number, b: number): boolean => Math.abs(a - b) < 0.005;

export const PrioritizationSpendPlanGridApp: React.FC<
  PrioritizationSpendPlanGridProps
> = (props) => {
  const { dataset, webAPI, isDisabled } = props;
  // Width the form gives this control (px; -1 or 0 when unknown). The table is wider than
  // most form sections, so the scroll box must be clamped to it: without a clamp a host
  // that sizes itself to its content lets the table push the box wider instead of scrolling.
  const hostWidth = props.width > 0 ? Math.floor(props.width) : undefined;
  const styles = useStyles();
  const buttons = useButtonStyles();
  const bordered = borderedClass(buttons);
  const prioritizationId = props.prioritizationId
    ? stripGuid(props.prioritizationId)
    : null;

  // ----- PF rows straight from the bound subgrid dataset -----
  // This grid is the Breakout surface only: State-Rollup / Central allocations
  // are planned elsewhere (state page / requirement form), so they are filtered
  // out here and surfaced as a count so their funding is never silently hidden.
  const allPfRows = React.useMemo<PfRow[]>(() => {
    return dataset.sortedRecordIds.map((id) => {
      const r = dataset.records[id];
      return {
        id: stripGuid(id) ?? id,
        rfName:
          r.getFormattedValue(ALIAS.requirementFunding) || "(unnamed funding)",
        funded: num(r.getValue(ALIAS.fundedAmount)),
        mode: toNumber(r.getValue(ALIAS.spendPlanMode)),
      };
    });
  }, [dataset.sortedRecordIds, dataset.records]);

  const pfRows = React.useMemo(
    () => allPfRows.filter((pf) => pf.mode === MODE_BREAKOUT),
    [allPfRows]
  );
  const nonBreakoutCount = allPfRows.length - pfRows.length;

  // ----- Server data -----
  const [prioInfo, setPrioInfo] = React.useState<PrioInfo | null>(null);
  const [idBuckets, setIdBuckets] = React.useState<FcBucket[] | null>(null);
  const [spRecords, setSpRecords] = React.useState<SpRecord[] | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  // reloadKey whose Spend Plan rows are on screen; differs from reloadKey while a reload
  // (after Save or Refresh) is in flight, which shows the busy overlay.
  const [loadedKey, setLoadedKey] = React.useState(0);
  // Set by a successful Save: drop the typed values only once the saved rows have loaded,
  // so the grid never flashes the old (e.g. empty) plan in between.
  const clearEditsOnLoad = React.useRef(false);
  // Visible width of the scrolling grid. A sticky element only stays put when it is
  // narrower than the (table-wide) cell holding it, so the status banners are sized to
  // this rather than to the 1564px table; otherwise they scroll away with the months.
  const [scrollEl, setScrollEl] = React.useState<HTMLDivElement | null>(null);
  const [viewWidth, setViewWidth] = React.useState<number | null>(null);
  React.useEffect(() => {
    if (!scrollEl) return;
    const measure = (): void => setViewWidth(scrollEl.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(scrollEl);
    return () => observer.disconnect();
  }, [scrollEl]);
  // Banner width: the visible grid less the cell's 8px padding on each side.
  const bannerStyle: React.CSSProperties | undefined =
    viewWidth !== null ? { width: Math.max(viewWidth - 16, 200) } : undefined;

  // ----- Admin edit-lock -----
  const [locked, setLocked] = React.useState(false);
  const [plannedLocked, setPlannedLocked] = React.useState(false);
  const [actualEditor, setActualEditor] = React.useState(false);
  const [canViewHistory, setCanViewHistory] = React.useState(false);

  // Roles: direct assignments OR team-derived (mirrors UserRoleHelper). A failed
  // lookup leaves Actual read-only (the server enforces the rule either way) and hides History.
  React.useEffect(() => {
    const userId = stripGuid(props.userId);
    if (!userId) return;
    let cancelled = false;
    const roleFilter =
      `systemuserroles_association/any(o:o/systemuserid eq ${userId})` +
      ` or teamroles_association/any(t:t/teammembership_association/any(m:m/systemuserid eq ${userId}))`;
    webAPI
      .retrieveMultipleRecords("role", `?$select=name&$filter=${roleFilter}`)
      .then((resp) => {
        if (cancelled) return undefined;
        const hasAny = (names: string[]): boolean =>
          resp.entities.some((r) => names.includes(r.name as string));
        setActualEditor(hasAny(ACTUAL_ANYTIME_ROLES));
        setCanViewHistory(hasAny(HISTORY_ROLES));
        return undefined;
      })
      .catch(() => {
        if (cancelled) return;
        setActualEditor(false);
        setCanViewHistory(false);
      });
    return () => {
      cancelled = true;
    };
  }, [props.userId, webAPI]);

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await webAPI.retrieveMultipleRecords(
          "environmentvariabledefinition",
          `?$select=defaultvalue&$filter=schemaname eq '${PLANNED_LOCK_ENV_VAR}'` +
            "&$expand=environmentvariabledefinition_environmentvariablevalue($select=value)"
        );
        if (cancelled) return;
        const def = res.entities[0];
        const values =
          (def?.environmentvariabledefinition_environmentvariablevalue as
            | { value?: string }[]
            | undefined) ?? [];
        const raw = values.length ? values[0].value : def?.defaultvalue;
        const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
        setPlannedLocked(v === "true" || v === "yes" || v === "1");
      } catch {
        // Advisory in the UI; SpendPlanValidator is the real gate.
        if (!cancelled) setPlannedLocked(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webAPI, reloadKey]);

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await webAPI.retrieveMultipleRecords(
          "environmentvariabledefinition",
          `?$select=defaultvalue&$filter=schemaname eq '${LOCK_ENV_VAR}'` +
            "&$expand=environmentvariabledefinition_environmentvariablevalue($select=value)"
        );
        if (cancelled) return;
        const def = res.entities[0];
        if (!def) {
          setLocked(false);
          return;
        }
        const values =
          (def.environmentvariabledefinition_environmentvariablevalue as
            | { value?: string }[]
            | undefined) ?? [];
        const raw = values.length ? values[0].value : def.defaultvalue;
        const v = typeof raw === "string" ? raw.trim().toLowerCase() : "";
        setLocked(v === "true" || v === "yes" || v === "1");
      } catch {
        // Lock state is advisory in the UI; the plugin guard is the real gate.
        if (!cancelled) setLocked(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webAPI, reloadKey]);

  React.useEffect(() => {
    if (!prioritizationId) return;
    let cancelled = false;
    setLoadError(null);

    void (async () => {
      try {
        const prio = await webAPI.retrieveRecord(
          PRIORITIZATION_ENTITY,
          prioritizationId,
          "?$select=book_newfiscalyear,book_approvalstatus,_book_fundcenter_value"
        );
        if (cancelled) return;
        setPrioInfo({
          fiscalYear: parseFiscalYear(
            prio.book_newfiscalyear,
            (prio[`book_newfiscalyear${FV}`] as string) ?? ""
          ),
          approvalStatus: toNumber(prio.book_approvalstatus),
          fundCenterName:
            (prio[`_book_fundcenter_value${FV}`] as string) ?? "",
        });

        // Fund Center breakout is off — skip the Itemized Details lookup that
        // builds the per-FC bands; every funding line plans at the state level.
        if (!ENABLE_FC_BREAKOUT) {
          setIdBuckets([]);
          return;
        }

        const ids = await webAPI.retrieveMultipleRecords(
          ITEMIZED_DETAILS_ENTITY,
          "?$select=_book_fundcenter_value,book_fundedamount" +
            `&$filter=_book_prioritization_value eq ${prioritizationId} and statecode eq 0`
        );
        if (cancelled) return;
        const byFc = new Map<string, FcBucket>();
        for (const e of ids.entities) {
          const fcId = stripGuid(e._book_fundcenter_value) ?? "";
          const name = (e[`_book_fundcenter_value${FV}`] as string) ?? "";
          const existing = byFc.get(fcId);
          const funded = num(e.book_fundedamount);
          if (existing) existing.idFunded += funded;
          else byFc.set(fcId, { key: fcId, name, idFunded: funded });
        }
        setIdBuckets(Array.from(byFc.values()));
      } catch {
        if (!cancelled)
          setLoadError("Could not load the Prioritization or its Itemized Details.");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [prioritizationId, webAPI, reloadKey]);

  React.useEffect(() => {
    const pfIds = pfRows.map((p) => p.id);
    const key = reloadKey;
    /** This load is on screen: lift the overlay and drop edits a Save just stored. */
    const markLoaded = (): void => {
      if (clearEditsOnLoad.current) {
        clearEditsOnLoad.current = false;
        setEdits({});
      }
      setLoadedKey(key);
    };
    if (pfIds.length === 0) {
      setSpRecords([]);
      markLoaded();
      return;
    }
    let cancelled = false;

    const filter = pfIds
      .map((id) => `_book_prioritizationfunding_value eq ${id}`)
      .join(" or ");
    const monthCols = MONTHS.map((m) => m.col).join(",");
    const options =
      `?$select=book_spendplanid,_book_prioritizationfunding_value,_book_fundcenter_value,book_rowtype,book_plannedcompleted,${monthCols}` +
      `&$filter=(${filter}) and statecode eq 0`;

    void (async () => {
      try {
        const res = await webAPI.retrieveMultipleRecords(
          SPEND_PLAN_ENTITY,
          options
        );
        if (cancelled) return;
        setSpRecords(
          res.entities.map((e) => ({
            id: e.book_spendplanid as string,
            pfId: stripGuid(e._book_prioritizationfunding_value) ?? "",
            fcKey: stripGuid(e._book_fundcenter_value) ?? "",
            rowType: toRowType(toNumber(e.book_rowtype)),
            months: MONTHS.map((m) => toNumber(e[m.col])),
            completed: e.book_plannedcompleted === true,
          }))
        );
        markLoaded();
      } catch {
        if (cancelled) return;
        markLoaded();
        setLoadError(
          "Could not load existing Spend Plan rows. If this is a new install, check that the " +
            "Planned Completed column (book_plannedcompleted) exists on Spend Plan."
        );
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [pfRows, webAPI, reloadKey]);

  const recordMap = React.useMemo(() => {
    const map = new Map<string, SpRecord>();
    (spRecords ?? []).forEach((r) =>
      map.set(groupKey(r.pfId, r.fcKey, r.rowType), r)
    );
    return map;
  }, [spRecords]);

  // ----- FC buckets shown under each PF section -----
  // Union of the FCs on the Prio's Itemized Details and any FCs that already
  // have stored spend plan rows (so no data is hidden after FCs change).
  const fcBuckets = React.useMemo<FcBucket[]>(() => {
    const byKey = new Map<string, FcBucket>();
    (idBuckets ?? []).forEach((b) => byKey.set(b.key, { ...b }));
    (spRecords ?? []).forEach((r) => {
      if (!byKey.has(r.fcKey))
        byKey.set(r.fcKey, { key: r.fcKey, name: "", idFunded: 0 });
    });
    const stateName = prioInfo?.fundCenterName
      ? `State level (${prioInfo.fundCenterName})`
      : "State level";
    const buckets = Array.from(byKey.values()).map((b) =>
      b.key === "" ? { ...b, name: stateName } : b
    );
    buckets.sort((a, b) => {
      if (a.key === "") return -1;
      if (b.key === "") return 1;
      return a.name.localeCompare(b.name);
    });
    return buckets;
  }, [idBuckets, spRecords, prioInfo]);

  // Only a real breakdown (2+ distinct destinations) warrants expandable
  // bands; a single destination stays on the rollup row (fc empty). Gated off
  // for now (see ENABLE_FC_BREAKOUT) so every line plans at the state level.
  const multiFc = ENABLE_FC_BREAKOUT && fcBuckets.length > 1;

  // ----- Gating -----
  const fiscalYear = prioInfo?.fiscalYear ?? null;
  const isFy27Plus = fiscalYear !== null && fiscalYear >= MIN_FISCAL_YEAR;
  const isFinalApproved = prioInfo?.approvalStatus === APPROVAL_FINAL;
  const canEdit = !isDisabled && isFy27Plus && isFinalApproved && !locked;

  /** True when the given FY month is fully in the past. */
  const monthPassed = React.useCallback(
    (idx: number): boolean => {
      if (fiscalYear === null) return false;
      const calYear = idx < 3 ? fiscalYear - 1 : fiscalYear;
      const monthNum = (idx + 9) % 12; // Oct=9 … Sep=8
      const monthEnd = new Date(calYear, monthNum + 1, 1);
      return new Date() >= monthEnd;
    },
    [fiscalYear]
  );

  // ----- Edits -----
  const [edits, setEdits] = React.useState<Record<string, string>>({});
  const [saving, setSaving] = React.useState(false);
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [saveSuccess, setSaveSuccess] = React.useState(false);
  // New Spend Plans waiting on the "Planned is FINAL" confirmation; null = modal closed.
  const [confirmPlans, setConfirmPlans] = React.useState<PlanToCreate[] | null>(null);
  // Funding line whose history modal is open; null = closed.
  const [historyPf, setHistoryPf] = React.useState<PfRow | null>(null);
  // Where the modals mount: inside the FluentProvider, so they inherit its theme.
  const [portalRoot, setPortalRoot] = React.useState<HTMLElement | null>(null);
  // Fund Center breakdown (only reachable when ENABLE_FC_BREAKOUT is on).
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());
  // Prioritization Fundings the user has collapsed (all start expanded).
  const [collapsed, setCollapsed] = React.useState<Set<string>>(new Set());

  const storedCell = React.useCallback(
    (pfId: string, fcKey: string, rowType: RowType, idx: number): number | null =>
      recordMap.get(groupKey(pfId, fcKey, rowType))?.months[idx] ?? null,
    [recordMap]
  );

  const effectiveCell = React.useCallback(
    (pfId: string, fcKey: string, rowType: RowType, idx: number): number | null => {
      const pending = edits[cellKey(pfId, fcKey, rowType, idx)];
      if (pending !== undefined) return toNumber(pending);
      return storedCell(pfId, fcKey, rowType, idx);
    },
    [edits, storedCell]
  );

  /** True once the server has made the Adjusted partner row (it does so when Planned is first saved). */
  const hasAdjustedRow = React.useCallback(
    (pfId: string, fcKey: string): boolean =>
      recordMap.has(groupKey(pfId, fcKey, ROW_TYPE_ADJUSTED)),
    [recordMap]
  );

  /** True once a Planned record exists for this funding line. */
  const hasPlannedRow = React.useCallback(
    (pfId: string, fcKey = ""): boolean =>
      recordMap.has(groupKey(pfId, fcKey, ROW_TYPE_PLANNED)),
    [recordMap]
  );

  /**
   * Planned is finished (mirrors SpendPlanCompletion on the server): flagged, or all 12
   * stored months hold an amount totalling Funded. Judged from stored values only, so
   * typing never locks a cell. Finished = Planned locks, Adjusted and Actual open.
   */
  const plannedComplete = React.useCallback(
    (pfId: string, fcKey = ""): boolean => {
      const rec = recordMap.get(groupKey(pfId, fcKey, ROW_TYPE_PLANNED));
      if (!rec) return false;
      if (rec.completed) return true;
      const funded = pfRows.find((p) => p.id === pfId)?.funded ?? 0;
      return (
        funded > 0 &&
        rec.months.every((m) => m !== null) &&
        nearlyEqual(rec.months.reduce<number>((acc, m) => acc + (m ?? 0), 0), funded)
      );
    },
    [recordMap, pfRows]
  );

  /**
   * The Planned Adjustments amount to show for a month.
   *  - A typed value wins. A cleared cell is null: empty on screen, 0 in totals and on save.
   *  - With an UNSAVED Planned edit, or no Adjusted row yet, it mirrors Planned: Planned
   *    is only editable while unfinished, and then the server keeps Adjusted equal to it.
   *  - Otherwise the stored value.
   */
  const adjustedCell = React.useCallback(
    (pfId: string, fcKey: string, idx: number): number | null => {
      const pending = edits[cellKey(pfId, fcKey, ROW_TYPE_ADJUSTED, idx)];
      // A cleared cell stays empty (it counts as 0, and saves as 0).
      if (pending !== undefined) return toNumber(pending);
      if (
        edits[cellKey(pfId, fcKey, ROW_TYPE_PLANNED, idx)] !== undefined ||
        !hasAdjustedRow(pfId, fcKey)
      )
        return effectiveCell(pfId, fcKey, ROW_TYPE_PLANNED, idx);
      return storedCell(pfId, fcKey, ROW_TYPE_ADJUSTED, idx) ?? 0;
    },
    [edits, hasAdjustedRow, effectiveCell, storedCell]
  );

  /** The value a cell displays: Adjusted is derived, Planned / Actual are stored-or-typed. */
  const cellValue = React.useCallback(
    (pfId: string, fcKey: string, rowType: RowType, idx: number): number | null =>
      rowType === ROW_TYPE_ADJUSTED
        ? adjustedCell(pfId, fcKey, idx)
        : effectiveCell(pfId, fcKey, rowType, idx),
    [adjustedCell, effectiveCell]
  );

  const onCellChange = (
    pfId: string,
    fcKey: string,
    rowType: RowType,
    idx: number,
    value: string
  ): void => {
    setSaveSuccess(false);
    setEdits((prev) => {
      const next = { ...prev, [cellKey(pfId, fcKey, rowType, idx)]: value };
      // An Actual overrides the month, so an unsaved adjustment there no longer applies.
      if (rowType === ROW_TYPE_ACTUAL && toNumber(value) !== null)
        delete next[cellKey(pfId, fcKey, ROW_TYPE_ADJUSTED, idx)];
      return next;
    });
  };

  const hasEdits = React.useMemo(() => {
    return Object.entries(edits).some(([key, value]) => {
      const [pfId, fcKey, rowType, idx] = key.split("|");
      const stored = storedCell(
        pfId,
        fcKey,
        Number(rowType) as RowType,
        Number(idx)
      );
      return toNumber(value) !== stored;
    });
  }, [edits, storedCell]);

  const onDiscard = (): void => {
    setEdits({});
    setSaveError(null);
    setSaveSuccess(false);
  };

  /**
   * Save. When the save would create a Spend Plan (a funding line with no Planned row yet),
   * it first stops at the confirmation modal: Planned is final once created. Confirm and
   * Create calls this again with confirmed = true.
   */
  const onSave = async (confirmed = false): Promise<void> => {
    if (!hasEdits || saving) return;
    if (!confirmed) {
      const newPlans: PlanToCreate[] = pfRows
        .filter((pf) => pfRowEdited(pf.id, ROW_TYPE_PLANNED) && !hasPlannedRow(pf.id))
        .map((pf) => ({
          pfId: pf.id,
          name: pf.rfName,
          months: MONTHS.map((_m, idx) => effectiveCell(pf.id, "", ROW_TYPE_PLANNED, idx) ?? 0),
        }));
      if (newPlans.length > 0) {
        setConfirmPlans(newPlans);
        return;
      }
    }
    setSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    // Everything is spent: the blank Actual months of the lines being saved become 0.
    const zeroFill: Record<string, string> = {};
    for (const pf of pfRows) {
      if (!pfDirty(pf.id)) continue;
      for (const idx of actualMonthsToZero(pf.id))
        zeroFill[cellKey(pf.id, "", ROW_TYPE_ACTUAL, idx)] = "0";
    }
    const toSave = { ...edits, ...zeroFill };

    // Group changed cells into one payload per stored row.
    const groups = new Map<
      string,
      {
        pfId: string;
        fcKey: string;
        rowType: RowType;
        order: number;
        changes: Record<string, number | null>;
      }
    >();
    // Planned first (the server carries each Planned change into Adjusted), then typed Actual,
    // then the adjustments of the months still open. The filled-in zeros go
    // last: an Actual, even 0, locks its month's adjustment.
    const saveOrder: Record<RowType, number> = {
      [ROW_TYPE_PLANNED]: 0,
      [ROW_TYPE_ACTUAL]: 1,
      [ROW_TYPE_ADJUSTED]: 2,
    };
    const ZERO_FILL_ORDER = 3;
    for (const [key, value] of Object.entries(toSave)) {
      const [pfId, fcKey, rowTypeStr, idxStr] = key.split("|");
      const rowType = Number(rowTypeStr) as RowType;
      const idx = Number(idxStr);
      const newValue = toNumber(value);
      if (newValue === storedCell(pfId, fcKey, rowType, idx)) continue;
      const order = key in zeroFill ? ZERO_FILL_ORDER : saveOrder[rowType];
      const gk = `${groupKey(pfId, fcKey, rowType)}|${order}`;
      const group =
        groups.get(gk) ?? { pfId, fcKey, rowType, order, changes: {} };
      // Blank Planned Adjustments months cannot reach here: Save stays off until the user
      // fills them in (0 included), so a cleared cell is never silently saved as 0.
      group.changes[MONTHS[idx].col] = newValue;
      groups.set(gk, group);
    }

    const orderedGroups = Array.from(groups.values()).sort((a, b) => a.order - b.order);
    // Rows created by this save, so a later group updates them instead of creating a second one.
    const createdIds = new Map<string, string>();

    try {
      for (const group of orderedGroups) {
        const rowKey = groupKey(group.pfId, group.fcKey, group.rowType);
        const existingId = recordMap.get(rowKey)?.id ?? createdIds.get(rowKey);
        if (existingId) {
          await webAPI.updateRecord(SPEND_PLAN_ENTITY, existingId, group.changes);
        } else if (group.rowType === ROW_TYPE_ADJUSTED) {
          // The server makes Adjusted with each Planned row. A finished plan without one
          // (saved before that step ran) gets it here: a copy of Planned (the only shape
          // the server accepts for a new row), then the typed amounts.
          const planned = recordMap.get(
            groupKey(group.pfId, group.fcKey, ROW_TYPE_PLANNED)
          );
          if (!planned) continue;
          const rfName = pfRows.find((p) => p.id === group.pfId)?.rfName;
          const copy: Record<string, unknown> = {
            "book_PrioritizationFunding@odata.bind": `/book_prioritizationfundings(${group.pfId})`,
            book_rowtype: ROW_TYPE_ADJUSTED,
            book_name: `${rfName ?? "Spend Plan"} - State - Adjusted`,
          };
          MONTHS.forEach((m, i) => {
            copy[m.col] = planned.months[i] ?? 0;
          });
          const created = await webAPI.createRecord(SPEND_PLAN_ENTITY, copy);
          const amounts: Record<string, number> = {};
          MONTHS.forEach((m, i) => {
            amounts[m.col] = adjustedCell(group.pfId, group.fcKey, i) ?? 0;
          });
          await webAPI.updateRecord(SPEND_PLAN_ENTITY, created.id, amounts);
        } else {
          const pf = pfRows.find((p) => p.id === group.pfId);
          const fcName = fcBuckets.find((b) => b.key === group.fcKey)?.name;
          const payload: Record<string, unknown> = {
            ...group.changes,
            // FY27 rows anchor on the PF junction; book_prioritization stays
            // empty (the legacy alternate key allows only one row per Prio).
            "book_PrioritizationFunding@odata.bind": `/book_prioritizationfundings(${group.pfId})`,
            book_rowtype: group.rowType,
            book_name: `${pf?.rfName ?? "Spend Plan"} - ${
              group.fcKey ? fcName ?? "FC" : "State"
            } - ${group.rowType === ROW_TYPE_ACTUAL ? "Actual" : "Planned"}`,
          };
          if (group.fcKey)
            payload["book_FundCenter@odata.bind"] = `/book_fundcenters(${group.fcKey})`;
          const created = await webAPI.createRecord(SPEND_PLAN_ENTITY, payload);
          createdIds.set(rowKey, created.id);
        }
      }
      // The typed values stay on screen (under the overlay) until the saved rows load.
      clearEditsOnLoad.current = true;
      setSaveSuccess(true);
      setReloadKey((k) => k + 1);
    } catch (e) {
      const raw =
        (e as { message?: string })?.message ??
        "Some Spend Plan rows could not be saved.";
      // Dataverse duplicate-key error: the old one-row-per-Prioritization key
      // (book_uniquestatespendplan on book_prioritization) is still in this environment,
      // so a second funding line on the same Prioritization can't get its own row.
      const message = /entity key/i.test(raw)
        ? "This funding line's Spend Plan row could not be created: this environment still has the old " +
          "one-Spend-Plan-per-Prioritization key (book_uniquestatespendplan). An administrator must delete it " +
          "(Tables > Spend Plan > Keys). Lines that saved before this one are kept."
        : raw;
      setSaveError(message);
      // Reload so lines that did save drop out of the pending edits; the rest stay for a retry.
      setReloadKey((k) => k + 1);
    } finally {
      setSaving(false);
    }
  };

  // ----- Derived totals -----
  /**
   * A row's 12-month total. Planned Adjustments counts a month at its Actual once it has one
   * (0 included), and at the adjustment otherwise.
   */
  const bandTotal = React.useCallback(
    (pfId: string, fcKey: string, rowType: RowType): number =>
      round2(
        MONTHS.reduce((acc, _m, idx) => {
          const actual =
            rowType === ROW_TYPE_ADJUSTED
              ? effectiveCell(pfId, fcKey, ROW_TYPE_ACTUAL, idx)
              : null;
          return acc + (actual ?? cellValue(pfId, fcKey, rowType, idx) ?? 0);
        }, 0)
      ),
    [cellValue, effectiveCell]
  );

  const rollupMonth = React.useCallback(
    (pfId: string, rowType: RowType, idx: number): number =>
      fcBuckets.reduce(
        (acc, b) => acc + (cellValue(pfId, b.key, rowType, idx) ?? 0),
        0
      ),
    [fcBuckets, cellValue]
  );

  /**
   * Planned Adjustments total minus the Prioritization Funding's Funded amount for a funding
   * line: above zero is a deficit, below zero a surplus. Actual counts in place of the
   * adjustment where there is one. Out of balance is a warning; it can be saved. (Planned
   * is deliberately not the yardstick: Funded can change after the plan is created, leaving
   * Planned behind; the state then adjusts to the new Funded amount.)
   */
  const pfAdjustedDiff = (pfId: string): number =>
    round2(
      bandTotal(pfId, "", ROW_TYPE_ADJUSTED) -
        (pfRows.find((p) => p.id === pfId)?.funded ?? 0)
    );

  /**
   * Banner state for a funding line whose Planned is complete (before that, Adjusted just
   * mirrors Planned and the "Planned not complete" tag already says what to do):
   *  - "adjust": Planned Adjustments ≠ Funded. Orange warning; it does not block Save.
   *  - "drift":  Adjusted = Funded but Planned ≠ Funded. Yellow, informational: Funded
   *              changed after the plan was created and Adjusted has been brought in line.
   */
  const pfBanner = (pfId: string): "adjust" | "drift" | null => {
    if (!plannedComplete(pfId)) return null;
    if (Math.abs(pfAdjustedDiff(pfId)) >= 0.005) return "adjust";
    const funded = pfRows.find((p) => p.id === pfId)?.funded ?? 0;
    return Math.abs(pfPlannedTotal(pfId) - funded) >= 0.005 ? "drift" : null;
  };

  /** A Planned Adjustments month that can still change: not ended yet, and no Actual. */
  const adjustmentOpen = (pfId: string, fcKey: string, idx: number): boolean =>
    fiscalYear !== null &&
    !monthHasEnded(fiscalYear, idx) &&
    effectiveCell(pfId, fcKey, ROW_TYPE_ACTUAL, idx) === null;

  const hasOpenMonth = (pfId: string): boolean =>
    MONTHS.some((_m, idx) => adjustmentOpen(pfId, "", idx));

  /** True when this funding line has cells of this row the user has typed into and not saved. */
  const pfRowEdited = (pfId: string, row: RowType): boolean =>
    Object.entries(edits).some(([key, value]) => {
      const [id, fcKey, rowType, idx] = key.split("|");
      return (
        id === pfId &&
        Number(rowType) === row &&
        toNumber(value) !== storedCell(id, fcKey, row, Number(idx))
      );
    });

  const pfPlannedTotal = React.useCallback(
    (pfId: string): number =>
      multiFc
        ? fcBuckets.reduce(
            (acc, b) => acc + bandTotal(pfId, b.key, ROW_TYPE_PLANNED),
            0
          )
        : bandTotal(pfId, "", ROW_TYPE_PLANNED),
    [multiFc, fcBuckets, bandTotal]
  );

  // Prio-level crosscheck: per-FC planned across all PFs vs the Itemized
  // Detail funded routed at that FC. Advisory only (see design notes).
  const fcMismatches = React.useMemo<string[]>(() => {
    if (!multiFc) return [];
    const notes: string[] = [];
    for (const bucket of fcBuckets) {
      if (bucket.idFunded <= 0) continue;
      const planned = pfRows.reduce(
        (acc, pf) => acc + bandTotal(pf.id, bucket.key, ROW_TYPE_PLANNED),
        0
      );
      if (!nearlyEqual(planned, bucket.idFunded))
        notes.push(
          `${bucket.name || "Fund Center"}: planned ${formatCurrency(planned)} vs ` +
            `${formatCurrency(bucket.idFunded)} funded on Itemized Details`
        );
    }
    return notes;
  }, [multiFc, fcBuckets, pfRows, bandTotal]);

  const toggleExpanded = (pfId: string): void => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(pfId)) next.delete(pfId);
      else next.add(pfId);
      return next;
    });
  };

  const toggleCollapsed = (pfId: string): void => {
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(pfId)) next.delete(pfId);
      else next.add(pfId);
      return next;
    });
  };

  const allCollapsed =
    pfRows.length > 0 && pfRows.every((pf) => collapsed.has(pf.id));
  const toggleAll = (): void =>
    setCollapsed(allCollapsed ? new Set() : new Set(pfRows.map((pf) => pf.id)));

  /**
   * Planned cells Auto Distribute may fill for a funding line: editable and empty. A typed
   * 0 counts as filled.
   */
  const emptyPlannedMonths = (pfId: string): number[] =>
    MONTHS.map((_m, idx) => idx).filter(
      (idx) =>
        cellEditable(ROW_TYPE_PLANNED, idx, pfId) &&
        effectiveCell(pfId, "", ROW_TYPE_PLANNED, idx) === null
    );

  /** Unplanned = Funded - Planned, in cents-rounded dollars. */
  const pfUnplanned = (pfId: string, funded: number): number =>
    Math.round((funded - pfPlannedTotal(pfId)) * 100) / 100;

  /**
   * Auto Distribute: split the Unplanned amount equally across the empty Planned cells.
   * Works in cents; leftover cents go to the last filled month so the parts add up exactly.
   * The values become unsaved edits (Save / Discard as usual).
   */
  const autoDistribute = (pfId: string, funded: number): void => {
    const months = emptyPlannedMonths(pfId);
    const cents = Math.round(pfUnplanned(pfId, funded) * 100);
    // Nothing left to place still fills the empty months, with 0 (all 12 are required).
    if (months.length === 0 || cents < 0) return;
    const base = Math.floor(cents / months.length);
    const remainder = cents - base * months.length;
    setSaveSuccess(false);
    setEdits((prev) => {
      const next = { ...prev };
      months.forEach((idx, i) => {
        const part = base + (i === months.length - 1 ? remainder : 0);
        next[cellKey(pfId, "", ROW_TYPE_PLANNED, idx)] = (part / 100).toFixed(2);
      });
      return next;
    });
  };

  /** Planned Adjustments cells that are blank (cleared by the user). A 0 counts as filled. */
  const emptyAdjustedMonths = (pfId: string): number[] =>
    MONTHS.map((_m, idx) => idx).filter(
      (idx) =>
        cellEditable(ROW_TYPE_ADJUSTED, idx, pfId) &&
        adjustedCell(pfId, "", idx) === null
    );

  /** Unallocated = Funded - sum of Planned Adjustments, in cents-rounded dollars. */
  const pfUnallocated = (pfId: string): number => round2(-pfAdjustedDiff(pfId));

  /**
   * Split the Unallocated amount equally across the empty Planned Adjustments cells; filled cells are
   * left alone. Works in cents, leftover cents going to the last one. Nothing unallocated still
   * fills the empty months, with 0 (blank months block Save). Unsaved edits, as usual.
   */
  const autoDistributeAdjusted = (pfId: string): void => {
    const months = emptyAdjustedMonths(pfId);
    const cents = Math.round(pfUnallocated(pfId) * 100);
    if (months.length === 0 || cents < 0) return;
    const base = Math.floor(cents / months.length);
    const remainder = cents - base * months.length;
    setSaveSuccess(false);
    setEdits((prev) => {
      const next = { ...prev };
      months.forEach((idx, i) => {
        const part = base + (i === months.length - 1 ? remainder : 0);
        next[cellKey(pfId, "", ROW_TYPE_ADJUSTED, idx)] = (part / 100).toFixed(2);
      });
      return next;
    });
  };

  /** Months whose unsaved Actual differs from the adjustment, with Actual − adjustment. */
  const actualMismatches = (pfId: string, fcKey = ""): { idx: number; diff: number }[] =>
    MONTHS.flatMap((_m, idx) => {
      const actual = effectiveCell(pfId, fcKey, ROW_TYPE_ACTUAL, idx);
      if (actual === null || actual === storedCell(pfId, fcKey, ROW_TYPE_ACTUAL, idx)) return [];
      const diff = round2(actual - (cellValue(pfId, fcKey, ROW_TYPE_ADJUSTED, idx) ?? 0));
      return Math.abs(diff) >= 0.005 ? [{ idx, diff }] : [];
    });

  /** Months whose Actual is more than the line's Funded amount. */
  const actualMonthsOverFunded = (pfId: string): number[] => {
    const funded = pfRows.find((p) => p.id === pfId)?.funded ?? 0;
    return MONTHS.map((_m, idx) => idx).filter(
      (idx) => (effectiveCell(pfId, "", ROW_TYPE_ACTUAL, idx) ?? 0) - funded >= 0.005
    );
  };

  /**
   * Blank Actual months that Save fills with 0: all of them once the Actual total equals the
   * Planned Adjustments total and the plan is balanced (nothing is left to spend), otherwise
   * none. An unbalanced plan keeps its months open, so it can still be adjusted.
   */
  const actualMonthsToZero = (pfId: string): number[] =>
    multiFc ||
    Math.abs(pfAdjustedDiff(pfId)) >= 0.005 ||
    !nearlyEqual(
      bandTotal(pfId, "", ROW_TYPE_ACTUAL),
      bandTotal(pfId, "", ROW_TYPE_ADJUSTED)
    )
      ? []
      : MONTHS.map((_m, idx) => idx).filter(
          (idx) =>
            cellEditable(ROW_TYPE_ACTUAL, idx, pfId) &&
            effectiveCell(pfId, "", ROW_TYPE_ACTUAL, idx) === null
        );

  /** True when this funding line has typed values that differ from what is stored. */
  const pfDirty = (pfId: string): boolean =>
    Object.entries(edits).some(([key, value]) => {
      const [id, fcKey, rowType, idx] = key.split("|");
      return (
        id === pfId &&
        toNumber(value) !== storedCell(id, fcKey, Number(rowType) as RowType, Number(idx))
      );
    });

  // ----- Cells -----
  /**
   * Planned: every month, until the line is complete (or the Lock Spend Plan switch is on).
   * Planned Adjustments and Actual: only once Planned is complete. Planned Adjustments is then
   * editable in every month that has not ended and has no Actual, so the state can bring the
   * plan back to the Funded amount; clearing the Actual opens the month again only if it has
   * not ended. Actual is for the roles that may record it.
   */
  const cellEditable = (
    rowType: RowType,
    idx: number,
    pfId: string,
    fcKey = ""
  ): boolean => {
    if (!canEdit) return false;
    const complete = plannedComplete(pfId, fcKey);
    if (rowType === ROW_TYPE_PLANNED) return !plannedLocked && !complete;
    if (!complete) return false;
    if (rowType === ROW_TYPE_ADJUSTED) return adjustmentOpen(pfId, fcKey, idx);
    return actualEditor;
  };

  const monthCell = (
    pfId: string,
    fcKey: string,
    rowType: RowType,
    idx: number
  ): React.ReactNode => {
    const passed = monthPassed(idx);
    const complete = plannedComplete(pfId, fcKey);
    const isPlanned = rowType === ROW_TYPE_PLANNED;
    const isAdjusted = rowType === ROW_TYPE_ADJUSTED;
    // Planned: editable in every month until the line is complete, then locked.
    // Planned Adjustments and Actual open only then: Planned Adjustments is editable in
    // every month that has not ended and has no Actual; Actual is editable at any time, but only for State
    // PM / State Approver / State Administrator / Checkbook Administrator (what the
    // state really spent). Variance is always read-only (monthVariance).
    const editable = cellEditable(rowType, idx, pfId, fcKey);
    if (!editable) {
      const value = cellValue(pfId, fcKey, rowType, idx);
      // A locked Planned cell shows a grey lock to the right of its value.
      if (isPlanned && (complete || plannedLocked)) {
        return (
          <MoneyText
            value={value}
            className={styles.lockedCell}
            title={
              plannedLocked
                ? "Locked: Planned is locked by the Checkbook Administrator"
                : "Locked: Planned is complete. Record changes on the Planned Adjustments line"
            }
            trailing={
              <>
                <LockIcon className={styles.lockIcon} />
                <span className={styles.srOnly}>Locked</span>
              </>
            }
          />
        );
      }
      // An adjustment overridden by its month's Actual: grey, with a blue O.
      if (
        isAdjusted &&
        complete &&
        effectiveCell(pfId, fcKey, ROW_TYPE_ACTUAL, idx) !== null
      ) {
        return (
          <MoneyText
            value={value}
            className={styles.lockedCell}
            title="Overridden: this month has an Actual amount, which counts in the total instead"
            trailing={
              <>
                <span className={styles.overriddenMark} aria-hidden="true">
                  O
                </span>
                <span className={styles.srOnly}>Overridden by Actual</span>
              </>
            }
          />
        );
      }
      // An adjustment whose month has ended: grey lock, like Planned.
      if (isAdjusted && complete && fiscalYear !== null && monthHasEnded(fiscalYear, idx)) {
        return (
          <MoneyText
            value={value}
            className={styles.lockedCell}
            title="Locked: an adjustment locks when its month ends"
            trailing={
              <>
                <LockIcon className={styles.lockIcon} />
                <span className={styles.srOnly}>Locked</span>
              </>
            }
          />
        );
      }
      return (
        <MoneyText
          value={value}
          className={!isPlanned && !isAdjusted && !passed ? styles.lockedCell : undefined}
          title={
            !isPlanned && !complete
              ? "Locked until Planned is complete"
              : undefined
          }
        />
      );
    }
    return (
      <GridMoneyInput
        value={cellValue(pfId, fcKey, rowType, idx)}
        // live: totals, the Planned/Funded status and Save track every keystroke.
        live
        // An empty month is not 0, so it must not look filled: Planned and Planned
        // Adjustments need an amount before Save, and an Actual of 0 locks the month.
        placeholder=""
        onCommit={(n) =>
          onCellChange(pfId, fcKey, rowType, idx, n === null ? "" : String(n))
        }
        aria-label={`${isPlanned ? "Planned" : isAdjusted ? "Planned Adjustments" : "Actual"} ${MONTHS[idx].label}, ${
          pfRows.find((p) => p.id === pfId)?.rfName ?? "funding"
        }`}
      />
    );
  };

  /**
   * Variance = Adjusted − Actual: how the state executed against its working plan.
   * Adjusted above Actual = under-executed (green); below = over-executed (red).
   * Only a month with an Actual (0 included) has a variance. A blank Actual returns null,
   * past months too, so it does not read as "all under-executed".
   */
  const monthVariance = (
    pfId: string,
    fcKey: string,
    idx: number,
    fromRollup: boolean
  ): number | null => {
    if (!fromRollup && !hasPlannedRow(pfId, fcKey)) return null;
    const hasActual = fromRollup
      ? fcBuckets.some((b) => cellValue(pfId, b.key, ROW_TYPE_ACTUAL, idx) !== null)
      : cellValue(pfId, fcKey, ROW_TYPE_ACTUAL, idx) !== null;
    if (!hasActual) return null;
    const adjusted = fromRollup
      ? rollupMonth(pfId, ROW_TYPE_ADJUSTED, idx)
      : cellValue(pfId, fcKey, ROW_TYPE_ADJUSTED, idx) ?? 0;
    const actual = fromRollup
      ? rollupMonth(pfId, ROW_TYPE_ACTUAL, idx)
      : cellValue(pfId, fcKey, ROW_TYPE_ACTUAL, idx) ?? 0;
    return round2(adjusted - actual);
  };

  /** A variance with its colour: green above zero, red below, plain 0.00 when exact; blank for null. */
  const varianceValue = (variance: number | null): React.ReactNode => {
    if (variance === null) return null;
    if (Math.abs(variance) < 0.005) return <MoneyText value={0} />;
    return (
      <MoneyText
        value={variance}
        className={variance < 0 ? styles.varianceOver : styles.varianceUnder}
      />
    );
  };

  /** One Planned / Planned Adjustments / Actual / Variance band (4 rows). */
  const bandRows = (
    pfId: string,
    fcKey: string,
    indent: boolean,
    readOnlyRollup: boolean
  ): React.ReactNode => {
    const labelCls = mergeClasses(
      styles.cell,
      styles.labelCell,
      indent && styles.labelIndent
    );
    const monthTd = (rowType: RowType, idx: number): string =>
      !readOnlyRollup && cellEditable(rowType, idx, pfId, fcKey)
        ? styles.cellEdit
        : styles.cell;
    const bandSum = (rowType: RowType): number =>
      readOnlyRollup
        ? fcBuckets.reduce((acc, b) => acc + bandTotal(pfId, b.key, rowType), 0)
        : bandTotal(pfId, fcKey, rowType);
    // Planned Adjustments total is not the Funded amount: highlight the row's open months.
    const adjustAlert =
      !readOnlyRollup && fcKey === "" && pfBanner(pfId) === "adjust";
    // Unsaved Actual amounts over Funded in a month: red.
    const actualOverMonths =
      !readOnlyRollup && fcKey === "" && pfRowEdited(pfId, ROW_TYPE_ACTUAL)
        ? actualMonthsOverFunded(pfId)
        : [];
    // Months whose unsaved Actual differs from the adjustment: both cells yellow.
    const mismatchMonths = readOnlyRollup
      ? []
      : actualMismatches(pfId, fcKey).map((m) => m.idx);
    const monthHighlight = (rowType: RowType, idx: number): string | undefined => {
      if (rowType === ROW_TYPE_PLANNED) return undefined;
      if (rowType === ROW_TYPE_ACTUAL && actualOverMonths.includes(idx)) return styles.alertCell;
      if (mismatchMonths.includes(idx)) return styles.mismatchCell;
      return rowType === ROW_TYPE_ADJUSTED &&
        adjustAlert &&
        adjustmentOpen(pfId, fcKey, idx)
        ? styles.warnCell
        : undefined;
    };
    const numberRow = (rowType: RowType, label: string): React.ReactNode => {
      const alert = adjustAlert && rowType === ROW_TYPE_ADJUSTED;
      return (
      <tr>
        <td className={mergeClasses(labelCls, alert && styles.warnCell, alert && styles.warnLabel)}>
          {label}
        </td>
        {MONTHS.map((_m, idx) => (
          <td
            key={idx}
            className={mergeClasses(monthTd(rowType, idx), monthHighlight(rowType, idx))}
          >
            {readOnlyRollup ? (
              <MoneyText value={rollupMonth(pfId, rowType, idx)} />
            ) : (
              monthCell(pfId, fcKey, rowType, idx)
            )}
          </td>
        ))}
        <td className={mergeClasses(styles.cell, styles.totalCell, alert && styles.warnCell)}>
          {/* No Actual total: Planned Adjustments' total already counts Actual. */}
          {rowType !== ROW_TYPE_ACTUAL && <MoneyText value={bandSum(rowType)} />}
        </td>
      </tr>
      );
    };
    const monthVariances = MONTHS.map((_m, idx) =>
      monthVariance(pfId, fcKey, idx, readOnlyRollup)
    );
    const endedVariances = monthVariances.filter(
      (v): v is number => v !== null
    );
    // No spend plan saved yet ("Not created yet"): show only Planned, so users are not
    // confronted with Planned Adjustments / Actual / Variance rows they cannot use yet.
    const planExists = readOnlyRollup
      ? hasPlannedRow(pfId) || fcBuckets.some((b) => hasPlannedRow(pfId, b.key))
      : hasPlannedRow(pfId, fcKey);
    if (!planExists) return numberRow(ROW_TYPE_PLANNED, "Planned");
    return (
      <>
        {numberRow(ROW_TYPE_PLANNED, "Planned")}
        {numberRow(ROW_TYPE_ADJUSTED, "Planned Adjustments")}
        {numberRow(ROW_TYPE_ACTUAL, "Actual")}
        <tr>
          <td className={labelCls}>Variance</td>
          {monthVariances.map((v, idx) => (
            <td key={idx} className={styles.cell}>
              {varianceValue(v)}
            </td>
          ))}
          <td className={mergeClasses(styles.cell, styles.totalCell)}>
            {/* Sum of the months that have a variance; blank when none do. */}
            {varianceValue(
              endedVariances.length === 0
                ? null
                : round2(endedVariances.reduce((acc, v) => acc + v, 0))
            )}
          </td>
        </tr>
      </>
    );
  };

  // ----- Render -----
  const loading =
    prioInfo === null || idBuckets === null || spRecords === null;
  // Saving, or reloading after a Save / Refresh: the grid is covered and its buttons wait.
  const refreshing = loadedKey !== reloadKey;
  const busy = saving || refreshing;

  if (!prioritizationId) {
    return (
      <FluentProvider theme={checkbookTheme}>
        <div className={styles.empty}>
          Save the Prioritization first to build its Spend Plan.
        </div>
      </FluentProvider>
    );
  }

  const totalPlanned = pfRows.reduce((acc, pf) => acc + pfPlannedTotal(pf.id), 0);
  const totalFunded = pfRows.reduce((acc, pf) => acc + pf.funded, 0);

  // Unallocated on complete lines; it takes Unplanned's place in the chips.
  const completeLines = pfRows.filter((pf) => plannedComplete(pf.id));
  const totalUnallocated = round2(
    completeLines.reduce((acc, pf) => acc - pfAdjustedDiff(pf.id), 0)
  );

  // A funding line with no Spend Plan yet, or an unfinished one.
  const hasIncomplete = pfRows.some((pf) => !plannedComplete(pf.id));

  // Typed Planned amounts that cannot be saved yet. A new plan is saved complete (all 12
  // months, totalling Funded); an unfinished one may be saved in parts, never over Funded.
  const plannedProblems = pfRows.flatMap((pf) => {
    if (!pfRowEdited(pf.id, ROW_TYPE_PLANNED)) return [];
    const left = round2(pf.funded - pfPlannedTotal(pf.id));
    if (left <= -0.005) return [`${pf.rfName} is ${formatMoney(-left)} over Funded`];
    if (hasPlannedRow(pf.id)) return [];
    const blank = MONTHS.filter(
      (_m, idx) => effectiveCell(pf.id, "", ROW_TYPE_PLANNED, idx) === null
    ).map((m) => m.label);
    const parts: string[] = [];
    if (left >= 0.005) parts.push(`${formatMoney(left)} is still unplanned`);
    if (blank.length > 0) parts.push(`enter an amount (0 is allowed) for ${blank.join(", ")}`);
    return parts.length > 0 ? [`${pf.rfName}: ${parts.join("; ")}`] : [];
  });

  // Planned Adjustments months left blank on a line being edited. Each must be filled in
  // explicitly (0 allowed; Auto Distribute fills them) before Save.
  const adjustedProblems = pfRows.flatMap((pf) => {
    if (!pfRowEdited(pf.id, ROW_TYPE_ADJUSTED)) return [];
    const blank = emptyAdjustedMonths(pf.id).map((idx) => MONTHS[idx].label);
    return blank.length > 0
      ? [`${pf.rfName}: enter an amount (0 is allowed) for ${blank.join(", ")}`]
      : [];
  });

  // Typed Actual amounts above Funded in a single month. The server rejects these too.
  const actualProblems = pfRows.flatMap((pf) => {
    if (!pfRowEdited(pf.id, ROW_TYPE_ACTUAL)) return [];
    const months = actualMonthsOverFunded(pf.id).map((idx) => MONTHS[idx].label);
    return months.length > 0
      ? [`${pf.rfName}: ${months.join(", ")} cannot be more than the Funded amount of ${formatMoney(pf.funded)}`]
      : [];
  });

  return (
    <FluentProvider theme={checkbookTheme}>
      <div
        className={styles.root}
        style={hostWidth !== undefined ? { maxWidth: hostWidth } : undefined}
      >
        <div className={styles.toolbar}>
          <div className={styles.toolbarTitle}>
            <Text weight="semibold">
              Spend Plan{fiscalYear !== null ? ` (FY ${fiscalYear})` : ""}
            </Text>
            {!loading && isFy27Plus && pfRows.length > 0 && (
              <FundingChips
                planned={totalPlanned}
                funded={totalFunded}
                unallocated={totalUnallocated}
                hideUnplanned={
                  pfRows.length > 0 && completeLines.length === pfRows.length
                }
              />
            )}
          </div>
          <div className={styles.toolbarButtons}>
            {!loading && isFy27Plus && pfRows.length > 1 && (
              <Button
                size="small"
                appearance="subtle"
                className={mergeClasses(styles.toolbarButtonText, bordered)}
                icon={allCollapsed ? <ExpandAllIcon /> : <CollapseAllIcon />}
                onClick={toggleAll}
              >
                {allCollapsed ? "Expand all" : "Collapse all"}
              </Button>
            )}
            {canEdit && (
              <>
                <Button
                  size="small"
                  appearance="subtle"
                  className={mergeClasses(styles.toolbarButtonText, bordered, styles.brandButton)}
                  icon={<SaveIcon />}
                  disabled={
                    !hasEdits ||
                    busy ||
                    plannedProblems.length > 0 ||
                    adjustedProblems.length > 0 ||
                    actualProblems.length > 0
                  }
                  title={
                    adjustedProblems.length > 0
                      ? "Every Planned Adjustments month must be filled in (0 is allowed) before you can save"
                        : plannedProblems.length > 0
                          ? "Planned must be filled in and total the Funded amount before you can save"
                          : actualProblems.length > 0
                            ? "A month's Actual cannot be more than the Funded amount"
                            : undefined
                  }
                  onClick={() => void onSave()}
                >
                  {saving ? "Saving…" : "Save"}
                </Button>
                <Button
                  size="small"
                  appearance="subtle"
                  className={mergeClasses(buttons.destructive, bordered)}
                  icon={<UndoArrowIcon />}
                  disabled={!hasEdits || busy}
                  onClick={onDiscard}
                >
                  Discard Changes
                </Button>
              </>
            )}
            <Button
              size="small"
              appearance="subtle"
              className={mergeClasses(styles.toolbarButtonText, bordered)}
              icon={<RefreshIcon />}
              disabled={busy}
              onClick={() => {
                dataset.refresh();
                setReloadKey((k) => k + 1);
              }}
            >
              Refresh
            </Button>
          </div>
        </div>

        {loadError && (
          <div className={`${styles.banner} ${styles.bannerError}`}>
            {loadError}
          </div>
        )}
        {saveError && (
          <div className={`${styles.banner} ${styles.bannerError}`}>
            {saveError}
          </div>
        )}
        {saveSuccess && (
          <div className={`${styles.banner} ${styles.bannerSuccess}`}>
            Spend Plan saved.
          </div>
        )}
        {!loading && !isFy27Plus && (
          <div className={styles.empty}>
            {fiscalYear === null
              ? "Set the Fiscal Year on this Prioritization to build a Spend Plan."
              : `FY ${fiscalYear} Prioritizations use the existing Spend Plan page; this grid covers FY ${MIN_FISCAL_YEAR} and later.`}
          </div>
        )}
        {!loading && canEdit && !plannedLocked && hasIncomplete && (
          <div className={`${styles.banner} ${styles.bannerWarn}`}>
            Some Spend Plan hasn&apos;t been completed. Please complete allocating all{" "}
            <span className={styles.unplannedDot} aria-hidden="true" />
            unplanned amount, enter an amount in every month (0 for a month with no spending;{" "}
            <strong>Auto Distribute Planned</strong> fills the empty months) and click{" "}
            <strong>Save</strong>.
          </div>
        )}
        {plannedProblems.length > 0 && (
          <div className={`${styles.banner} ${styles.bannerWarn}`}>
            Planned cannot be saved yet. {plannedProblems.join(". ")}.
          </div>
        )}
        {adjustedProblems.length > 0 && (
          <div className={`${styles.banner} ${styles.bannerWarn}`}>
            Planned Adjustments cannot be saved yet. {adjustedProblems.join(". ")}.
          </div>
        )}
        {actualProblems.length > 0 && (
          <div className={`${styles.banner} ${styles.bannerError}`} role="alert">
            Actual cannot be saved yet. {actualProblems.join(". ")}.
          </div>
        )}
        {plannedLocked && !locked && (
          <div className={`${styles.banner} ${styles.bannerWarn}`}>
            Planned is locked by a Checkbook Administrator, so it cannot be
            entered or changed right now.
          </div>
        )}
        {locked && (
          <div className={`${styles.banner} ${styles.bannerWarn}`}>
            Spend plans are locked by a Checkbook Administrator — entry is
            read-only until the lock is lifted.
          </div>
        )}
        {!loading && isFy27Plus && !isFinalApproved && (
          <div className={`${styles.banner} ${styles.bannerWarn}`}>
            Spend Plans open for entry once funding is final (NPM Review).
          </div>
        )}
        {fcMismatches.length > 0 && (
          <div className={`${styles.banner} ${styles.bannerWarn}`}>
            Fund Center totals differ from Itemized Detail funding:{" "}
            {fcMismatches.join("; ")}
          </div>
        )}
        {!loading && isFy27Plus && nonBreakoutCount > 0 && (
          <div className={`${styles.banner} ${styles.bannerWarn}`}>
            {nonBreakoutCount} allocation{nonBreakoutCount === 1 ? "" : "s"} on
            this Prioritization {nonBreakoutCount === 1 ? "is" : "are"} not
            broken out — {nonBreakoutCount === 1 ? "it rolls" : "they roll"} up
            to the state or requirement spend plan and {" "}
            {nonBreakoutCount === 1 ? "is" : "are"} not shown here.
          </div>
        )}

        {loading ? (
          // A failed load says why above; it must not keep spinning.
          loadError ? null : <Spinner label="Loading Spend Plan…" />
        ) : !isFy27Plus ? null : pfRows.length === 0 ? (
          <div className={styles.empty}>
            {nonBreakoutCount > 0
              ? "None of this Prioritization's allocations are broken out — their spend plans are maintained on the state or requirement plan, not here."
              : "No Requirement Funding has been allocated to this Prioritization yet — allocate funding before building a Spend Plan."}
          </div>
        ) : (
          <div className={styles.gridWrap} aria-busy={busy || undefined}>
          {busy && (
            // Covers the grid while a Save runs and until the saved rows have reloaded.
            <div className={styles.busyOverlay}>
              <Spinner
                size="small"
                label={saving ? "Saving Spend Plan…" : "Refreshing Spend Plan…"}
              />
            </div>
          )}
          <div
            ref={setScrollEl}
            className={styles.scrollContainer}
            style={
              hostWidth !== undefined
                ? { maxWidth: Math.max(hostWidth - 16, 240) }
                : undefined
            }
          >
            <table className={styles.table} aria-label="Spend Plan">
              <colgroup>
                <col style={{ width: "96px" }} />
                {MONTHS.map((m) => (
                  <col key={m.col} style={{ width: "112px" }} />
                ))}
                <col style={{ width: "124px" }} />
              </colgroup>
              <tbody>
                {pfRows.map((pf) => {
                  const isOpen = expanded.has(pf.id);
                  const isCollapsed = collapsed.has(pf.id);
                  const planned = pfPlannedTotal(pf.id);
                  // Auto Distribute: Planned while it is unfinished, Planned Adjustments once complete.
                  const unplanned = pfUnplanned(pf.id, pf.funded);
                  const complete = plannedComplete(pf.id);
                  const banner = pfBanner(pf.id);
                  const planDiff = pfAdjustedDiff(pf.id);
                  const openMonth = hasOpenMonth(pf.id);
                  const mismatches = multiFc ? [] : actualMismatches(pf.id);
                  const showAutoPlanned = canEdit && !multiFc && !complete && !plannedLocked;
                  const emptyCount = showAutoPlanned ? emptyPlannedMonths(pf.id).length : 0;
                  const emptyText = `${emptyCount} empty Planned month${emptyCount === 1 ? "" : "s"}`;
                  const showAutoAdjusted = canEdit && !multiFc && complete;
                  const unallocated = showAutoAdjusted ? pfUnallocated(pf.id) : 0;
                  const openEmpty = showAutoAdjusted ? emptyAdjustedMonths(pf.id).length : 0;
                  return (
                    <React.Fragment key={pf.id}>
                      <tr className={styles.sectionRow}>
                        <td
                          className={styles.sectionCell}
                          colSpan={MONTHS.length + 2}
                          // The whole row toggles. The toggle button below has no
                          // handler of its own: its click (Enter / Space too) bubbles here.
                          onClick={() => toggleCollapsed(pf.id)}
                        >
                          <div className={styles.sectionInner}>
                            <button
                              type="button"
                              className={styles.sectionToggle}
                              aria-expanded={!isCollapsed}
                              aria-label={`${isCollapsed ? "Expand" : "Collapse"} ${pf.rfName}`}
                            >
                              <ChevronIcon open={!isCollapsed} />
                              {pf.rfName}
                            </button>
                            <FundingChips
                              planned={planned}
                              funded={pf.funded}
                              unallocated={
                                plannedComplete(pf.id) ? pfUnallocated(pf.id) : undefined
                              }
                              hideUnplanned={plannedComplete(pf.id)}
                            />
                            {!hasPlannedRow(pf.id) ? (
                              <span
                                className={styles.notCreatedChip}
                                title="No Spend Plan records exist for this funding line yet"
                              >
                                Not created yet
                              </span>
                            ) : (
                              !plannedComplete(pf.id) && (
                                <TagLabel title="Planned must have all 12 months and total the Funded amount">
                                  Planned not complete
                                </TagLabel>
                              )
                            )}
                            {pfDirty(pf.id) && (
                              <TagLabel title="This funding line has changes that are not saved yet">
                                Unsaved changes
                              </TagLabel>
                            )}
                            {banner === "adjust" && (
                              <span
                                className={styles.unbalancedChip}
                                title="The Planned Adjustments total (Actual for months that have one) does not equal the Funded amount"
                              >
                                Unbalanced Planned Adjustments and Funded
                              </span>
                            )}
                            {canViewHistory && hasPlannedRow(pf.id) && (
                              <Button
                                size="small"
                                appearance="subtle"
                                className={mergeClasses(styles.toolbarButtonText, bordered)}
                                icon={<HistoryIcon />}
                                title="See who changed Planned Adjustments and Actual, and when"
                                aria-label={`History of ${pf.rfName}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setHistoryPf(pf);
                                }}
                              >
                                History
                              </Button>
                            )}
                            {multiFc && !isCollapsed && (
                              <Button
                                size="small"
                                appearance="subtle"
                                className={mergeClasses(styles.toolbarButtonText, bordered)}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  toggleExpanded(pf.id);
                                }}
                              >
                                {isOpen ? "Hide Fund Centers" : "Show Fund Centers"}
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                      {banner && (
                        // Outside the collapse test: it must not be hidden by a collapsed line.
                        <tr>
                          <td className={styles.autoCell} colSpan={MONTHS.length + 2}>
                            {banner === "adjust" ? (
                              <div className={styles.statusBanner} style={bannerStyle} role="status">
                                Spend Plan has a{" "}
                                <strong>
                                  {formatMoney(Math.abs(planDiff)).replace(/\.00$/, "")}{" "}
                                  {planDiff > 0 ? "deficit" : "surplus"}
                                </strong>
                                .{" "}
                                {openMonth
                                  ? "Please adjust the remaining months to balance the plan."
                                  : "Every month has ended or has an Actual amount, so there is nothing left to adjust."}
                              </div>
                            ) : (
                              <div
                                className={mergeClasses(styles.statusBanner, styles.statusBannerWarn)}
                                style={bannerStyle}
                                role="status"
                              >
                                Prioritization Funding amount has changed since this Spend Plan was
                                created.
                              </div>
                            )}
                          </td>
                        </tr>
                      )}
                      {mismatches.length > 0 && (
                        <tr>
                          <td className={styles.autoCell} colSpan={MONTHS.length + 2}>
                            <div
                              className={mergeClasses(styles.statusBanner, styles.statusBannerWarn)}
                              style={bannerStyle}
                              role="status"
                            >
                              <strong>Actual amount</strong> for{" "}
                              <strong>
                                {mismatches
                                  .map(
                                    ({ idx, diff }) =>
                                      `${MONTHS[idx].label} (${diff > 0 ? "+" : ""}${formatMoney(diff).replace(/\.00$/, "")})`
                                  )
                                  .join(", ")}
                              </strong>{" "}
                              differs from <strong>Adjustment amount</strong>
                            </div>
                          </td>
                        </tr>
                      )}
                      {!isCollapsed && (
                        <>
                          <tr>
                            <td className={styles.autoCell} colSpan={MONTHS.length + 2}>
                              <div className={styles.legend} style={bannerStyle}>
                                <span className={styles.legendItem}>
                                  <LockIcon className={styles.lockIcon} />
                                  Uneditable
                                </span>
                                <span className={styles.legendItem}>
                                  <span className={styles.overriddenMark}>O</span>
                                  Overridden
                                </span>
                              </div>
                              <div className={styles.lockNote} style={bannerStyle}>
                                Adjustment amount for a month will be <strong>LOCKED</strong> when
                                that month ends, or earlier when Actual amount is entered
                                and saved.
                              </div>
                            </td>
                          </tr>
                          {(showAutoPlanned || showAutoAdjusted) && (
                            <tr>
                              <td className={styles.autoCell} colSpan={MONTHS.length + 2}>
                                <div className={styles.autoRow}>
                                <div className={styles.autoInner}>
                                  {showAutoPlanned && (
                                    <Button
                                      size="small"
                                      appearance="subtle"
                                      className={mergeClasses(
                                        styles.toolbarButtonText,
                                        bordered,
                                        styles.brandButton
                                      )}
                                      icon={<SplitTwoIcon />}
                                      disabled={emptyCount === 0 || unplanned < 0 || busy}
                                      title={
                                        unplanned < 0
                                          ? "Planned is already over Funded"
                                          : emptyCount === 0
                                            ? "No empty Planned months left to fill"
                                            : unplanned === 0
                                              ? `Enter 0 in the ${emptyText}`
                                              : `Split ${formatMoney(unplanned)} Unplanned equally across ${emptyText}`
                                      }
                                      onClick={() => autoDistribute(pf.id, pf.funded)}
                                    >
                                      Auto Distribute Planned
                                    </Button>
                                  )}
                                  {showAutoAdjusted && (
                                    <Button
                                      size="small"
                                      appearance="subtle"
                                      className={mergeClasses(
                                        styles.toolbarButtonText,
                                        bordered,
                                        styles.brandButton
                                      )}
                                      icon={<SplitTwoIcon />}
                                      disabled={openEmpty === 0 || unallocated < 0 || busy}
                                      title={
                                        unallocated < 0
                                          ? `Planned Adjustments are ${formatMoney(-unallocated)} over Funded. Lower or clear a month first`
                                          : openEmpty === 0
                                            ? unallocated === 0
                                              ? "Nothing is unallocated"
                                              : !openMonth
                                                ? "No month is left to adjust"
                                                : "Clear a Planned Adjustments month to distribute into it"
                                            : unallocated === 0
                                              ? `Enter 0 in the ${openEmpty} empty month${openEmpty === 1 ? "" : "s"}`
                                              : `Split ${formatMoney(unallocated)} Unallocated equally across ${openEmpty} empty month${openEmpty === 1 ? "" : "s"}`
                                      }
                                      onClick={() => autoDistributeAdjusted(pf.id)}
                                    >
                                      Auto Distribute Planned Adjustments
                                    </Button>
                                  )}
                                </div>
                                </div>
                              </td>
                            </tr>
                          )}
                          <tr>
                            <th
                              scope="col"
                              className={mergeClasses(styles.subHead, styles.subHeadLabel)}
                            >
                              <span className={styles.srOnly}>Row</span>
                            </th>
                            {MONTHS.map((m) => (
                              <th key={m.col} scope="col" className={styles.subHead}>
                                {m.label}
                              </th>
                            ))}
                            <th scope="col" className={styles.subHead}>
                              Total
                            </th>
                          </tr>
                          {multiFc
                            ? bandRows(pf.id, "", false, true)
                            : bandRows(pf.id, "", false, false)}
                          {multiFc &&
                            isOpen &&
                            fcBuckets.map((bucket) => (
                              <React.Fragment key={bucket.key || "__state__"}>
                                <tr>
                                  <td
                                    className={styles.fcHeaderCell}
                                    colSpan={MONTHS.length + 2}
                                  >
                                    <Text size={200} weight="semibold">
                                      {bucket.name || "Fund Center"}
                                      {bucket.idFunded > 0
                                        ? ` — ${formatCurrency(bucket.idFunded)} on Itemized Details`
                                        : ""}
                                    </Text>
                                  </td>
                                </tr>
                                {bandRows(pf.id, bucket.key, true, false)}
                              </React.Fragment>
                            ))}
                        </>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
          </div>
        )}
        <ConfirmCreateDialog
          plans={confirmPlans}
          mountNode={portalRoot}
          onConfirm={() => {
            setConfirmPlans(null);
            void onSave(true);
          }}
          onCancel={() => setConfirmPlans(null)}
        />
        {historyPf !== null && (
          <HistoryDialog
            clientUrl={props.clientUrl}
            pfId={historyPf.id}
            name={historyPf.rfName}
            months={MONTHS}
            mountNode={portalRoot}
            onClose={() => setHistoryPf(null)}
          />
        )}
        <div ref={setPortalRoot} />
      </div>
    </FluentProvider>
  );
};
