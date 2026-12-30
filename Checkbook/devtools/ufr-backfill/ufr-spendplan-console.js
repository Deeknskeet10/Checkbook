/*
 * UFR spend plan backfill — creates the missing spend plan of FY27 State UFRs.
 *
 * Why: the State UFR Spend Plan was added after the UFR backfill, so those UFRs have none. Without
 * one, a State UFR cannot be sent forward and the NPM cannot decide on it.
 *
 * No Custom API: it uses the standard Dataverse Web API and creates the same book_spendplan row the
 * UfrSpendPlanGrid control creates on first save, so SpendPlanValidator checks every row.
 *
 * What it does:
 *   1. Reads every ACTIVE State UFR of CONFIG.FiscalYear and every UFR spend plan.
 *   2. Skips UFRs that already have a plan (active or inactive: one row per UFR) or whose unfunded
 *      amount is 0.
 *   3. For the rest, puts the UFR's unfunded amount into the months set by CONFIG.Distribution.
 *      Months that have ended (Eastern time) stay empty; the server refuses amounts in them.
 *
 * These amounts are a PLACEHOLDER chosen by this script, not by the State. They satisfy the
 * "Spend Plan required" rule, so States should review and correct them.
 *
 * How to run: Checkbook app tab, F12 → Console, edit CONFIG, paste the whole file, Enter.
 * Sign in as System Administrator or Book - Checkbook Administrator.
 * Safe to re-run: UFRs that got a plan are skipped.
 */
(async () => {
  // ───────────────────────────── CONFIG ─────────────────────────────
  const CONFIG = {
    DryRun: true,         // false = write (asks for confirmation with the exact count first)
    FiscalYear: 2027,
    Distribution: "even", // "even" = split equally over the open months (like Auto Distribute)
                          // "last" = all in September
                          // "first" = all in the earliest open month
    Concurrency: 4,       // parallel creates
    MaxWrites: null,      // e.g. 5 for a trial run; null = all
  };
  // ──────────────────────────────────────────────────────────────────

  const UFR_TYPE_STATE = 0; // book_ufrtype
  const ROW_TYPE_UFR = 3;   // book_spendplan.book_rowtype
  const MONTHS = ["october", "november", "december", "january", "february", "march",
                  "april", "may", "june", "july", "august", "september"].map((m) => `book_new${m}`);
  const LABELS = ["Oct", "Nov", "Dec", "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep"];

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

  async function readAll(path) {
    const rows = [];
    for (let next = path; next; ) {
      const page = await api(next, { headers: { Prefer: "odata.maxpagesize=500" } });
      rows.push(...page.value);
      next = page["@odata.nextLink"] || null;
    }
    return rows;
  }

  /** Month indexes (0 = Oct … 11 = Sep) not yet over in Eastern time. Mirrors SpendPlanCalendar. */
  function openMonths(fiscalYear) {
    const parts = new Intl.DateTimeFormat("en-US",
      { timeZone: "America/New_York", year: "numeric", month: "numeric" }).formatToParts(new Date());
    const part = (type) => Number(parts.find((p) => p.type === type).value);
    const now = part("year") * 12 + part("month");
    return MONTHS.map((_, i) => i).filter((i) => {
      const year = i < 3 ? fiscalYear - 1 : fiscalYear;
      const month = ((i + 9) % 12) + 1;
      return now <= year * 12 + month;
    });
  }

  /** { column: amount } for the amount; "even" puts the leftover cents in the last month. */
  function distribute(amount, open) {
    const targets = CONFIG.Distribution === "even" ? open
      : [CONFIG.Distribution === "last" ? open[open.length - 1] : open[0]];
    const cents = Math.round(amount * 100);
    const share = Math.floor(cents / targets.length);
    const values = {};
    targets.forEach((m, i) => {
      const extra = i === targets.length - 1 ? cents - share * targets.length : 0;
      if (share + extra > 0) values[MONTHS[m]] = (share + extra) / 100;
    });
    return values;
  }

  console.log(`%cUFR spend plans — FY ${CONFIG.FiscalYear} — ${CONFIG.DryRun ? "DRY RUN" : "WRITE"} — ${host}`,
              "font-weight:bold;font-size:14px");

  if (!["even", "last", "first"].includes(CONFIG.Distribution)) {
    return console.error(`Unknown Distribution "${CONFIG.Distribution}".`);
  }
  const open = openMonths(CONFIG.FiscalYear);
  if (!open.length) return console.error(`Every month of FY ${CONFIG.FiscalYear} has ended.`);
  console.log(`Open months: ${open.map((i) => LABELS[i]).join(", ")}. Distribution: ${CONFIG.Distribution}.`);

  // Entity set, navigation property and name length differ per org — read them instead of guessing.
  const entitySet = async (name) =>
    (await api(`EntityDefinitions(LogicalName='${name}')?$select=EntitySetName`)).EntitySetName;
  const ufrSet = await entitySet("book_unfundedrequests");
  const planSet = await entitySet("book_spendplan");
  const rel = (await api("EntityDefinitions(LogicalName='book_spendplan')/ManyToOneRelationships" +
    "?$select=ReferencingEntityNavigationPropertyName&$filter=ReferencingAttribute eq 'book_unfundedrequest'")).value;
  if (rel.length !== 1) return console.error("Could not find the book_unfundedrequest lookup on book_spendplan.");
  const nav = rel[0].ReferencingEntityNavigationPropertyName;
  const nameLength = (await api("EntityDefinitions(LogicalName='book_spendplan')/Attributes(LogicalName='book_name')" +
    "/Microsoft.Dynamics.CRM.StringAttributeMetadata?$select=MaxLength")).MaxLength;

  const ufrs = await readAll(`${ufrSet}?$select=book_unfundedrequestsid,book_name,book_unfundedamount` +
    `&$filter=statecode eq 0 and book_ufrtype eq ${UFR_TYPE_STATE} and book_fiscalyear eq ${CONFIG.FiscalYear}`);
  const plans = await readAll(`${planSet}?$select=_book_unfundedrequest_value,statecode,${MONTHS.join(",")}` +
    `&$filter=book_rowtype eq ${ROW_TYPE_UFR}`);
  const planByUfr = new Map(plans.map((p) => [p._book_unfundedrequest_value, p]));

  const recordUrl = (id) => `${location.origin}/main.aspx?pagetype=entityrecord&etn=book_unfundedrequests&id=${id}`;
  const targets = [];
  const unusable = []; // has a row that does not satisfy the requirement (inactive or all zero)
  let hasPlan = 0;
  let noAmount = 0;
  for (const u of ufrs) {
    const id = u.book_unfundedrequestsid;
    const plan = planByUfr.get(id);
    const amount = Math.round((Number(u.book_unfundedamount) || 0) * 100) / 100;
    if (plan) {
      const filled = MONTHS.some((m) => Number(plan[m]) > 0);
      if (plan.statecode === 0 && filled) hasPlan++;
      else unusable.push({ name: u.book_name, reason: plan.statecode ? "plan is inactive" : "plan is empty", url: recordUrl(id) });
    } else if (amount <= 0) {
      noAmount++;
    } else {
      targets.push({ id, name: u.book_name || "UFR", amount });
    }
  }

  console.table({
    "Active State UFRs": ufrs.length,
    "Already have a plan": hasPlan,
    "Plan empty or inactive (not changed)": unusable.length,
    "No unfunded amount": noAmount,
    "Would create": targets.length,
    "Would create, total amount": Math.round(targets.reduce((s, t) => s + t.amount, 0) * 100) / 100,
  });
  if (unusable.length) console.table(unusable);

  const selected = CONFIG.MaxWrites ? targets.slice(0, CONFIG.MaxWrites) : targets;
  const created = [];
  const failures = [];

  window.ufrSpendPlanResult = { config: CONFIG, targets, unusable, created, failures };
  window.ufrSpendPlanDownloadCsv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const rows = [["section", "ufr", "amount", "url", "message"]];
    const done = new Set(created.map((c) => c.id));
    for (const t of targets) rows.push([done.has(t.id) ? "created" : "to create", t.name, t.amount, recordUrl(t.id), ""]);
    for (const u of unusable) rows.push(["not changed", u.name, "", u.url, u.reason]);
    for (const f of failures) rows.push(["failure", f.name, f.amount, f.url, f.message]);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([rows.map((r) => r.map(esc).join(",")).join("\r\n")], { type: "text/csv" }));
    a.download = `ufr-spendplan-${CONFIG.DryRun ? "dryrun" : "write"}-${new Date().toISOString().slice(0, 19).replace(/:/g, "")}.csv`;
    a.click();
  };

  if (selected.length) {
    console.log("First rows:");
    console.table(selected.slice(0, 10).map((t) => ({ name: t.name, amount: t.amount, ...distribute(t.amount, open) })));
  }
  console.log("Run ufrSpendPlanDownloadCsv() to save the list.");

  if (CONFIG.DryRun) return console.log("Dry run — nothing written. Set DryRun: false to write.");
  if (!selected.length) return console.log("Nothing to write.");
  if (!confirm(`${host}\n\nCreate ${selected.length} State UFR spend plan(s)` +
               (CONFIG.MaxWrites ? ` (trial: first ${selected.length} of ${targets.length})` : "") +
               `, distribution "${CONFIG.Distribution}"?\n\nThis WRITES to Dataverse.`)) {
    return console.log("Write cancelled.");
  }

  const queue = selected.slice();
  let processed = 0;
  const create = async (t) => {
    try {
      await api(planSet, {
        method: "POST",
        body: JSON.stringify({
          ...distribute(t.amount, open),
          [`${nav}@odata.bind`]: `/${ufrSet}(${t.id})`,
          book_rowtype: ROW_TYPE_UFR,
          book_name: `${t.name} - Spend Plan`.slice(0, nameLength),
        }),
      });
      created.push(t);
    } catch (e) {
      failures.push({ ...t, message: e.message, url: recordUrl(t.id) });
    }
    if (++processed % 25 === 0 || processed === selected.length) {
      console.log(`  ${processed}/${selected.length}` + (failures.length ? `, ${failures.length} failed` : ""));
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, CONFIG.Concurrency) }, async () => {
    for (let t; (t = queue.shift());) await create(t);
  }));

  console.log(`Done: ${created.length} created, ${failures.length} failed.`);
  if (failures.length) console.table(failures);
})();
