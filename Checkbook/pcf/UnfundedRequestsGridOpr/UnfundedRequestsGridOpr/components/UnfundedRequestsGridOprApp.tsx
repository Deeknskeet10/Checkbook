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
  Tooltip,
} from "@fluentui/react-components";
import {
  BadgeCheckIcon,
  CB,
  ChipData,
  ChipList,
  CloseIcon,
  checkbookTheme,
  useButtonStyles,
  useChoiceStyles,
  borderedClass,
  MinusCircleIcon,
  MoneyCard,
  NoteCell,
  PortalRootContext,
  PriorityIcon,
  RefreshIcon,
  SortIcon,
  StatusLabel,
  StatusKind,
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

/** book_ufrtype option value for a State UFR (1 = OPR). */
const UFR_TYPE_STATE = 0;

const FV = "@OData.Community.Display.V1.FormattedValue";

/** Ids per Web API query, so the $filter stays within URL length limits. */
const QUERY_CHUNK = 40;

/** Approve green (Design Documentation.md §7 bulk bar). */
const APPROVE_GREEN = "#107c10";
const ORANGE = "#bc4b09";

/** book_stateprocess: sent forward by the State, waiting for the NPM. */
const STATE_APPROVED = 3;
const OUTCOME_DENIED = 2;

/** Roles UnfundedRequestProcess accepts for the NPM State Recommendation. */
const NPM_ROLES = ["Book - NPM", "Book - Checkbook Administrator"];

/** The NPM State Recommendation buttons (book_npmstaterecommendation values). */
type Tone = "accept" | "concur" | "reject";
interface Decision {
  label: string;
  value: number;
  tone: Tone;
  icon: React.ReactElement;
  /** Shown before saving a single row; bulk actions always confirm. */
  confirm?: string;
}
const DECISIONS: Decision[] = [
  { label: "NPM Accept", value: 0, tone: "accept", icon: <BadgeCheckIcon /> },
  { label: "Concur / Non-Conduct", value: 2, tone: "concur", icon: <MinusCircleIcon size={16} /> },
  {
    label: "Unsubstantiated / Reject",
    value: 1,
    tone: "reject",
    icon: <CloseIcon size={16} />,
    confirm: "This denies and closes the State UFR.",
  },
];

/** book_risk option values. */
const RISK: Record<number, { label: string; kind: StatusKind }> = {
  0: { label: "High", kind: "danger" },
  1: { label: "Medium", kind: "warning" },
  2: { label: "Low", kind: "neutral" },
};

type SortField = "priority" | "state" | "dropDeadDate";
type SortDirection = "asc" | "desc";

/** One row of the grid = one State UFR under this OPR UFR. */
interface UfrRow {
  id: string;
  name: string;
  priority: number | null;
  stateName: string | null;
  /** From the Prioritization. */
  fundCenter: string | null;
  fundingMode: string | null;
  /** Formatted for display; `dropDeadSort` is the raw ISO value. */
  dropDeadDate: string | null;
  dropDeadSort: string | null;
  /** Waiting for the NPM State Recommendation, so the NPM buttons apply. */
  awaitingNpm: boolean;
  /** From the Prioritization; null when the UFR has none. */
  requested: number | null;
  validated: number | null;
  funded: number | null;
  unfunded: number;
  risk: number | null;
  riskStatement: string;
  outcomeLabel: string | null;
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
    minWidth: "1360px",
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
    backgroundColor: tokens.colorNeutralBackground1,
    ":hover": { backgroundColor: CB.rowHover },
  },
  rowSelected: {
    backgroundColor: `${CB.rowSelected} !important`,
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
  // Wide enough for the two chips side by side; longer names wrap them.
  stateCol: { minWidth: "300px", whiteSpace: "normal" },
  // Exactly the NoteCell box, so it does not push Outcome under the pinned actions.
  noteCol: { width: "120px", minWidth: "120px", whiteSpace: "normal" },
  // Fits "Awaiting Decision" on one line; longer outcomes wrap inside the pill.
  outcomeCol: {
    width: "140px",
    minWidth: "140px",
    whiteSpace: "normal",
    "& > span": {
      height: "auto",
      minHeight: "24px",
      paddingTop: "4px",
      paddingBottom: "4px",
      lineHeight: "14px",
      whiteSpace: "normal",
    },
  },
  unfunded: { color: tokens.colorPaletteRedForeground1 },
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
  concurTone: {
    color: ORANGE,
    ":hover": { color: ORANGE },
    ":hover:active": { color: ORANGE },
  },
  // Pinned right, so the buttons stay in view when the table scrolls sideways.
  // Cells take the row's background to cover what scrolls under them.
  actionsCol: { width: "122px", minWidth: "122px", position: "sticky", right: 0 },
  actionsHead: { zIndex: 3 },
  actionsCell: { zIndex: 1, backgroundColor: "inherit" },
  rowActions: {
    display: "flex",
    justifyContent: "flex-end",
    columnGap: "8px",
    // BadgeCheckIcon is 12px by default; row icons are 16px (§5).
    "& .fui-Button__icon svg": { width: "16px", height: "16px" },
  },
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

/** book_outcome label → status-label variant, by meaning (§8). */
function outcomeKind(label: string): StatusKind {
  const t = label.toLowerCase();
  if (t.includes("denied") || t.includes("non-conduct")) return "danger";
  if (t.includes("approved")) return "success";
  if (t.includes("awaiting")) return "warning";
  if (t.includes("resource")) return "info";
  return "neutral";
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
  select: string
): Promise<ComponentFramework.WebApi.Entity[]> {
  const pages = await Promise.all(
    chunk(ids, QUERY_CHUNK).map((part) =>
      webAPI.retrieveMultipleRecords(
        entity,
        `?$select=${select}&$filter=${part.map((id) => `${idColumn} eq ${id}`).join(" or ")}`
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
      "book_newrisk,book_newriskstatement,book_outcome,_book_state_value," +
      "statecode,book_stateprocess,book_npmstaterecommendation," +
      "_book_prioritization_value,_book_staterequirement_value"
  );
  const states = ufrs.filter((u) => u.book_ufrtype === UFR_TYPE_STATE);

  // FY27+ State UFRs anchor on book_prioritization, FY26 on book_staterequirement.
  const prioIdOf = (u: ComponentFramework.WebApi.Entity): string | null =>
    normalizeId(u._book_prioritization_value) ?? normalizeId(u._book_staterequirement_value);

  const prioIds = Array.from(
    new Set(states.map(prioIdOf).filter((id): id is string => id !== null))
  );
  const prios = await retrieveByIds(
    webAPI,
    PRIORITIZATION_ENTITY,
    "book_prioritizationid",
    prioIds,
    "book_newrequestedamount,book_validatedamount,book_newfundedamounttdp,book_fundingmode,_book_fundcenter_value"
  );
  const prioById = new Map(prios.map((p) => [normalizeId(p.book_prioritizationid), p]));

  return states.map((u) => {
    const prioritizationId = prioIdOf(u);
    const prio = prioritizationId ? prioById.get(prioritizationId) : undefined;
    return {
      id: normalizeId(u.book_unfundedrequestsid) ?? "",
      name: (u.book_name as string | null) ?? "(unnamed)",
      priority: toNumberOrNull(u.book_priority),
      stateName: (u[`_book_state_value${FV}`] as string | undefined) ?? null,
      fundCenter: (prio?.[`_book_fundcenter_value${FV}`] as string | undefined) ?? null,
      fundingMode: (prio?.[`book_fundingmode${FV}`] as string | undefined) ?? null,
      dropDeadSort: (u.book_dropdeaddate as string | null) ?? null,
      dropDeadDate: (u[`book_dropdeaddate${FV}`] as string | undefined) ?? null,
      awaitingNpm:
        u.statecode === 0 &&
        u.book_stateprocess === STATE_APPROVED &&
        toNumberOrNull(u.book_npmstaterecommendation) === null &&
        u.book_outcome !== OUTCOME_DENIED,
      requested: prio ? (toNumberOrNull(prio.book_newrequestedamount) ?? 0) : null,
      validated: prio ? (toNumberOrNull(prio.book_validatedamount) ?? 0) : null,
      funded: prio ? (toNumberOrNull(prio.book_newfundedamounttdp) ?? 0) : null,
      unfunded: toNumberOrNull(u.book_unfundedamount) ?? 0,
      risk: toNumberOrNull(u.book_newrisk),
      riskStatement: toPlainText(u.book_newriskstatement),
      outcomeLabel: (u[`book_outcome${FV}`] as string | undefined) ?? null,
    };
  });
}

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
  const bordered = borderedClass(btn);
  // Where NoteCell modals mount: inside the FluentProvider, so they inherit its theme.
  const [portalRoot, setPortalRoot] = React.useState<HTMLElement | null>(null);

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
  const [pending, setPending] = React.useState<{ decision: Decision; targets: UfrRow[] } | null>(null);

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
      unfunded = 0;
    for (const r of visible) {
      requested += r.requested ?? 0;
      validated += r.validated ?? 0;
      funded += r.funded ?? 0;
      unfunded += r.unfunded;
    }
    return { requested, validated, funded, unfunded };
  }, [visible]);

  // Only rows on screen count as selected, so an action never touches a hidden one.
  const selectedCount = visible.filter((r) => selected.has(r.id)).length;
  const allSelected = visible.length > 0 && selectedCount === visible.length;

  const anyAwaiting = visible.some((r) => r.awaitingNpm);
  const selectedAwaiting = visible.filter((r) => r.awaitingNpm && selected.has(r.id));
  const toneClass: Record<Tone, string> = {
    accept: styles.approveTone,
    concur: styles.concurTone,
    reject: btn.redTone,
  };

  const reload = (): void => {
    dataset.refresh();
    setReloadKey((k) => k + 1);
  };

  /** Saves one at a time: every State UFR rolls up to the same OPR UFR. */
  const save = async (decision: Decision, targets: UfrRow[]): Promise<void> => {
    setSaving(true);
    setActionError(null);
    const done: string[] = [];
    const failed: string[] = [];
    for (const row of targets) {
      try {
        await webAPI.updateRecord(UFR_ENTITY, row.id, { book_npmstaterecommendation: decision.value });
        done.push(row.id);
      } catch (e) {
        // The plugin's message (role, order) comes through as e.message.
        const message = (e as { message?: string })?.message ?? "Update failed.";
        failed.push(`${row.stateName ?? row.name}: ${message}`);
      }
    }
    toggle(done, false);
    setActionError(failed.length > 0 ? failed.join(" ") : null);
    setPending(null);
    setSaving(false);
    reload();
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
  const dash = <span className={styles.muted}>—</span>;

  return (
    // minWidth: 0 lets the provider shrink inside the form's flexbox, so the
    // table scrolls inside scrollContainer.
    <FluentProvider
      theme={checkbookTheme}
      style={{ minWidth: 0, width: "100%", maxWidth: "100%" }}
    >
      <PortalRootContext.Provider value={portalRoot}>
        <div className={styles.root}>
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
                  key={d.value}
                  appearance="subtle"
                  className={mergeClasses(
                    d.tone === "reject" ? btn.destructive : btn.action,
                    bordered,
                    d.tone !== "reject" && toneClass[d.tone]
                  )}
                  icon={d.icon}
                  disabled={!isNpm || saving || selectedAwaiting.length === 0}
                  onClick={() => setPending({ decision: d, targets: selectedAwaiting })}
                >
                  {d.label}
                </Button>
              ))}
          </div>

          {actionError && (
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
                        checked={allSelected ? true : selectedCount > 0 ? "mixed" : false}
                        onChange={(_e, data) =>
                          toggle(
                            visible.map((r) => r.id),
                            data.checked === true
                          )
                        }
                        aria-label="Select all visible rows"
                      />
                    </th>
                    {sortableHeader("Priority", "priority", <PriorityIcon />)}
                    {sortableHeader("State Name", "state")}
                    {sortableHeader("Drop Dead Date", "dropDeadDate")}
                    <th className={mergeClasses(styles.th, styles.num)}>Requested Amount</th>
                    <th className={mergeClasses(styles.th, styles.num)}>Validated</th>
                    <th className={mergeClasses(styles.th, styles.num)}>Funded</th>
                    <th className={mergeClasses(styles.th, styles.num)}>Unfunded</th>
                    <th className={styles.th}>Risk</th>
                    <th className={styles.th}>Risk Statement</th>
                    <th className={mergeClasses(styles.th, styles.outcomeCol)}>Outcome</th>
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
                    const isSelected = selected.has(row.id);
                    const chips: ChipData[] = [];
                    if (row.fundCenter)
                      chips.push({ type: "fundCenter", label: "Fund Center", value: row.fundCenter });
                    if (row.fundingMode)
                      chips.push({ type: "fundingMode", label: "Mode", value: row.fundingMode });
                    return (
                      <tr
                        key={row.id}
                        className={mergeClasses(styles.row, isSelected && styles.rowSelected)}
                      >
                        <td className={mergeClasses(styles.td, styles.selectCol)}>
                          <Checkbox
                            className={choice.checkboxBare}
                            indicator={{ className: choice.checkboxBox }}
                            checked={isSelected}
                            onChange={(_e, data) => toggle([row.id], data.checked === true)}
                            aria-label={`Select ${label}`}
                          />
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
                          <ChipList chips={chips} />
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
                            row.unfunded > 0 ? styles.unfunded : styles.muted
                          )}
                        >
                          {formatCurrency(row.unfunded)}
                        </td>
                        <td className={styles.td}>
                          {risk ? <StatusLabel kind={risk.kind}>{risk.label}</StatusLabel> : dash}
                        </td>
                        <td className={mergeClasses(styles.td, styles.noteCol)}>
                          <NoteCell
                            title={`Risk Statement for ${label}`}
                            editable={false}
                            value={row.riskStatement}
                          />
                        </td>
                        <td className={mergeClasses(styles.td, styles.outcomeCol)}>
                          {row.outcomeLabel ? (
                            <StatusLabel kind={outcomeKind(row.outcomeLabel)}>
                              {row.outcomeLabel}
                            </StatusLabel>
                          ) : (
                            dash
                          )}
                        </td>
                        <td className={mergeClasses(styles.td, styles.actionsCol, styles.actionsCell)}>
                          {row.awaitingNpm && (
                            <div className={styles.rowActions}>
                              {DECISIONS.map((d) => (
                                <Tooltip key={d.value} content={d.label} relationship="description">
                                  <Button
                                    appearance="subtle"
                                    className={mergeClasses(btn.icon, toneClass[d.tone], bordered)}
                                    icon={d.icon}
                                    aria-label={`${d.label}: ${label}`}
                                    disabled={!isNpm || saving}
                                    onClick={() => {
                                      if (d.confirm) setPending({ decision: d, targets: [row] });
                                      else void save(d, [row]);
                                    }}
                                  />
                                </Tooltip>
                              ))}
                            </div>
                          )}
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
                        totals.unfunded > 0 ? styles.unfunded : styles.muted
                      )}
                    >
                      {formatCurrency(totals.unfunded)}
                    </td>
                    <td />
                    <td />
                    <td />
                    <td className={styles.actionsCol} />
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
            <DialogSurface>
              <DialogBody>
                <DialogTitle>{pending?.decision.label}</DialogTitle>
                <DialogContent>
                  {pending &&
                    (pending.targets.length === 1
                      ? `${pending.targets[0].stateName ?? pending.targets[0].name}. `
                      : `${pending.targets.length} State UFRs. `)}
                  {pending?.decision.value === 1 && "This denies and closes them."}
                </DialogContent>
                <DialogActions>
                  <Button appearance="subtle" disabled={saving} onClick={() => setPending(null)}>
                    Cancel
                  </Button>
                  <Button
                    appearance="primary"
                    disabled={saving}
                    onClick={() => pending && void save(pending.decision, pending.targets)}
                  >
                    Confirm
                  </Button>
                </DialogActions>
              </DialogBody>
            </DialogSurface>
          </Dialog>

          <div ref={setPortalRoot} />
        </div>
      </PortalRootContext.Provider>
    </FluentProvider>
  );
};
