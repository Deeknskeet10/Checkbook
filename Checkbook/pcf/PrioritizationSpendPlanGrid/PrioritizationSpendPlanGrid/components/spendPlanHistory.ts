/**
 * Reads the Dataverse audit log of one funding line's Planned Adjustments and Actual rows.
 *
 * Two documented calls: the `audits` table says who and when, and RetrieveAuditDetails gives
 * the old and new values of one audit record. (RetrieveRecordChangeHistory does not return who
 * or when over the Web API, and Microsoft says not to use the audits `changedata` column.)
 * PCF's own webAPI cannot call functions, hence fetch, same origin, as the signed-in user:
 * Dataverse applies that user's privileges (prvReadAuditSummary, prvReadRecordAuditHistory).
 */

export type HistoryLine = "adjusted" | "actual";

/** One month's amount changing in one save. */
export interface HistoryChange {
  key: string;
  /** ISO date-time (UTC) of the save. */
  when: string;
  who: string;
  line: HistoryLine;
  monthIdx: number;
  /** null = blank. */
  from: number | null;
  to: number | null;
  /** The amount the row was created with (Planned Adjustments start as a copy of Planned). */
  created: boolean;
}

export interface HistoryResult {
  changes: HistoryChange[];
  /** True when older saves exist beyond MAX_SAVES. */
  truncated: boolean;
}

/** Newest saves read per funding line; each one costs a request. */
export const MAX_SAVES = 200;
const PARALLEL = 6;
const FV = "@OData.Community.Display.V1.FormattedValue";
const ROW_TYPE_ACTUAL = 1;
const ROW_TYPE_ADJUSTED = 2;
const OPERATION_CREATE = 1;

interface AuditRow {
  auditid: string;
  createdon: string;
  operation: number;
  who: string;
  line: HistoryLine;
}

type Json = Record<string, unknown>;

export class HistoryError extends Error {
  public readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    Object.setPrototypeOf(this, HistoryError.prototype); // instanceof works on ES5 output
    this.status = status;
  }
}

async function getJson(url: string): Promise<Json> {
  const res = await fetch(url, {
    credentials: "same-origin",
    headers: {
      Accept: "application/json",
      "OData-MaxVersion": "4.0",
      "OData-Version": "4.0",
      Prefer: 'odata.include-annotations="*"',
    },
  });
  if (!res.ok) throw new HistoryError(res.status, `Request failed (${res.status})`);
  return (await res.json()) as Json;
}

/** Every page of a query, up to `max` rows; `more` is true when rows were left behind. */
async function getAll(url: string, max: number): Promise<{ rows: Json[]; more: boolean }> {
  const rows: Json[] = [];
  let next: string | undefined = url;
  while (next !== undefined && rows.length <= max) {
    const page: Json = await getJson(next);
    rows.push(...((page.value as Json[] | undefined) ?? []));
    next = page["@odata.nextLink"] as string | undefined;
  }
  return { rows: rows.slice(0, max), more: next !== undefined || rows.length > max };
}

const amount = (v: unknown): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

/**
 * The Adjustment and Actual changes of a funding line, newest first.
 * Inactive rows are included, so deactivating a row does not hide its history.
 */
export async function loadSpendPlanHistory(
  clientUrl: string,
  pfId: string,
  monthCols: string[]
): Promise<HistoryResult> {
  const api = `${clientUrl}/api/data/v9.2`;
  const plans = await getAll(
    `${api}/book_spendplans?$select=book_spendplanid,book_rowtype` +
      `&$filter=_book_prioritizationfunding_value eq ${pfId}` +
      ` and (book_rowtype eq ${ROW_TYPE_ACTUAL} or book_rowtype eq ${ROW_TYPE_ADJUSTED})`,
    100
  );

  let truncated = false;
  const perPlan = await Promise.all(
    plans.rows.map(async (plan): Promise<AuditRow[]> => {
      // operation 1 = Create, 2 = Update (4 = Access is not a change).
      const { rows, more } = await getAll(
        `${api}/audits?$select=auditid,createdon,operation,_userid_value` +
          `&$filter=_objectid_value eq ${plan.book_spendplanid as string}` +
          " and (operation eq 1 or operation eq 2)&$orderby=createdon desc",
        MAX_SAVES
      );
      if (more) truncated = true;
      return rows.map((r) => ({
        auditid: r.auditid as string,
        createdon: r.createdon as string,
        operation: Number(r.operation),
        who: (r[`_userid_value${FV}`] as string | undefined) ?? "Unknown user",
        line: Number(plan.book_rowtype) === ROW_TYPE_ACTUAL ? "actual" : "adjusted",
      }));
    })
  );

  const all = perPlan
    .reduce<AuditRow[]>((acc, rows) => acc.concat(rows), [])
    .sort((a, b) => Date.parse(b.createdon) - Date.parse(a.createdon));
  if (all.length > MAX_SAVES) truncated = true;
  const audits = all.slice(0, MAX_SAVES);

  // Old and new values, a few requests at a time, kept in audit order.
  const details: HistoryChange[][] = audits.map(() => []);
  let cursor = 0;
  const worker = async (): Promise<void> => {
    while (cursor < audits.length) {
      const i = cursor++;
      const audit = audits[i];
      const body = await getJson(
        `${api}/audits(${audit.auditid})/Microsoft.Dynamics.CRM.RetrieveAuditDetails`
      );
      const detail = (body.AuditDetail ?? {}) as { OldValue?: Json; NewValue?: Json };
      monthCols.forEach((col, monthIdx) => {
        // A blank amount is left out of OldValue / NewValue.
        const from = amount(detail.OldValue?.[col]);
        const to = amount(detail.NewValue?.[col]);
        if (from === to) return;
        details[i].push({
          key: `${audit.auditid}|${monthIdx}`,
          when: audit.createdon,
          who: audit.who,
          line: audit.line,
          monthIdx,
          from,
          to,
          created: audit.operation === OPERATION_CREATE,
        });
      });
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));

  return {
    changes: details.reduce<HistoryChange[]>((acc, rows) => acc.concat(rows), []),
    truncated,
  };
}
