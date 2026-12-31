import * as React from "react";
import {
  FluentProvider,
  makeStyles,
  mergeClasses,
  shorthands,
  tokens,
  Button,
  Checkbox,
  Combobox,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  Link,
  MessageBar,
  MessageBarBody,
  Option,
  Portal,
  Spinner,
  Text,
  Textarea,
  Tooltip,
} from "@fluentui/react-components";
import {
  BadgeAlertIcon,
  BadgeCheckIcon,
  CB,
  moneyShort,
  ChipData,
  ChipList,
  CloseIcon,
  checkbookTheme,
  useButtonStyles,
  useChoiceStyles,
  borderedClass,
  MoneyCard,
  MoneyInput,
  NoteCell,
  PortalRootContext,
  PriorityIcon,
  RefreshIcon,
  SortIcon,
  SpendPlanIcon,
  StatusLabel,
} from "./designSystem";

type DataSet = ComponentFramework.PropertyTypes.DataSet;
type WebApi = ComponentFramework.WebApi;
type Navigation = ComponentFramework.Navigation;

export interface UnfundedRequestsGridOprProps {
  dataset: DataSet;
  webAPI: WebApi;
  navigation: Navigation;
  userSettings: ComponentFramework.UserSettings;
}

const UFR_ENTITY = "book_unfundedrequests";
const PRIORITIZATION_ENTITY = "book_prioritization";
const SPEND_PLAN_ENTITY = "book_spendplan";

/** book_rowtype of a State UFR's spend plan (one row per UFR). */
const ROW_TYPE_UFR = 3;

/** Spend plan months, in fiscal year order. */
const MONTHS = [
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
const INCOMPLETE_SPEND_PLAN = "Incomplete Spend Plan";

/** book_ufrtype option value for a State UFR (1 = OPR). */
const UFR_TYPE_STATE = 0;

const FV = "@OData.Community.Display.V1.FormattedValue";

/** Ids per Web API query, so the $filter stays within URL length limits. */
const QUERY_CHUNK = 40;

/** Approve green (Design Documentation.md §7 bulk bar). */
const APPROVE_GREEN = "#107c10";
const ORANGE = "#bc4b09";
/** An unfunded amount that a later one (NPM, then Final) has replaced. */
const ORANGE_LIGHT = "#e8954f";

/** book_stateprocess: sent forward by the State, waiting for the NPM. */
const STATE_APPROVED = 3;

const STATE_COMMENT = "book_stateprocessstatecomment";
/** The NPM's comment for the State. The plugin clears the State's own comment on Reject. */
const NPM_COMMENT = "book_stateprocessnpmcomment";
/** What the NPM confirms on Accept. The plugin checks it and records the funded amount beside it. */
const NPM_AMOUNT = "book_npmunfundedamount";
/** What the BE or RI leaves each State after the NPM; the OPR Outcome Amount is their total. */
const FINAL_AMOUNT = "book_finalunfundedamount";
/** book_newstateaction (book_fy27stateaction) value. */
const STATUS_OPR_COMPLETED = 3;
/** book_npmstaterecommendation value. */
const NPM_ACCEPT = 0;
/** book_oprprocess: the final amounts can be changed from RI Validation on. */
const RI_VALIDATION = 2;
const OUTCOME_AWAITING = 3;
/** Roles UnfundedRequestProcess accepts for the final amount. */
const FINAL_ROLES = ["Book - Budget Executor", "Book - Resource Integrator", "Book - Checkbook Administrator"];
/** Default maximum of a multiple-lines column. */
const COMMENT_MAX = 2000;
const OUTCOME_DENIED = 2;

/** Roles UnfundedRequestProcess accepts for the NPM State Recommendation. */
const NPM_ROLES = ["Book - NPM", "Book - Checkbook Administrator"];

/** The NPM buttons: the State Recommendation values. */
type Tone = "accept" | "reject";
interface Decision {
  label: string;
  patch: Record<string, unknown>;
  tone: Tone;
  icon: React.ReactElement;
  /** Dialog text. Accept has none: its table says it all. */
  confirm?: string;
  /** Also ask for a comment for the State. */
  comment?: "optional";
  /** The NPM confirms each row's unfunded amount. */
  amounts?: boolean;
  /** While several are saving: "Rejecting 2 of 3…". */
  progress: string;
}
const DECISIONS: Decision[] = [
  {
    label: "Accept",
    patch: { book_npmstaterecommendation: 0 },
    tone: "accept",
    icon: <BadgeCheckIcon />,
    amounts: true,
    progress: "Accepting",
  },
  {
    label: "Reject",
    patch: { book_npmstaterecommendation: 1 },
    tone: "reject",
    icon: <CloseIcon size={16} />,
    confirm: "Rejected State UFRs are denied and closed. The Prioritization's amounts do not change.",
    comment: "optional",
    progress: "Rejecting",
  },
];

interface PendingDecision {
  decision: Decision;
  targets: UfrRow[];
  /** Selected rows the decision does not apply to. */
  skipped: UfrRow[];
}

/** book_risk option values. */
const RISK: Record<number, { label: string; chip: string }> = {
  0: { label: "High", chip: "riskHigh" },
  1: { label: "Medium", chip: "riskMedium" },
  2: { label: "Low", chip: "riskLow" },
};

/** Short names of the book_unresourcedactions values, as in the UfrApprovalProcess dialog. */
const UNRESOURCED_ACTIONS: Record<number, string> = {
  0: "Reallocate",
  1: "Accept Risks",
  2: "Remove",
};

type SortField = "priority" | "state" | "dropDeadDate";
type SortDirection = "asc" | "desc";

/** One row of the grid = one State UFR under this OPR UFR. */
interface UfrRow {
  id: string;
  name: string;
  priority: number | null;
  stateName: string | null;
  unresourcedActions: string | null;
  /** Formatted for display; `dropDeadSort` is the raw ISO value. */
  dropDeadDate: string | null;
  dropDeadSort: string | null;
  /** Waiting for the NPM State Recommendation, so the NPM buttons apply. */
  awaitingNpm: boolean;
  /** Open and not sent forward yet. */
  withState: boolean;
  /** The NPM accepted it. */
  accepted: boolean;
  /** The OPR UFR above it has its Outcome. */
  completed: boolean;
  npmAmount: number | null;
  finalAmount: number | null;
  parentId: string | null;
  /** FY26 UFRs have no spend plan of this kind, so none is asked for. */
  needsSpendPlan: boolean;
  /** Planned amount per MONTHS entry; null when the State has not entered a plan. */
  spendPlan: (number | null)[] | null;
  /** From the Prioritization; null when the UFR has none. */
  requested: number | null;
  validated: number | null;
  funded: number | null;
  /** Spend Plan Actual. Also null when the column could not be read. */
  actual: number | null;
  unfunded: number;
  risk: number | null;
  riskStatement: string;
  /** The State's comment for the NPM; blank after a rejection. */
  stateComment: string;
}

// Same header and cell spec as the other Checkbook grids (Design Documentation.md §7).
const headBand = {
  backgroundColor: CB.tableHead,
  color: tokens.colorNeutralForeground2,
  fontSize: "11px",
  lineHeight: "16px",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.05em",
  whiteSpace: "nowrap",
  textAlign: "left",
  verticalAlign: "middle",
  borderBottomStyle: "none",
} as const;

/** Dialogs sit above the form chrome. */
const MODAL_Z = 1000000;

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
  statStrip: {
    display: "flex",
    flexWrap: "wrap",
    columnGap: "12px",
    rowGap: "12px",
    marginBottom: "12px",
  },
  summaryCard: { flexGrow: 1, flexBasis: 0 },
  grayCard: { backgroundColor: CB.tableHead },

  // Action buttons row, then the filter row, each ruled off from the next.
  actionBar: {
    display: "flex",
    alignItems: "center",
    justifyContent: "flex-end",
    flexWrap: "wrap",
    columnGap: "8px",
    rowGap: "8px",
    ...shorthands.padding("8px", "2px"),
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
  },
  selectedCount: {
    marginRight: "auto",
    color: tokens.colorNeutralForeground3,
  },
  filterBar: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "8px",
    rowGap: "8px",
    ...shorthands.padding("8px", "2px"),
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    color: tokens.colorNeutralForeground3,
  },
  combo: {
    minWidth: "220px",
    backgroundColor: CB.inputFill,
    border: "1px solid transparent",
    "::after": { display: "none" },
  },
  listbox: { maxHeight: "240px", overflowY: "auto" },
  noMatches: {
    display: "block",
    ...shorthands.padding("8px"),
    color: tokens.colorNeutralForeground3,
  },
  banner: { marginBottom: "8px" },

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
    minWidth: "1480px",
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
    ":first-child": { borderTopLeftRadius: "8px", borderBottomLeftRadius: "8px" },
    ":last-child": { borderTopRightRadius: "8px", borderBottomRightRadius: "8px" },
  },
  num: {
    textAlign: "right",
    fontVariantNumeric: "tabular-nums",
    whiteSpace: "nowrap",
  },
  selectCol: {
    width: "34px", // 18px box + the Checkbox's own 8px margins
    minWidth: "34px",
    paddingLeft: "8px",
    paddingRight: "4px",
    textAlign: "center",
  },
  // Shrinks to the sort header; spare width goes to the other columns.
  priorityCol: { width: "1px", paddingLeft: "4px", paddingRight: "12px" },
  row: {
    // --row-bg: the pinned action cell shows the same color, see-through.
    "--row-bg": "#fff",
    backgroundColor: "var(--row-bg)",
    ":hover": { "--row-bg": CB.rowHover },
  },
  rowSelected: {
    "--row-bg": CB.rowSelected,
    ":hover": { "--row-bg": CB.rowSelected },
  },
  td: {
    height: "20px",
    ...shorthands.padding("6px", "8px"),
    verticalAlign: "middle",
    borderBottom: `1px solid ${CB.rowLine}`,
    whiteSpace: "nowrap",
  },
  // The select-all box is white on the grey header band (§6.1).
  headerCheckboxBox: { backgroundColor: tokens.colorNeutralBackground1 },
  sortButton: {
    display: "inline-flex",
    alignItems: "center",
    columnGap: "4px",
    ...shorthands.padding("4px"),
    marginLeft: "-4px",
    ...shorthands.borderStyle("none"),
    borderRadius: "4px",
    backgroundColor: "transparent",
    color: "inherit",
    fontFamily: "inherit",
    fontSize: "inherit",
    fontWeight: "inherit",
    lineHeight: "inherit",
    letterSpacing: "inherit",
    textTransform: "inherit",
    whiteSpace: "nowrap",
    cursor: "pointer",
    ":hover": { color: tokens.colorNeutralForeground1 },
    ":focus-visible": { outline: `2px solid ${CB.brand}` },
  },
  // Numeric headers: chevron before the label (§7).
  sortButtonNum: { flexDirection: "row-reverse", marginLeft: 0, marginRight: "-4px" },
  stateLink: {
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase300,
    textAlign: "left",
  },
  // Fits the longest Unresourced Actions chip; chips wrap.
  stateCol: { minWidth: "350px", whiteSpace: "normal" },
  stateTags: { display: "flex", flexWrap: "wrap", alignItems: "flex-end", columnGap: "6px" },
  withState: { display: "inline-flex", marginTop: "6px" },
  // Exactly the NoteCell box.
  noteCol: { width: "120px", minWidth: "120px", whiteSpace: "normal" },
  unfunded: { color: ORANGE },
  unfundedReplaced: { color: ORANGE_LIGHT },
  muted: { color: tokens.colorNeutralForeground3 },
  totalsRow: {
    "& td": {
      height: "52px",
      ...shorthands.padding("0", "8px"),
      position: "sticky",
      bottom: "-1px",
      zIndex: 2,
      fontWeight: 600,
      fontSize: "11px",
      verticalAlign: "middle",
      backgroundColor: tokens.colorNeutralBackground2,
      borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
      whiteSpace: "nowrap",
    },
  },
  approveTone: {
    color: APPROVE_GREEN,
    ":hover": { color: APPROVE_GREEN },
    ":hover:active": { color: APPROVE_GREEN },
  },
  grayTone: {
    color: CB.iconNeutral,
    ":hover": { color: CB.iconNeutral },
    ":hover:active": { color: CB.iconNeutral },
  },
  // In place of the checkbox when the spend plan is missing.
  incompleteMark: { display: "inline-flex", verticalAlign: "middle", color: ORANGE },
  // Pinned right, so the buttons stay in view when the table scrolls sideways.
  // Cells take the row's background to cover what scrolls under them.
  // 100px = three 30px buttons. See-through (cc = 80%), so the text scrolled under it still shows faintly.
  actionsCol: {
    boxSizing: "border-box",
    width: "100px",
    minWidth: "100px",
    paddingLeft: "2px",
    paddingRight: "2px",
    position: "sticky",
    right: 0,
    borderLeft: `2px solid ${tokens.colorNeutralStroke2}`,
  },
  actionsHead: { zIndex: 3, backgroundColor: `${CB.tableHead}cc` },
  actionsCell: { zIndex: 1, backgroundColor: "color-mix(in srgb, var(--row-bg) 80%, transparent)" },
  // !important: over the totals row's own cell background.
  actionsFoot: { backgroundColor: "#fafafacc !important" },
  // Every bordered button here: solid white, also while hovered, so nothing shows through.
  whiteButton: {
    backgroundColor: "#fff",
    ":hover": { backgroundColor: "color-mix(in srgb, currentColor 10%, #fff)" },
    ":hover:active": { backgroundColor: "color-mix(in srgb, currentColor 18%, #fff)" },
    ":disabled:hover": { backgroundColor: "#fff" },
    "&[aria-disabled='true']:hover": { backgroundColor: "#fff" },
    "&[aria-disabled='true']:hover:active": { backgroundColor: "#fff" },
  },
  rowActions: {
    display: "flex",
    justifyContent: "flex-end",
    columnGap: "2px",
    // BadgeCheckIcon is 12px by default; row icons are 16px (§5).
    "& .fui-Button__icon svg": { width: "16px", height: "16px" },
  },
  // The look of the Risk Statement modal (designSystem NoteCell): 480px, 18px padding, 15px title,
  // drop shadow instead of dimming, footer across the full width.
  modalSurface: {
    width: "480px",
    maxWidth: "calc(100vw - 32px)",
    maxHeight: "calc(100vh - 32px)",
    padding: "18px",
    zIndex: MODAL_Z,
    boxShadow: "0 12px 40px rgba(0, 0, 0, 0.30), 0 2px 8px rgba(0, 0, 0, 0.18)",
  },
  // Invisible, but it blocks the form behind and catches "click outside to close".
  modalBackdrop: { backgroundColor: "transparent", zIndex: MODAL_Z },
  // With a text box: 300px tall in total, and the box fills what the text above it leaves.
  modalTallBody: { minHeight: "262px" },
  modalTitle: { fontSize: "15px", lineHeight: "20px", fontWeight: 600 },
  modalContent: { display: "flex", flexDirection: "column", rowGap: "10px", fontSize: "13px", lineHeight: "18px" },
  modalActions: {
    gridColumnStart: 1,
    gridColumnEnd: -1,
    width: "100%",
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-end",
  },
  // All States at once is about eight lines; scroll past four.
  targetNames: { maxHeight: "80px", overflowY: "auto", fontWeight: 600 },
  commentInput: {
    display: "flex",
    flexGrow: 1,
    width: "100%",
    minHeight: "120px",
    backgroundColor: CB.inputFill,
    ":hover": { backgroundColor: "#fff" },
    ":focus-within": { backgroundColor: "#fff" },
    "& textarea": { flexGrow: 1, minHeight: "120px", fontSize: "13px", padding: "0.5rem" },
  },
  // View Spend Plan window
  planSurface: { width: "820px" },
  // Accept window: one row per State UFR.
  amountsScroll: { maxHeight: "360px", overflow: "auto" },
  amountsTable: { width: "100%", minWidth: "740px", borderCollapse: "collapse" },
  amountsHead: { ...headBand, height: "32px", ...shorthands.padding("0", "8px") },
  amountsCell: { ...shorthands.padding("8px", "8px", "4px"), verticalAlign: "top", lineHeight: "32px" },
  range: { color: CB.brand, fontStyle: "italic", lineHeight: "18px" },
  invalidAmount: { ...shorthands.borderColor(`${CB.error} !important`) },
  // The UFR's Spend Plan, under its amounts.
  amountsPlan: { ...shorthands.padding("0", "8px", "12px"), borderBottom: `1px solid ${CB.rowLine}` },
  planTitle: { display: "flex", justifyContent: "space-between", fontWeight: 600, marginBottom: "4px" },
  // §7 table with tighter cells, the same as in the UfrApprovalProcess dialog.
  months: {
    width: "100%",
    tableLayout: "fixed",
    borderCollapse: "separate",
    borderSpacing: "0",
    "& th": { ...headBand, ...shorthands.padding("4px", "6px"), textAlign: "right" },
    "& th:first-child": { ...shorthands.borderRadius("8px", "0", "0", "8px") },
    "& th:last-child": { ...shorthands.borderRadius("0", "8px", "8px", "0") },
    "& td": {
      ...shorthands.padding("6px"),
      fontSize: "12px",
      lineHeight: "16px",
      textAlign: "right",
      whiteSpace: "nowrap",
      fontVariantNumeric: "tabular-nums",
    },
  },
  amountInput: { width: "140px" },
  finalInput: { "& input": { color: ORANGE } },
  planContent: {
    ...shorthands.padding("12px", "0"),
    borderTop: `1px solid ${tokens.colorNeutralStroke2}`,
    overflowX: "auto",
  },
  planTable: { width: "100%", minWidth: "660px", tableLayout: "fixed", borderCollapse: "collapse" },
  planHead: { ...headBand, height: "32px", ...shorthands.padding("0", "8px"), textAlign: "right" },
  planCell: { height: "40px", ...shorthands.padding("0", "8px") },
  empty: {
    ...shorthands.padding("16px"),
    color: tokens.colorNeutralForeground3,
  },
});

function normalizeId(value: unknown): string | null {
  return typeof value === "string" && value !== ""
    ? value.replace(/[{}]/g, "").toLowerCase()
    : null;
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function formatCurrency(value: number): string {
  return value.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/** book_newriskstatement is a rich text column; the grid and modal show its plain text. */
function toPlainText(html: unknown): string {
  if (typeof html !== "string" || html === "") return "";
  const withBreaks = html.replace(/<br\s*\/?>|<\/(p|div|li|h[1-6]|tr)>/gi, "$&\n");
  const doc = new DOMParser().parseFromString(withBreaks, "text/html");
  return (doc.body.textContent ?? "").replace(/\n{3,}/g, "\n\n").trim();
}

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/** Retrieves the rows of `entity` whose `idColumn` is one of `ids`. */
async function retrieveByIds(
  webAPI: WebApi,
  entity: string,
  idColumn: string,
  ids: string[],
  select: string,
  extraFilter = ""
): Promise<ComponentFramework.WebApi.Entity[]> {
  const pages = await Promise.all(
    chunk(ids, QUERY_CHUNK).map((part) =>
      webAPI.retrieveMultipleRecords(
        entity,
        `?$select=${select}&$filter=(${part.map((id) => `${idColumn} eq ${id}`).join(" or ")})${extraFilter}`
      )
    )
  );
  return pages.flatMap((p) => p.entities);
}

async function loadRows(webAPI: WebApi, ids: string[]): Promise<UfrRow[]> {
  const ufrs = await retrieveByIds(
    webAPI,
    UFR_ENTITY,
    "book_unfundedrequestsid",
    ids,
    "book_name,book_ufrtype,book_priority,book_dropdeaddate,book_unfundedamount," +
      "book_newrisk,book_newriskstatement,book_unresourcedactions,book_outcome,_book_state_value," +
      "statecode,book_fiscalyear,book_stateprocess,book_npmstaterecommendation,book_newstateaction," +
      `_book_prioritization_value,_book_staterequirement_value,_book_higherlevelufr_value,` +
      `${NPM_AMOUNT},${FINAL_AMOUNT},${STATE_COMMENT}`
  );
  const states = ufrs.filter((u) => u.book_ufrtype === UFR_TYPE_STATE);

  // FY27+ State UFRs anchor on book_prioritization, FY26 on book_staterequirement.
  const prioIdOf = (u: ComponentFramework.WebApi.Entity): string | null =>
    normalizeId(u._book_prioritization_value) ?? normalizeId(u._book_staterequirement_value);

  const prioIds = Array.from(
    new Set(states.map(prioIdOf).filter((id): id is string => id !== null))
  );
  const stateIds = states
    .map((u) => normalizeId(u.book_unfundedrequestsid))
    .filter((id): id is string => id !== null);
  // Actual is read on its own: it is only information, so a problem with it must not stop the grid.
  const loadActuals = async (): Promise<ComponentFramework.WebApi.Entity[]> => {
    try {
      return await retrieveByIds(webAPI, PRIORITIZATION_ENTITY, "book_prioritizationid", prioIds, "book_spendplanactual");
    } catch {
      return [];
    }
  };
  const [prios, plans, actuals] = await Promise.all([
    retrieveByIds(
      webAPI,
      PRIORITIZATION_ENTITY,
      "book_prioritizationid",
      prioIds,
      "book_newrequestedamount,book_validatedamount,book_newfundedamounttdp"
    ),
    retrieveByIds(
      webAPI,
      SPEND_PLAN_ENTITY,
      "_book_unfundedrequest_value",
      stateIds,
      `_book_unfundedrequest_value,${MONTHS.map((m) => m.col).join(",")}`,
      ` and book_rowtype eq ${ROW_TYPE_UFR} and statecode eq 0`
    ),
    loadActuals(),
  ]);
  const actualById = new Map(
    actuals.map((p) => [normalizeId(p.book_prioritizationid), toNumberOrNull(p.book_spendplanactual) ?? 0])
  );
  const prioById = new Map(prios.map((p) => [normalizeId(p.book_prioritizationid), p]));
  // A plan with no amount in it counts as missing, as in the plugin.
  const planByUfr = new Map(
    plans
      .map((p) => ({
        ufrId: normalizeId(p._book_unfundedrequest_value),
        months: MONTHS.map((m) => toNumberOrNull(p[m.col])),
      }))
      .filter((p) => p.months.some((m) => (m ?? 0) > 0))
      .map((p) => [p.ufrId, p.months] as const)
  );

  return states.map((u) => {
    const prioritizationId = prioIdOf(u);
    // FY26 UFRs have neither (UfrRules.IsLegacyUfr).
    const isFy27 =
      normalizeId(u._book_prioritization_value) !== null || toNumberOrNull(u.book_fiscalyear) !== null;
    const undecided =
      u.statecode === 0 &&
      toNumberOrNull(u.book_npmstaterecommendation) === null &&
      u.book_outcome !== OUTCOME_DENIED &&
      u.book_newstateaction !== STATUS_OPR_COMPLETED;
    const prio = prioritizationId ? prioById.get(prioritizationId) : undefined;
    return {
      id: normalizeId(u.book_unfundedrequestsid) ?? "",
      name: (u.book_name as string | null) ?? "(unnamed)",
      priority: toNumberOrNull(u.book_priority),
      stateName: (u[`_book_state_value${FV}`] as string | undefined) ?? null,
      // A value added to the choice later shows its own label.
      unresourcedActions:
        UNRESOURCED_ACTIONS[u.book_unresourcedactions as number] ??
        (u[`book_unresourcedactions${FV}`] as string | undefined) ??
        null,
      dropDeadSort: (u.book_dropdeaddate as string | null) ?? null,
      dropDeadDate: (u[`book_dropdeaddate${FV}`] as string | undefined) ?? null,
      awaitingNpm: undecided && u.book_stateprocess === STATE_APPROVED,
      withState: undecided && isFy27 && u.book_stateprocess !== STATE_APPROVED,
      accepted: isFy27 && u.statecode === 0 && u.book_npmstaterecommendation === NPM_ACCEPT,
      completed: isFy27 && u.book_newstateaction === STATUS_OPR_COMPLETED,
      npmAmount: toNumberOrNull(u[NPM_AMOUNT]),
      finalAmount: toNumberOrNull(u[FINAL_AMOUNT]),
      parentId: normalizeId(u._book_higherlevelufr_value),
      needsSpendPlan: isFy27,
      spendPlan: planByUfr.get(normalizeId(u.book_unfundedrequestsid)) ?? null,
      requested: prio ? (toNumberOrNull(prio.book_newrequestedamount) ?? 0) : null,
      validated: prio ? (toNumberOrNull(prio.book_validatedamount) ?? 0) : null,
      funded: prio ? (toNumberOrNull(prio.book_newfundedamounttdp) ?? 0) : null,
      actual: actualById.get(prioritizationId) ?? null,
      unfunded: toNumberOrNull(u.book_unfundedamount) ?? 0,
      risk: toNumberOrNull(u.book_newrisk),
      riskStatement: toPlainText(u.book_newriskstatement),
      stateComment: ((u[STATE_COMMENT] as string | null) ?? "").trim(),
    };
  });
}

/** The most the NPM can confirm: requested minus funded, whole cents. */
const maxAmount = (r: UfrRow): number =>
  Math.max(0, Math.round(((r.requested ?? 0) - (r.funded ?? 0)) * 100) / 100);
const amountOk = (r: UfrRow, amount: number | null | undefined): boolean =>
  typeof amount === "number" && amount > 0 && amount <= maxAmount(r);

const stateLabel = (r: UfrRow): string => r.stateName ?? r.name;

/** Why selected rows are left out of a decision; one sentence per reason. */
function skippedText(skipped: UfrRow[]): string {
  const sentence = (count: number, reason: string): string =>
    count === 0
      ? ""
      : `${count} selected UFR${count === 1 ? " is" : "s are"} ${reason} and will be skipped. `;
  const withState = skipped.filter((r) => r.withState).length;
  return (
    sentence(withState, "still with the State") +
    sentence(skipped.length - withState, "not waiting for the NPM")
  ).trim();
}

/** The NPM can only reject the UFR until the State enters its spend plan (UnfundedRequestProcess enforces it). */
const missingSpendPlan = (r: UfrRow): boolean => r.needsSpendPlan && r.spendPlan === null;

/** Priority first (blank sinks), then State, then name. */
function compareRows(a: UfrRow, b: UfrRow): number {
  const pa = a.priority ?? Number.MAX_SAFE_INTEGER;
  const pb = b.priority ?? Number.MAX_SAFE_INTEGER;
  if (pa !== pb) return pa - pb;
  const cmp = (a.stateName ?? "￿").localeCompare(b.stateName ?? "￿");
  return cmp !== 0 ? cmp : a.name.localeCompare(b.name);
}

/** Sorts by one column; blanks sink either way, ties fall back to compareRows. */
function sortRows(rows: UfrRow[], field: SortField, direction: SortDirection): UfrRow[] {
  const keyOf = (r: UfrRow): string | number | null => {
    switch (field) {
      case "priority":
        return r.priority;
      case "state":
        return r.stateName;
      case "dropDeadDate":
        return r.dropDeadSort;
    }
  };
  const dir = direction === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const ka = keyOf(a);
    const kb = keyOf(b);
    if (ka === null || kb === null) {
      if (ka === kb) return compareRows(a, b);
      return ka === null ? 1 : -1;
    }
    const cmp =
      typeof ka === "number" && typeof kb === "number"
        ? ka - kb
        : String(ka).localeCompare(String(kb), undefined, { numeric: true });
    return cmp !== 0 ? cmp * dir : compareRows(a, b);
  });
}

/** A State UFR's plan as two six-month tables: abbreviated amounts, the full one on hover and for screen readers. */
const SpendPlanMonths: React.FC<{ months: (number | null)[]; label: string }> = ({ months, label }) => {
  const styles = useStyles();
  const total = months.reduce<number>((sum, m) => sum + (m ?? 0), 0);
  return (
    <>
      <div className={styles.planTitle}>
        <span>Spend Plan</span>
        <span title={formatCurrency(total)}>Total {moneyShort(total)}</span>
      </div>
      {[0, 6].map((start) => (
        <table
          key={start}
          className={styles.months}
          aria-label={`Spend Plan for ${label}, ${start === 0 ? "October to March" : "April to September"}`}
        >
          <thead>
            <tr>
              {MONTHS.slice(start, start + 6).map((m) => (
                <th key={m.col} scope="col">
                  {m.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr>
              {MONTHS.slice(start, start + 6).map((m, i) => {
                const amount = months[start + i] ?? 0;
                return (
                  <td
                    key={m.col}
                    title={formatCurrency(amount)}
                    aria-label={formatCurrency(amount)}
                    className={amount === 0 ? styles.muted : undefined}
                  >
                    {moneyShort(amount)}
                  </td>
                );
              })}
            </tr>
          </tbody>
        </table>
      ))}
    </>
  );
};

/** Searchable State picker; blank selection = all states. */
const StateFilter: React.FC<{
  options: string[];
  selected: string;
  onSelect: (state: string) => void;
}> = ({ options, selected, onSelect }) => {
  const styles = useStyles();
  const [open, setOpen] = React.useState(false);
  const [query, setQuery] = React.useState(selected);
  const [popupRoot, setPopupRoot] = React.useState<HTMLDivElement | null>(null);

  // Drop typed text that never became a selection.
  React.useEffect(() => {
    if (!open) setQuery(selected);
  }, [selected, open]);

  // While the field still shows the current selection, list every state.
  const q = query === selected ? "" : query.trim().toLowerCase();
  const matches = q ? options.filter((o) => o.toLowerCase().includes(q)) : options;

  return (
    <>
      {/* The list must not sit inside the form's scrolling area: on open, Fluent
          scrolls the nearest scrollable ancestor to the highlighted option, which
          would jump the whole form to the top. This puts it on <body>, with its
          own provider so it still gets the theme. */}
      <Portal>
        <FluentProvider theme={checkbookTheme}>
          <div ref={setPopupRoot} />
        </FluentProvider>
      </Portal>
      <Combobox
        className={styles.combo}
        aria-label="State"
        placeholder="All states"
        freeform
        mountNode={popupRoot}
        value={query}
        selectedOptions={[selected]}
        listbox={{ className: styles.listbox }}
        onChange={(e) => setQuery(e.target.value)}
        onOptionSelect={(_e, data) => {
          const value = data.optionValue ?? "";
          setQuery(value);
          onSelect(value);
        }}
        onOpenChange={(_e, data) => setOpen(data.open)}
      >
        <Option value="" text="All states">
          All states
        </Option>
        {matches.length === 0 ? (
          <Text className={styles.noMatches}>No matches</Text>
        ) : (
          matches.map((name) => (
            <Option key={name} value={name}>
              {name}
            </Option>
          ))
        )}
      </Combobox>
    </>
  );
};

export const UnfundedRequestsGridOprApp: React.FC<UnfundedRequestsGridOprProps> = ({
  dataset,
  webAPI,
  navigation,
  userSettings,
}) => {
  const styles = useStyles();
  const btn = useButtonStyles();
  const choice = useChoiceStyles();
  const bordered = mergeClasses(borderedClass(btn), styles.whiteButton);
  // Where NoteCell modals mount: inside the FluentProvider, so they inherit its theme.
  const [portalRoot, setPortalRoot] = React.useState<HTMLElement | null>(null);
  const modalSurface = {
    className: styles.modalSurface,
    backdrop: { className: styles.modalBackdrop },
    mountNode: portalRoot ?? undefined,
  };

  const [rows, setRows] = React.useState<UfrRow[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [stateFilter, setStateFilter] = React.useState("");
  const [sortField, setSortField] = React.useState<SortField>("priority");
  const [sortDirection, setSortDirection] = React.useState<SortDirection>("asc");
  const [selected, setSelected] = React.useState<Set<string>>(new Set());

  const [userRoles, setUserRoles] = React.useState<Set<string>>(new Set());
  const [saving, setSaving] = React.useState(false);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [viewing, setViewing] = React.useState<UfrRow | null>(null);
  const [pending, setPending] = React.useState<PendingDecision | null>(null);
  /** Position in the rows being saved, from 1. */
  const [progress, setProgress] = React.useState(0);
  const [comment, setComment] = React.useState("");
  /** Unfunded amount to accept, per row in the Accept window. */
  const [amounts, setAmounts] = React.useState<Record<string, number | null>>({});

  // Direct and team roles, as UserRoleHelper reads them. The plugin enforces; this only disables.
  React.useEffect(() => {
    const userId = (userSettings.userId || "").replace(/[{}]/g, "");
    if (!userId) return;
    const filter =
      `systemuserroles_association/any(o:o/systemuserid eq ${userId})` +
      ` or teamroles_association/any(t:t/teammembership_association/any(m:m/systemuserid eq ${userId}))`;
    void (async () => {
      try {
        const resp = await webAPI.retrieveMultipleRecords("role", `?$select=name&$filter=${filter}`);
        setUserRoles(new Set(resp.entities.map((r) => r.name as string)));
      } catch {
        setUserRoles(new Set());
      }
    })();
  }, [userSettings.userId, webAPI]);
  const isNpm = NPM_ROLES.some((r) => userRoles.has(r));
  const canSetFinal = FINAL_ROLES.some((r) => userRoles.has(r));
  /** True while the OPR UFR is between RI Validation and its Outcome. */
  const [oprOpen, setOprOpen] = React.useState(false);
  /** Final amounts save one after the other: every State UFR rolls up to the same OPR UFR. */
  const finalQueue = React.useRef<Promise<void>>(Promise.resolve());

  const parentId = rows.find((r) => r.parentId !== null)?.parentId ?? null;
  const checkStage = React.useCallback(async (): Promise<void> => {
    if (!parentId) return;
    try {
      const opr = await webAPI.retrieveRecord(UFR_ENTITY, parentId, "?$select=book_oprprocess,book_outcome,statecode");
      const outcome = toNumberOrNull(opr.book_outcome);
      setOprOpen(
        opr.statecode === 0 &&
          (toNumberOrNull(opr.book_oprprocess) ?? 1) >= RI_VALIDATION &&
          (outcome === null || outcome === OUTCOME_AWAITING)
      );
    } catch {
      setOprOpen(false);
    }
  }, [parentId, webAPI]);
  // Also checked when the mouse enters the grid: the approval process on the same form moves the
  // OPR UFR on without refreshing this grid.
  React.useEffect(() => {
    void checkStage();
  }, [checkStage, reloadKey]);

  // The subgrid's view decides which records show; their columns come from the Web API.
  const idsKey = dataset.sortedRecordIds.join("|");
  React.useEffect(() => {
    if (dataset.loading) return;
    let cancelled = false;
    setLoading(true);
    const ids = idsKey === "" ? [] : idsKey.split("|");
    void (async () => {
      try {
        const loaded = await loadRows(webAPI, ids);
        if (cancelled) return;
        setRows(loaded);
        setError(null);
      } catch (e) {
        if (cancelled) return;
        const message = (e as { message?: string })?.message;
        setError(`Could not load the State Unfunded Requests.${message ? ` ${message}` : ""}`);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [idsKey, dataset.loading, webAPI, reloadKey]);

  const stateOptions = React.useMemo(
    () =>
      Array.from(
        new Set(rows.map((r) => r.stateName).filter((s): s is string => s !== null))
      ).sort((a, b) => a.localeCompare(b)),
    [rows]
  );
  // A state that left the data (refresh) falls back to "All states".
  const activeState = stateOptions.includes(stateFilter) ? stateFilter : "";

  const visible = React.useMemo(
    () =>
      sortRows(
        activeState === "" ? rows : rows.filter((r) => r.stateName === activeState),
        sortField,
        sortDirection
      ),
    [rows, activeState, sortField, sortDirection]
  );

  const totals = React.useMemo(() => {
    let requested = 0,
      validated = 0,
      funded = 0,
      unfunded = 0,
      npm = 0,
      final = 0;
    for (const r of visible) {
      npm += r.npmAmount ?? 0;
      final += r.finalAmount ?? 0;
      requested += r.requested ?? 0;
      validated += r.validated ?? 0;
      funded += r.funded ?? 0;
      unfunded += r.unfunded;
    }
    return { requested, validated, funded, unfunded, npm, final };
  }, [visible]);

  // Only rows on screen count as selected, so an action never touches a hidden one.
  const selectable = visible.filter((r) => !missingSpendPlan(r));
  const selectedCount = selectable.filter((r) => selected.has(r.id)).length;
  const allSelected = selectable.length > 0 && selectedCount === selectable.length;

  const anyAwaiting = visible.some((r) => r.awaitingNpm);
  const selectedAwaiting = selectable.filter((r) => r.awaitingNpm && selected.has(r.id));
  const selectedSkipped = selectable.filter((r) => !r.awaitingNpm && selected.has(r.id));
  const toneClass: Record<Tone, string> = {
    accept: styles.approveTone,
    reject: btn.redTone,
  };

  const reload = (): void => {
    dataset.refresh();
    setReloadKey((k) => k + 1);
  };

  const ask = (decision: Decision, targets: UfrRow[], skipped: UfrRow[] = []): void => {
    setActionError(null);
    setComment("");
    setAmounts(decision.amounts ? Object.fromEntries(targets.map((r) => [r.id, maxAmount(r)])) : {});
    setPending({ decision, targets, skipped });
  };

  /** Saves one at a time: every State UFR rolls up to the same OPR UFR. */
  const save = async (decision: Decision, targets: UfrRow[]): Promise<void> => {
    setSaving(true);
    setActionError(null);
    // An empty comment is saved as blank, so an older one does not stay behind.
    const patch = decision.comment
      ? { ...decision.patch, [NPM_COMMENT]: comment.trim() || null }
      : decision.patch;
    const done: string[] = [];
    const failed: string[] = [];
    const retry: UfrRow[] = [];
    for (const [index, row] of targets.entries()) {
      setProgress(index + 1);
      try {
        await webAPI.updateRecord(
          UFR_ENTITY,
          row.id,
          decision.amounts ? { ...patch, [NPM_AMOUNT]: amounts[row.id] } : patch
        );
        done.push(row.id);
      } catch (e) {
        // The plugin's message (role, order) comes through as e.message.
        const message = (e as { message?: string })?.message ?? "Update failed.";
        failed.push(`${stateLabel(row)}: ${message}`);
        retry.push(row);
      }
    }
    toggle(done, false);
    setActionError(failed.length > 0 ? failed.join(" ") : null);
    // The dialog stays open for the rows that failed, so what was typed is not lost.
    setPending(retry.length > 0 ? { decision, targets: retry, skipped: [] } : null);
    setSaving(false);
    reload();
  };

  /** Shows the new amount at once and saves it; the old one comes back if the save fails. */
  const saveFinal = (row: UfrRow, value: number | null): void => {
    const show = (amount: number | null): void =>
      setRows((prev) => prev.map((r) => (r.id === row.id ? { ...r, finalAmount: amount } : r)));
    const max = row.npmAmount ?? 0;
    if (value === null || value < 0 || value > max) {
      setActionError(
        `${stateLabel(row)}: the final amount must be from $0.00 to ${formatCurrency(max)}, the NPM's amount.`
      );
      return;
    }
    setActionError(null);
    show(value);
    const earlier = finalQueue.current;
    finalQueue.current = (async () => {
      await earlier;
      try {
        await webAPI.updateRecord(UFR_ENTITY, row.id, { [FINAL_AMOUNT]: value });
      } catch (e) {
        show(row.finalAmount);
        setActionError(`${stateLabel(row)}: ${(e as { message?: string })?.message ?? "Update failed."}`);
      }
    })();
  };

  const toggle = (ids: string[], on: boolean): void =>
    setSelected((prev) => {
      const next = new Set(prev);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });

  const toggleSort = (field: SortField): void => {
    setSortDirection(sortField === field && sortDirection === "asc" ? "desc" : "asc");
    setSortField(field);
  };

  /** Sortable header (§7). `icon` replaces the visible label, which stays as the name and tooltip. */
  const sortableHeader = (label: string, field: SortField, icon?: React.ReactNode) => {
    const active = sortField === field;
    const numeric = field === "priority";
    return (
      <th
        className={mergeClasses(styles.th, numeric && styles.num, numeric && styles.priorityCol)}
        aria-sort={active ? (sortDirection === "asc" ? "ascending" : "descending") : "none"}
      >
        <button
          type="button"
          className={mergeClasses(styles.sortButton, numeric && styles.sortButtonNum)}
          aria-label={icon ? label : undefined}
          title={icon ? label : undefined}
          onClick={() => toggleSort(field)}
        >
          {icon ?? label}
          <SortIcon direction={active ? sortDirection : null} />
        </button>
      </th>
    );
  };

  const money = (value: number | null): React.ReactNode =>
    value === null ? <span className={styles.muted}>—</span> : formatCurrency(value);
  /** Dark orange while the amount still stands, lighter once a later one differs. */
  const unfundedClass = (value: number | null, ...later: (number | null)[]): string =>
    value !== null && later.some((n) => n !== null && Math.abs(value - n) >= 0.005)
      ? styles.unfundedReplaced
      : styles.unfunded;
  const dash = <span className={styles.muted}>—</span>;

  return (
    // minWidth: 0 lets the provider shrink inside the form's flexbox, so the
    // table scrolls inside scrollContainer.
    <FluentProvider
      theme={checkbookTheme}
      style={{ minWidth: 0, width: "100%", maxWidth: "100%" }}
    >
      <PortalRootContext.Provider value={portalRoot}>
        <div className={styles.root} onMouseEnter={canSetFinal && !oprOpen ? () => void checkStage() : undefined}>
          <div className={styles.statStrip}>
            <MoneyCard
              className={mergeClasses(styles.summaryCard, styles.grayCard)}
              title="Requested Amount"
              amount={totals.requested}
            />
            <MoneyCard
              className={mergeClasses(styles.summaryCard, styles.grayCard)}
              title="Validated"
              amount={totals.validated}
            />
            <MoneyCard
              className={mergeClasses(styles.summaryCard, styles.grayCard)}
              title="Funded"
              amount={totals.funded}
            />
            <MoneyCard
              className={styles.summaryCard}
              title="Unfunded"
              amount={totals.unfunded}
              tone="warning"
            />
            <MoneyCard className={styles.summaryCard} title="Final Unfunded" amount={totals.final} tone="warning" />
          </div>

          <div className={styles.actionBar}>
            <Text size={200} className={styles.selectedCount}>
              {selectedCount > 0 ? `${selectedCount} selected` : ""}
            </Text>
            <Button
              appearance="subtle"
              className={mergeClasses(btn.action, bordered)}
              icon={<RefreshIcon size={16} />}
              disabled={loading || saving || dataset.loading}
              onClick={reload}
            >
              Refresh
            </Button>
            {anyAwaiting &&
              DECISIONS.map((d) => (
                <Button
                  key={d.tone}
                  appearance="subtle"
                  className={mergeClasses(
                    d.tone === "reject" ? btn.destructive : btn.action,
                    bordered,
                    d.tone !== "reject" && toneClass[d.tone]
                  )}
                  icon={d.icon}
                  disabled={!isNpm || saving || selectedAwaiting.length === 0}
                  onClick={() => ask(d, selectedAwaiting, selectedSkipped)}
                >
                  {d.label}
                </Button>
              ))}
          </div>

          {actionError && !pending && (
            <MessageBar intent="error" className={styles.banner}>
              <MessageBarBody>{actionError}</MessageBarBody>
            </MessageBar>
          )}

          <div className={styles.filterBar}>
            <Text size={200}>State</Text>
            <StateFilter options={stateOptions} selected={activeState} onSelect={setStateFilter} />
            <Text size={200}>
              {visible.length === rows.length
                ? `${rows.length} request${rows.length === 1 ? "" : "s"}`
                : `${visible.length} of ${rows.length} requests`}
            </Text>
          </div>

          {error && (
            <MessageBar intent="error" className={styles.banner}>
              <MessageBarBody>{error}</MessageBarBody>
            </MessageBar>
          )}

          {(loading || dataset.loading) && rows.length === 0 ? (
            <Spinner label="Loading State Unfunded Requests…" />
          ) : rows.length === 0 ? (
            !error && (
              <div className={styles.empty}>
                No State Unfunded Requests under this OPR Unfunded Request.
              </div>
            )
          ) : (
            <div className={styles.scrollContainer}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={mergeClasses(styles.th, styles.selectCol)}>
                      <Checkbox
                        className={choice.checkboxBare}
                        indicator={{
                          className: mergeClasses(
                            choice.checkboxBox,
                            !allSelected && styles.headerCheckboxBox
                          ),
                        }}
                        disabled={selectable.length === 0}
                        checked={allSelected ? true : selectedCount > 0 ? "mixed" : false}
                        onChange={(_e, data) =>
                          toggle(
                            selectable.map((r) => r.id),
                            data.checked === true
                          )
                        }
                        aria-label="Select all visible rows"
                      />
                    </th>
                    {sortableHeader("Priority", "priority", <PriorityIcon />)}
                    {sortableHeader("State", "state")}
                    {sortableHeader("Drop Dead Date", "dropDeadDate")}
                    <th className={mergeClasses(styles.th, styles.num)}>Requested Amount</th>
                    <th className={mergeClasses(styles.th, styles.num)}>Validated</th>
                    <th className={mergeClasses(styles.th, styles.num)}>Funded</th>
                    <th className={mergeClasses(styles.th, styles.num)}>Unfunded</th>
                    <th className={mergeClasses(styles.th, styles.num)}>NPM Unfunded</th>
                    <th className={mergeClasses(styles.th, styles.num)}>Final Unfunded</th>
                    <th className={styles.th}>Risk Statement</th>
                    <th className={styles.th}>State Comment</th>
                    <th
                      className={mergeClasses(styles.th, styles.actionsCol, styles.actionsHead)}
                      aria-label="Actions"
                    />
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => {
                    const label = row.stateName ?? row.name;
                    const risk = row.risk === null ? undefined : RISK[row.risk];
                    const incomplete = missingSpendPlan(row);
                    const isSelected = !incomplete && selected.has(row.id);
                    const chips: ChipData[] = [];
                    if (risk) chips.push({ type: risk.chip, label: "Risk", value: risk.label });
                    if (row.unresourcedActions)
                      chips.push({
                        type: "unresourcedActions",
                        label: "Unresourced Actions",
                        value: row.unresourcedActions,
                      });
                    return (
                      <tr
                        key={row.id}
                        className={mergeClasses(styles.row, isSelected && styles.rowSelected)}
                      >
                        <td className={mergeClasses(styles.td, styles.selectCol)}>
                          {incomplete ? (
                            <Tooltip content={INCOMPLETE_SPEND_PLAN} relationship="label">
                              <span className={styles.incompleteMark} role="img" tabIndex={0}>
                                <BadgeAlertIcon size={18} />
                              </span>
                            </Tooltip>
                          ) : (
                            <Checkbox
                              className={choice.checkboxBare}
                              indicator={{ className: choice.checkboxBox }}
                              checked={isSelected}
                              onChange={(_e, data) => toggle([row.id], data.checked === true)}
                              aria-label={`Select ${label}`}
                            />
                          )}
                        </td>
                        <td className={mergeClasses(styles.td, styles.num, styles.priorityCol)}>
                          {row.priority ?? dash}
                        </td>
                        <td className={mergeClasses(styles.td, styles.stateCol)}>
                          <Link
                            as="button"
                            className={styles.stateLink}
                            title="Open the State UFR"
                            onClick={() =>
                              void navigation.openForm({
                                entityName: UFR_ENTITY,
                                entityId: row.id,
                                openInNewWindow: false,
                              })
                            }
                          >
                            {label}
                          </Link>
                          <div className={styles.stateTags}>
                            {row.withState && (
                              <span
                                className={styles.withState}
                                title="Not sent forward by the State yet"
                              >
                                <StatusLabel kind="neutral">With State</StatusLabel>
                              </span>
                            )}
                            {row.accepted && (
                              <span className={styles.withState} title="The NPM accepted this UFR">
                                <StatusLabel kind="success">Accepted</StatusLabel>
                              </span>
                            )}
                            {row.completed && (
                              <span className={styles.withState} title="The OPR UFR has its outcome">
                                <StatusLabel kind="info">OPR UFR Completed</StatusLabel>
                              </span>
                            )}
                            <ChipList chips={chips} />
                          </div>
                        </td>
                        <td className={styles.td}>{row.dropDeadDate ?? dash}</td>
                        <td className={mergeClasses(styles.td, styles.num)}>
                          {money(row.requested)}
                        </td>
                        <td className={mergeClasses(styles.td, styles.num)}>
                          {money(row.validated)}
                        </td>
                        <td className={mergeClasses(styles.td, styles.num)}>{money(row.funded)}</td>
                        <td
                          className={mergeClasses(
                            styles.td,
                            styles.num,
                            unfundedClass(row.unfunded, row.npmAmount, row.finalAmount)
                          )}
                        >
                          {formatCurrency(row.unfunded)}
                        </td>
                        <td
                          className={mergeClasses(
                            styles.td,
                            styles.num,
                            unfundedClass(row.npmAmount, row.finalAmount)
                          )}
                        >
                          {money(row.npmAmount)}
                        </td>
                        <td className={mergeClasses(styles.td, styles.num, styles.unfunded)}>
                          {canSetFinal && oprOpen && row.accepted && !row.completed ? (
                            <MoneyInput
                              className={mergeClasses(styles.amountInput, styles.finalInput)}
                              aria-label={`Final unfunded amount for ${label}`}
                              value={row.finalAmount}
                              onCommit={(value) => saveFinal(row, value)}
                            />
                          ) : (
                            money(row.finalAmount)
                          )}
                        </td>
                        <td className={mergeClasses(styles.td, styles.noteCol)}>
                          <NoteCell
                            title={`Risk Statement for ${label}`}
                            editable={false}
                            value={row.riskStatement}
                          />
                        </td>
                        <td className={mergeClasses(styles.td, styles.noteCol)}>
                          {row.stateComment ? (
                            <NoteCell
                              title={`Comment from ${label}`}
                              editable={false}
                              value={row.stateComment}
                            />
                          ) : (
                            dash
                          )}
                        </td>
                        <td className={mergeClasses(styles.td, styles.actionsCol, styles.actionsCell)}>
                          <div className={styles.rowActions}>
                            {row.needsSpendPlan && (
                              <Tooltip content="View Spend Plan" relationship="description">
                                <Button
                                  appearance="subtle"
                                  className={mergeClasses(btn.icon, styles.grayTone, bordered)}
                                  icon={<SpendPlanIcon />}
                                  aria-label={`View Spend Plan: ${label}`}
                                  disabled={incomplete}
                                  onClick={() => setViewing(row)}
                                />
                              </Tooltip>
                            )}
                            {row.awaitingNpm &&
                              DECISIONS.map((d) => (
                                <Tooltip key={d.tone} content={d.label} relationship="description">
                                  <Button
                                    appearance="subtle"
                                    className={mergeClasses(btn.icon, toneClass[d.tone], bordered)}
                                    icon={d.icon}
                                    aria-label={`${d.label}: ${label}`}
                                    disabled={!isNpm || saving || (incomplete && d.tone !== "reject")}
                                    onClick={() => ask(d, [row])}
                                  />
                                </Tooltip>
                              ))}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
                <tfoot>
                  <tr className={styles.totalsRow}>
                    <td />
                    <td />
                    <td>Total</td>
                    <td />
                    <td className={styles.num}>{formatCurrency(totals.requested)}</td>
                    <td className={styles.num}>{formatCurrency(totals.validated)}</td>
                    <td className={styles.num}>{formatCurrency(totals.funded)}</td>
                    <td
                      className={mergeClasses(
                        styles.num,
                        unfundedClass(totals.unfunded, totals.npm, totals.final)
                      )}
                    >
                      {formatCurrency(totals.unfunded)}
                    </td>
                    <td className={mergeClasses(styles.num, unfundedClass(totals.npm, totals.final))}>
                      {formatCurrency(totals.npm)}
                    </td>
                    <td className={mergeClasses(styles.num, styles.unfunded)}>{formatCurrency(totals.final)}</td>
                    <td />
                    <td />
                    <td className={mergeClasses(styles.actionsCol, styles.actionsFoot)} />
                  </tr>
                </tfoot>
              </table>
            </div>
          )}

          <Dialog
            open={pending !== null}
            onOpenChange={(_, data) => {
              // No dismissing while the decisions are saving.
              if (!saving && !data.open) setPending(null);
            }}
          >
            <DialogSurface
              {...modalSurface}
              className={mergeClasses(styles.modalSurface, pending?.decision.amounts && styles.planSurface)}
            >
              <DialogBody className={pending?.decision.comment && styles.modalTallBody}>
                <DialogTitle className={styles.modalTitle}>
                  {pending?.decision.comment ? "Comment for State" : pending?.decision.label}
                </DialogTitle>
                <DialogContent className={styles.modalContent}>
                  {pending && (!!pending.decision.confirm || pending.targets.length > 1) && (
                    <span>
                      {(pending.targets.length === 1
                          ? `${stateLabel(pending.targets[0])}. `
                          : `${pending.targets.length} State UFRs. `)}
                      {pending.decision.confirm}
                      {pending.decision.comment &&
                        pending.targets.length > 1 &&
                        " Each one gets the same comment."}
                    </span>
                  )}
                  {pending?.decision.amounts && (
                    <div className={styles.amountsScroll}>
                      <table className={styles.amountsTable} aria-label="Amounts to accept">
                        <thead>
                          <tr>
                            <th className={styles.amountsHead}>State</th>
                            {["Requested", "Validated", "Funded", "Actual", "NPM accepts"].map((h) => (
                              <th key={h} className={mergeClasses(styles.amountsHead, styles.num)}>
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {pending.targets.map((r) => (
                            <React.Fragment key={r.id}>
                              <tr>
                                <td className={styles.amountsCell}>{stateLabel(r)}</td>
                                <td className={mergeClasses(styles.amountsCell, styles.num)}>{money(r.requested)}</td>
                                <td className={mergeClasses(styles.amountsCell, styles.num)}>{money(r.validated)}</td>
                                <td className={mergeClasses(styles.amountsCell, styles.num)}>{money(r.funded)}</td>
                                <td className={mergeClasses(styles.amountsCell, styles.num)}>{money(r.actual)}</td>
                                <td className={mergeClasses(styles.amountsCell, styles.num)}>
                                  <MoneyInput
                                    live
                                    className={mergeClasses(
                                      styles.amountInput,
                                      !amountOk(r, amounts[r.id]) && styles.invalidAmount
                                    )}
                                    aria-label={`NPM accepts for ${stateLabel(r)}`}
                                    value={amounts[r.id] ?? null}
                                    disabled={saving}
                                    onCommit={(value) => setAmounts((prev) => ({ ...prev, [r.id]: value }))}
                                  />
                                  <div className={styles.range}>
                                    {maxAmount(r) > 0 ? `($0.01 - ${formatCurrency(maxAmount(r))})` : "Nothing is unfunded"}
                                  </div>
                                </td>
                              </tr>
                              <tr>
                                <td colSpan={6} className={styles.amountsPlan}>
                                  {r.spendPlan && <SpendPlanMonths months={r.spendPlan} label={stateLabel(r)} />}
                                </td>
                              </tr>
                            </React.Fragment>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                  {pending?.decision.amounts && pending.targets.some((r) => !amountOk(r, amounts[r.id])) && (
                    <MessageBar intent="warning">
                      <MessageBarBody>
                        Check the amount for:{" "}
                        {pending.targets
                          .filter((r) => !amountOk(r, amounts[r.id]))
                          .map((r) => `${stateLabel(r)} (up to ${formatCurrency(maxAmount(r))})`)
                          .join(", ")}
                        .
                      </MessageBarBody>
                    </MessageBar>
                  )}
                  {pending && !pending.decision.amounts && pending.targets.length > 1 && (
                    <div className={styles.targetNames}>{pending.targets.map(stateLabel).join(", ")}</div>
                  )}
                  {pending && pending.skipped.length > 0 && (
                    <MessageBar intent="warning">
                      <MessageBarBody>{skippedText(pending.skipped)}</MessageBarBody>
                    </MessageBar>
                  )}
                  {pending?.decision.comment && (
                    <Textarea
                      appearance="outline"
                      className={styles.commentInput}
                      resize="none"
                      maxLength={COMMENT_MAX}
                      placeholder="Optional"
                      aria-label="Comment for State"
                      value={comment}
                      disabled={saving}
                      onChange={(_, data) => setComment(data.value)}
                    />
                  )}
                  {saving && pending && pending.targets.length > 1 && (
                    <div role="status">
                      <Spinner
                        size="tiny"
                        labelPosition="after"
                        style={{ justifyContent: "flex-start" }}
                        label={`${pending.decision.progress} ${progress} of ${pending.targets.length}…`}
                      />
                    </div>
                  )}
                  {actionError && (
                    <MessageBar intent="error">
                      <MessageBarBody>{actionError}</MessageBarBody>
                    </MessageBar>
                  )}
                </DialogContent>
                <DialogActions className={styles.modalActions}>
                  <Button appearance="secondary" className={bordered} disabled={saving} onClick={() => setPending(null)}>
                    Cancel
                  </Button>
                  <Button
                    appearance="primary"
                    className={pending?.decision.tone === "reject" ? mergeClasses(btn.solid, btn.solidDanger) : undefined}
                    icon={pending?.decision.tone === "reject" ? <CloseIcon size={16} /> : undefined}
                    disabled={
                      saving ||
                      (!!pending?.decision.amounts && pending.targets.some((r) => !amountOk(r, amounts[r.id])))
                    }
                    onClick={() => pending && void save(pending.decision, pending.targets)}
                  >
                    {pending?.decision.label}
                  </Button>
                </DialogActions>
              </DialogBody>
            </DialogSurface>
          </Dialog>

          <Dialog open={viewing !== null} onOpenChange={(_, data) => !data.open && setViewing(null)}>
            <DialogSurface {...modalSurface} className={mergeClasses(styles.modalSurface, styles.planSurface)}>
              <DialogBody>
                <DialogTitle className={styles.modalTitle}>
                  Unfunded amount requested: {formatCurrency(viewing?.unfunded ?? 0)}
                </DialogTitle>
                <DialogContent className={styles.planContent}>
                  <table
                    className={styles.planTable}
                    aria-label={`Spend Plan for ${viewing?.stateName ?? viewing?.name ?? ""}`}
                  >
                    {[0, 6].map((start) => (
                      <tbody key={start}>
                        <tr>
                          {MONTHS.slice(start, start + 6).map((m) => (
                            <th key={m.col} scope="col" className={styles.planHead}>
                              {m.label}
                            </th>
                          ))}
                        </tr>
                        <tr>
                          {MONTHS.slice(start, start + 6).map((m, i) => (
                            <td key={m.col} className={mergeClasses(styles.num, styles.planCell)}>
                              {money(viewing?.spendPlan?.[start + i] ?? null)}
                            </td>
                          ))}
                        </tr>
                      </tbody>
                    ))}
                  </table>
                </DialogContent>
                <DialogActions className={styles.modalActions}>
                  <Button appearance="secondary" className={bordered} onClick={() => setViewing(null)}>
                    Close
                  </Button>
                </DialogActions>
              </DialogBody>
            </DialogSurface>
          </Dialog>

          {/* Dialogs open on <body>, with their own provider, like the State list above. Both parts matter in
              Dataverse: dialogs Fluent opens on <body> by itself lose the theme, and dialogs inside the
              form make it scroll when they take the focus. */}
          <Portal>
            <FluentProvider theme={checkbookTheme}>
              <div ref={setPortalRoot} />
            </FluentProvider>
          </Portal>
        </div>
      </PortalRootContext.Provider>
    </FluentProvider>
  );
};
