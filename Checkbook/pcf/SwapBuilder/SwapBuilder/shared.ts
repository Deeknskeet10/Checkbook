import { makeStyles, shorthands, tokens } from "@fluentui/react-components";
import { CB, buttonSize } from "./designSystem";

export type WebApi = ComponentFramework.WebApi;
type Entity = ComponentFramework.WebApi.Entity;

// ---- entities / fields ----------------------------------------------------
export const SWAP = "book_stateswap";
export const SWAP_ITEM = "book_swapitem";
export const DETAIL_REDUCTION = "book_swapdetailreduction";
export const DETAIL_INCREASE = "book_swapdetailincrease";
export const PRIORITIZATION = "book_prioritization";
export const PRIO_FUNDING = "book_prioritizationfunding";
export const ITEMIZED_DETAILS = "book_itemizeddetails";
export const STATE = "book_state";
export const FUND = "book_fund";

// Entity-SET (collection) names for @odata.bind paths — not uniformly logical + "s".
export const SET = {
  swap: "book_stateswaps",
  pf: "book_prioritizationfundings",
  detail: "book_itemizeddetailses",
};

export const FV = "@OData.Community.Display.V1.FormattedValue";

// Fired on window after the builder saves, so the State Swap approval bar (a separate
// control on the same form) re-reads readiness without a refresh.
export const ITEMS_SAVED_EVENT = "book:swap-items-saved";

export const STATECODE_ACTIVE = 0;
export const FINAL_APPROVED = 4;
export const FUNDING_MODE_ITEMIZED = 1;
export const FIRST_PF_PART_FY = 2027;
export const EPS = 0.005;

export function num(v: unknown): number {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  if (typeof v === "string") {
    const n = parseFloat(v);
    return isFinite(n) ? n : 0;
  }
  return 0;
}
const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});
/** Read-only money text (Design Documentation §3 / §6.2): "$1,250.50". */
export function money(n: number): string {
  return USD.format(n);
}
/** Case-insensitive "contains" match used to filter combobox options as the user types. */
export function matches(name: string, typed: string | null | undefined): boolean {
  const q = (typed ?? "").trim().toLowerCase();
  return q === "" || name.toLowerCase().includes(q);
}
export function cleanId(v: unknown): string {
  return typeof v === "string" ? v.replace(/[{}]/g, "").toLowerCase() : "";
}
export function errorText(e: unknown, fallback: string): string {
  return (e as { message?: string })?.message ?? fallback;
}
const fv = (e: Record<string, unknown> | null | undefined, attr: string): string =>
  ((e?.[`_${attr}_value${FV}`] as string) ?? "").trim();

export interface StateRef {
  id: string;
  name: string;
  /** book_state.book_abbreviation (e.g. "MD"); shown on a collapsed admin panel. */
  abbr?: string;
}

// ---- parts (book_swapitem) --------------------------------------------------
/**
 * One active swap item: a part, moving money PF → PF. The sender sends one package per line
 * (all parts sharing a debit PF); the receiver may split it into several parts. Credit
 * fields are empty until the receiver picks where the part lands.
 */
export interface Part {
  id: string;
  amount: number;
  debitStateId: string;
  debitPfId: string;
  debitPrioId: string;
  debitPrioName: string;
  debitLine: string; // the debit PF's Requirement Funding (Fund/SAG)
  creditPfId: string;
  creditPrioId: string;
  creditPrioName: string;
  creditLine: string;
  fundId: string;
  pgId: string;
  fundName: string;
  pgName: string;
  sagName: string; // the debit line's LOA SAG ("" if the user can't read that line)
  /** LOA PG of the debit line, and LOA SAG / PG of the credit line ("" if unknown or unreadable).
   *  With sagName they decide whether the part crosses SAG (see crossSagPairs). */
  debitLoaPg: string;
  creditSagName: string;
  creditPgName: string;
}

export async function loadParts(webAPI: WebApi, swapId: string): Promise<Part[]> {
  const res = await webAPI.retrieveMultipleRecords(
    SWAP_ITEM,
    "?$select=book_newamount,_book_debitstate_value,_book_debitprioritizationfunding_value," +
      "_book_creditprioritizationfunding_value,_book_debitprioritization_value,_book_creditprioritization_value," +
      "_book_fund_value,_book_pg_value" +
      `&$filter=_book_stateswap_value eq ${swapId} and statecode eq ${STATECODE_ACTIVE}` +
      "&$expand=book_DebitPrioritizationFunding($select=_book_requirementfunding_value)," +
      "book_CreditPrioritizationFunding($select=_book_requirementfunding_value)" +
      "&$orderby=createdon asc"
  );
  const parts: Part[] = res.entities.map((e) => ({
    id: cleanId(e.book_swapitemid),
    amount: num(e.book_newamount),
    debitStateId: cleanId(e._book_debitstate_value),
    debitPfId: cleanId(e._book_debitprioritizationfunding_value),
    debitPrioId: cleanId(e._book_debitprioritization_value),
    debitPrioName: fv(e, "book_debitprioritization") || "(Prioritization)",
    debitLine: fv(e.book_DebitPrioritizationFunding as Entity, "book_requirementfunding"),
    creditPfId: cleanId(e._book_creditprioritizationfunding_value),
    creditPrioId: cleanId(e._book_creditprioritization_value),
    creditPrioName: fv(e, "book_creditprioritization"),
    creditLine: fv(e.book_CreditPrioritizationFunding as Entity, "book_requirementfunding"),
    fundId: cleanId(e._book_fund_value),
    pgId: cleanId(e._book_pg_value),
    fundName: fv(e, "book_fund"),
    pgName: fv(e, "book_pg"),
    sagName: "",
    debitLoaPg: "",
    creditSagName: "",
    creditPgName: "",
  }));
  // SAG / PG live on each line's LOA. A separate read (not a deeper $expand) so a line this
  // user can't read (the other state's) just drops its SAG instead of failing the whole load.
  const pfIds = [...new Set(parts.flatMap((l) => [l.debitPfId, l.creditPfId]).filter((x) => x !== ""))];
  if (pfIds.length > 0) {
    try {
      const pfs = await webAPI.retrieveMultipleRecords(
        PRIO_FUNDING,
        PF_SELECT + "&$filter=" + pfIds.map((x) => `book_prioritizationfundingid eq ${x}`).join(" or ")
      );
      const lines = new Map(pfs.entities.map(readPfLine).map((l) => [l.id, l]));
      for (const l of parts) {
        const debit = lines.get(l.debitPfId);
        const credit = lines.get(l.creditPfId);
        l.sagName = debit?.sag ?? "";
        l.debitLoaPg = debit?.pg ?? "";
        l.creditSagName = credit?.sag ?? "";
        l.creditPgName = credit?.pg ?? "";
      }
    } catch {
      /* chips and the cross-SAG banner are context only — keep the parts without SAG */
    }
  }
  return parts;
}

/** One distinct cross-SAG move: from the sending state's SAG (or PG) to the receiving state's. */
export interface CrossSagPair {
  fromState: string;
  toState: string;
  /** "SAG", or "PG" when either line has no SAG (provisional server fallback). */
  kind: "SAG" | "PG";
  from: string;
  to: string;
}

/**
 * The placed parts that move money to a different SAG, one entry per distinct pair, in part
 * order. Mirrors SwapRules.CrossesSagLine on the server: both lines with a SAG → compare SAGs;
 * otherwise compare PGs (provisional fallback); neither comparable → crossing.
 * The server's book_crosssag stays the authority; this only names the SAGs involved.
 */
export function crossSagPairs(
  parts: Part[],
  stateName: (stateId: string) => string,
  otherName: (stateId: string) => string
): CrossSagPair[] {
  const pairs = new Map<string, CrossSagPair>();
  const add = (p: Part, kind: "SAG" | "PG", from: string, to: string): void => {
    const pair = { fromState: stateName(p.debitStateId), toState: otherName(p.debitStateId), kind, from, to };
    pairs.set(`${pair.fromState}|${kind}|${from}|${to}`, pair);
  };
  for (const p of parts) {
    if (!p.debitPfId || !p.creditPfId) continue;
    if (p.sagName && p.creditSagName) {
      if (p.sagName !== p.creditSagName) add(p, "SAG", p.sagName, p.creditSagName);
    } else if (p.debitLoaPg && p.creditPgName) {
      if (p.debitLoaPg !== p.creditPgName) add(p, "PG", p.debitLoaPg, p.creditPgName);
    } else {
      add(p, "SAG", p.sagName || "unknown", p.creditSagName || "unknown");
    }
  }
  return [...pairs.values()];
}

/** Parts grouped into the packages the sender sent: one per debit PF, oldest part first. */
export function packagesOf(parts: Part[]): Map<string, Part[]> {
  const m = new Map<string, Part[]>();
  for (const p of parts) m.set(p.debitPfId, [...(m.get(p.debitPfId) ?? []), p]);
  return m;
}

/** Sum of amounts, rounded to cents so it can go straight back into a money box. */
export function sumAmounts(parts: { amount: number }[]): number {
  return Math.round(parts.reduce((s, p) => s + p.amount, 0) * 100) / 100;
}

/**
 * Removes a part. Either state may have to remove a part the other one created, and state
 * roles can only Delete their own records, so fall back to deactivating it (every read and
 * server rule counts active parts only).
 */
export async function removePart(webAPI: WebApi, id: string): Promise<void> {
  try {
    await webAPI.deleteRecord(SWAP_ITEM, id);
  } catch {
    await webAPI.updateRecord(SWAP_ITEM, id, { statecode: 1 });
  }
}

/**
 * Where one direction of the swap (sender → receiver) stands, from SAVED data:
 * - null: nothing sent.
 * - "accepted": the receiver has saved its allocation — every part has a landing line, and
 *   each of its Prioritizations with detail increases saved has them total what lands there.
 * - "pending": money is sent but not fully allocated yet (a part has no line, or the saved
 *   increases no longer match the parts, e.g. after the sender changed an amount).
 * Itemized landing Prioritizations always save their increases with the picks (the receive
 * side can't save unbalanced), so checking the Prioritizations that have increases is enough.
 */
export type FlowStatus = "pending" | "accepted" | null;
export function flowStatus(parts: Part[], receiverIncreases: Adjustment[]): FlowStatus {
  const sent = parts.filter((l) => l.amount > EPS);
  if (sent.length === 0) return null;
  if (sent.some((l) => !l.creditPfId)) return "pending";
  const landed = new Map<string, number>();
  for (const l of sent) landed.set(l.creditPrioId, (landed.get(l.creditPrioId) ?? 0) + l.amount);
  const raised = new Map<string, number>();
  for (const a of receiverIncreases) raised.set(a.prioId, (raised.get(a.prioId) ?? 0) + a.amount);
  for (const [prioId, total] of raised) if (Math.abs((landed.get(prioId) ?? 0) - total) >= EPS) return "pending";
  return "accepted";
}

// ---- Itemized Detail adjustments (reductions / increases) -------------------
export interface Adjustment {
  id: string;
  detailId: string;
  item: string;
  tdc: string;
  mdep: string;
  amount: number;
  prioId: string;
  stateId: string;
}

export const ADJUSTMENT_TABLES = {
  reduction: { table: DETAIL_REDUCTION, idAttr: "book_swapdetailreductionid" },
  increase: { table: DETAIL_INCREASE, idAttr: "book_swapdetailincreaseid" },
};
export type AdjustmentKind = keyof typeof ADJUSTMENT_TABLES;

export async function loadAdjustments(webAPI: WebApi, swapId: string, kind: AdjustmentKind): Promise<Adjustment[]> {
  const { table, idAttr } = ADJUSTMENT_TABLES[kind];
  const res = await webAPI.retrieveMultipleRecords(
    table,
    `?$select=${idAttr},book_newamount,_book_itemizeddetail_value` +
      `&$filter=_book_stateswap_value eq ${swapId} and statecode eq ${STATECODE_ACTIVE}` +
      "&$expand=book_ItemizedDetail($select=_book_prioritization_value;$expand=book_Prioritization($select=_book_state_value)," +
      "book_RequirementItem($select=_book_item_value,_book_tdc_value,_book_mdep_value))"
  );
  return res.entities.map((e) => {
    const d = e.book_ItemizedDetail as Entity | undefined;
    const p = d?.book_Prioritization as Entity | undefined;
    const ri = d?.book_RequirementItem as Entity | undefined;
    return {
      id: cleanId(e[idAttr]),
      detailId: cleanId(e._book_itemizeddetail_value),
      item: fv(ri, "book_item") || fv(e, "book_itemizeddetail") || "(no item)",
      tdc: fv(ri, "book_tdc"),
      mdep: fv(ri, "book_mdep"),
      amount: num(e.book_newamount),
      prioId: cleanId(d?._book_prioritization_value),
      stateId: cleanId(p?._book_state_value),
    };
  });
}

/**
 * Saves one side's detail adjustments in place: rows for a detail already saved are
 * UPDATED, new ones created, and only rows the user removed are deleted (last, since
 * only that needs the Delete privilege). `existing` must be this side's rows only —
 * the other state's reductions / increases live in the same tables.
 */
export async function saveAdjustments(
  webAPI: WebApi,
  swapId: string,
  kind: AdjustmentKind,
  existing: Adjustment[],
  desired: { detailId: string; amount: number }[]
): Promise<void> {
  const { table } = ADJUSTMENT_TABLES[kind];
  const byDetail = new Map(existing.map((a) => [a.detailId, a]));
  for (const d of desired) {
    const saved = byDetail.get(d.detailId);
    if (saved) {
      byDetail.delete(d.detailId);
      if (Math.abs(saved.amount - d.amount) >= EPS) await webAPI.updateRecord(table, saved.id, { book_newamount: d.amount });
    } else {
      await webAPI.createRecord(table, {
        book_newamount: d.amount,
        "book_StateSwap@odata.bind": `/${SET.swap}(${swapId})`,
        "book_ItemizedDetail@odata.bind": `/${SET.detail}(${d.detailId})`,
      });
    }
  }
  for (const a of byDetail.values()) await webAPI.deleteRecord(table, a.id);
}

// ---- Prioritization Funding lines ------------------------------------------
/** A PF junction with what the grids need: its RF (Fund/SAG) name and the LOA's Fund/PG. */
export interface PfLine {
  id: string;
  prioId: string;
  prioName: string;
  itemized: boolean;
  rfName: string;
  fundId: string;
  pgId: string;
  fund: string;
  sag: string;
  pg: string;
  funded: number;
}

export const PF_SELECT =
  "?$select=book_fundedamount,_book_prioritization_value,_book_requirementfunding_value" +
  "&$expand=book_RequirementFunding($select=book_name;$expand=book_LineofAccounting($select=_book_fund_value,_book_pg_value,_book_sag_value))," +
  "book_Prioritization($select=book_name,book_fundingmode)";

export function readPfLine(e: Entity): PfLine {
  const rf = e.book_RequirementFunding as Entity | undefined;
  const loa = rf?.book_LineofAccounting as Entity | undefined;
  const prio = e.book_Prioritization as Entity | undefined;
  return {
    id: cleanId(e.book_prioritizationfundingid),
    prioId: cleanId(e._book_prioritization_value),
    prioName: (prio?.book_name as string) ?? fv(e, "book_prioritization"),
    itemized: num(prio?.book_fundingmode) === FUNDING_MODE_ITEMIZED,
    rfName: (rf?.book_name as string) ?? (fv(e, "book_requirementfunding") || "(RF)"),
    fundId: cleanId(loa?._book_fund_value),
    pgId: cleanId(loa?._book_pg_value),
    fund: fv(loa, "book_fund"),
    sag: fv(loa, "book_sag"),
    pg: fv(loa, "book_pg"),
    funded: num(e.book_fundedamount),
  };
}

/** Filter for funded PFs on active NPM Review Prioritizations of one state and FY. */
export function eligiblePfFilter(stateId: string, fiscalYear: number): string {
  return (
    `statecode eq ${STATECODE_ACTIVE} and book_fundedamount gt 0` +
    ` and book_Prioritization/_book_state_value eq ${stateId}` +
    ` and book_Prioritization/book_newfiscalyear eq ${fiscalYear}` +
    ` and book_Prioritization/book_approvalstatus eq ${FINAL_APPROVED}` +
    ` and book_Prioritization/statecode eq ${STATECODE_ACTIVE}`
  );
}

// ---- Funds -------------------------------------------------------------------
/** What decides whether money can move between two Funds. */
export interface FundInfo {
  /** The first 4 characters of the Fund name (2060D2700 → 2060). */
  appropriation: string;
  fiscalYear: number | null;
}

export async function loadFunds(webAPI: WebApi, fundIds: string[]): Promise<Map<string, FundInfo>> {
  const ids = [...new Set(fundIds.filter((x) => x !== ""))];
  if (ids.length === 0) return new Map();
  const res = await webAPI.retrieveMultipleRecords(
    FUND,
    "?$select=book_name,book_fiscalyear&$filter=" + ids.map((x) => `book_fundid eq ${x}`).join(" or ")
  );
  return new Map(
    res.entities.map((e) => [
      cleanId(e.book_fundid),
      {
        appropriation: ((e.book_name as string | null) ?? "").trim().slice(0, 4).toUpperCase(),
        fiscalYear: e.book_fiscalyear == null ? null : num(e.book_fiscalyear),
      },
    ])
  );
}

/**
 * Money can move between two Funds only within one appropriation and Fiscal Year; Fund,
 * PG and SAG may otherwise differ. Mirrors SwapPfContext.FundMismatchReason on the server.
 */
export function compatibleFunds(a: FundInfo | undefined, b: FundInfo | undefined): boolean {
  if (!a || !b || a.appropriation.length < 4 || a.fiscalYear === null) return false;
  return a.appropriation === b.appropriation && a.fiscalYear === b.fiscalYear;
}

// ---- Itemized Details --------------------------------------------------------
export interface DetailRow {
  id: string;
  name: string; // autonumber — an identifier, not a description
  item: string;
  tdc: string;
  mdep: string;
  funded: number;
  requested: number;
  value: string; // the reduction / increase being entered
}

export async function loadDetails(webAPI: WebApi, prioId: string, prefill: Map<string, number>): Promise<DetailRow[]> {
  const res = await webAPI.retrieveMultipleRecords(
    ITEMIZED_DETAILS,
    "?$select=book_name,book_fundedamount,book_requestedamount" +
      "&$expand=book_RequirementItem($select=_book_item_value,_book_tdc_value,_book_mdep_value)" +
      `&$filter=_book_prioritization_value eq ${prioId} and statecode eq ${STATECODE_ACTIVE}&$orderby=book_name asc`
  );
  return res.entities.map((e) => {
    const ri = e.book_RequirementItem as Entity | undefined;
    const id = cleanId(e.book_itemizeddetailsid);
    return {
      id,
      name: (e.book_name as string) ?? "(detail)",
      item: fv(ri, "book_item") || "(no item)",
      tdc: fv(ri, "book_tdc"),
      mdep: fv(ri, "book_mdep"),
      funded: num(e.book_fundedamount),
      requested: num(e.book_requestedamount),
      value: prefill.has(id) ? String(prefill.get(id)) : "",
    };
  });
}

// ---- styles: Checkbook design (Design Documentation.md §4–§8) ------------------
const disabled = { opacity: 0.7, filter: "saturate(0)", cursor: "not-allowed" } as const;

export const useStyles = makeStyles({
  root: {
    ...shorthands.padding("8px"),
    display: "flex",
    flexDirection: "column",
    rowGap: "16px",
    // Fill the form cell: the host sizes a virtual control to its content otherwise.
    width: "100%",
    boxSizing: "border-box",
    fontFamily: tokens.fontFamilyBase,
    fontSize: "14px",
    color: tokens.colorNeutralForeground1,
  },

  // ---- State panels: one per state the user can see; two share the width 50 / 50.
  panels: { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", columnGap: "24px", rowGap: "24px" },
  panelsTwo: { gridTemplateColumns: "repeat(2, minmax(0, 1fr))" },
  /** Admin view with one state folded to a 60px rail (abbreviation only); the other fills. */
  panelsCollapsedA: { gridTemplateColumns: "60px minmax(0, 1fr)" },
  panelsCollapsedB: { gridTemplateColumns: "minmax(0, 1fr) 60px" },
  /** Head + editors of a panel; hidden (not unmounted) while collapsed so unsaved edits survive. */
  panelBody: { display: "flex", flexDirection: "column", rowGap: "16px", minWidth: 0 },
  panelBodyHidden: { display: "none" },
  panelCollapsed: { ...shorthands.padding("0") },
  /** Collapse chevron in the panel head — same look as CollapsiblePanel's toggle. */
  panelToggle: {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
    width: "32px",
    height: "32px",
    ...shorthands.padding("0"),
    ...shorthands.border("0", "none"),
    ...shorthands.borderRadius("6px"),
    backgroundColor: "transparent",
    color: CB.iconNeutral,
    cursor: "pointer",
    ":hover": { backgroundColor: "color-mix(in srgb, currentColor 10%, transparent)" },
    ":active": { backgroundColor: "color-mix(in srgb, currentColor 18%, transparent)" },
  },
  /** The whole collapsed panel is one button that expands it again. */
  rail: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    rowGap: "8px",
    flexGrow: 1,
    width: "100%",
    ...shorthands.padding("16px", "8px"),
    ...shorthands.border("0", "none"),
    ...shorthands.borderRadius("8px"),
    backgroundColor: "transparent",
    color: tokens.colorNeutralForeground1,
    cursor: "pointer",
    ":hover": { backgroundColor: tokens.colorNeutralBackground1Hover },
    ":active": { backgroundColor: tokens.colorNeutralBackground1Pressed },
  },
  railAbbr: { fontSize: "20px", fontWeight: tokens.fontWeightSemibold, lineHeight: "26px", letterSpacing: "0.05em" },
  /** ChevronIcon points right; flip it to point left. */
  flip: { display: "inline-flex", transform: "rotate(180deg)" },
  panel: {
    display: "flex",
    flexDirection: "column",
    rowGap: "16px",
    minWidth: 0,
    ...shorthands.padding("16px"),
    ...shorthands.border("1px", "solid", tokens.colorNeutralStroke2),
    ...shorthands.borderRadius("8px"),
  },
  panelHead: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "10px",
    rowGap: "6px",
    ...shorthands.padding("0", "0", "12px", "0"),
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke2),
  },
  panelTitle: { display: "flex", flexDirection: "column", rowGap: "2px", minWidth: 0 },
  /** "STATE A" eyebrow over the state name. */
  eyebrow: {
    fontSize: "11px",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    color: tokens.colorNeutralForeground3,
  },
  stateName: { fontSize: "20px", fontWeight: tokens.fontWeightSemibold, lineHeight: "26px", wordBreak: "break-word" },

  section: { display: "flex", flexDirection: "column", rowGap: "8px", minWidth: 0 },
  heading: { fontWeight: tokens.fontWeightSemibold },
  /** Section title (Sends / Receives). */
  title: { fontWeight: tokens.fontWeightSemibold, fontSize: "16px" },
  /** Prioritization block title. */
  blockTitle: { fontWeight: tokens.fontWeightSemibold, fontSize: "14px", wordBreak: "break-word" },
  /** Prioritization / package title on the editable sides: 16px, brand blue (Sending) or
   *  brand alternative aquamarine (Receiving). */
  prioTitleSend: { fontWeight: tokens.fontWeightSemibold, fontSize: "16px", wordBreak: "break-word", color: CB.brand },
  prioTitleReceive: { fontWeight: tokens.fontWeightSemibold, fontSize: "16px", wordBreak: "break-word", color: CB.brandAlt },
  /** Sending Prioritization header: title with its Itemized tag underneath. */
  prioTitleStack: { display: "flex", flexDirection: "column", alignItems: "flex-start", rowGap: "6px", minWidth: 0, flexShrink: 1 },
  /** Small field label above an input. */
  fieldLabel: { fontWeight: tokens.fontWeightSemibold, fontSize: "12px", color: tokens.colorNeutralForeground2 },
  pickerField: { display: "flex", flexDirection: "column", rowGap: "4px", width: "100%", minWidth: 0 },

  // §6 editable input / combobox: grey fill, 2px blue-grey border on hover.
  editable: {
    width: "100%",
    minWidth: 0,
    maxWidth: "none",
    backgroundColor: CB.inputFill,
    ...shorthands.border("2px", "solid", "transparent"),
    ":hover": { backgroundColor: "#fff", ...shorthands.borderColor(`${CB.inputHover} !important`) },
    "::after": { display: "none" },
    "& input": { backgroundColor: "transparent", minWidth: 0 },
  },
  listbox: { maxHeight: "200px", overflowY: "auto", "& .fui-Option": { whiteSpace: "normal" } },

  // §7 table: soft header band, hairline dividers. Itemized Details Grid density (8px cells)
  // so three or four columns fit a half-width panel.
  tableWrap: { width: "100%", overflowX: "auto" },
  table: { width: "100%", borderCollapse: "separate", borderSpacing: 0 },
  th: {
    height: "40px",
    ...shorthands.padding("0", "12px"),
    verticalAlign: "middle",
    textAlign: "left",
    backgroundColor: CB.tableHead,
    color: tokens.colorNeutralForeground2,
    fontSize: "11px",
    fontWeight: 700,
    textTransform: "uppercase",
    letterSpacing: "0.05em",
    whiteSpace: "nowrap",
    ":first-child": { borderTopLeftRadius: "8px", borderBottomLeftRadius: "8px" },
    ":last-child": { borderTopRightRadius: "8px", borderBottomRightRadius: "8px" },
  },
  td: {
    boxSizing: "border-box",
    ...shorthands.padding("8px"),
    ...shorthands.borderBottom("1px", "solid", CB.rowLine),
    verticalAlign: "top",
  },
  row: { ":hover": { backgroundColor: CB.rowHover } },
  /** Numeric column: right-aligned body and header, tabular figures. */
  num: { textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" },
  /** Identity column: name, chips underneath; the only column that wraps. */
  identity: { whiteSpace: "normal", wordBreak: "break-word", minWidth: "180px" },
  /** Total row under a table. */
  totalRow: {
    "& td": {
      backgroundColor: tokens.colorNeutralBackground2,
      fontWeight: tokens.fontWeightSemibold,
      verticalAlign: "middle",
      ...shorthands.borderBottom("none"),
    },
    "& td:first-child": { borderTopLeftRadius: "8px", borderBottomLeftRadius: "8px" },
    "& td:last-child": { borderTopRightRadius: "8px", borderBottomRightRadius: "8px" },
  },
  /** Stacked figures in a right-aligned cell. */
  stack: { display: "flex", flexDirection: "column", alignItems: "flex-end", rowGap: "2px" },

  amtInput: { width: "140px" },
  landsOn: { maxWidth: "220px", whiteSpace: "normal", textAlign: "right" },
  lineSelect: { width: "100%", minWidth: "200px" },
  /** Receiving "Allocate to" box with its clear (X) button on the right. */
  pickerRow: { display: "flex", alignItems: "center", columnGap: "4px", minWidth: 0, "& > .fui-Combobox": { flexGrow: 1 } },

  // ---- Line / package sections (no table header): name + chips left, money card right.
  lineHead: { display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: "12px", rowGap: "8px", width: "100%" },
  lineName: { flexGrow: 1, flexBasis: "200px", minWidth: 0, wordBreak: "break-word" },
  /** Two money cards side by side in a line head (Receiving · Allocated). */
  cardPair: { display: "flex", alignItems: "flex-start", columnGap: "40px" },
  /** One incoming package; a strong Separator sits above each (rendered by ReceiveSide). */
  packageSection: {
    display: "flex",
    flexDirection: "column",
    rowGap: "12px",
    minWidth: 0,
    ...shorthands.padding("4px", "0", "12px"),
  },
  /** The sent amount of one line, the Allocated-to chips underneath. */
  sendList: { display: "flex", flexDirection: "column", alignItems: "flex-start", rowGap: "4px" },
  /** The parts of one package, spaced well apart so each reads as its own block. */
  /** Parts of a split package, a Separator after each (its 8px margins add to the gap). */
  partList: { display: "flex", flexDirection: "column", rowGap: "12px", minWidth: 0 },
  /** One part of a received package: "Part 1 … [Remove]", "Allocate: [amount]", the line picker underneath. */
  partEntry: { display: "flex", flexDirection: "column", alignItems: "stretch", rowGap: "8px", minWidth: 0 },
  partLine: { display: "flex", alignItems: "center", columnGap: "8px" },
  partTitle: { fontSize: "14px", fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground1 },
  partLabel: { minWidth: "48px", fontSize: "12px", fontWeight: tokens.fontWeightSemibold, color: tokens.colorNeutralForeground2 },
  /** A chip whose value is a long name: wraps instead of overflowing the panel. */
  wrapChip: {
    maxWidth: "100%",
    "& > span": { whiteSpace: "normal", height: "auto", minHeight: "24px", paddingTop: "4px", paddingBottom: "4px", lineHeight: 1.3 },
  },
  /** Picked line shown next to a collapsible "Allocate to" title. */
  pickedHint: { fontWeight: tokens.fontWeightRegular, color: tokens.colorNeutralForeground3, fontSize: "12px" },
  /** Receiving: the picked line under the "Allocate to" box — name, then SAG / PG / FUND chips. */
  pickedLine: { display: "flex", flexDirection: "column", rowGap: "4px", minWidth: 0, paddingTop: "4px" },
  pickedLineName: { fontSize: "16px", fontWeight: tokens.fontWeightRegular, color: CB.brand, wordBreak: "break-word" },

  balanceRow: { display: "flex", alignItems: "center", flexWrap: "wrap", columnGap: "10px", rowGap: "6px" },
  /** A lone action centred under a list (Receiving: Split). */
  centerRow: { display: "flex", justifyContent: "center" },
  spacer: { flexGrow: 1 },

  // §5 buttons: subtle, icon first. Color classes here; border and hover come from borderedClass().
  destructive: {
    fontWeight: tokens.fontWeightRegular,
    color: CB.danger,
    ...buttonSize,
    ":hover": { color: CB.danger },
    ":hover:active": { color: CB.danger },
    ":disabled": disabled,
    "&[aria-disabled='true']": disabled,
  },
  /** Icon-only: 30px square. */
  iconButton: {
    color: CB.iconNeutral,
    ":hover": { color: CB.iconNeutral },
    ":hover:active": { color: CB.iconNeutral },
    minWidth: "30px",
    width: "30px",
    height: "30px",
    ...shorthands.padding("0"),
    ":disabled": disabled,
    "&[aria-disabled='true']": disabled,
  },
  /** [save icon] Save: brand-blue label and icon. */
  saveButton: {
    fontWeight: tokens.fontWeightSemibold,
    color: CB.brand,
    ...buttonSize,
    ":hover": { color: CB.brandHover },
    ":hover:active": { color: CB.brandPressed },
    ":disabled": disabled,
    "&[aria-disabled='true']": disabled,
  },

  /** Section total band + Save. */
  totals: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    columnGap: "10px",
    rowGap: "6px",
    minHeight: "52px",
    ...shorthands.padding("0", "8px", "0", "16px"),
    backgroundColor: tokens.colorNeutralBackground2,
    ...shorthands.borderRadius("8px"),
    fontWeight: tokens.fontWeightSemibold,
    fontVariantNumeric: "tabular-nums",
  },
  muted: { color: tokens.colorNeutralForeground3, fontSize: tokens.fontSizeBase200 },

  /** Waiting for record data (Design Documentation §8 Feedback): one sentence on a grey panel. */
  awaiting: {
    width: "100%",
    boxSizing: "border-box",
    ...shorthands.padding("12px", "16px"),
    backgroundColor: tokens.colorNeutralBackground2,
    ...shorthands.borderRadius(tokens.borderRadiusMedium),
    fontFamily: tokens.fontFamilyBase,
  },
});
