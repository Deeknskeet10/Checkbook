/*
 * Creates the request parameters and response properties of the
 * book_GenerateUnfundedRequests Custom API (the Custom API row itself must exist first,
 * with Plugin Type = Checkbook.Plugins.UnfundedRequests.GenerateUnfundedRequestsPlugin).
 *
 * Browser console, on any page of the target environment's app. Only creates what is
 * missing — safe to run again. Prints the final parameter list.
 */
(async () => {
  const SOLUTION = "";   // optional: your solution's unique name, so the new rows land in it
  const base = `${location.origin}/api/data/v9.2`;
  const h = { Accept: "application/json", "Content-Type": "application/json", "OData-Version": "4.0", "OData-MaxVersion": "4.0" };
  if (SOLUTION) h["MSCRM.SolutionUniqueName"] = SOLUTION;
  const json = async (r) => {
    const b = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(b?.error?.message || r.status);
    return b;
  };

  const load = async () => (await json(await fetch(
    `${base}/customapis?$select=customapiid&$filter=uniquename eq 'book_GenerateUnfundedRequests'` +
    `&$expand=CustomAPIRequestParameters($select=uniquename,type,isoptional),CustomAPIResponseProperties($select=uniquename,type)`,
    { headers: h }))).value[0];

  const api = await load();
  if (!api) return console.error("Custom API book_GenerateUnfundedRequests not found — create it first.");
  const haveReq = new Set(api.CustomAPIRequestParameters.map((p) => p.uniquename));
  const haveRes = new Set(api.CustomAPIResponseProperties.map((p) => p.uniquename));
  const bind = { "CustomAPIId@odata.bind": `/customapis(${api.customapiid})` };

  // type: 0 Boolean, 7 Integer, 10 String
  const requests = [
    { uniquename: "Mode",       type: 10, isoptional: false },
    { uniquename: "DryRun",     type: 0,  isoptional: true },
    { uniquename: "RecordId",   type: 10, isoptional: true },
    { uniquename: "FiscalYear", type: 7,  isoptional: true },
    { uniquename: "PageSize",   type: 7,  isoptional: true },
    { uniquename: "NextToken",  type: 10, isoptional: true },
  ];
  const responses = [
    { uniquename: "Summary",   type: 10 },
    { uniquename: "NextToken", type: 10 },
  ];

  for (const p of requests) {
    if (haveReq.has(p.uniquename)) { console.log(`request ${p.uniquename}: already there`); continue; }
    await json(await fetch(`${base}/customapirequestparameters`, { method: "POST", headers: h,
      body: JSON.stringify({ ...p, name: p.uniquename, displayname: p.uniquename, description: p.uniquename, ...bind }) }));
    console.log(`request ${p.uniquename}: created`);
  }
  for (const p of responses) {
    if (haveRes.has(p.uniquename)) { console.log(`response ${p.uniquename}: already there`); continue; }
    await json(await fetch(`${base}/customapiresponseproperties`, { method: "POST", headers: h,
      body: JSON.stringify({ ...p, name: p.uniquename, displayname: p.uniquename, description: p.uniquename, ...bind }) }));
    console.log(`response ${p.uniquename}: created`);
  }

  const after = await load();
  console.table(after.CustomAPIRequestParameters.map((p) => ({ request: p.uniquename, type: p.type, optional: p.isoptional })));
  console.table(after.CustomAPIResponseProperties.map((p) => ({ response: p.uniquename, type: p.type })));
  console.log("Done. Reload the app tab (the API metadata is cached) before running ufr-backfill-console.js.");
})();
