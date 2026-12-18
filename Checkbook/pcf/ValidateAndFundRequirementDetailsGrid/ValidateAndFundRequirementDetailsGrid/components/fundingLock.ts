import * as React from "react";

/**
 * Which records are under Funding Lock (book_fundinglock on Requirement or Prioritization).
 * Display only: the FundingLockGuard plugin is the real gate. The same file is copied into
 * every grid that writes funded amounts; keep the copies identical.
 */

export const FUNDING_LOCKED_TEXT =
  "Funding is locked. Funded amounts cannot be changed until a Checkbook Administrator, " +
  "Resource Integrator or Budget Executor turns Funding Lock off.";

export interface FundingLockState {
  /** Prioritizations locked themselves or through their Requirement (ids lower-case). */
  prioritizations: Set<string>;
  /** True when any Requirement these records belong to is locked. */
  requirement: boolean;
}

export interface FundingLockQuery {
  prioritizationIds?: (string | null | undefined)[];
  requirementIds?: (string | null | undefined)[];
  requirementFundingIds?: (string | null | undefined)[];
}

const clean = (ids: (string | null | undefined)[] | undefined): string[] =>
  Array.from(
    new Set(
      (ids ?? [])
        .filter((id): id is string => typeof id === "string" && id !== "")
        .map((id) => id.replace(/[{}]/g, "").toLowerCase())
    )
  ).sort();

async function retrieveByIds(
  webAPI: ComponentFramework.WebApi,
  entity: string,
  idColumn: string,
  columns: string,
  ids: string[]
): Promise<ComponentFramework.WebApi.Entity[]> {
  const rows: ComponentFramework.WebApi.Entity[] = [];
  // Batched so a long list cannot overflow the request URL.
  for (let i = 0; i < ids.length; i += 40) {
    const filter = ids
      .slice(i, i + 40)
      .map((id) => `${idColumn} eq ${id}`)
      .join(" or ");
    const res = await webAPI.retrieveMultipleRecords(
      entity,
      `?$select=${columns}&$filter=${filter}`
    );
    rows.push(...res.entities);
  }
  return rows;
}

export function useFundingLock(
  webAPI: ComponentFramework.WebApi,
  query: FundingLockQuery,
  reloadKey = 0
): FundingLockState {
  const prioKey = clean(query.prioritizationIds).join(",");
  const reqKey = clean(query.requirementIds).join(",");
  const fundingKey = clean(query.requirementFundingIds).join(",");

  const [state, setState] = React.useState<FundingLockState>({
    prioritizations: new Set(),
    requirement: false,
  });

  React.useEffect(() => {
    let cancelled = false;
    const split = (key: string): string[] => (key === "" ? [] : key.split(","));
    void (async () => {
      try {
        const prios = await retrieveByIds(
          webAPI,
          "book_prioritization",
          "book_prioritizationid",
          "book_prioritizationid,book_fundinglock,_book_requirement_value",
          split(prioKey)
        );
        const fundings = await retrieveByIds(
          webAPI,
          "book_requirementfunding",
          "book_requirementfundingid",
          "_book_requirement_value",
          split(fundingKey)
        );
        const requirementIds = clean([
          ...split(reqKey),
          ...prios.map((p) => p._book_requirement_value as string),
          ...fundings.map((f) => f._book_requirement_value as string),
        ]);
        const requirements = await retrieveByIds(
          webAPI,
          "book_requirements",
          "book_requirementsid",
          "book_requirementsid,book_fundinglock",
          requirementIds
        );
        if (cancelled) return;
        const lockedRequirements = new Set(
          requirements
            .filter((r) => r.book_fundinglock === true)
            .map((r) => (r.book_requirementsid as string).toLowerCase())
        );
        const lockedPrios = prios.filter(
          (p) =>
            p.book_fundinglock === true ||
            lockedRequirements.has(
              ((p._book_requirement_value as string) ?? "").toLowerCase()
            )
        );
        setState({
          prioritizations: new Set(
            lockedPrios.map((p) => (p.book_prioritizationid as string).toLowerCase())
          ),
          requirement: lockedRequirements.size > 0,
        });
      } catch {
        // Columns not created yet, or no read access: the server still enforces the lock.
        if (!cancelled) setState({ prioritizations: new Set(), requirement: false });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webAPI, prioKey, reqKey, fundingKey, reloadKey]);

  return state;
}
