/*
 * Spend Plan Actual — one-time fill of book_spendplanactual on Prioritizations.
 *
 * Why: the SpendPlanActualRollup plugin only reacts to changes, so Actuals entered before its
 * steps were registered are not counted until someone edits them. This script computes the same
 * total (all 12 months of the active Actual rows; blank when no month has an amount) and writes it
 * where the stored value differs. It also clears leftover test amounts on Prioritizations with no Actuals.
 * Safe to re-run: a second dry run should find 0 to update.
 *
 * Run it AFTER the plugin steps are registered, while few people are entering Actuals. Re-run the
 * dry run afterwards: an Actual saved during the run can leave one row to correct.
 *
 * How to run: Checkbook app tab, F12 → Console, paste, Enter. Sign in as System Administrator, so
 * every state's rows are read (a partial read would write totals that are too low).
 */
(async () => {
  // ───────────────────────────── CONFIG ─────────────────────────────
  const CONFIG = {
    DryRun: true,      // false = write (asks for confirmation with the exact count first)
    Concurrency: 4,    // parallel writes
    MaxWrites: null,   // e.g. 5 for a trial run; null = all
  };
  // ──────────────────────────────────────────────────────────────────

  const MONTHS = ["october", "november", "december", "january", "february", "march",
    "april", "may", "june", "july", "august", "september"].map((m) => `book_new${m}`);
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

  async function all(path) {
    const rows = [];
    for (let next = path; next;) {
      const page = await api(next, { headers: { Prefer: "odata.maxpagesize=1000" } });
      rows.push(...page.value);
      next = page["@odata.nextLink"] || null;
    }
    return rows;
  }

  console.log(`%cSpend Plan Actual — ${CONFIG.DryRun ? "DRY RUN" : "WRITE"} — ${host}`, "font-weight:bold;font-size:14px");

  const setName = async (table) =>
    (await api(`EntityDefinitions(LogicalName='${table}')?$select=EntitySetName`)).EntitySetName;
  const planSet = await setName("book_spendplan");
  const prioSet = await setName("book_prioritization");

  // Totals in cents, so adding many amounts cannot drift.
  const plans = await all(`${planSet}?$select=_book_prioritization_value,_book_prioritizationfunding_value,${MONTHS.join(",")}` +
    `&$filter=statecode eq 0 and book_rowtype eq 1`);
  const cents = new Map();
  let unlinked = 0;
  for (const plan of plans) {
    const entered = MONTHS.map((m) => plan[m]).filter((v) => v !== null && v !== undefined);
    if (!entered.length) continue;
    const prio = plan._book_prioritization_value;
    if (!prio) { if (plan._book_prioritizationfunding_value) unlinked++; continue; }
    cents.set(prio, entered.reduce((sum, v) => sum + Math.round(v * 100), cents.get(prio) ?? 0));
  }

  const prios = await all(`${prioSet}?$select=book_prioritizationid,book_name,book_spendplanactual`);
  const changes = [];
  for (const p of prios) {
    const now = p.book_spendplanactual ?? null;
    const c = cents.get(p.book_prioritizationid);
    const next = c === undefined ? null : c / 100;
    if (now !== next) changes.push({ id: p.book_prioritizationid, name: p.book_name, now, next });
  }

  console.log(`${plans.length} active Actual row(s); ${cents.size} Prioritization(s) with an Actual; ${changes.length} to update.`);
  if (unlinked) console.warn(`${unlinked} Actual row(s) with amounts have a funding line but no Prioritization: NOT counted, here or by the plugin.`);
  window.spendPlanActualChanges = changes;
  console.table(changes.slice(0, 50));

  if (CONFIG.DryRun) { console.log("Dry run — nothing written. Full list: window.spendPlanActualChanges. Set DryRun: false to write."); return; }
  const list = CONFIG.MaxWrites ? changes.slice(0, CONFIG.MaxWrites) : changes;
  if (!list.length || !confirm(`${host}\n\nWrite Spend Plan Actual on ${list.length} Prioritization(s)?`)) return;

  const failed = [];
  let done = 0;
  const queue = list.slice();
  await Promise.all(Array.from({ length: CONFIG.Concurrency }, async () => {
    for (let t; (t = queue.shift());) {
      try {
        await api(`${prioSet}(${t.id})`, {
          method: "PATCH",
          headers: { "If-Match": "*" },
          body: JSON.stringify({ book_spendplanactual: t.next }),
        });
        done++;
      } catch (e) { failed.push({ id: t.id, name: t.name, error: e.message }); }
    }
  }));

  console.log(`Done: ${done} written, ${failed.length} failed.`);
  if (failed.length) console.table(failed);
})();