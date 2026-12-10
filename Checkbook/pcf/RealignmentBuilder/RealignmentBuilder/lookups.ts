import * as React from "react";
import { WebApi, STATECODE_ACTIVE, cleanId, num, odataString } from "./shared";
import type { PickerOpt } from "./SearchPicker";

// Logical names used by the lookups below.
export const STATE = "book_state";
export const FUND_CENTER = "book_fundcenter";
export const FUND = "book_fund";
export const OPR = "book_opr";
export const LOA = "book_fundingline"; // "Line of Accounting"

/** Dataverse stock roles that may act for every State. */
export const ADMIN_ROLES = ["System Administrator", "Book - Checkbook Administrator"];

/** Max OR-ed ids per request, to keep Web API URLs short. */
const ID_CHUNK = 40;
/** Cap on LOAs / Requirements a Fund / Distributing Official / Requirement filter expands to. */
const SCOPE_CAP = 100;

/** Debounce a fast-changing value (typed text) so it only drives a query once it settles. */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = React.useState(value);
  React.useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}

const chunk = <T,>(items: T[], size: number): T[][] => {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
};

/** `(attr eq a or attr eq b ...)` -- attr is a primary key or a `_x_value` lookup column. */
const orEq = (attr: string, ids: string[]): string => `(${ids.map((id) => `${attr} eq ${id}`).join(" or ")})`;

// ---- States -----------------------------------------------------------------

/**
 * ActualStateList: the States this user may realign in.
 *   LoadedStateList = every active State that has an Abbreviation.
 *   Admins (System Administrator / Checkbook Administrator) get all of them; everyone else
 *   gets the States matching one of their Teams. A Team matches a State when its name is
 *   the State's name or abbreviation, or starts with "<State name> - " / "<Abbr> - "
 *   (the "{ABBR} - State Approver" convention), so "Virginia" never matches "West Virginia".
 * Returned alphabetically.
 */
export async function loadActualStates(webAPI: WebApi, userId: string, isAdmin: boolean): Promise<PickerOpt[]> {
  const res = await webAPI.retrieveMultipleRecords(
    STATE,
    `?$select=book_name,book_abbreviation` +
      `&$filter=statecode eq ${STATECODE_ACTIVE} and book_abbreviation ne null` +
      "&$orderby=book_name asc"
  );
  const loaded = res.entities
    .map((e) => ({
      id: cleanId(e.book_stateid),
      name: (e.book_name as string) ?? "",
      abbr: ((e.book_abbreviation as string) ?? "").trim().toLowerCase(),
    }))
    // Only States that have an Abbreviation (also drops whitespace-only values).
    .filter((s) => s.abbr !== "");

  let actual = loaded;
  if (!isAdmin) {
    const uid = cleanId(userId);
    const teams = uid
      ? await webAPI.retrieveMultipleRecords(
          "team",
          `?$select=name&$filter=teammembership_association/any(m:m/systemuserid eq ${uid})`
        )
      : { entities: [] as ComponentFramework.WebApi.Entity[] };
    const teamNames = teams.entities.map((t) => ((t.name as string) ?? "").trim().toLowerCase());
    actual = loaded.filter((s) => {
      const n = s.name.trim().toLowerCase();
      return teamNames.some(
        (t) => t === n || t.startsWith(`${n} - `) || (s.abbr !== "" && (t === s.abbr || t.startsWith(`${s.abbr} - `)))
      );
    });
  }
  return actual
    .filter((s) => s.id && s.name)
    .map(({ id, name }) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---- Fund Centers -----------------------------------------------------------

/**
 * Fund Centers are a visible Business Unit table: Dataverse already hides the ones the user cannot access.
 * `stateName` limits them to Fund Centers whose State (book_state lookup) has that name.
 */
export async function searchFundCenters(webAPI: WebApi, q: string, top: number, stateName = ""): Promise<PickerOpt[]> {
  let filter = `statecode eq ${STATECODE_ACTIVE}`;
  if (stateName) filter += ` and book_State/book_name eq ${odataString(stateName)}`;
  if (q) filter += ` and contains(book_name,${odataString(q)})`;
  const res = await webAPI.retrieveMultipleRecords(
    FUND_CENTER,
    `?$select=book_name&$filter=${filter}&$orderby=book_name asc&$top=${top}`
  );
  return res.entities.map((e) => ({ id: cleanId(e.book_fundcenterid), name: (e.book_name as string) ?? "(fund center)" }));
}

// ---- Fund / Distributing Official of a Requirement Funding --------------------

export interface RfAccounting {
  fundId: string;
  officialId: string;
}

/** Requirement Funding -> Line of Accounting -> Fund + Distributing Official (book_disbursingofficial). */
export async function accountingForRfs(webAPI: WebApi, rfIds: string[]): Promise<Map<string, RfAccounting>> {
  const out = new Map<string, RfAccounting>();
  const ids = [...new Set(rfIds.filter(Boolean))];
  if (ids.length === 0) return out;

  const loaByRf = new Map<string, string>();
  for (const part of chunk(ids, ID_CHUNK)) {
    const res = await webAPI.retrieveMultipleRecords(
      "book_requirementfunding",
      `?$select=_book_lineofaccounting_value&$filter=${orEq("book_requirementfundingid", part)}`
    );
    for (const e of res.entities) loaByRf.set(cleanId(e.book_requirementfundingid), cleanId(e._book_lineofaccounting_value));
  }

  const loaIds = [...new Set([...loaByRf.values()].filter(Boolean))];
  const byLoa = new Map<string, RfAccounting>();
  for (const part of chunk(loaIds, ID_CHUNK)) {
    const res = await webAPI.retrieveMultipleRecords(
      LOA,
      `?$select=_book_fund_value,_book_disbursingofficial_value&$filter=${orEq("book_fundinglineid", part)}`
    );
    for (const e of res.entities)
      byLoa.set(cleanId(e.book_fundinglineid), {
        fundId: cleanId(e._book_fund_value),
        officialId: cleanId(e._book_disbursingofficial_value),
      });
  }

  for (const [rfId, loaId] of loaByRf) out.set(rfId, byLoa.get(loaId) ?? { fundId: "", officialId: "" });
  return out;
}

// ---- Prioritization Funding of a Prioritization --------------------------------

export interface PfFunding {
  id: string;
  rfId: string;
  rfName: string;
  funded: number;
  /** Fund / PG / SAG of the row's Line of Accounting; "" when it could not be resolved. */
  fundSagKey: string;
  fundSagLabel: string;
  /** For the chips; "" when unresolved. The Fund shows its Fund Key (else its name): Fund names repeat. */
  fundKey: string;
  pgName: string;
  sagName: string;
}

/**
 * Every active Prioritization Funding row on a Prioritization, with the Fund / PG / SAG it sits
 * on. The Line of Accounting is the row's own, else its Requirement Funding's (the same order
 * RealignmentItemDerivedFields uses). The Fund/SAG values only drive the on-screen hint; the
 * server derives book_samefundandsag itself.
 */
export async function loadPrioFunding(webAPI: WebApi, prioId: string): Promise<PfFunding[]> {
  const res = await webAPI.retrieveMultipleRecords(
    "book_prioritizationfunding",
    `?$select=book_fundedamount,_book_requirementfunding_value,_book_lineofaccounting_value` +
      `&$filter=_book_prioritization_value eq ${prioId} and statecode eq ${STATECODE_ACTIVE}` +
      "&$expand=book_RequirementFunding($select=book_name,_book_lineofaccounting_value)"
  );
  const rows = res.entities
    .map((e) => {
      const rf = e.book_RequirementFunding as Record<string, unknown> | undefined;
      return {
        id: cleanId(e.book_prioritizationfundingid),
        rfId: cleanId(e._book_requirementfunding_value),
        rfName:
          (rf?.book_name as string) ??
          (e["_book_requirementfunding_value@OData.Community.Display.V1.FormattedValue"] as string) ??
          "(RF)",
        funded: num(e.book_fundedamount),
        loaId: cleanId(e._book_lineofaccounting_value) || cleanId(rf?._book_lineofaccounting_value),
      };
    })
    .filter((r) => r.rfId !== "");

  const byLoa = new Map<
    string,
    { key: string; label: string; fundId: string; fundName: string; pgName: string; sagName: string }
  >();
  const loaIds = [...new Set(rows.map((r) => r.loaId).filter(Boolean))];
  for (const part of chunk(loaIds, ID_CHUNK)) {
    const loas = await webAPI.retrieveMultipleRecords(
      LOA,
      `?$select=_book_fund_value,_book_pg_value,_book_sag_value&$filter=${orEq("book_fundinglineid", part)}`
    );
    for (const e of loas.entities) {
      const attrs = ["_book_fund_value", "_book_pg_value", "_book_sag_value"];
      const fv = (a: string): string => (e[`${a}@OData.Community.Display.V1.FormattedValue`] as string) ?? "";
      byLoa.set(cleanId(e.book_fundinglineid), {
        fundId: cleanId(e[attrs[0]]),
        fundName: fv(attrs[0]),
        pgName: fv(attrs[1]),
        sagName: fv(attrs[2]),
        key: attrs.map((a) => cleanId(e[a])).join("|"),
        label: attrs
          .map((a) => (e[`${a}@OData.Community.Display.V1.FormattedValue`] as string) ?? "")
          .filter(Boolean)
          .join(" / "),
      });
    }
  }

  const fundKeys = new Map<string, string>();
  const fundIds = [...new Set([...byLoa.values()].map((l) => l.fundId).filter(Boolean))];
  for (const part of chunk(fundIds, ID_CHUNK)) {
    const funds = await webAPI.retrieveMultipleRecords(FUND, `?$select=book_fundkey&$filter=${orEq("book_fundid", part)}`);
    for (const e of funds.entities) {
      const key = ((e.book_fundkey as string) ?? "").trim();
      if (key) fundKeys.set(cleanId(e.book_fundid), key);
    }
  }

  return rows
    .map(({ loaId, ...r }) => ({
      ...r,
      fundSagKey: byLoa.get(loaId)?.key ?? "",
      fundSagLabel: byLoa.get(loaId)?.label ?? "",
      fundKey: fundKeys.get(byLoa.get(loaId)?.fundId ?? "") ?? byLoa.get(loaId)?.fundName ?? "",
      pgName: byLoa.get(loaId)?.pgName ?? "",
      sagName: byLoa.get(loaId)?.sagName ?? "",
    }))
    .sort((a, b) => a.rfName.localeCompare(b.rfName));
}

// ---- OPR Requirement Funding filters -------------------------------------------

/** A Fund in a picker: `name` is the Fund Key (what the user sees), `fundName` the Fund's own name. */
export interface FundOpt extends PickerOpt {
  fundName: string;
}

export interface RfFilter {
  official: PickerOpt | null;
  fund: FundOpt | null;
}
export const EMPTY_RF_FILTER: RfFilter = { official: null, fund: null };

/**
 * Turns the OPR Fund / Distributing Official filter into an OData fragment for a Requirement
 * Funding query (" and (...)"), "" when no filter is set, or null when the filter matches
 * nothing (so the caller can skip the query). There is no Requirement filter: RF names are
 * "{LOA}-{Requirement}", so the RF box's typed text covers it.
 */
export async function rfFilterFragment(webAPI: WebApi, f: RfFilter): Promise<string | null> {
  let fragment = "";

  // Distributing Official: the RF's name starts with "{official}-" (the LOA part of
  // "{LOA}-{Requirement}" leads with it). The trailing "-" keeps "G1" from matching "G10",
  // and anchoring at the start keeps it from matching "AG1-".
  // Matching on the RF itself avoids the LOA lookup and its cap, which used to hide RFs.
  const officialName = f.official?.name.trim() ?? "";
  if (officialName) fragment += ` and startswith(book_name,${odataString(`${officialName}-`)})`;

  // Fund lives on the Line of Accounting.
  if (f.fund) {
    const loaFilter = `statecode eq ${STATECODE_ACTIVE} and _book_fund_value eq ${f.fund.id}`;
    const res = await webAPI.retrieveMultipleRecords(
      LOA,
      `?$select=book_fundinglineid&$filter=${loaFilter}&$top=${SCOPE_CAP}`
    );
    const ids = res.entities.map((e) => cleanId(e.book_fundinglineid));
    if (ids.length === 0) return null;
    fragment += ` and ${orEq("_book_lineofaccounting_value", ids)}`;
  }

  return fragment;
}

/**
 * Type-ahead Fund search. Fund names repeat, so the picker shows the Fund Key (book_fundkey).
 * Restricted to the fiscal year: a Fund's name ends with the 2-digit FY ("123411D27" = FY2027).
 * `startsWith` limits it to Fund names with that prefix.
 */
export async function searchFunds(
  webAPI: WebApi,
  q: string,
  top: number,
  fiscalYear: number | null,
  startsWith = ""
): Promise<FundOpt[]> {
  let filter = `statecode eq ${STATECODE_ACTIVE}`;
  if (fiscalYear != null) filter += ` and endswith(book_name,${odataString(String(fiscalYear).slice(-2))})`;
  if (startsWith) filter += ` and startswith(book_name,${odataString(startsWith)})`;
  if (q) filter += ` and (contains(book_fundkey,${odataString(q)}) or contains(book_name,${odataString(q)}))`;
  const res = await webAPI.retrieveMultipleRecords(
    FUND,
    `?$select=book_name,book_fundkey&$filter=${filter}&$orderby=book_fundkey asc&$top=${top}`
  );
  return res.entities.map((e) => {
    const fundName = (e.book_name as string) ?? "";
    const key = ((e.book_fundkey as string) ?? "").trim();
    return { id: cleanId(e.book_fundid), name: key || fundName || "(fund)", fundName };
  });
}

/** Type-ahead search over a simple name-only table (Fund, OPR). `startsWith` limits it to names with that prefix. */
export async function searchByName(
  webAPI: WebApi,
  table: string,
  idAttr: string,
  q: string,
  top: number,
  startsWith = ""
): Promise<PickerOpt[]> {
  let filter = `statecode eq ${STATECODE_ACTIVE}`;
  if (startsWith) filter += ` and startswith(book_name,${odataString(startsWith)})`;
  if (q) filter += ` and contains(book_name,${odataString(q)})`;
  const res = await webAPI.retrieveMultipleRecords(
    table,
    `?$select=book_name&$filter=${filter}&$orderby=book_name asc&$top=${top}`
  );
  return res.entities.map((e) => ({ id: cleanId(e[idAttr]), name: (e.book_name as string) ?? "(unnamed)" }));
}
