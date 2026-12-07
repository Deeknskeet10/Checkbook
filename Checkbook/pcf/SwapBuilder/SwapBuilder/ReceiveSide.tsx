import * as React from "react";
import {
  Button,
  Combobox,
  Option,
  Spinner,
  Text,
  mergeClasses,
} from "@fluentui/react-components";
import {
  WebApi,
  PRIO_FUNDING,
  SWAP_ITEM,
  SET,
  Leg,
  Adjustment,
  FlowStatus,
  StateRef,
  PfLine,
  DetailRow,
  PF_SELECT,
  readPfLine,
  eligiblePfFilter,
  loadDetails,
  saveAdjustments,
  num,
  money,
  matches,
  errorText,
  useStyles,
} from "./shared";
import { DetailGrid, FlowLabel, LineHead, detailBalanced, detailInvalid, legChips } from "./details";
import {
  CB,
  CollapsiblePanel,
  ErrorBar,
  SaveIcon,
  Separator,
  TagLabel,
  borderedClass,
  moneyShort,
  useButtonStyles,
} from "./designSystem";

/**
 * Receiving side: for each leg the other state sends, the user picks the line it lands on
 * — a funded Prioritization Funding line on one of this state's NPM Review Prioritizations,
 * with the leg's Fund and PG. Itemized Prioritizations increase their details by what they
 * receive. Only the credit lookup on those legs and this state's increases are written.
 * A saved pick can be changed but not cleared.
 */
export interface ReceiveSideProps {
  webAPI: WebApi;
  swapId: string;
  fiscalYear: number;
  myState: StateRef;
  otherState: StateRef;
  incoming: Leg[];
  myIncreases: Adjustment[];
  /** Whether this state has saved its allocation of what it receives (saved data). */
  status: FlowStatus;
  onSaved: () => void;
}

interface DetailBlock {
  loading: boolean;
  rows: DetailRow[];
}

export const ReceiveSide: React.FC<ReceiveSideProps> = ({
  webAPI,
  swapId,
  fiscalYear,
  myState,
  otherState,
  incoming,
  myIncreases,
  status,
  onSaved,
}) => {
  const styles = useStyles();
  const bordered = borderedClass(useButtonStyles());
  const [candidates, setCandidates] = React.useState<PfLine[] | null>(null);
  const [choice, setChoice] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(incoming.map((l) => [l.id, l.creditPfId]))
  );
  const [details, setDetails] = React.useState<Record<string, DetailBlock>>({});
  // Text typed into a leg's "Allocate to" box; undefined shows the picked line.
  const [typed, setTyped] = React.useState<Record<string, string | undefined>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await webAPI.retrieveMultipleRecords(
          PRIO_FUNDING,
          PF_SELECT + "&$filter=" + eligiblePfFilter(myState.id, fiscalYear)
        );
        if (!cancelled) setCandidates(res.entities.map(readPfLine).sort((a, b) => a.prioName.localeCompare(b.prioName)));
      } catch (e) {
        if (!cancelled) {
          setError(errorText(e, "Could not load your funded Prioritization lines."));
          setCandidates([]);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webAPI, myState.id, fiscalYear]);

  const byId = React.useMemo(() => new Map((candidates ?? []).map((c) => [c.id, c])), [candidates]);

  // Σ legs landing on each itemized Prioritization — what its detail increases must total.
  const itemizedRequired = React.useMemo(() => {
    const m = new Map<string, { name: string; amount: number }>();
    for (const l of incoming) {
      const c = byId.get(choice[l.id] ?? "");
      if (!c?.itemized) continue;
      const cur = m.get(c.prioId);
      m.set(c.prioId, { name: c.prioName, amount: (cur?.amount ?? 0) + l.amount });
    }
    return m;
  }, [incoming, choice, byId]);

  // Load the details of each itemized Prioritization once it receives a leg.
  React.useEffect(() => {
    const prefill = new Map(myIncreases.map((a) => [a.detailId, a.amount]));
    for (const prioId of itemizedRequired.keys()) {
      if (details[prioId]) continue;
      setDetails((d) => ({ ...d, [prioId]: { loading: true, rows: [] } }));
      loadDetails(webAPI, prioId, prefill)
        .then((rows) => setDetails((d) => ({ ...d, [prioId]: { loading: false, rows } })))
        .catch((e) => setError(errorText(e, "Could not load the Itemized Details.")));
    }
  }, [itemizedRequired, details, myIncreases, webAPI]);

  const setDetail = (prioId: string, detailId: string, value: string): void =>
    setDetails((d) => ({
      ...d,
      [prioId]: { ...d[prioId], rows: d[prioId].rows.map((r) => (r.id === detailId ? { ...r, value } : r)) },
    }));

  const blocksOk = [...itemizedRequired].every(([prioId, req]) => {
    const b = details[prioId];
    return b && !b.loading && !detailInvalid(b.rows, "increase") && detailBalanced(b.rows, req.amount);
  });
  const changed =
    incoming.some((l) => (choice[l.id] ?? "") !== l.creditPfId) || itemizedRequired.size > 0 || myIncreases.length > 0;
  const canSave = !saving && candidates !== null && blocksOk && changed;

  const save = async (): Promise<void> => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      for (const l of incoming) {
        const pick = choice[l.id] ?? "";
        if (pick && pick !== l.creditPfId)
          await webAPI.updateRecord(SWAP_ITEM, l.id, {
            "book_CreditPrioritizationFunding@odata.bind": `/${SET.pf}(${pick})`,
          });
      }
      const increases = [...itemizedRequired.keys()].flatMap((prioId) =>
        (details[prioId]?.rows ?? []).filter((r) => num(r.value) > 0).map((r) => ({ detailId: r.id, amount: num(r.value) }))
      );
      await saveAdjustments(webAPI, swapId, "increase", myIncreases, increases);
      onSaved();
    } catch (e) {
      setError(errorText(e, "Could not save where the incoming legs land."));
      setSaving(false);
    }
  };

  const optionText = (c: PfLine): string => `${c.prioName} — ${c.rfName} (Funded ${moneyShort(c.funded)})`;
  const total = incoming.reduce((s, l) => s + l.amount, 0);
  const unpicked = incoming.filter((l) => !(choice[l.id] ?? "")).length;

  // How many legs land on each itemized Prioritization: with one, its Itemized Details sit
  // inside that leg's "Allocate to" section; with several, after all legs (they share them).
  const legsPerPrio = new Map<string, number>();
  for (const l of incoming) {
    const c = byId.get(choice[l.id] ?? "");
    if (c?.itemized) legsPerPrio.set(c.prioId, (legsPerPrio.get(c.prioId) ?? 0) + 1);
  }

  const detailBlock = (prioId: string, required: number, name: string): React.ReactElement => {
    const b = details[prioId];
    return !b || b.loading ? (
      <Spinner size="tiny" label={`Loading ${name}…`} />
    ) : (
      // Table 2 — Itemized: the details rise by what this Prioritization receives.
      <DetailGrid mode="increase" rows={b.rows} required={required} onChange={(id, v) => setDetail(prioId, id, v)} />
    );
  };

  const renderLeg = (l: Leg): React.ReactElement => {
    const legName = l.debitLine || l.debitPrioName;
    const fits = (candidates ?? []).filter((c) => c.fundId === l.fundId && c.pgId === l.pgId);
    const pick = choice[l.id] ?? "";
    const picked = byId.get(pick);
    const label = picked ? optionText(picked) : pick ? `${l.creditPrioName} — ${l.creditLine}` : "";
    const query = typed[l.id];
    const shown = fits.filter((c) => matches(optionText(c), query));
    const clearTyped = (): void => setTyped((t) => ({ ...t, [l.id]: undefined }));

    const picker =
      fits.length === 0 && !pick ? (
        <Text className={styles.muted}>No funded line of yours has this Fund and PG.</Text>
      ) : (
        <Combobox
          appearance="filled-lighter"
          className={mergeClasses(styles.editable, styles.lineSelect)}
          listbox={{ className: styles.listbox }}
          aria-label={`Allocate ${money(l.amount)} from ${legName} to`}
          placeholder="Type to search your lines"
          value={query ?? label}
          selectedOptions={pick ? [pick] : []}
          onChange={(e) => setTyped((t) => ({ ...t, [l.id]: e.target.value }))}
          onOptionSelect={(_, d) => {
            if (d.optionValue) setChoice((c) => ({ ...c, [l.id]: d.optionValue ?? "" }));
            clearTyped();
          }}
          onOpenChange={(_, d) => {
            if (!d.open) clearTyped();
          }}
        >
          {shown.map((c) => (
            <Option key={c.id} value={c.id} text={optionText(c)}>
              {optionText(c)}
            </Option>
          ))}
          {shown.length === 0 && (
            <Option key="__none" value="" text="" disabled>
              No lines match your search
            </Option>
          )}
        </Combobox>
      );

    const inline = picked?.itemized && legsPerPrio.get(picked.prioId) === 1 ? picked : undefined;
    return (
      <div key={l.id} className={styles.legSection}>
        <LineHead name={legName} chips={legChips(l.fundName, l.sagName, l.pgName)} cardTitle="Receiving" amount={l.amount} />
        {inline ? (
          <CollapsiblePanel
            label={`Allocate to, ${legName}`}
            title={
              <>
                Allocate to <span className={styles.pickedHint}>· {inline.prioName}</span>
              </>
            }
          >
            {picker}
            {detailBlock(inline.prioId, itemizedRequired.get(inline.prioId)?.amount ?? l.amount, inline.prioName)}
          </CollapsiblePanel>
        ) : (
          <div className={styles.pickerField}>
            <Text className={styles.fieldLabel}>Allocate to</Text>
            {picker}
          </div>
        )}
      </div>
    );
  };

  return (
    <CollapsiblePanel
      title={
        <>
          Receiving {money(total)} from {otherState.name}
          {unpicked > 0 && (
            <span className={styles.muted}>
              {" "}
              · {unpicked} leg{unpicked === 1 ? "" : "s"} not placed yet
            </span>
          )}
        </>
      }
      label={`Receiving from ${otherState.name}`}
      aside={<FlowLabel status={status} />}
    >
      {incoming.length === 0 ? (
        <Text className={styles.muted}>{otherState.name} has not sent anything to {myState.name} yet.</Text>
      ) : candidates === null ? (
        <Spinner size="tiny" label="Loading your funded lines…" />
      ) : (
        <>
          <Text className={styles.muted}>
            Allocate each leg to a funded line on one of your NPM Review Prioritizations with the same Fund and PG.
            Requested is raised only when the new Funded would exceed it.
          </Text>
          <div>{incoming.map(renderLeg)}</div>

          {[...itemizedRequired]
            .filter(([prioId]) => (legsPerPrio.get(prioId) ?? 0) > 1)
            .map(([prioId, req]) => (
              <div key={prioId} className={styles.section}>
                <div className={styles.balanceRow}>
                  <Text className={styles.blockTitle}>{req.name}</Text>
                  <TagLabel>Itemized</TagLabel>
                </div>
                {detailBlock(prioId, req.amount, req.name)}
              </div>
            ))}
        </>
      )}

      {/* Confirm sits at the bottom of the module, below a separator. */}
      <Separator />
      {candidates !== null && !blocksOk && !saving && (
        <Text className={styles.muted}>
          Each itemized Prioritization must increase its details by what it receives before saving.
        </Text>
      )}
      {error && <ErrorBar>{error}</ErrorBar>}
      <div className={styles.balanceRow}>
        <Button
          appearance="subtle"
          size="small"
          className={mergeClasses(styles.saveButton, bordered)}
          icon={saving ? <Spinner size="extra-tiny" aria-label="Saving" /> : <SaveIcon color={CB.brand} />}
          disabled={!canSave}
          onClick={() => void save()}
        >
          {saving ? "Confirming…" : "Confirm Received Amount"}
        </Button>
      </div>
    </CollapsiblePanel>
  );
};
