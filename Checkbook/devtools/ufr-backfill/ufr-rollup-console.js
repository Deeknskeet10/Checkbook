/*
 * UFR rollup — one-time refresh of the plugin-written amounts on existing FY27+ OPR UFRs
 * (book_unfundedamountopr, book_totalvalidatedamount).
 *
 * Why: the rollup plugins (UnfundedRequestRollup, PrioritizationUfrRollup) only react to changes.
 * FY27+ State UFRs that already had a parent OPR UFR before the steps were registered never fire
 * one, so their parent's amounts stay empty. This script "touches" each such State UFR — it writes
 * the UFR's own Prioritization lookup (book_staterequirement) back to the same value. Nothing
 * visible changes on the State UFR, but the Update step fires and recalculates the parent.
 * Safe to re-run (an amount that is already right is not written again).
 *
 * OPR UFRs of directly funded Requirements have no children; the backfill's CreateOpr mode writes
 * their amount when it creates them, and the generator's RF step keeps it current.
 *
 * Run it AFTER the rollup steps are registered, and after the backfill writes (rows the backfill
 * creates roll up on their own; this covers the rest).
 *
 * How to run: same as ufr-backfill-console.js — Checkbook app tab, F12 → Console, paste, Enter.
 * Sign in as System Administrator or Book - Checkbook Administrator.
 * DryRun: true only counts the State UFRs it would touch.
 */
(async () => {
  // ───────────────────────────── CONFIG ─────────────────────────────
  const CONFIG = {
    DryRun: true,      // false = write (asks for confirmation with the exact count first)
    Concurrency: 4,    // parallel touches
    MaxWrites: null,   // e.g. 5 for a trial run; null = all
  };
  // ──────────────────────────────────────────────────────────────────

  const base = `${location.origin}/api/data/v9.2`;
  const headers = {
    "Accept": "application/json",
    "Content-Type": "application/json; charset=utf-8",
    "OData-MaxVersion": "4.0",
    "OData-Version": "4.0",
  };
  const host = location.hostname;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  async function api(path, init = {}) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(path.startsWith("http") ? path : `${base}/${path}`,
        { credentials: "same-origin", ...init, headers: { ...headers, ...(init.headers || {}) } });
      if (res.ok) return res.status === 204 ? null : res.json();
      if ((res.status === 429 || res.status === 503 || res.status === 504) && attempt < 6) {
        await sleep((Number(res.headers.get("Retry-After")) || attempt * 10) * 1000);
        continue;
      }
      let message = `${res.status} ${res.statusText}`;
      try { message = (await res.json())?.error?.message || message; } catch (_) { /* not JSON */ }
      throw new Error(message);
    }
  }

  console.log(`%cUFR rollup — ${CONFIG.DryRun ? "DRY RUN" : "WRITE"} — ${host}`, "font-weight:bold;font-size:14px");

  // Entity set + navigation property names differ per org — read them instead of guessing.
  const ufrSet = (await api("EntityDefinitions(LogicalName='book_unfundedrequests')?$select=EntitySetName")).EntitySetName;
  const prioSet = (await api("EntityDefinitions(LogicalName='book_prioritization')?$select=EntitySetName")).EntitySetName;
  const rel = (await api("EntityDefinitions(LogicalName='book_unfundedrequests')/ManyToOneRelationships" +
    "?$select=ReferencingEntityNavigationPropertyName&$filter=ReferencingAttribute eq 'book_staterequirement'")).value;
  if (rel.length !== 1) throw new Error("Could not find the book_staterequirement lookup on book_unfundedrequests.");
  const nav = rel[0].ReferencingEntityNavigationPropertyName;

  // Every ACTIVE FY27+ State UFR with a Prioritization and a parent OPR UFR (inactive records can't
  // be updated, and they don't count in the total anyway). FY26 State UFRs have no book_fiscalyear
  // unless the flows set it; their parents are skipped by the plugin either way.
  const targets = [];
  let next = `${ufrSet}?$select=book_unfundedrequestsid,_book_staterequirement_value` +
    `&$filter=statecode eq 0 and book_ufrtype eq 0 and book_fiscalyear ne null` +
    ` and _book_staterequirement_value ne null and _book_higherlevelufr_value ne null`;
  while (next) {
    const page = await api(next, { headers: { Prefer: "odata.maxpagesize=500" } });
    for (const r of page.value) targets.push({ id: r.book_unfundedrequestsid, prio: r._book_staterequirement_value });
    next = page["@odata.nextLink"] || null;
  }
  const list = CONFIG.MaxWrites ? targets.slice(0, CONFIG.MaxWrites) : targets;
  console.log(`${targets.length} FY27+ State UFR(s) with a Prioritization and a parent; ${list.length} selected.`);

  if (CONFIG.DryRun) { console.log("Dry run — nothing written. Set DryRun: false to write."); return; }
  if (!list.length || !confirm(`${host}\n\nRefresh the parent total for ${list.length} State UFR(s)?`)) return;

  const failed = [];
  let done = 0;
  const queue = list.slice();
  const touch = async (t) => {
    try {
      await api(`${ufrSet}(${t.id})`, {
        method: "PATCH",
        headers: { "If-Match": "*" },
        body: JSON.stringify({ [`${nav}@odata.bind`]: `/${prioSet}(${t.prio})` }),
      });
      done++;
    } catch (e) { failed.push({ id: t.id, error: e.message }); }
  };
  await Promise.all(Array.from({ length: CONFIG.Concurrency }, async () => {
    for (let t; (t = queue.shift());) await touch(t);
  }));

  console.log(`Done: ${done} touched, ${failed.length} failed.`);
  if (failed.length) console.table(failed);
})();
