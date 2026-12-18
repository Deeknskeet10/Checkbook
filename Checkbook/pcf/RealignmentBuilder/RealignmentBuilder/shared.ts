import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { CB, buttonSize } from "./designSystem";

export type WebApi = ComponentFramework.WebApi;

// ---- entities / fields ----------------------------------------------------
export const REALIGNMENT = "book_realignments";
export const REALIGNMENT_ITEM = "book_realignmentitem";
export const DETAIL_REDUCTION = "book_realignmentdetailreduction";
export const DETAIL_INCREASE = "book_realignmentdetailincrease";
export const RDF_REDUCTION = "book_realignmentrdfreduction";
export const RDF_INCREASE = "book_realignmentrdfincrease";
export const PRIORITIZATION = "book_prioritization";
export const PRIO_FUNDING = "book_prioritizationfunding";
export const REQ_FUNDING = "book_requirementfunding";
export const REQ_DETAILS = "book_requirementdetails";
export const RD_FUNDING = "book_requirementdetailfunding";
export const ITEMIZED_DETAILS = "book_itemizeddetails";

// Entity-SET (collection) names for @odata.bind paths. These are NOT uniformly
// logical-name + "s" (book_realignments -> book_realignmentses,
// book_itemizeddetails -> book_itemizeddetailses), so keep them explicit.
export const SET = {
  realignment: "book_realignmentses",
  prio: "book_prioritizations",
  pf: "book_prioritizationfundings",
  rf: "book_requirementfundings",
  detail: "book_itemizeddetailses",
  rd: "book_requirementdetailses",
  rdf: "book_requirementdetailfundings",
};

export const FV = "@OData.Community.Display.V1.FormattedValue";

// Fired on window after the builder saves, so the approval chevron (a separate
// control on the same form) re-reads the realignment shape without a refresh.
export const ITEMS_SAVED_EVENT = "book:realignment-items-saved";

// book_realignmententrymode choice values.
export const ENTRY_MODE_STATE = 0;
export const ENTRY_MODE_OPR = 1;
export type EntryMode = typeof ENTRY_MODE_STATE | typeof ENTRY_MODE_OPR;

export const STATECODE_ACTIVE = 0;
// Centrally Managed Requirements (book_national = Yes) cannot be realigned here: neither their
// Requirement Fundings nor their Prioritizations are offered. Works on any table with a
// book_Requirement lookup. "ne true" keeps Requirements where the flag was never set.
export const NOT_CENTRALLY_MANAGED = "book_Requirement/book_national ne true";
export const EPS = 0.005;

export function num(v: unknown): number {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return isFinite(n) ? n : 0;
  }
  return 0;
}
export function money(n: number): string {
  return n.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
/** Compact money for tight spaces: 2,493,731 -> "2.49M", 1,500 -> "1.50K", 0 -> "0.00". */
export function compactMoney(n: number): string {
  const abs = Math.abs(n);
  const sign = n < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(2)}K`;
  return `${sign}${abs.toFixed(2)}`;
}
/** Whole-dollar-and-cents currency: 1234.5 -> "$1,234.50" (negatives "-$1,234.50"). */
export function usd(n: number): string {
  return `${n < 0 ? "-" : ""}$${money(Math.abs(n))}`;
}
/** Compact currency for the figure cards: 1000 -> $1.00K, 1,200,000 -> $1.20M, 1,234,000,000 -> $1.23B. */
export function moneyShort(n: number): string {
  const suffixes = ["", "K", "M", "B"];
  let x = Math.abs(n);
  let i = 0;
  while (x >= 1000 && i < suffixes.length - 1) {
    x /= 1000;
    i++;
  }
  let r = Math.round(x * 100) / 100;
  if (r >= 1000 && i < suffixes.length - 1) {
    r /= 1000; // 999,999 rounds to 1000.00K -> show 1.00M
    i++;
  }
  return `${n < 0 ? "-" : ""}$${r.toFixed(2)}${suffixes[i]}`;
}
/** OData string literal for a user-typed search term (quotes doubled, URL-encoded). */
export function odataString(s: string): string {
  return `'${encodeURIComponent(s.replace(/'/g, "''"))}'`;
}
export function cleanId(v: unknown): string {
  return typeof v === "string" ? v.replace(/[{}]/g, "").toLowerCase() : "";
}

/**
 * Save rebuilds a realignment's child rows from the builder grids, in either entry
 * mode. Wipe every child table — not just the current mode's — so switching
 * State <-> OPR never leaves the other mode's rows behind for the processor.
 */
export async function wipeRealignmentChildren(webAPI: WebApi, recordId: string): Promise<void> {
  const tables: [string, string][] = [
    [REALIGNMENT_ITEM, "book_realignmentitemid"],
    [DETAIL_REDUCTION, "book_realignmentdetailreductionid"],
    [DETAIL_INCREASE, "book_realignmentdetailincreaseid"],
    [RDF_REDUCTION, "book_realignmentrdfreductionid"],
    [RDF_INCREASE, "book_realignmentrdfincreaseid"],
  ];
  const found = await Promise.all(
    tables.map(([table, idAttr]) =>
      webAPI.retrieveMultipleRecords(
        table,
        `?$select=${idAttr}&$filter=_book_realignment_value eq ${recordId} and statecode eq ${STATECODE_ACTIVE}`
      )
    )
  );
  for (let i = 0; i < tables.length; i++) {
    const [table, idAttr] = tables[i];
    for (const e of found[i].entities) await webAPI.deleteRecord(table, e[idAttr] as string);
  }
}

export const useStyles = makeStyles({
  root: {
    ...shorthands.padding("12px"),
    display: "flex",
    flexDirection: "column",
    rowGap: "14px",
    // Fill the form cell: the host sizes a virtual control to its content otherwise.
    width: "100%",
    boxSizing: "border-box",
  },
  // Design Documentation §8 "Waiting for data": one plain sentence on a soft grey panel.
  awaiting: {
    width: "100%",
    boxSizing: "border-box",
    ...shorthands.padding("12px", "16px"),
    backgroundColor: tokens.colorNeutralBackground2,
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
  },
  section: { display: "flex", flexDirection: "column", rowGap: "6px" },
  heading: { fontWeight: tokens.fontWeightSemibold },
  pickers: { display: "flex", flexWrap: "wrap", columnGap: "24px", rowGap: "10px" },
  pickerField: { display: "flex", flexDirection: "column", rowGap: "4px", minWidth: "260px" },
  // Debit | Credit two-column layout.
  sides: { display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: "0px" },
  side: { display: "flex", flexDirection: "column", rowGap: "10px", ...shorthands.padding("0px", "16px"), minWidth: 0 },
  sideCredit: { ...shorthands.borderLeft("1px", "solid", tokens.colorNeutralStroke2) },
  sideTitle: { fontWeight: tokens.fontWeightBold, letterSpacing: "0.06em" },
  field: { display: "flex", flexDirection: "column", rowGap: "4px" },
  // Distributing Official | Fund on one line, 50/50.
  filterRow: { display: "grid", gridTemplateColumns: "1fr 1fr", columnGap: "10px" },
  filterCell: { display: "flex", flexDirection: "column", rowGap: "4px", minWidth: 0 },
  table: { width: "100%", borderCollapse: "collapse" },
  th: {
    textAlign: "left",
    height: "34px",
    verticalAlign: "middle",
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke2),
    ...shorthands.padding("0", "12px"),
    fontWeight: tokens.fontWeightSemibold,
    fontSize: tokens.fontSizeBase200,
  },
  td: {
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke3),
    ...shorthands.padding("4px", "8px"),
    verticalAlign: "middle",
  },
  // Itemized Detail tables (State builder, §7): soft header band, sticky header, hairline rows,
  // capped at ~500px with a vertical scroll for Prioritizations with 50-60 details.
  tableScroll: {
    width: "100%",
    maxHeight: "500px",
    overflowY: "auto",
    overflowX: "auto",
    "& table": { width: "100%", borderCollapse: "collapse" },
    "& th": {
      position: "sticky",
      top: 0,
      zIndex: 2,
      height: "40px",
      ...shorthands.padding("0", "12px"),
      verticalAlign: "middle",
      backgroundColor: CB.tableHead,
      color: tokens.colorNeutralForeground2,
      fontSize: "11px",
      fontWeight: 700,
      textTransform: "uppercase",
      letterSpacing: "0.05em",
      textAlign: "left",
      whiteSpace: "nowrap",
      ...shorthands.borderBottom("0", "none"),
    },
    "& th:first-child": { borderRadius: "8px 0 0 8px" },
    "& th:last-child": { borderRadius: "0 8px 8px 0" },
    "& td": {
      height: "56px",
      ...shorthands.padding("8px", "12px"),
      verticalAlign: "middle",
      ...shorthands.borderBottom("1px", "solid", CB.rowLine),
    },
    "& tbody tr:hover": { backgroundColor: CB.rowHover },
  },
  numCell: { textAlign: "right", whiteSpace: "nowrap" },
  // Prioritization Funding full name under its dropdown.
  pfName: { fontWeight: tokens.fontWeightSemibold, wordBreak: "break-word" },
  // Selected Prioritization Funding name under its dropdown: 16px brand blue, padded 8px 4px.
  selectedName: {
    fontWeight: tokens.fontWeightSemibold,
    fontSize: "16px",
    color: CB.brand,
    wordBreak: "break-word",
    ...shorthands.padding("8px", "4px"),
  },
  // Save button (TurnInBuilder design): subtle, brand-blue label + icon. Add `larger-1` for +10%.
  saveButton: {
    fontWeight: tokens.fontWeightSemibold,
    color: CB.brand,
    ...buttonSize,
    ":hover": { color: CB.brandHover },
    ":hover:active": { color: CB.brandPressed },
    ":disabled": { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" },
    "&[aria-disabled='true']": { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" },
  },
  // §6.2 money box: same width as the grids' money column.
  amtInput: { width: "128px", minWidth: "112px" },
  // Sits on the grey Amount to move card, so it takes the "input on grey" exception
  // (Design Documentation §6): white fill + #ddd border at rest. Hover / focus come
  // from the numeric box and still win (they use !important on the border colour).
  amtInputLarge: {
    backgroundColor: "#fff",
    border: "1px solid #ddd",
    width: "200px",
    minHeight: "40px",
    fontSize: "18px",
    "& input": { fontSize: "18px" },
    "& span": { fontSize: "18px" },
  },
  // §6 editable field: grey fill at rest, white + blue border on hover.
  editable: {
    backgroundColor: CB.inputFill,
    ...shorthands.border("2px", "solid", "transparent"),
    ":hover": {
      backgroundColor: "#fff",
      ...shorthands.borderColor(`${CB.inputHover} !important`),
    },
  },
  // §6 long reference lists: capped, scrolling listbox with wrapping option text.
  listbox: {
    maxHeight: "200px",
    overflowY: "auto",
    "& .fui-Option": { whiteSpace: "normal" },
  },
  balanceRow: { display: "flex", alignItems: "center", columnGap: "10px" },
  footer: { display: "flex", alignItems: "center", columnGap: "12px" },
  footerCenter: { display: "flex", alignItems: "center", justifyContent: "center", columnGap: "12px", flexWrap: "wrap" },
  // Amount to move: a centred grey card (turns red via cardDanger when the amount is invalid).
  amountCenter: { display: "flex", justifyContent: "center" },
  amountCard: { alignItems: "center", rowGap: "8px", ...shorthands.padding("14px", "28px") },
  amountLabel: { fontSize: "15px", fontWeight: 700, opacity: 0.8 },
  // Yellow note (same as TurnInBuilder) and its red twin for errors.
  note: {
    ...shorthands.padding("8px", "12px"),
    ...shorthands.borderRadius("4px"),
    ...shorthands.borderLeft("3px", "solid", "#f2a900"),
    backgroundColor: "#fff8e1",
    fontSize: "13px",
    color: tokens.colorNeutralForeground2,
  },
  noteDanger: {
    ...shorthands.padding("8px", "12px"),
    ...shorthands.borderRadius("4px"),
    ...shorthands.borderLeft("3px", "solid", "#dc2626"),
    backgroundColor: "#fee2e2",
    fontSize: "13px",
    color: "#7f1d1d",
  },

  // ---- Figure cards (same design as TurnInBuilder) -------------------------------------
  /** 3 equal columns, so the Available card below lines up with them. */
  cards: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    columnGap: "12px",
    rowGap: "12px",
  },
  card: {
    display: "flex",
    flexDirection: "column",
    rowGap: "2px",
    minWidth: 0,
    ...shorthands.padding("12px", "16px"),
    ...shorthands.borderRadius("8px"),
    backgroundColor: "#f5f5f5",
  },
  cardTitle: { fontSize: "13px", fontWeight: 700, opacity: 0.8 },
  cardValue: {
    fontSize: "20px",
    fontWeight: 700,
    fontFamily: "Consolas, 'Courier New', monospace",
    fontVariantNumeric: "tabular-nums",
    lineHeight: "26px",
  },
  cardSub: { fontSize: "14px", fontVariantNumeric: "tabular-nums" },
  cardDelta: { fontSize: "14px", fontWeight: 700, fontVariantNumeric: "tabular-nums" },
  cardAvailable: { backgroundColor: "#dbe9ff", color: "#1b3a6b" },
  cardSuccess: { backgroundColor: "#e2fcdc", color: "#14532d" },
  cardWarning: { backgroundColor: "#fef3c7", color: "#78350f" },
  cardDanger: { backgroundColor: "#fee2e2", color: "#7f1d1d" },
  cardNote: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
  muted: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },
});
