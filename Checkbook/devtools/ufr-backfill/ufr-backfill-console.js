/*
 * UFR backfill — browser console runner for the book_GenerateUnfundedRequests Custom API.
 *
 * How to run (see README.md in this folder):
 *   1. Open the Checkbook app in Edge/Chrome, signed in to the target environment
 *      (any page of https://<org>.crm…/main.aspx) as a System Administrator or
 *      Book - Checkbook Administrator.
 *   2. Press F12 → Console. (Chrome/Edge may ask you to type "allow pasting" first.)
 *   3. Edit the CONFIG block below, paste the whole file, press Enter.
 *
 * Step 1 (always): dry run — pages through the mode's rows, adds up the counts, and lists
 *         every record the write would act on.
 * Step 2 (only when DryRun = false): after you confirm the exact count, writes ONE record per
 *         call (Concurrency calls at a time), then retries the failures once, one at a time.
 *         One record per call because each API call is one database transaction — a failure
 *         rolls back only that record.
 *
 * Run one Mode at a time, in order: AdoptLegacy → CreateOpr → CreateState.
 * Safe to re-run: rows that already got a UFR are skipped by the next dry run.
 */
(async () => {
  // ───────────────────────────── CONFIG ─────────────────────────────
  const CONFIG = {
    Mode: "CreateOpr",   // "AdoptLegacy" | "CreateOpr" | "CreateState"
    DryRun: true,        // false = write (asks for confirmation with the exact count first)
    FiscalYear: null,    // e.g. 2027 to limit the run to one FY; null = all FY27+ rows
    PageSize: 500,       // dry-run page size, 50–1000 (the API pages internally, ~90 s per call)
    Concurrency: 4,      // parallel write calls
    MaxWrites: null,     // e.g. 5 to write only the first 5 records (a trial run); null = all
    MaxCalls: 500,       // dry-run safety stop
    SamplesPerCounter: 200,
  };
  // ──────────────────────────────────────────────────────────────────

  const API = "book_GenerateUnfundedRequests";
  const url = `${location.origin}/api/data/v9.2/${API}`;
  const headers = {
    "Accept": "application/json",
    "Content-Type": "application/json; charset=utf-8",
    "OData-MaxVersion": "4.0",
    "OData-Version": "4.0",
  };
  const host = location.hostname;

  if (!/\.(crm\d*\.dynamics\.com|crm\.microsoftdynamics\.us|crm\.appsplatform\.us)$/i.test(host) &&
      !confirm(`This tab is ${host}, which doesn't look like a Dataverse org. Continue?`)) {
    return;
  }

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  /** One API call. Retries throttling / transient errors; throws Error(message) otherwise. */
  async function callApi(body) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(url, {
        method: "POST",
        headers,
        credentials: "same-origin",
        body: JSON.stringify(body),
      });
      if (res.ok) return res.json();

      if ((res.status === 429 || res.status === 503 || res.status === 504) && attempt < 6) {
        const wait = (Number(res.headers.get("Retry-After")) || attempt * 10) * 1000;
        console.warn(`HTTP ${res.status} — retrying in ${wait / 1000}s (attempt ${attempt}).`);
        await sleep(wait);
        continue;
      }
      let message = `${res.status} ${res.statusText}`;
      try {
        const err = await res.json();
        message = err?.error?.message || message;
      } catch (_) { /* not JSON */ }
      throw new Error(message);
    }
  }

  const add = (into, counts) => {
    for (const [k, n] of Object.entries(counts || {})) into[k] = (into[k] || 0) + n;
  };

  // ───────────────────────── Step 1: dry run ─────────────────────────
  const totals = {};
  const samples = {};
  const actionIds = [];
  let sampleEntity = null;
  let pages = 0;
  let calls = 0;
  let token = "";
  const started = Date.now();

  console.log(`%cUFR backfill — ${CONFIG.Mode} — ${CONFIG.DryRun ? "DRY RUN" : "WRITE"} — ${host}`,
              "font-weight:bold;font-size:14px");
  console.log("Step 1: dry run…");

  try {
    do {
      calls++;
      const body = { Mode: CONFIG.Mode, DryRun: true, PageSize: CONFIG.PageSize };
      if (CONFIG.FiscalYear) body.FiscalYear = CONFIG.FiscalYear;
      if (token) body.NextToken = token;

      const res = await callApi(body);
      const summary = JSON.parse(res.Summary || "{}");
      sampleEntity = summary.sampleEntity || sampleEntity;
      pages += summary.pages || 0;
      add(totals, summary.counts);
      for (const [key, ids] of Object.entries(summary.samples || {})) {
        const list = (samples[key] = samples[key] || []);
        for (const id of ids) if (list.length < CONFIG.SamplesPerCounter) list.push(id);
      }
      actionIds.push(...(summary.actionIds || []));

      token = res.NextToken || "";
      console.log(`  call ${calls}: ${summary.pages} page(s), scanned ${totals.Scanned || 0} so far` +
                  (token ? " — continuing…" : " — done."));
    } while (token && calls < CONFIG.MaxCalls);
  } catch (e) {
    console.error(`Dry run stopped after ${calls} call(s): ${e.message}`);
    if (totals.Scanned) console.table(totals);
    return;
  }

  if (token) {
    console.warn(`Dry run stopped at MaxCalls (${CONFIG.MaxCalls}) with rows left — not writing.`);
    console.table(totals);
    return;
  }

  const recordUrl = (entity, id) =>
    `${location.origin}/main.aspx?pagetype=entityrecord&etn=${entity}&id=${id}`;

  console.log(`%cDry run: ${calls} call(s), ${pages} page(s), ${((Date.now() - started) / 60000).toFixed(1)} min.`,
              "font-weight:bold");
  if (!totals.Scanned) {
    console.log(`Nothing to scan for ${CONFIG.Mode}` +
                (CONFIG.FiscalYear ? ` in FY ${CONFIG.FiscalYear}` : "") + " — no rows match this mode.");
  } else {
    console.table(totals);
  }

  const sampleRows = [];
  for (const [key, ids] of Object.entries(samples)) {
    console.groupCollapsed(`${key}: ${totals[key] || 0} (showing ${ids.length})`);
    for (const id of ids) {
      console.log(recordUrl(sampleEntity, id));
      sampleRows.push({ counter: key, entity: sampleEntity, id, url: recordUrl(sampleEntity, id) });
    }
    console.groupEnd();
  }

  // ───────────────────────── Step 2: write ─────────────────────────
  const writeTotals = {};
  const failures = [];
  let attempted = [];

  if (!CONFIG.DryRun) {
    attempted = CONFIG.MaxWrites ? actionIds.slice(0, CONFIG.MaxWrites) : actionIds.slice();
    const verb = CONFIG.Mode === "AdoptLegacy" ? "link" : "create";
    const what = { AdoptLegacy: "old-flow State UFRs to their PF", CreateOpr: "OPR UFRs",
                   CreateState: "State UFRs (plus missing parent OPR UFRs)" }[CONFIG.Mode];

    if (attempted.length === 0) {
      console.log("Step 2: nothing to write.");
    } else if (!confirm(`${host}\n\n${CONFIG.Mode}: ${verb} ${attempted.length} ${what}` +
                        (CONFIG.MaxWrites ? ` (trial: first ${attempted.length} of ${actionIds.length})` : "") +
                        `.\n\nThis WRITES to Dataverse. Continue?`)) {
      console.log("Write cancelled.");
      attempted = [];
    } else {
      console.log(`Step 2: writing ${attempted.length} record(s), ${CONFIG.Concurrency} at a time…`);
      const writeStarted = Date.now();

      const writeOne = async (id) => {
        const body = { Mode: CONFIG.Mode, DryRun: false, RecordId: id };
        if (CONFIG.FiscalYear) body.FiscalYear = CONFIG.FiscalYear;
        const res = await callApi(body);
        return JSON.parse(res.Summary || "{}").counts || {};
      };

      // Pass 1: parallel.
      let failed = [];
      let done = 0;
      const queue = attempted.slice();
      const worker = async () => {
        while (queue.length) {
          const id = queue.shift();
          try {
            add(writeTotals, await writeOne(id));
          } catch (e) {
            failed.push({ id, message: e.message });
          }
          if (++done % 25 === 0 || done === attempted.length) {
            console.log(`  ${done}/${attempted.length} written` + (failed.length ? `, ${failed.length} failed so far` : ""));
          }
        }
      };
      await Promise.all(Array.from({ length: Math.max(1, CONFIG.Concurrency) }, worker));

      // Pass 2: retry failures one at a time (clears races, e.g. two PFs creating the same parent OPR UFR).
      if (failed.length) {
        console.log(`Retrying ${failed.length} failure(s) one at a time…`);
        for (const f of failed) {
          try {
            add(writeTotals, await writeOne(f.id));
          } catch (e) {
            failures.push({ id: f.id, message: e.message, url: recordUrl(sampleEntity, f.id) });
          }
        }
      }

      console.log(`%cWrite: ${attempted.length} record(s), ${((Date.now() - writeStarted) / 60000).toFixed(1)} min.`,
                  "font-weight:bold");
      console.table(writeTotals);
      if (failures.length) {
        console.error(`${failures.length} record(s) failed after retry:`);
        console.table(failures);
      } else {
        console.log("No failures.");
      }
      console.log("Re-run this mode as a dry run: WouldCreate / WouldAdopt should now be 0 " +
                  "(or equal to the failures).");
    }
  } else if (actionIds.length) {
    console.log(`Dry run only. A write would act on ${actionIds.length} record(s) — set DryRun: false to write.`);
  }

  // ───────────────────────── Results ─────────────────────────
  window.ufrBackfillResult = {
    config: CONFIG, totals, samples, actionIds, sampleEntity, writeTotals, failures, attempted,
  };
  window.ufrBackfillDownloadCsv = () => {
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = ["section,counter,entity,id,url,message"];
    for (const r of sampleRows) lines.push(["sample", r.counter, r.entity, r.id, r.url, ""].map(esc).join(","));
    for (const id of actionIds) lines.push(["action", "", sampleEntity, id, recordUrl(sampleEntity, id), ""].map(esc).join(","));
    for (const f of failures) lines.push(["failure", "", sampleEntity, f.id, f.url, f.message].map(esc).join(","));
    for (const [k, n] of Object.entries(totals)) lines.push(["dry-run total", k, "", "", "", n].map(esc).join(","));
    for (const [k, n] of Object.entries(writeTotals)) lines.push(["write total", k, "", "", "", n].map(esc).join(","));
    const blob = new Blob([lines.join("\r\n")], { type: "text/csv" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `ufr-backfill-${CONFIG.Mode}-${CONFIG.DryRun ? "dryrun" : "write"}-${new Date().toISOString().slice(0, 19).replace(/:/g, "")}.csv`;
    a.click();
  };
  console.log("Results are in window.ufrBackfillResult. Run ufrBackfillDownloadCsv() to save them as CSV.");
})();
