import * as React from "react";
import {
  FluentProvider,
  webLightTheme,
  Badge,
  Button,
  Checkbox,
  Divider,
  Label,
  mergeClasses,
  Spinner,
  Text,
} from "@fluentui/react-components";
import { SearchPicker, SEARCH_PAGE, PickerOpt } from "./SearchPicker";
import { Banner } from "./Banner";
import { AmountBox } from "./AmountBox";
import { FigureCard } from "./FigureCard";
import {
  EMPTY_RF_FILTER,
  FundOpt,
  OPR,
  RfFilter,
  rfFilterFragment,
  searchByName,
  searchFunds,
} from "./lookups";
import {
  WebApi,
  REALIGNMENT,
  REALIGNMENT_ITEM,
  RDF_REDUCTION,
  RDF_INCREASE,
  PRIORITIZATION,
  PRIO_FUNDING,
  REQ_FUNDING,
  REQ_DETAILS,
  RD_FUNDING,
  SET,
  FV,
  ITEMS_SAVED_EVENT,
  ENTRY_MODE_OPR,
  STATECODE_ACTIVE,
  EPS,
  num,
  money,
  compactMoney,
  cleanId,
  odataString,
  useStyles,
  wipeRealignmentChildren,
} from "./shared";

/**
 * OPR entry path (FY27 §9.9): one RF -> RF move of TDP. When the debit RF's funding is
 * split across Requirement Details (RDF junctions), the part of the move Withholding
 * cannot cover must be taken out of those junctions; on the credit side the user may
 * push some or all of the landing amount into the credit Requirement's details. The
 * server (RealignmentValidator / RealignmentProcessor) enforces the same rules.
 */
export interface OprBuilderProps {
  webAPI: WebApi;
  recordId: string;
}

interface RfOpt {
  id: string;
  name: string;
  requirementId: string;
  tdp: number;
  funded: number;
  withholding: number;
}

/** One Requirement Detail line: an RDF to reduce (debit) or an RD to fund (credit). */
interface RdLine {
  id: string; // RDF id on the debit side, RD id on the credit side
  item: string;
  tdc: string;
  mdep: string;
  name: string;
  funded: number; // current funded on this RF
  validated: number;
  selected: boolean;
  amount: string;
}

interface SavedOpr {
  debitRfId: string;
  debitRfName: string;
  creditRfId: string;
  creditRfName: string;
  amount: number;
}

/** Debit and Credit Funds must agree on this many leading characters of the Fund name. */
const FUND_PREFIX_LEN = 4;

const RD_LABELS ="_book_item_value,_book_tdc_value,_book_mdep_value";
const label = (e: Record<string, unknown>, attr: string): string => (e[`_${attr}_value${FV}`] as string) ?? "";

export const OprBuilder: React.FC<OprBuilderProps> = ({ webAPI, recordId }) => {
  const styles = useStyles();

  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);
  const [saveMsg, setSaveMsg] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  const [mode, setMode] = React.useState<"view" | "edit">("edit");

  const [isActive, setIsActive] = React.useState(true);
  const [hasParentPrios, setHasParentPrios] = React.useState(false);
  const [fiscalYear, setFiscalYear] = React.useState<number | null>(null);
  // Cache of RFs the user has picked / saved (the full list is never preloaded).
  const [rfs, setRfs] = React.useState<RfOpt[]>([]);

  const [debitRfId, setDebitRfId] = React.useState("");
  const [creditRfId, setCreditRfId] = React.useState("");
  const [amount, setAmount] = React.useState("");

  const [debitPrioFunded, setDebitPrioFunded] = React.useState(false);
  const [debitLines, setDebitLines] = React.useState<RdLine[]>([]);
  const [creditOnPrioPath, setCreditOnPrioPath] = React.useState(false);
  const [creditLines, setCreditLines] = React.useState<RdLine[]>([]);

  const [saved, setSaved] = React.useState<SavedOpr | null>(null);
  const [savedReductions, setSavedReductions] = React.useState<Map<string, number>>(new Map());
  const [savedIncreases, setSavedIncreases] = React.useState<Map<string, number>>(new Map());
  const [savedLineLabels, setSavedLineLabels] = React.useState<Map<string, string>>(new Map());
  // Amounts to pre-fill when the debit/credit lines (re)load after Edit.
  const prefill = React.useRef<{ red: Map<string, number>; inc: Map<string, number> }>({
    red: new Map(),
    inc: new Map(),
  });
  const [prefillKey, setPrefillKey] = React.useState(0);

  // Narrowing filters per side: [Distributing Official] [Fund]. They only shape the RF search
  // below; they are not saved. The Requirement is found by typing into the RF box itself
  // (RF names are "{LOA}-{Requirement}").
  const [debitFilter, setDebitFilter] = React.useState<RfFilter>(EMPTY_RF_FILTER);
  const [creditFilter, setCreditFilter] = React.useState<RfFilter>(EMPTY_RF_FILTER);
  const debitScope = debitFilter;
  const creditScope = creditFilter;
  const fundPrefix = (f: RfFilter): string => (f.fund ? f.fund.fundName.trim().slice(0, FUND_PREFIX_LEN) : "");
  const debitFundPrefix = fundPrefix(debitFilter);
  const creditFundPrefix = fundPrefix(creditFilter);

  const debitRf = rfs.find((r) => r.id === debitRfId) ?? null;
  const creditRf = rfs.find((r) => r.id === creditRfId) ?? null;

  // ---- header + RF candidates ------------------------------------------------
  React.useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    void (async () => {
      try {
        const r = await webAPI.retrieveRecord(
          REALIGNMENT,
          recordId,
          "?$select=statecode,book_newfiscalyear,book_fiscalyear," +
            "_book_debitedprioritization_value,_book_creditedprioritization_value"
        );
        if (cancelled) return;
        setIsActive(num(r.statecode) === STATECODE_ACTIVE);
        setHasParentPrios(!!r._book_debitedprioritization_value || !!r._book_creditedprioritization_value);
        const fyRaw = r.book_newfiscalyear ?? r.book_fiscalyear;
        setFiscalYear(fyRaw == null ? null : num(fyRaw));

        // Saved OPR rows (items with a debit RF) for the summary + Edit pre-fill.
        const [items, reds, incs] = await Promise.all([
          webAPI.retrieveMultipleRecords(
            REALIGNMENT_ITEM,
            "?$select=book_newamount,_book_debitrequirementfunding_value,_book_creditrequirementfunding_value" +
              `&$filter=_book_realignment_value eq ${recordId} and statecode eq ${STATECODE_ACTIVE}` +
              " and _book_debitrequirementfunding_value ne null"
          ),
          webAPI.retrieveMultipleRecords(
            RDF_REDUCTION,
            "?$select=book_newamount,_book_requirementdetailfunding_value" +
              `&$filter=_book_realignment_value eq ${recordId} and statecode eq ${STATECODE_ACTIVE}` +
              `&$expand=book_RequirementDetailFunding($select=_book_requirementdetail_value)`
          ),
          webAPI.retrieveMultipleRecords(
            RDF_INCREASE,
            "?$select=book_newamount,_book_requirementdetail_value" +
              `&$filter=_book_realignment_value eq ${recordId} and statecode eq ${STATECODE_ACTIVE}`
          ),
        ]);
        if (cancelled) return;
        const it = items.entities[0];
        setSaved(
          it
            ? {
                debitRfId: cleanId(it._book_debitrequirementfunding_value),
                debitRfName: (it[`_book_debitrequirementfunding_value${FV}`] as string) ?? "(RF)",
                creditRfId: cleanId(it._book_creditrequirementfunding_value),
                creditRfName: (it[`_book_creditrequirementfunding_value${FV}`] as string) ?? "(RF)",
                amount: num(it.book_newamount),
              }
            : null
        );
        const labels = new Map<string, string>();
        const red = new Map<string, number>();
        for (const e of reds.entities) {
          const id = cleanId(e._book_requirementdetailfunding_value);
          red.set(id, num(e.book_newamount));
          const rdf = e.book_RequirementDetailFunding as Record<string, unknown> | undefined;
          labels.set(id, (rdf?.[`_book_requirementdetail_value${FV}`] as string) ?? "(detail)");
        }
        const inc = new Map<string, number>();
        for (const e of incs.entities) {
          const id = cleanId(e._book_requirementdetail_value);
          inc.set(id, num(e.book_newamount));
          labels.set(id, (e[`_book_requirementdetail_value${FV}`] as string) ?? "(detail)");
        }
        setSavedReductions(red);
        setSavedIncreases(inc);
        setSavedLineLabels(labels);
        if (it) setMode("view");
      } catch {
        if (!cancelled) setError("Could not load the Realignment or Requirement Fundings.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webAPI, recordId, reloadKey]);

  // ---- RF search (thousands per FY: never preloaded) --------------------------
  const RF_SELECT =
    "?$select=book_name,book_newtdp,book_newfundedamount,book_newwithholding,_book_requirement_value";
  const toRf = (e: Record<string, unknown>): RfOpt => ({
    id: cleanId(e.book_requirementfundingid),
    name: (e.book_name as string) ?? "(RF)",
    requirementId: cleanId(e._book_requirement_value),
    tdp: num(e.book_newtdp),
    funded: num(e.book_newfundedamount),
    withholding: num(e.book_newwithholding),
  });
  const rememberRf = React.useCallback(
    (r: RfOpt): void => setRfs((prev) => (prev.some((x) => x.id === r.id) ? prev : [...prev, r])),
    []
  );
  const searchRfs = React.useCallback(
    async (q: string, excludeId: string, needsTdp: boolean, scope: RfFilter, fundPrefixDefault = ""): Promise<RfOpt[]> => {
      // Fund / Distributing Official narrowing (null = it matches nothing).
      const scoped = await rfFilterFragment(webAPI, scope);
      if (scoped == null) return [];
      let filter = `statecode eq ${STATECODE_ACTIVE}${scoped}`;
      // No Fund picked on this side: keep to Funds sharing the given prefix. RF names are
      // "{OPR}-{Fund}-...", so with an official picked the name must start with "G1-2605";
      // without one, "-2605" anywhere in the name is the best available match.
      if (!scope.fund && fundPrefixDefault) {
        const official = scope.official?.name.trim() ?? "";
        filter += official
          ? ` and startswith(book_name,${odataString(`${official}-${fundPrefixDefault}`)})`
          : ` and contains(book_name,${odataString(`-${fundPrefixDefault}`)})`;
      }
      if (fiscalYear != null) filter += ` and book_newfiscalyear eq ${fiscalYear}`;
      if (needsTdp) filter += " and book_newtdp gt 0";
      if (excludeId) filter += ` and book_requirementfundingid ne ${excludeId}`;
      if (q) filter += ` and contains(book_name,${odataString(q)})`;
      const res = await webAPI.retrieveMultipleRecords(
        REQ_FUNDING,
        `${RF_SELECT}&$filter=${filter}&$orderby=book_name asc&$top=${SEARCH_PAGE}`
      );
      return res.entities.map(toRf);
    },
    [webAPI, fiscalYear]
  );
  const searchDebitRfs = React.useCallback(
    (q: string) => searchRfs(q, creditRfId, true, debitScope),
    [searchRfs, creditRfId, debitScope]
  );
  const searchCreditRfs = React.useCallback(
    // A blank Credit Fund still has to match the Debit Fund's first 4 characters.
    (q: string) => searchRfs(q, debitRfId, false, creditScope, debitFundPrefix),
    [searchRfs, debitRfId, creditScope, debitFundPrefix]
  );
  const searchOfficials = React.useCallback(
    // One row per name: OPRs are per-State records, and the RF filter matches every OPR with the picked name.
    async (q: string) => {
      const seen = new Set<string>();
      return (await searchByName(webAPI, OPR, "book_oprid", q, SEARCH_PAGE)).filter((o) => {
        const k = o.name.trim().toLowerCase();
        return seen.has(k) ? false : (seen.add(k), true);
      });
    },
    [webAPI]
  );
  // Both Fund lists show the Fund Key and keep to the Realignment's fiscal year.
  const searchDebitFunds = React.useCallback(
    (q: string) => searchFunds(webAPI, q, SEARCH_PAGE, fiscalYear),
    [webAPI, fiscalYear]
  );
  // The Credit Fund must share the first 4 characters of the Debit Fund (e.g. 260510D27 -> "2605").
  const searchCreditFunds = React.useCallback(
    (q: string) => searchFunds(webAPI, q, SEARCH_PAGE, fiscalYear, debitFundPrefix),
    [webAPI, fiscalYear, debitFundPrefix]
  );

  // A saved selection (Edit pre-fill) is not in any search page: fetch it by id.
  React.useEffect(() => {
    for (const id of [debitRfId, creditRfId]) {
      if (!id || rfs.some((r) => r.id === id)) continue;
      void webAPI
        .retrieveRecord(REQ_FUNDING, id, RF_SELECT)
        .then((e) => rememberRf(toRf(e)))
        .catch(() => setError("Could not load the selected Requirement Funding."));
    }
  }, [webAPI, debitRfId, creditRfId, rfs, rememberRf]);

  // ---- debit RF: is it Prioritization-funded? its RDF junctions --------------
  React.useEffect(() => {
    if (!debitRfId) {
      setDebitLines([]);
      setDebitPrioFunded(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [pf, prio, rdf] = await Promise.all([
          webAPI.retrieveMultipleRecords(
            PRIO_FUNDING,
            `?$select=book_fundedamount&$filter=_book_requirementfunding_value eq ${debitRfId}` +
              ` and statecode eq ${STATECODE_ACTIVE} and book_fundedamount gt 0&$top=1`
          ),
          webAPI.retrieveMultipleRecords(
            PRIORITIZATION,
            `?$select=book_name&$filter=_book_requirementfunding_value eq ${debitRfId} and statecode eq ${STATECODE_ACTIVE}&$top=1`
          ),
          webAPI.retrieveMultipleRecords(
            RD_FUNDING,
            `?$select=book_fundedamount,book_validatedamount` +
              `&$filter=_book_requirementfunding_value eq ${debitRfId} and statecode eq ${STATECODE_ACTIVE}` +
              `&$expand=book_RequirementDetail($select=book_name,${RD_LABELS})`
          ),
        ]);
        if (cancelled) return;
        setDebitPrioFunded(pf.entities.length > 0 || prio.entities.length > 0);
        const red = prefill.current.red;
        setDebitLines(
          rdf.entities
            .map((e) => {
              const rd = (e.book_RequirementDetail as Record<string, unknown> | undefined) ?? {};
              const id = cleanId(e.book_requirementdetailfundingid);
              return {
                id,
                item: label(rd, "book_item"),
                tdc: label(rd, "book_tdc"),
                mdep: label(rd, "book_mdep"),
                name: (rd.book_name as string) ?? "(detail)",
                funded: num(e.book_fundedamount),
                validated: num(e.book_validatedamount),
                selected: red.has(id),
                amount: red.has(id) ? String(red.get(id)) : "",
              };
            })
            .filter((l) => l.funded > 0)
        );
      } catch {
        if (!cancelled) setError("Could not load the debit Requirement Funding's details.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webAPI, debitRfId, reloadKey, prefillKey]);

  // ---- credit RF: direct-funded Requirement? its Requirement Details ---------
  React.useEffect(() => {
    const reqId = creditRf?.requirementId ?? "";
    if (!creditRfId || !reqId) {
      setCreditLines([]);
      setCreditOnPrioPath(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [prio, rds, rdf] = await Promise.all([
          webAPI.retrieveMultipleRecords(
            PRIORITIZATION,
            `?$select=book_name&$filter=_book_requirement_value eq ${reqId} and statecode eq ${STATECODE_ACTIVE}&$top=1`
          ),
          webAPI.retrieveMultipleRecords(
            REQ_DETAILS,
            `?$select=book_name,book_validatedamount,${RD_LABELS}` +
              `&$filter=_book_requirement_value eq ${reqId} and statecode eq ${STATECODE_ACTIVE}&$orderby=book_name asc`
          ),
          webAPI.retrieveMultipleRecords(
            RD_FUNDING,
            `?$select=book_fundedamount,_book_requirementdetail_value` +
              `&$filter=_book_requirementfunding_value eq ${creditRfId} and statecode eq ${STATECODE_ACTIVE}`
          ),
        ]);
        if (cancelled) return;
        // Requirement Details can only be funded directly when the Requirement is not on
        // the Prioritization path (RequirementDetailFundingGuard enforces Prio XOR RD).
        const onPrio = prio.entities.length > 0;
        setCreditOnPrioPath(onPrio);
        const fundedByRd = new Map<string, number>();
        for (const e of rdf.entities) fundedByRd.set(cleanId(e._book_requirementdetail_value), num(e.book_fundedamount));
        const inc = prefill.current.inc;
        setCreditLines(
          onPrio
            ? []
            : rds.entities.map((e) => {
                const id = cleanId(e.book_requirementdetailsid);
                return {
                  id,
                  item: label(e, "book_item"),
                  tdc: label(e, "book_tdc"),
                  mdep: label(e, "book_mdep"),
                  name: (e.book_name as string) ?? "(detail)",
                  funded: fundedByRd.get(id) ?? 0,
                  validated: num(e.book_validatedamount),
                  selected: inc.has(id),
                  amount: inc.has(id) ? String(inc.get(id)) : "",
                };
              })
        );
      } catch {
        if (!cancelled) setError("Could not load the credit Requirement's details.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webAPI, creditRfId, creditRf?.requirementId, reloadKey, prefillKey]);

  // ---- derived ---------------------------------------------------------------
  const amt = num(amount);
  const withholding = debitRf?.withholding ?? 0;
  const hasRdf = debitLines.length > 0;
  // What the debit RF can give up: Withholding always; Funded too unless it belongs to
  // Prioritizations (those move with a State realignment).
  const available = debitRf ? (debitPrioFunded ? withholding : withholding + debitRf.funded) : 0;
  const overAvailable = !!debitRf && amt > available + EPS;
  const negativeAmount = amt < -EPS;
  // Invalid amount: the cards keep their current figures (no +/- previews) and the Amount card turns red.
  const amountInvalid = negativeAmount || overAvailable;
  const amountOk = amt > EPS && !amountInvalid;
  const requiredReduction = hasRdf ? Math.max(0, amt - withholding) : 0;
  const reduceTotal = debitLines.filter((l) => l.selected).reduce((s, l) => s + num(l.amount), 0);
  const overReduceLine = debitLines.some((l) => l.selected && num(l.amount) > l.funded + EPS);
  const reduceRemaining = requiredReduction - reduceTotal;
  const debitBalanced = Math.abs(reduceRemaining) < EPS;
  const increaseTotal = creditLines.filter((l) => l.selected).reduce((s, l) => s + num(l.amount), 0);
  const overIncrease = increaseTotal > amt + EPS;
  // Debit-side preview: TDP -amount; Withholding goes first, Funded covers the rest.
  // Funded is only drawn on when the amount exceeds Withholding AND the RF's Funded is its own
  // (Prioritization-funded Funded cannot move here).
  const debitTdpDown = debitRf && amountOk ? amt : 0;
  const debitWithholdingDown = debitRf && amountOk ? Math.min(amt, withholding) : 0;
  const debitFundedDown =
    debitRf && amountOk && !debitPrioFunded ? Math.min(Math.max(0, amt - withholding), debitRf.funded) : 0;
  // Credit-side preview: TDP +amount; details assigned -> Funded, the rest -> Withholding.
  const creditTdpUp = creditRf && amountOk ? amt : 0;
  const creditFundedUp = creditRf && amountOk ? Math.min(increaseTotal, amt) : 0;
  const creditWithholdingUp = creditRf && amountOk ? Math.max(0, amt - increaseTotal) : 0;

  const canSave =
    isActive &&
    !!debitRfId &&
    !!creditRfId &&
    debitRfId !== creditRfId &&
    amt > EPS &&
    !overAvailable &&
    !overReduceLine &&
    debitBalanced &&
    !overIncrease;

  const setLine = (
    setter: React.Dispatch<React.SetStateAction<RdLine[]>>,
    id: string,
    patch: Partial<RdLine>
  ): void => setter((rows) => rows.map((x) => (x.id === id ? { ...x, ...patch } : x)));

  // ---- edit: reopen pre-filled from what is saved -----------------------------
  const beginEdit = (): void => {
    setSaveMsg(null);
    prefill.current = { red: savedReductions, inc: savedIncreases };
    if (saved) {
      setDebitRfId(saved.debitRfId);
      setCreditRfId(saved.creditRfId);
      setAmount(String(saved.amount));
    }
    setPrefillKey((k) => k + 1);
    setMode("edit");
  };

  // ---- save --------------------------------------------------------------------
  const save = async (): Promise<void> => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    setSaveMsg(null);
    try {
      // 1) parent: OPR mode + amount. Clear Prioritizations left from a State attempt —
      //    the processor reads the parent credit Prioritization when it is set.
      const parent: Record<string, unknown> = {
        book_realignmententrymode: ENTRY_MODE_OPR,
        book_newamount: amt,
        // Mirror the item's RFs onto the parent (State mode does the same with the
        // Prioritizations) so the form, views and RealignmentsFlow show them.
        [`book_newDebitedRequirement@odata.bind`]: `/${SET.rf}(${debitRfId})`,
        [`book_newCreditedRequirement@odata.bind`]: `/${SET.rf}(${creditRfId})`,
      };
      if (hasParentPrios) {
        parent["book_DebitedPrioritization@odata.bind"] = null;
        parent["book_CreditedPrioritization@odata.bind"] = null;
      }
      await webAPI.updateRecord(REALIGNMENT, recordId, parent);

      // 2) rebuild every child row from the grids.
      await wipeRealignmentChildren(webAPI, recordId);

      // 3) the RF -> RF item.
      await webAPI.createRecord(REALIGNMENT_ITEM, {
        book_newamount: amt,
        [`book_Realignment@odata.bind`]: `/${SET.realignment}(${recordId})`,
        [`book_DebitRequirementFunding@odata.bind`]: `/${SET.rf}(${debitRfId})`,
        [`book_CreditRequirementFunding@odata.bind`]: `/${SET.rf}(${creditRfId})`,
      });

      // 4) debit RDF reductions (only when the debit RF is split across details).
      if (requiredReduction > EPS) {
        for (const l of debitLines.filter((x) => x.selected && num(x.amount) > 0)) {
          await webAPI.createRecord(RDF_REDUCTION, {
            book_newamount: num(l.amount),
            [`book_Realignment@odata.bind`]: `/${SET.realignment}(${recordId})`,
            [`book_RequirementDetailFunding@odata.bind`]: `/${SET.rdf}(${l.id})`,
          });
        }
      }

      // 5) optional credit RD increases.
      for (const l of creditLines.filter((x) => x.selected && num(x.amount) > 0)) {
        await webAPI.createRecord(RDF_INCREASE, {
          book_newamount: num(l.amount),
          [`book_Realignment@odata.bind`]: `/${SET.realignment}(${recordId})`,
          [`book_RequirementDetail@odata.bind`]: `/${SET.rd}(${l.id})`,
          [`book_RequirementFunding@odata.bind`]: `/${SET.rf}(${creditRfId})`,
        });
      }

      setSaveMsg("Realignment saved. Submit it for approval from the Approval panel.");
      setMode("view");
      setReloadKey((k) => k + 1);
      window.dispatchEvent(new CustomEvent(ITEMS_SAVED_EVENT, { detail: { id: recordId } }));
    } catch (e) {
      setError((e as { message?: string })?.message ?? "Could not save the realignment.");
    } finally {
      setSaving(false);
    }
  };

  // ---- render helpers -----------------------------------------------------------
  const lineHead = (
    <>
      <th className={styles.th}>Item</th>
      <th className={styles.th}>TDC</th>
      <th className={styles.th}>MDEP</th>
      <th className={styles.th}>Detail</th>
    </>
  );
  const lineCells = (l: RdLine): React.ReactElement => (
    <>
      <td className={styles.td}>{l.item !== "" ? l.item : "(no item)"}</td>
      <td className={styles.td}>{l.tdc}</td>
      <td className={styles.td}>{l.mdep}</td>
      <td className={styles.td}>{l.name}</td>
    </>
  );
  const rfLabel = (r: RfOpt): string =>
    `${r.name} | TDP: ${compactMoney(r.tdp)} | F: ${compactMoney(r.funded)} | W: ${compactMoney(r.withholding)}`;

  // [Distributing Official | Fund] on one line (50/50) -- narrows one side's RF search.
  // The Credit Fund list is limited to Funds sharing the Debit Fund's first 4 characters;
  // the empty box on the other side hints at that prefix ("Fund: 2605-").
  const renderFilters = (side: "debit" | "credit"): React.ReactElement => {
    const f = side === "debit" ? debitFilter : creditFilter;
    const set = side === "debit" ? setDebitFilter : setCreditFilter;
    const otherPrefix = side === "debit" ? creditFundPrefix : debitFundPrefix;
    return (
      <div className={styles.filterRow}>
        <div className={styles.filterCell}>
          <Label weight="semibold">Distributing Official</Label>
          <SearchPicker
            placeholder="Any (type to search)"
            selected={f.official}
            search={searchOfficials}
            onSelect={(o: PickerOpt) => set((x) => ({ ...x, official: o }))}
            onClear={() => set((x) => ({ ...x, official: null }))}
          />
        </div>
        <div className={styles.filterCell}>
          <Label weight="semibold">Fund</Label>
          <SearchPicker
            placeholder={otherPrefix ? `Fund: ${otherPrefix}-` : "Any (type to search)"}
            selected={f.fund}
            search={side === "debit" ? searchDebitFunds : searchCreditFunds}
            onSelect={(o: FundOpt) => {
              set((x) => ({ ...x, fund: o }));
              // A newly picked Debit Fund that no longer matches the chosen Credit Fund drops it.
              if (side === "debit" && creditFilter.fund && creditFundPrefix !== o.fundName.trim().slice(0, FUND_PREFIX_LEN))
                setCreditFilter((x) => ({ ...x, fund: null }));
            }}
            onClear={() => set((x) => ({ ...x, fund: null }))}
          />
        </div>
      </div>
    );
  };

  const renderSummary = (): React.ReactElement => (
    <div className={styles.section}>
      <div className={styles.balanceRow}>
        <Text className={styles.heading}>Realignment summary (OPR)</Text>
        {isActive ? (
          <Badge color="informative" appearance="tint">Draft — not yet submitted</Badge>
        ) : (
          <Badge color="success" appearance="tint">Processed</Badge>
        )}
      </div>
      {!saved ? (
        <Text>No funding move saved on this realignment yet.</Text>
      ) : (
        <>
          <Text>
            Moving <b>{money(saved.amount)}</b> from <b>{saved.debitRfName}</b> to <b>{saved.creditRfName}</b>.
          </Text>
          {savedReductions.size > 0 && (
            <>
              <Text className={styles.heading}>Debit Requirement Detail reductions</Text>
              <table className={styles.table}>
                <tbody>
                  {[...savedReductions].map(([id, v]) => (
                    <tr key={id}>
                      <td className={styles.td}>{savedLineLabels.get(id)}</td>
                      <td className={styles.td}>−{money(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {savedIncreases.size > 0 && (
            <>
              <Text className={styles.heading}>Credit Requirement Detail increases</Text>
              <table className={styles.table}>
                <tbody>
                  {[...savedIncreases].map(([id, v]) => (
                    <tr key={id}>
                      <td className={styles.td}>{savedLineLabels.get(id)}</td>
                      <td className={styles.td}>+{money(v)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </>
      )}
      {saveMsg && (
        <Banner kind="success">
          {saveMsg}
        </Banner>
      )}
      {isActive && (
        <div className={styles.footer}>
          <Button appearance="secondary" onClick={beginEdit}>
            Edit
          </Button>
          <Text>Submit for approval from the Approval panel above.</Text>
        </div>
      )}
    </div>
  );

  return (
    <FluentProvider theme={webLightTheme} style={{ width: "100%" }}>
      <div className={styles.root}>
        {loading && <Spinner label="Loading..." />}
        {error && (
          <Banner kind="error">
            {error}
          </Banner>
        )}
        {!loading && !isActive && (
          <Banner kind="warn">
            This Realignment has been processed and can no longer be edited.
          </Banner>
        )}

        {!loading && (mode === "view" || !isActive) && renderSummary()}

        {!loading && isActive && mode === "edit" && (
          <>
            <div className={styles.sides}>
              {/* DEBIT */}
              <div className={styles.side}>
                <Text className={styles.sideTitle}>DEBIT</Text>
                {renderFilters("debit")}
                <div className={styles.field}>
                  <Label weight="semibold">Requirement Funding</Label>
                  <SearchPicker
                    placeholder="Type part of the RF or Requirement name (funds FROM)"
                    selected={debitRf}
                    search={searchDebitRfs}
                    optionLabel={rfLabel}
                    onSelect={(r) => {
                      rememberRf(r);
                      setDebitRfId(r.id);
                    }}
                  />
                </div>
                {debitRf && (
                  <>
                    <div className={styles.cards}>
                      <FigureCard
                        title="TDP"
                        value={debitRf.tdp}
                        tone={debitTdpDown > 0 ? "warning" : "neutral"}
                        delta={-debitTdpDown}
                      />
                      <FigureCard
                        title="Funded"
                        value={debitRf.funded}
                        tone={debitFundedDown > 0 ? "warning" : "neutral"}
                        delta={-debitFundedDown}
                      />
                      <FigureCard
                        title="Withholding"
                        value={withholding}
                        tone={debitWithholdingDown > 0 ? "warning" : "neutral"}
                        delta={-debitWithholdingDown}
                      />
                    </div>
                    {debitPrioFunded && (
                      <div className={styles.note}>(Withholding only — its Funded belongs to Prioritizations)</div>
                    )}
                    <div className={styles.cards}>
                      <FigureCard title="Available to Move" value={available} tone="available" />
                    </div>
                  </>
                )}
              </div>

              {/* CREDIT */}
              <div className={`${styles.side} ${styles.sideCredit}`}>
                <Text className={styles.sideTitle}>CREDIT</Text>
                {renderFilters("credit")}
                <div className={styles.field}>
                  <Label weight="semibold">Requirement Funding</Label>
                  <SearchPicker
                    placeholder="Type part of the RF or Requirement name (funds TO)"
                    selected={creditRf}
                    search={searchCreditRfs}
                    optionLabel={rfLabel}
                    onSelect={(r) => {
                      rememberRf(r);
                      setCreditRfId(r.id);
                    }}
                  />
                </div>
                {creditRf && (
                  // The incoming amount raises TDP; what is assigned to Requirement Details raises
                  // Funded, and the rest lands as Withholding. Only boxes that change turn green.
                  <div className={styles.cards}>
                    <FigureCard
                      title="TDP"
                      value={creditRf.tdp}
                      tone={creditTdpUp > 0 ? "success" : "neutral"}
                      delta={creditTdpUp}
                    />
                    <FigureCard
                      title="Funded"
                      value={creditRf.funded}
                      tone={creditFundedUp > 0 ? "success" : "neutral"}
                      delta={creditFundedUp}
                    />
                    <FigureCard
                      title="Withholding"
                      value={creditRf.withholding}
                      tone={creditWithholdingUp > 0 ? "success" : "neutral"}
                      delta={creditWithholdingUp}
                    />
                  </div>
                )}
              </div>
            </div>

            <div className={styles.amountCenter}>
              <div className={mergeClasses(styles.card, styles.amountCard, amountInvalid && styles.cardDanger)}>
                <span className={styles.amountLabel}>Amount to move</span>
                <AmountBox large aria-label="Amount to move" value={amount} onChange={setAmount} />
              </div>
            </div>

            {negativeAmount && <div className={styles.noteDanger}>The amount cannot be negative.</div>}
            {overAvailable && (
              <div className={styles.noteDanger}>
                The amount exceeds what this Requirement Funding can give up ({money(available)}).
                {debitPrioFunded ? " Use a State realignment to move Prioritization funding." : ""}
              </div>
            )}

            {/* Debit: RDF reductions */}
            {hasRdf && amt > 0 && (
              <>
                <Divider />
                <div className={styles.section}>
                  <Text className={styles.heading}>Requirement Detail reductions (debit side)</Text>
                  <Text>
                    Withholding covers {money(Math.min(amt, withholding))}. The remaining{" "}
                    <b>{money(requiredReduction)}</b> must come out of the Requirement Details this RF funds.
                  </Text>
                  {requiredReduction > EPS && (
                    <>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th className={styles.th}></th>
                            {lineHead}
                            <th className={styles.th}>Funded</th>
                            <th className={styles.th}>Reduce by</th>
                          </tr>
                        </thead>
                        <tbody>
                          {debitLines.map((l) => (
                            <tr key={l.id}>
                              <td className={styles.td}>
                                <Checkbox
                                  checked={l.selected}
                                  onChange={(_, d) =>
                                    setLine(setDebitLines, l.id, {
                                      selected: !!d.checked,
                                      amount: d.checked ? l.amount : "",
                                    })
                                  }
                                />
                              </td>
                              {lineCells(l)}
                              <td className={styles.td}>{money(l.funded)}</td>
                              <td className={styles.td}>
                                <AmountBox
                                  aria-label="Reduce by"
                                  disabled={!l.selected}
                                  value={l.amount}
                                  onChange={(v) => setLine(setDebitLines, l.id, { amount: v })}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {overReduceLine && (
                        <Banner kind="error">
                          A reduction exceeds the funding on that Requirement Detail.
                        </Banner>
                      )}
                      <div className={styles.balanceRow}>
                        <Text>
                          Reduced <b>{money(reduceTotal)}</b> of <b>{money(requiredReduction)}</b>
                        </Text>
                        {debitBalanced ? (
                          <Badge color="success" appearance="tint">Balanced</Badge>
                        ) : (
                          <Badge color="warning" appearance="tint">
                            {reduceRemaining > 0
                              ? `${money(reduceRemaining)} left to reduce`
                              : `${money(-reduceRemaining)} over`}
                          </Badge>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </>
            )}

            {/* Credit: optional RD increases. The cards already show where the amount lands, so this
                only appears when there are Requirement Details the user can actually assign it to. */}
            {creditRf && amt > 0 && !creditOnPrioPath && !!creditRf.requirementId && creditLines.length > 0 && (
              <>
                <Divider />
                <div className={styles.section}>
                  <Text className={styles.heading}>Requirement Detail increases (credit side, optional)</Text>
                  {(
                    <>
                      <Text>
                        Fund the credit Requirement&apos;s details from the incoming amount. Anything not assigned stays on
                        the RF as Withholding.
                      </Text>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th className={styles.th}></th>
                            {lineHead}
                            <th className={styles.th}>Validated</th>
                            <th className={styles.th}>Funded on this RF</th>
                            <th className={styles.th}>Increase by</th>
                          </tr>
                        </thead>
                        <tbody>
                          {creditLines.map((l) => (
                            <tr key={l.id}>
                              <td className={styles.td}>
                                <Checkbox
                                  checked={l.selected}
                                  onChange={(_, d) =>
                                    setLine(setCreditLines, l.id, {
                                      selected: !!d.checked,
                                      amount: d.checked ? l.amount : "",
                                    })
                                  }
                                />
                              </td>
                              {lineCells(l)}
                              <td className={styles.td}>{money(l.validated)}</td>
                              <td className={styles.td}>{money(l.funded)}</td>
                              <td className={styles.td}>
                                <AmountBox
                                  aria-label="Increase by"
                                  disabled={!l.selected}
                                  value={l.amount}
                                  onChange={(v) => setLine(setCreditLines, l.id, { amount: v })}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div className={styles.balanceRow}>
                        <Text>
                          Assigned <b>{money(increaseTotal)}</b> of <b>{money(amt)}</b>
                        </Text>
                        {overIncrease ? (
                          <Badge color="danger" appearance="tint">{money(increaseTotal - amt)} over</Badge>
                        ) : (
                          <Badge color="informative" appearance="tint">
                            {money(amt - increaseTotal)} stays as Withholding
                          </Badge>
                        )}
                      </div>
                    </>
                  )}
                </div>
              </>
            )}

            <Divider />
            <div className={styles.footerCenter}>
              <Button appearance="primary" disabled={!canSave || saving} onClick={() => void save()}>
                {saving ? "Saving..." : "Save Realignment"}
              </Button>
              {saving && <Spinner size="tiny" />}
              {!debitBalanced && hasRdf && !saving && (
                <Text>Requirement Detail reductions must equal {money(requiredReduction)} before saving.</Text>
              )}
            </div>
          </>
        )}
      </div>
    </FluentProvider>
  );
};
