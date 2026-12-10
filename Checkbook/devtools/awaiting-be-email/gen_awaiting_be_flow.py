"""Generates the Checkbook - Daily Awaiting BE Approval Email cloud flow JSON for solution/ARNGCheckbookExtensions.
Run on a dev machine:
    python gen_awaiting_be_flow.py <out .json>
Then rebuild the solution (devtools/build-extensions.ps1, or dotnet build -c Release in solution/ARNGCheckbookExtensions).

What the flow does (see "Proposal: Daily Awaiting BE Approval email"):
  1. Weekdays 07:00 Eastern.
  2. Lists active Turn-Ins, Realignments and State Swaps whose Approval Status is 'Awaiting BE Approval',
     oldest first by Approval Status Updated On (pagination on, so the "and X more" count is exact).
  3. Ends without sending when all three are empty.
  4. Builds one HTML table per type: first 5 rows, then one "and X more..." row; "None awaiting approval." when empty.
  5. Sends one email through Office 365 Outlook to book_AwaitingBEApprovalRecipients. While that variable is blank
     the run stops as Cancelled after building the body, so the Email_body step can be checked in run history.
"""
import json, sys, uuid

OUT_JSON = sys.argv[1]
CR_DATAVERSE = "book_awaitingbeemaildataverse"
CR_OUTLOOK = "book_awaitingbeemailoutlook"

P_ENV = "ARNG Checkbook - Environment (book_ARNGCheckbookEnvironment)"
P_TO = "Awaiting BE Approval Email - Recipients (book_AwaitingBEApprovalRecipients)"
TZ = "Eastern Standard Time"
STATUS = "Awaiting BE Approval"
CAP = 5

_n = [0]
def meta():
    _n[0] += 1
    return {"operationMetadataId": str(uuid.UUID(int=0x7A2E0000000040008000000000000000 + _n[0]))}

DV = {"connectionName": "shared_commondataserviceforapps",
      "apiId": "/providers/Microsoft.PowerApps/apis/shared_commondataserviceforapps"}
O365 = {"connectionName": "shared_office365",
        "apiId": "/providers/Microsoft.PowerApps/apis/shared_office365"}

# ---------------------------------------------------------------- HTML pieces (inline styles: Outlook ignores most <style>)
FONT = "font-family:Segoe UI,Arial,sans-serif;"
TABLE = f"border-collapse:collapse;{FONT}font-size:10pt;margin:4px 0 16px 0;"
TD = "padding:4px 10px;border:1px solid #d0d7de;"
TH = TD + "background:#f3f4f6;text-align:left;font-weight:600;"
TDR = TD + "text-align:right;"
H3 = f"{FONT}font-size:12pt;margin:16px 0 4px 0;"
NONE = f"{FONT}font-size:10pt;margin:4px 0 16px 0;color:#57606a;"

esc = lambda x: f"replace(replace(replace({x}, '&', '&amp;'), '<', '&lt;'), '>', '&gt;')"
NAME = "coalesce(item()?['book_name'], '(no name)')"
BASE = "outputs('Settings')?['baseUrl']"

def name_cell(etn, idcol):
    link = (f"concat('<a href=\"', {BASE}, 'main.aspx?etn={etn}&id=', item()?['{idcol}'], "
            f"'&pagetype=entityrecord\">', {esc(NAME)}, '</a>')")
    return f"if(empty({BASE}), {esc(NAME)}, {link})"

def money(x):
    return f"if(equals({x}, null), '', formatNumber(coalesce({x}, 0), 'C2', 'en-US'))"

WAITING = (f"formatDateTime(convertFromUtc(coalesce(item()?['book_approvalstatusupdatedon'], item()?['modifiedon']), "
           f"'{TZ}'), 'dd MMM yyyy')")
LOOKUP = lambda col: esc(f"coalesce(item()?['_{col}_value@OData.Community.Display.V1.FormattedValue'], '')")
REALIGN_AMT = ("if(greater(coalesce(item()?['book_totalamount'], 0), 0), "
               "item()?['book_totalamount'], item()?['book_newamount'])")

# Each type: (key, heading, entity set, etn, id column, extra $select, [(header, cell expr, right-aligned)])
TYPES = [
    ("TurnIns", "Turn-Ins", "book_turnins", "book_turnin", "book_turninid",
     "book_newamount",
     [("Amount", money("item()?['book_newamount']"), True)]),
    ("Realignments", "Realignments", "book_realignmentses", "book_realignments", "book_realignmentsid",
     "book_totalamount,book_newamount",
     [("Amount", money(REALIGN_AMT), True)]),
    ("StateSwaps", "State Swaps", "book_stateswaps", "book_stateswap", "book_stateswapid",
     "_book_statea_value,_book_stateb_value",
     [("State A", LOOKUP("book_statea"), False), ("State B", LOOKUP("book_stateb"), False)]),
]

actions = {
    "Settings": {"runAfter": {}, "metadata": meta(), "type": "Compose",
        "description": "baseUrl: Checkbook URL with a trailing slash, blank = no links. recipients: ';'-separated, blank = do not send.",
        "inputs": {
            "baseUrl": (f"@if(empty(trim(coalesce(parameters('{P_ENV}'), ''))), '', "
                        f"if(endsWith(trim(parameters('{P_ENV}')), '/'), trim(parameters('{P_ENV}')), "
                        f"concat(trim(parameters('{P_ENV}')), '/')))"),
            "recipients": f"@replace(trim(coalesce(parameters('{P_TO}'), '')), ',', ';')",
            "today": f"@formatDateTime(convertFromUtc(utcNow(), '{TZ}'), 'dd MMM yyyy')"}},
}

section_names = []
for key, heading, eset, etn, idcol, extra, cols in TYPES:
    lst, rows, sec = f"List_{key}", f"Rows_{key}", f"Section_{key}"
    count = f"length(outputs('{lst}')?['body/value'])"
    ncols = 2 + len(cols)

    actions[lst] = {"runAfter": {"Settings": ["Succeeded"]}, "metadata": meta(), "type": "OpenApiConnection",
        "inputs": {"host": {**DV, "operationId": "ListRecords"},
                   "parameters": {"entityName": eset,
                                  "$select": f"{idcol},book_name,{extra},book_approvalstatusupdatedon,modifiedon",
                                  "$filter": f"statecode eq 0 and book_approvalstatus eq '{STATUS}'",
                                  "$orderby": "book_approvalstatusupdatedon asc,createdon asc"},
                   "authentication": "@parameters('$authentication')"},
        "runtimeConfiguration": {"paginationPolicy": {"minimumItemCount": 100000}}}

    cells = "".join(f", '</td><td style=\"{TDR if right else TD}\">', {expr}" for _, expr, right in cols)
    actions[rows] = {"runAfter": {lst: ["Succeeded"]}, "metadata": meta(), "type": "Select",
        "description": f"First {CAP} rows as HTML <tr> strings.",
        "inputs": {"from": f"@take(outputs('{lst}')?['body/value'], {CAP})",
                   "select": (f"@concat('<tr><td style=\"{TD}\">', {name_cell(etn, idcol)}{cells}, "
                              f"'</td><td style=\"{TD}\">', {WAITING}, '</td></tr>')")}}

    header = "".join(f"<th style=\"{TH}\">{h}</th>" for h in ["Name"] + [c[0] for c in cols] + ["Waiting since"])
    more = (f"if(greater({count}, {CAP}), concat('<tr><td colspan=\"{ncols}\" style=\"{TD}\"><em>and ', "
            f"string(sub({count}, {CAP})), ' more...</em></td></tr>'), '')")
    actions[sec] = {"runAfter": {rows: ["Succeeded"]}, "metadata": meta(), "type": "Compose",
        "inputs": (f"@concat('<h3 style=\"{H3}\">{heading}</h3>', if(equals({count}, 0), "
                   f"'<p style=\"{NONE}\"><em>None awaiting approval.</em></p>', "
                   f"concat('<table style=\"{TABLE}\"><tr>{header}</tr>', join(body('{rows}'), ''), {more}, '</table>')))")}
    section_names.append(sec)

cnt = lambda k: f"length(outputs('List_{k}')?['body/value'])"
actions["Totals"] = {"runAfter": {s: ["Succeeded"] for s in section_names}, "metadata": meta(), "type": "Compose",
    "inputs": {"turnIns": f"@{cnt('TurnIns')}", "realignments": f"@{cnt('Realignments')}",
               "stateSwaps": f"@{cnt('StateSwaps')}",
               "total": f"@add(add({cnt('TurnIns')}, {cnt('Realignments')}), {cnt('StateSwaps')})"}}

actions["Stop_if_nothing_waiting"] = {"runAfter": {"Totals": ["Succeeded"]}, "metadata": meta(), "type": "If",
    "expression": {"and": [{"equals": ["@outputs('Totals')?['total']", 0]}]},
    "actions": {"Nothing_waiting": {"runAfter": {}, "metadata": meta(), "type": "Terminate",
                                    "inputs": {"runStatus": "Succeeded"}}},
    "else": {"actions": {}}}

actions["Email_body"] = {"runAfter": {"Stop_if_nothing_waiting": ["Succeeded"]}, "metadata": meta(), "type": "Compose",
    "inputs": (f"<div style=\"{FONT}font-size:11pt;color:#1f2328;\">"
               "<p>Good Morning,</p>"
               "<p>There are Turn-Ins, Realignments and State Swaps awaiting approval.</p>"
               + "".join(f"@{{outputs('{s}')}}" for s in section_names) +
               "<p>Thank you very much</p></div>")}

actions["Send_if_recipients_set"] = {"runAfter": {"Email_body": ["Succeeded"]}, "metadata": meta(), "type": "If",
    "description": "Recipients are still being decided. While the variable is blank the run ends Cancelled without sending.",
    "expression": {"and": [{"not": {"equals": ["@empty(outputs('Settings')?['recipients'])", True]}}]},
    "actions": {"Send_email": {"runAfter": {}, "metadata": meta(), "type": "OpenApiConnection",
        "inputs": {"host": {**O365, "operationId": "SendEmailV2"},
                   "parameters": {"emailMessage/To": "@outputs('Settings')?['recipients']",
                                  "emailMessage/Subject": "Checkbook - Awaiting BE Approval - @{outputs('Settings')?['today']}",
                                  "emailMessage/Body": "@{outputs('Email_body')}",
                                  "emailMessage/Importance": "Normal"},
                   "authentication": "@parameters('$authentication')"}}},
    "else": {"actions": {"No_recipients_set": {"runAfter": {}, "metadata": meta(), "type": "Terminate",
                                               "inputs": {"runStatus": "Cancelled"}}}}}

conn = lambda api, ref: {"runtimeSource": "embedded", "connection": {"connectionReferenceLogicalName": ref},
                         "api": {"name": api}}
flow = {"properties": {
    "connectionReferences": {"shared_commondataserviceforapps": conn("shared_commondataserviceforapps", CR_DATAVERSE),
                             "shared_office365": conn("shared_office365", CR_OUTLOOK)},
    "definition": {
        "$schema": "https://schema.management.azure.com/providers/Microsoft.Logic/schemas/2016-06-01/workflowdefinition.json#",
        "contentVersion": "1.0.0.0",
        "parameters": {
            "$connections": {"defaultValue": {}, "type": "Object"},
            "$authentication": {"defaultValue": {}, "type": "SecureObject"},
            P_ENV: {"defaultValue": "https://arngcheckbookdev.crm.appsplatform.us/", "type": "String",
                    "metadata": {"schemaName": "book_ARNGCheckbookEnvironment", "description": "Environment Org"}},
            P_TO: {"defaultValue": "", "type": "String",
                   "metadata": {"schemaName": "book_AwaitingBEApprovalRecipients",
                                "description": "Who receives the daily Awaiting BE Approval email. Addresses separated by ; or ,"}}},
        "triggers": {"Recurrence": {"metadata": meta(), "type": "Recurrence",
            "recurrence": {"frequency": "Week", "interval": 1, "timeZone": TZ, "startTime": "2026-12-14T07:00:00",
                           "schedule": {"weekDays": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
                                        "hours": ["7"], "minutes": [0]}}}},
        "actions": actions},
    "templateName": ""},
    "schemaVersion": "1.0.0.0"}

with open(OUT_JSON, "w", encoding="utf-8", newline="\r\n") as f:
    json.dump(flow, f, indent=2, ensure_ascii=False)
print("actions:", len(actions))
