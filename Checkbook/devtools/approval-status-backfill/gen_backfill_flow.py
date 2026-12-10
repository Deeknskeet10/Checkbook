"""Generates the Checkbook - Backfill Approval Status cloud flow JSON for solution/ARNGCheckbookApprovalStatusBackfill.
Run on a dev machine: python gen_backfill_flow.py <out .json> book_approvalstatusbackfilldataverse
Then rebuild the solution (dotnet build -c Release in solution/ARNGCheckbookApprovalStatusBackfill)."""
import json, sys, uuid

OUT_JSON, CONNREF = sys.argv[1], sys.argv[2]

# ---------------------------------------------------------------- shared filter pieces
NT = lambda c: f"({c} eq false or {c} eq null)"          # not true (null-safe)
NOT0 = lambda c: f"({c} eq null or {c} ne 0)"            # not Approved(0), null-safe
OK = lambda c: f"({c} eq null or {c} eq 0)"              # not Denied(1), null-safe

# ---- Turn-In (mirrors TurnInApprovalProcessApp chain + currentOf)
ITEMS = "book_turninitems_Turnin_book_turnin"
T_ND = "(book_turninstatus eq null or book_turninstatus ne 3)"
T_NEW = "book_fiscalyear ge 2027"
T_LEG = "(book_fiscalyear eq null or book_fiscalyear lt 2027)"
T_NAT = (f"{T_NEW} and (book_origin eq null or book_origin ne 1)"
         f" and {ITEMS}/any(i: i/statecode eq 0 and i/_book_requirementfunding_value ne null)"
         f" and {ITEMS}/all(i: i/statecode ne 0 or i/_book_prioritization_value eq null)")
T_STATE = (f"{T_NEW} and (book_origin eq 1"
           f" or {ITEMS}/any(i: i/statecode eq 0 and i/_book_prioritization_value ne null)"
           f" or {ITEMS}/all(i: i/statecode ne 0 or i/_book_requirementfunding_value eq null))")
SA = "book_stateapproved"
turnin_rules = [
    ("Denied (still active)", "statecode eq 0 and book_turninstatus eq 3", "Denied", "modifiedon"),
    ("National: Awaiting BE", f"statecode eq 0 and {T_ND} and {T_NAT} and {SA} eq true and book_ridecision eq 0 and book_csordecision eq 0 and {NT('book_beapproved')}", "Awaiting BE Approval", "book_csordecisionon"),
    ("National: Awaiting CSOR", f"statecode eq 0 and {T_ND} and {T_NAT} and {SA} eq true and book_ridecision eq 0 and {NOT0('book_csordecision')}", "Awaiting CSOR Approval", "book_ridecisionon"),
    ("National: Awaiting RI", f"statecode eq 0 and {T_ND} and {T_NAT} and {SA} eq true and {NOT0('book_ridecision')}", "Awaiting RI Approval", "modifiedon"),
    ("National: Awaiting NPM Submission", f"statecode eq 0 and {T_ND} and {T_NAT} and {NT(SA)}", "Awaiting NPM Submission", "createdon"),
    ("State: Awaiting BE", f"statecode eq 0 and {T_ND} and {T_STATE} and {SA} eq true and {NT('book_beapproved')}", "Awaiting BE Approval", "modifiedon"),
    ("State: Awaiting State Submission", f"statecode eq 0 and {T_ND} and {T_STATE} and {NT(SA)}", "Awaiting State Submission", "createdon"),
    ("FY26: Awaiting BE", f"statecode eq 0 and {T_ND} and {T_LEG} and {SA} eq true and book_requiresbeapproval eq true and {NT('book_beapproved')}", "Awaiting BE Approval", "modifiedon"),
    ("FY26: Awaiting State Approval", f"statecode eq 0 and {T_ND} and {T_LEG} and {NT(SA)}", "Awaiting State Approval", "createdon"),
]
turnin_done = [
    ("Completed: Approved", f"statecode eq 1 and (book_turninstatus eq 2 or ((book_turninstatus eq null or book_turninstatus eq 0) and {SA} eq true))", "Approved", "modifiedon"),
    ("Completed: Denied", f"statecode eq 1 and (book_turninstatus eq 3 or ((book_turninstatus eq null or book_turninstatus eq 0) and {NT(SA)}))", "Denied", "modifiedon"),
]

# ---- Realignment (mirrors RealignmentApprovalProcessApp shapeOf + progressOf)
MODE = "book_realignmententrymode"
DP, CP = "_book_debitedprioritization_value", "_book_creditedprioritization_value"
R_NAT = f"(({MODE} ne null and {MODE} ne 0) or ({MODE} eq null and ({DP} eq null or {CP} eq null)))"
R_ST = f"({MODE} eq 0 or ({MODE} eq null and {DP} ne null and {CP} ne null))"
R_CROSS = (f"(({MODE} ne null and {NT('book_allsamefundsag')})"
           f" or ({MODE} eq null and {NT('book_samefundandsag')}))")
R_BUILT = (f"({MODE} ne null or {DP} ne null or {CP} ne null"
           " or _book_newdebitedloa_value ne null or _book_newcreditedloa_value ne null)")
R_NEW = "book_newfiscalyear gt 2026"
R_LEG = "(book_newfiscalyear eq null or book_newfiscalyear le 2026)"
S, B, R, C = "book_newstateapproved", "book_bedecision", "book_ridecision", "book_csordecision"
R_DEN = f"({S} eq 1 or {B} eq 1 or {R} eq 1 or {C} eq 1)"
R_ND = f"{OK(S)} and {OK(B)} and {OK(R)} and {OK(C)}"
realign_rules = [
    ("Denied (still active)", f"statecode eq 0 and {R_DEN}", "Denied", "modifiedon"),
    ("National: Awaiting BE", f"statecode eq 0 and {R_ND} and {R_NAT} and {R_NEW} and {R_CROSS} and {R} eq 0 and {C} eq 0 and {B} eq null", "Awaiting BE Approval", "book_csordecisionon"),
    ("National: Awaiting CSOR", f"statecode eq 0 and {R_ND} and {R_NAT} and {R_NEW} and {R} eq 0 and {C} eq null", "Awaiting CSOR Approval", "book_ridecisionon"),
    ("National: Awaiting RI", f"statecode eq 0 and {R_ND} and {R_NAT} and {R_NEW} and {R_BUILT} and {R} eq null", "Awaiting RI Approval", "createdon"),
    ("FY26 National: Awaiting NPM Concurrence", f"statecode eq 0 and {R_ND} and {R_NAT} and {R_LEG} and {R_BUILT} and {B} eq null", "Awaiting NPM Concurrence", "createdon"),
    ("State: Awaiting BE", f"statecode eq 0 and {R_ND} and {R_ST} and {R_CROSS} and {S} eq 0 and {B} eq null", "Awaiting BE Approval", "book_newstateapprovedon"),
    ("State: Awaiting State Approval", f"statecode eq 0 and {R_ND} and {R_ST} and {S} eq null", "Awaiting State Approval", "createdon"),
]
realign_done = [
    ("Completed: Denied", f"statecode eq 1 and {R_DEN}", "Denied", "modifiedon"),
    ("Completed: Approved", f"statecode eq 1 and {R_ND}", "Approved", "modifiedon"),
]

# ---- State Swap (mirrors StateSwapApprovalProcessApp stageOf + needsBE)
A_, B_ = "book_stateaapproved", "book_statebapproved"
W_ND = NT("book_denied")
W_NEEDSBE = "(book_crosssag eq true or book_newfiscalyear eq null or book_newfiscalyear le 2026)"
swap_rules = [
    ("Denied", "statecode eq 0 and book_denied eq true", "Denied", "modifiedon", ""),
    ("Awaiting BE", f"statecode eq 0 and {W_ND} and {A_} eq true and {B_} eq true and {W_NEEDSBE} and {NT('book_beapproved')}", "Awaiting BE Approval", "book_stateaapprovedon", "book_statebapprovedon"),
    ("Awaiting State B (A approved)", f"statecode eq 0 and {W_ND} and {A_} eq true and {NT(B_)}", "Awaiting {B} Approval", "book_stateaapprovedon", ""),
    ("Awaiting State A (B approved)", f"statecode eq 0 and {W_ND} and {NT(A_)} and {B_} eq true", "Awaiting {A} Approval", "book_statebapprovedon", ""),
    ("Awaiting State A (none approved)", f"statecode eq 0 and {W_ND} and {NT(A_)} and {NT(B_)}", "Awaiting {A} Approval", "createdon", ""),
]
swap_done = [
    ("Completed: Approved", "statecode eq 1", "Approved", "modifiedon", ""),
]

def rules_json(active, done):
    out = []
    for completed, rows in ((False, active), (True, done)):
        for r in rows:
            name, flt, status, stamp = r[:4]
            out.append({"rule": name, "completed": completed, "status": status,
                        "stamp": stamp, "stamp2": r[4] if len(r) > 4 else "", "filter": flt})
    return out

TABLES = [
    # key, label, entity set, primary key, $select, rules
    ("TurnIn", "Turn-In", "book_turnins", "book_turninid",
     "book_turninid,book_name,createdon,modifiedon,book_ridecisionon,book_csordecisionon",
     rules_json(turnin_rules, turnin_done)),
    ("Realignment", "Realignment", "book_realignmentses", "book_realignmentsid",
     "book_realignmentsid,book_name,createdon,modifiedon,book_newstateapprovedon,book_ridecisionon,book_csordecisionon",
     rules_json(realign_rules, realign_done)),
    ("StateSwap", "State Swap", "book_stateswaps", "book_stateswapid",
     "book_stateswapid,book_name,createdon,modifiedon,book_stateaapprovedon,book_statebapprovedon,_book_statea_value,_book_stateb_value",
     rules_json(swap_rules, swap_done)),
]

DV = {"connectionName": "shared_commondataserviceforapps",
      "apiId": "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps"}
meta = lambda: {"operationMetadataId": str(uuid.UUID(int=hash_id()))}
_n = [0]
def hash_id():
    _n[0] += 1
    return 0x6B1F0000000040008000000000000000 + _n[0]

DRY = "triggerBody()?['boolean']"
INCLUDE_DONE = "triggerBody()?['boolean_1']"

actions = {
    "Initialize_Report": {"runAfter": {}, "metadata": meta(), "type": "InitializeVariable",
        "inputs": {"variables": [{"name": "Report", "type": "array", "value": []}]}},
    "Initialize_Failures": {"runAfter": {"Initialize_Report": ["Succeeded"]}, "metadata": meta(), "type": "InitializeVariable",
        "inputs": {"variables": [{"name": "Failures", "type": "array", "value": []}]}},
    "Initialize_RuleFailures": {"runAfter": {"Initialize_Failures": ["Succeeded"]}, "metadata": meta(), "type": "InitializeVariable",
        "inputs": {"variables": [{"name": "RuleFailures", "type": "integer", "value": 0}]}},
}
prev = ("Initialize_RuleFailures", ["Succeeded"])

for key, label, eset, pk, select, rules in TABLES:
    rule_loop, row_loop = f"For_each_{key}_rule", f"For_each_{key}"
    lst, upd = f"List_{key}_rows", f"Update_{key}"
    rule, row = f"items('{rule_loop}')", f"items('{row_loop}')"
    if any(r["stamp2"] for r in rules):
        stamp = (f"@if(empty({rule}?['stamp2']), coalesce({row}?[{rule}?['stamp']], {row}?['modifiedon']), "
                 f"if(greater(ticks(coalesce({row}?[{rule}?['stamp2']], '1900-01-01T00:00:00Z')), "
                 f"ticks(coalesce({row}?[{rule}?['stamp']], '1900-01-01T00:00:00Z'))), "
                 f"{row}?[{rule}?['stamp2']], coalesce({row}?[{rule}?['stamp']], {row}?['modifiedon'])))")
        status = (f"@replace(replace({rule}?['status'], '{{A}}', coalesce({row}?['_book_statea_value@OData.Community.Display.V1.FormattedValue'], 'State A')), "
                  f"'{{B}}', coalesce({row}?['_book_stateb_value@OData.Community.Display.V1.FormattedValue'], 'State B'))")
    else:
        stamp = f"@coalesce({row}?[{rule}?['stamp']], {row}?['modifiedon'])"
        status = f"@{rule}?['status']"
    matched = f"length(coalesce(body('{lst}')?['value'], json('[]')))"

    actions[f"{key}_rules"] = {"runAfter": {prev[0]: prev[1]}, "metadata": meta(), "type": "Compose",
        "description": f"{label} rules: each filter is paired with the Approval Status it sets. "
                       "No record matches two rules. 'completed' rules run only when Include completed records = Yes.",
        "inputs": rules}
    actions[f"Pick_{key}_rules"] = {"runAfter": {f"{key}_rules": ["Succeeded"]}, "metadata": meta(), "type": "Query",
        "inputs": {"from": f"@outputs('{key}_rules')",
                   "where": f"@or(equals(item()?['completed'], false), equals({INCLUDE_DONE}, true))"}}
    actions[rule_loop] = {
        "foreach": f"@body('Pick_{key}_rules')",
        "runAfter": {f"Pick_{key}_rules": ["Succeeded"]}, "metadata": meta(), "type": "Foreach",
        "runtimeConfiguration": {"concurrency": {"repetitions": 1}},
        "actions": {
            f"Reset_{key}_rule_failures": {"runAfter": {}, "metadata": meta(), "type": "SetVariable",
                "inputs": {"name": "RuleFailures", "value": 0}},
            lst: {"runAfter": {f"Reset_{key}_rule_failures": ["Succeeded"]}, "metadata": meta(), "type": "OpenApiConnection",
                "inputs": {"host": dict(DV, operationId="ListRecords"),
                           "parameters": {"entityName": eset, "$select": select,
                                          "$filter": f"@{{concat('(', {rule}?['filter'], ') and book_approvalstatus eq null')}}"},
                           "authentication": "@parameters('$authentication')"},
                "runtimeConfiguration": {"paginationPolicy": {"minimumItemCount": 100000}}},
            f"Log_{key}_rule_error": {"runAfter": {lst: ["Failed", "TimedOut"]}, "metadata": meta(), "type": "AppendToArrayVariable",
                "inputs": {"name": "Failures", "value": {"table": label, "rule": f"@{rule}?['rule']", "record": "(whole rule)",
                                                         "error": f"@{{body('{lst}')?['error']?['message']}}"}}},
            f"Update_{key}_unless_dry_run": {"runAfter": {lst: ["Succeeded"]}, "metadata": meta(), "type": "If",
                "expression": {"and": [{"not": {"equals": [f"@{DRY}", True]}}]},
                "actions": {row_loop: {
                    "foreach": f"@body('{lst}')?['value']", "runAfter": {}, "metadata": meta(), "type": "Foreach",
                    "runtimeConfiguration": {"concurrency": {"repetitions": 1}},
                    "actions": {
                        upd: {"runAfter": {}, "metadata": meta(), "type": "OpenApiConnection",
                            "inputs": {"host": dict(DV, operationId="UpdateOnlyRecord"),
                                       "parameters": {"entityName": eset, "recordId": f"@{row}?['{pk}']",
                                                      "item/book_approvalstatus": status,
                                                      "item/book_approvalstatusupdatedon": stamp},
                                       "authentication": "@parameters('$authentication')"}},
                        f"Log_{key}_failure": {"runAfter": {upd: ["Failed", "TimedOut"]}, "metadata": meta(), "type": "AppendToArrayVariable",
                            "inputs": {"name": "Failures", "value": {"table": label, "rule": f"@{rule}?['rule']",
                                                                     "record": f"@{{{row}?['book_name']}} (@{{{row}?['{pk}']}})",
                                                                     "error": f"@{{body('{upd}')?['error']?['message']}}"}}},
                        f"Count_{key}_failure": {"runAfter": {f"Log_{key}_failure": ["Succeeded"]}, "metadata": meta(),
                            "type": "IncrementVariable", "inputs": {"name": "RuleFailures", "value": 1}},
                    }}},
                "else": {"actions": {}}},
            f"Report_{key}_rule": {"runAfter": {f"Update_{key}_unless_dry_run": ["Succeeded", "Failed", "Skipped"],
                                                 f"Log_{key}_rule_error": ["Succeeded", "Skipped"]},
                "metadata": meta(), "type": "AppendToArrayVariable",
                "inputs": {"name": "Report", "value": {
                    "table": label, "rule": f"@{rule}?['rule']", "status": f"@{rule}?['status']",
                    "matched": f"@{matched}",
                    "updated": f"@if(equals({DRY}, true), 0, sub({matched}, variables('RuleFailures')))",
                    "failed": "@variables('RuleFailures')"}}},
        }}
    prev = (rule_loop, ["Succeeded", "Failed"])

actions["Summary"] = {"runAfter": {prev[0]: prev[1]}, "metadata": meta(), "type": "Compose",
    "inputs": {"dryRun": f"@{DRY}", "includeCompletedRecords": f"@{INCLUDE_DONE}",
               "rules": "@variables('Report')", "failures": "@variables('Failures')"}}
actions["Stop_if_anything_failed"] = {"runAfter": {"Summary": ["Succeeded"]}, "metadata": meta(), "type": "If",
    "expression": {"and": [{"greater": ["@length(variables('Failures'))", 0]}]},
    "actions": {"Some_records_were_not_updated": {"runAfter": {}, "metadata": meta(), "type": "Terminate",
        "inputs": {"runStatus": "Failed", "runError": {"code": "BackfillFailures",
            "message": "@{length(variables('Failures'))} item(s) could not be updated. Open the Summary step for the list."}}}},
    "else": {"actions": {}}}

flow = {"properties": {
    "connectionReferences": {"shared_commondataserviceforapps": {
        "runtimeSource": "embedded",
        "connection": {"connectionReferenceLogicalName": CONNREF},
        "api": {"name": "shared_commondataserviceforapps"}}},
    "definition": {
        "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
        "contentVersion": "1.0.0.0",
        "parameters": {"$connections": {"defaultValue": {}, "type": "Object"},
                       "$authentication": {"defaultValue": {}, "type": "SecureObject"}},
        "triggers": {"manual": {"metadata": meta(), "type": "Request", "kind": "Button",
            "inputs": {"schema": {"type": "object", "properties": {
                "boolean": {"title": "Dry run", "type": "boolean", "x-ms-dynamically-added": True,
                            "description": "Yes = count what would change and change nothing. Run this first.",
                            "x-ms-content-hint": "BOOLEAN"},
                "boolean_1": {"title": "Include completed records", "type": "boolean", "x-ms-dynamically-added": True,
                              "description": "Yes = also fill Approved / Denied on inactive records.",
                              "x-ms-content-hint": "BOOLEAN"}},
                "required": ["boolean", "boolean_1"]}}}},
        "actions": actions},
    "templateName": ""},
    "schemaVersion": "1.0.0.0"}

with open(OUT_JSON, "w", encoding="utf-8", newline="\r\n") as f:
    json.dump(flow, f, indent=2, ensure_ascii=False)
print("rules:", {t[0]: len(t[5]) for t in TABLES})
