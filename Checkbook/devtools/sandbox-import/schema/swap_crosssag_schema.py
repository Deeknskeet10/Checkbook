#!/usr/bin/env python3
"""State Swap approval by SAG (2026-12-10) — schema + step registration in the sandbox.
Idempotent. See docs/StateSwap-FY27-Redesign.md §5a and Plugins/REGISTRATION-TODO.md.

A FY27+ swap whose parts all land on the SAG they are sent from approves State A -> State B
(State B's approval posts it); a swap with any part crossing SAG keeps State A -> State B -> BE.

Creates / changes:
  - book_stateswap.book_crosssag  (Yes/No, default No) — written by SwapRollupPlugin, read by the
    StateSwapApprovalProcess stepper. Must exist BEFORE the new Checkbook_Plugins.dll is pushed:
    SwapRollupPlugin writes it on every part save.
  - book_stateswap statuscode 2 relabelled "BE Approved" -> "Approved" (same-SAG swaps end there
    without BE).
  - SwapApprovalPlugin   Update of book_stateswap: filtering attributes + book_stateaapproved,
    book_statebapproved (the second state approval posts a same-SAG swap).
  - SwapRollupPlugin     Update of book_swapitem: filtering attributes + the two PF lookups (picking
    a landing line refreshes book_crosssag).
  - Backfills book_crosssag on every active swap (the column defaults to No).
Must be replicated in gov (by hand — see REGISTRATION-TODO.md).

Run from Checkbook/:  direnv exec . python3 devtools/sandbox-import/schema/swap_crosssag_schema.py
"""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "data-seed"))
import dvapi

SOLUTION = "ARNGCheckbook"
SOL_HDR = {"MSCRM.SolutionUniqueName": SOLUTION}
SWAP, SI = "book_stateswap", "book_swapitem"
NS = "Checkbook.Plugins.StateSwaps."


def L(text):
    return {"@odata.type": "Microsoft.Dynamics.CRM.Label",
            "LocalizedLabels": [{"@odata.type": "Microsoft.Dynamics.CRM.LocalizedLabel",
                                 "Label": text, "LanguageCode": 1033}]}


def exists_attr(entity, attr):
    try:
        dvapi.get(f"EntityDefinitions(LogicalName='{entity}')/Attributes(LogicalName='{attr}')?$select=LogicalName")
        return True
    except Exception:
        return False


# ---------------------------------------------------------------- book_crosssag
print("book_stateswap.book_crosssag:")
if exists_attr(SWAP, "book_crosssag"):
    print("  exists")
else:
    dvapi._req("POST", f"EntityDefinitions(LogicalName='{SWAP}')/Attributes", {
        "@odata.type": "Microsoft.Dynamics.CRM.BooleanAttributeMetadata",
        "SchemaName": "book_CrossSag", "AttributeType": "Boolean",
        "AttributeTypeName": {"Value": "BooleanType"},
        "RequiredLevel": {"Value": "None"}, "DisplayName": L("Crosses SAG"),
        "Description": L("Yes when a part lands on a different SAG than it is sent from; BE approval is "
                         "then required. Maintained by SwapRollupPlugin."),
        "DefaultValue": False,
        "OptionSet": {"@odata.type": "Microsoft.Dynamics.CRM.BooleanOptionSetMetadata",
                      "TrueOption": {"Value": 1, "Label": L("Yes")},
                      "FalseOption": {"Value": 0, "Label": L("No")}}}, SOL_HDR)
    print("  + bool book_CrossSag")

# ---------------------------------------------------------------- statuscode 2 label
print("book_stateswap statuscode 2:")
status = dvapi.get(f"EntityDefinitions(LogicalName='{SWAP}')/Attributes(LogicalName='statuscode')/"
                   "Microsoft.Dynamics.CRM.StatusAttributeMetadata?$select=LogicalName&$expand=OptionSet")
opt = next((o for o in status["OptionSet"]["Options"] if o["Value"] == 2), None)
if opt is None:
    raise SystemExit("statuscode 2 not found on book_stateswap")
label = ((opt.get("Label") or {}).get("UserLocalizedLabel") or {}).get("Label")
if label == "Approved":
    print("  already 'Approved'")
else:
    dvapi.action("UpdateOptionValue", {
        "EntityLogicalName": SWAP, "AttributeLogicalName": "statuscode", "Value": 2,
        "Label": L("Approved"), "MergeLabels": True, "SolutionUniqueName": SOLUTION})
    print("  '%s' -> 'Approved'" % label)


# ---------------------------------------------------------------- step filters
def msg_filter(message, entity):
    mid = dvapi.query("sdkmessages", **{"$select": "sdkmessageid", "$filter": "name eq '%s'" % message})[0]["sdkmessageid"]
    r = dvapi.query("sdkmessagefilters", **{
        "$select": "sdkmessagefilterid",
        "$filter": "primaryobjecttypecode eq '%s' and _sdkmessageid_value eq %s" % (entity, mid)})
    return r[0]["sdkmessagefilterid"]


def add_filter_attrs(typename, message, entity, extra):
    print("%s (%s of %s):" % (typename.rsplit(".", 1)[1], message, entity))
    t = dvapi.query("plugintypes", **{"$select": "plugintypeid", "$filter": "typename eq '%s'" % typename})
    if not t:
        raise SystemExit("plugin type not registered: " + typename)
    steps = dvapi.query("sdkmessageprocessingsteps", **{
        "$select": "sdkmessageprocessingstepid,filteringattributes",
        "$filter": "_eventhandler_value eq %s and _sdkmessagefilterid_value eq %s"
                   % (t[0]["plugintypeid"], msg_filter(message, entity))})
    if not steps:
        raise SystemExit("step not found: %s %s of %s" % (typename, message, entity))
    for s in steps:
        have = [a for a in (s.get("filteringattributes") or "").split(",") if a]
        if not have:
            print("  no filter (fires on every update) — left as is"); continue
        new = ",".join(have + [a for a in extra if a not in have])
        if new == ",".join(have):
            print("  filter already has", ", ".join(extra)); continue
        dvapi.patch("sdkmessageprocessingsteps", s["sdkmessageprocessingstepid"], {"filteringattributes": new})
        print("  filter ->", new)


add_filter_attrs(NS + "SwapApprovalPlugin", "Update", SWAP, ["book_stateaapproved", "book_statebapproved"])
add_filter_attrs(NS + "SwapRollupPlugin", "Update", SI,
                 ["book_debitprioritizationfunding", "book_creditprioritizationfunding"])

# ---------------------------------------------------------------- publish
print("publishing...")
dvapi.action("PublishXml", {"ParameterXml": "<importexportxml><entities><entity>%s</entity></entities></importexportxml>" % SWAP})


# ---------------------------------------------------------------- backfill open swaps
# The column defaults to No, so an open swap that crosses SAG would show only two steps until a
# part is saved again (and approved swaps' parts are locked). Mirror SwapRules.CrossesSag here:
# FY26 -> Yes; else any placed part whose two LOAs differ in SAG (no SAG on either -> compare PG,
# provisional; neither comparable -> Yes).
_loa_of_pf = {}
def loa_keys(pf):
    if pf not in _loa_of_pf:
        rf = dvapi.get("book_prioritizationfundings(%s)?$select=_book_requirementfunding_value" % pf).get(
            "_book_requirementfunding_value")
        loa = rf and dvapi.get("book_requirementfundings(%s)?$select=_book_lineofaccounting_value" % rf).get(
            "_book_lineofaccounting_value")
        row = loa and dvapi.get("book_fundinglines(%s)?$select=_book_sag_value,_book_pg_value" % loa) or {}
        _loa_of_pf[pf] = (row.get("_book_sag_value"), row.get("_book_pg_value"))
    return _loa_of_pf[pf]


def crosses(debit, credit):
    (ds, dp), (cs, cp) = loa_keys(debit), loa_keys(credit)
    if ds and cs: return ds != cs
    if dp and cp: return dp != cp
    return True


print("backfill book_crosssag on active swaps:")
for s in dvapi.query("book_stateswaps", **{"$select": "book_stateswapid,book_name,book_newfiscalyear,book_crosssag",
                                           "$filter": "statecode eq 0"}):
    fy = s.get("book_newfiscalyear")
    if fy is None or fy % 100 <= 26:
        want = True
    else:
        items = dvapi.query("book_swapitems", **{
            "$select": "_book_debitprioritizationfunding_value,_book_creditprioritizationfunding_value",
            "$filter": "_book_stateswap_value eq %s and statecode eq 0" % s["book_stateswapid"]})
        want = any(crosses(i["_book_debitprioritizationfunding_value"], i["_book_creditprioritizationfunding_value"])
                   for i in items
                   if i.get("_book_debitprioritizationfunding_value") and i.get("_book_creditprioritizationfunding_value"))
    if s.get("book_crosssag") != want:
        dvapi.patch("book_stateswaps", s["book_stateswapid"], {"book_crosssag": want})
        print("  %-40s -> %s" % (s.get("book_name"), "Yes" if want else "No"))
print("done.")
