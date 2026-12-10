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
  PRIORITIZATION,
  PRIO_FUNDING,
  SWAP_ITEM,
  SET,
  STATECODE_ACTIVE,
  FINAL_APPROVED,
  FUNDING_MODE_ITEMIZED,
  EPS,
  Part,
  Adjustment,
  FlowStatus,
  StateRef,
  PfLine,
  DetailRow,
  PF_SELECT,
  readPfLine,
  loadDetails,
  saveAdjustments,
  loadParts,
  packagesOf,
  sumAmounts,
  removePart,
  num,
  money,
  cleanId,
  errorText,
  matches,
  useStyles,
} from "./shared";
import { AmountInput, DetailGrid, DetailStatus, FlowLabel, LineHead, detailBalanced, detailInvalid, fundedLineChips } from "./details";
import {
  CB,
  Chip,
  CollapsiblePanel,
  ErrorBar,
  DeleteIcon,
  SaveIcon,
  Separator,
  TagLabel,
  borderedClass,
  moneyShort,
  useButtonStyles,
} from "./designSystem";

/**
 * Sending side: the user's state adds one or more of its NPM Review Prioritizations and
 * enters what each funded Prioritization Funding line (one per Fund/SAG) sends, as one
 * package; the receiver decides whether to split it into parts. Itemized Prioritizations
 * reduce their details by what they send. Only this state's parts and reductions are
 * written. An unchanged amount leaves the receiver's parts alone; a changed amount keeps an
 * unsplit package's landing line, and resets a split one to a single unallocated part.
 */
export interface SendSideProps {
  webAPI: WebApi;
  swapId: string;
  fiscalYear: number;
  myState: StateRef;
  otherState: StateRef;
  myParts: Part[];
  myReductions: Adjustment[];
  /** Whether the receiver has allocated what this state sends (saved data). */
  status: FlowStatus;
  onSaved: () => void;
  /** Whether the panel starts open; the shell keeps it across the remount after a save. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface LineRow extends PfLine {
  amount: string;
  /** Where the receiver has landed the saved package (one entry per part placed). */
  allocations: Allocation[];
}
interface Allocation {
  key: string;
  line: string;
  prio: string;
  /** Set only when the package is split. */
  amount?: number;
}
interface Block {
  prioId: string;
  prioName: string;
  itemized: boolean;
  loading: boolean;
  lines: LineRow[];
  details: DetailRow[];
}
interface PrioOpt {
  id: string;
  name: string;
  funded: number;
}

const lineSent = (l: LineRow): number => num(l.amount);
const lineOver = (l: LineRow): boolean => lineSent(l) > l.funded + EPS || lineSent(l) < 0;
const blockSent = (b: Block): number => b.lines.reduce((s, l) => s + lineSent(l), 0);
const blockOk = (b: Block): boolean =>
  !b.loading &&
  !b.lines.some(lineOver) &&
  (!b.itemized || (!detailInvalid(b.details, "reduce") && detailBalanced(b.details, blockSent(b))));

export const SendSide: React.FC<SendSideProps> = ({
  webAPI,
  swapId,
  fiscalYear,
  myState,
  otherState,
  myParts,
  myReductions,
  status,
  onSaved,
  defaultOpen,
  onOpenChange,
}) => {
  const styles = useStyles();
  const buttons = useButtonStyles();
  const bordered = borderedClass(buttons);
  const [prios, setPrios] = React.useState<PrioOpt[]>([]);
  const [blocks, setBlocks] = React.useState<Block[]>([]);
  const [picker, setPicker] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [saving, setSaving] = React.useState(false);

  // Saved parts / reductions pre-fill the grids, so re-saving updates rows in place.
  const prefill = React.useMemo(() => {
    const sent = new Map<string, { amount: string; allocations: Allocation[] }>();
    for (const [pfId, parts] of packagesOf(myParts)) {
      sent.set(pfId, {
        amount: String(sumAmounts(parts)),
        allocations: parts
          .filter((p) => p.creditPfId)
          .map((p) => ({
            key: p.id,
            line: p.creditLine || p.creditPrioName,
            prio: p.creditPrioName,
            amount: parts.length > 1 ? p.amount : undefined,
          })),
      });
    }
    return { sent, details: new Map(myReductions.map((r) => [r.detailId, r.amount])) };
  }, [myParts, myReductions]);

  // Prioritizations with a block open (or loading) — guards double-adds without waiting on state.
  const opened = React.useRef(new Set<string>());
  const removePrio = (prioId: string): void => {
    opened.current.delete(prioId);
    setBlocks((bs) => bs.filter((b) => b.prioId !== prioId));
  };

  const addPrio = React.useCallback(
    async (prioId: string, prioName: string): Promise<void> => {
      if (opened.current.has(prioId)) return;
      opened.current.add(prioId);
      setBlocks((bs) => [...bs, { prioId, prioName, itemized: false, loading: true, lines: [], details: [] }]);
      try {
        const [pfRes, prio] = await Promise.all([
          webAPI.retrieveMultipleRecords(
            PRIO_FUNDING,
            PF_SELECT + `&$filter=_book_prioritization_value eq ${prioId} and statecode eq ${STATECODE_ACTIVE}`
          ),
          webAPI.retrieveRecord(PRIORITIZATION, prioId, "?$select=book_fundingmode"),
        ]);
        const itemized = num(prio.book_fundingmode) === FUNDING_MODE_ITEMIZED;
        const lines: LineRow[] = pfRes.entities
          .map(readPfLine)
          .filter((l) => l.funded > 0 || prefill.sent.has(l.id))
          .map((l) => ({ ...l, ...(prefill.sent.get(l.id) ?? { amount: "", allocations: [] }) }));
        const details = itemized ? await loadDetails(webAPI, prioId, prefill.details) : [];
        setBlocks((bs) => bs.map((b) => (b.prioId === prioId ? { ...b, itemized, loading: false, lines, details } : b)));
      } catch (e) {
        setError(errorText(e, `Could not load the funding for ${prioName}.`));
        removePrio(prioId);
      }
    },
    [webAPI, prefill]
  );

  React.useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await webAPI.retrieveMultipleRecords(
          PRIORITIZATION,
          "?$select=book_name,book_newfundedamounttdp" +
            `&$filter=statecode eq ${STATECODE_ACTIVE} and book_newfiscalyear eq ${fiscalYear}` +
            ` and book_approvalstatus eq ${FINAL_APPROVED} and book_newfundedamounttdp gt 0` +
            ` and _book_state_value eq ${myState.id}&$orderby=book_name asc&$top=500`
        );
        if (cancelled) return;
        setPrios(
          res.entities.map((e) => ({
            id: cleanId(e.book_prioritizationid),
            name: (e.book_name as string) ?? "(unnamed)",
            funded: num(e.book_newfundedamounttdp),
          }))
        );
      } catch (e) {
        if (!cancelled) setError(errorText(e, "Could not load your Prioritizations."));
      }
    })();
    const seen = new Set<string>();
    for (const l of myParts) {
      if (!l.debitPrioId || seen.has(l.debitPrioId)) continue;
      seen.add(l.debitPrioId);
      void addPrio(l.debitPrioId, l.debitPrioName);
    }
    return () => {
      cancelled = true;
    };
    // Mount-only: the shell remounts this component after every save.
  }, []);

  const setAmount = (prioId: string, lineId: string, amount: string): void =>
    setBlocks((bs) =>
      bs.map((b) =>
        b.prioId === prioId ? { ...b, lines: b.lines.map((l) => (l.id === lineId ? { ...l, amount } : l)) } : b
      )
    );
  const setDetail = (prioId: string, detailId: string, value: string): void =>
    setBlocks((bs) =>
      bs.map((b) =>
        b.prioId === prioId ? { ...b, details: b.details.map((d) => (d.id === detailId ? { ...d, value } : d)) } : b
      )
    );

  const total = blocks.reduce((s, b) => s + blockSent(b), 0);
  const hadSaved = myParts.length > 0 || myReductions.length > 0;
  const canSave = !saving && blocks.every(blockOk) && (total > EPS || hadSaved);

  const save = async (): Promise<void> => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      // Re-read: the receiver may have split a package since this panel loaded.
      const saved = packagesOf((await loadParts(webAPI, swapId)).filter((p) => p.debitStateId === myState.id));
      const wanted = new Map(
        blocks.flatMap((b) => b.lines.filter((l) => lineSent(l) > 0).map((l) => [l.id, lineSent(l)] as const))
      );
      const obsolete: Part[] = [];
      for (const [pfId, amount] of wanted) {
        const parts = saved.get(pfId) ?? [];
        if (parts.length > 0 && Math.abs(sumAmounts(parts) - amount) < EPS) continue;
        if (parts.length === 1) {
          await webAPI.updateRecord(SWAP_ITEM, parts[0].id, { book_newamount: amount });
        } else {
          await webAPI.createRecord(SWAP_ITEM, {
            book_newamount: amount,
            "book_StateSwap@odata.bind": `/${SET.swap}(${swapId})`,
            "book_DebitPrioritizationFunding@odata.bind": `/${SET.pf}(${pfId})`,
          });
          obsolete.push(...parts);
        }
      }
      for (const [pfId, parts] of saved) if (!wanted.has(pfId)) obsolete.push(...parts);
      const reductions = blocks
        .filter((b) => b.itemized)
        .flatMap((b) => b.details.filter((d) => num(d.value) > 0).map((d) => ({ detailId: d.id, amount: num(d.value) })));
      await saveAdjustments(webAPI, swapId, "reduction", myReductions, reductions);
      // Removals last, so a failure earlier loses nothing.
      for (const p of obsolete) await removePart(webAPI, p.id);
      onSaved();
    } catch (e) {
      setError(errorText(e, "Could not save what your state sends."));
      setSaving(false);
    }
  };

  const detailsShown = (b: Block): boolean =>
    b.itemized && !b.loading && (blockSent(b) > 0 || b.details.some((d) => num(d.value) !== 0));
  // Itemized Details belong to the Prioritization, not to one line: inside the line's section
  // when the Prioritization has a single line, after its lines when it has several.
  // Its own collapsible "Itemized" panel after the lines (one line or several). The balance
  // label sits in that panel's title and in the Prioritization header, both visible while
  // the panel is folded — not in the Total row.
  const detailStatus = (b: Block): React.ReactElement => (
    <DetailStatus mode="reduce" rows={b.details} required={blockSent(b)} />
  );
  const detailPanel = (b: Block): React.ReactElement => (
    <CollapsiblePanel title="Itemized" label={`Itemized Details of ${b.prioName}`} aside={detailStatus(b)}>
      <DetailGrid
        mode="reduce"
        rows={b.details}
        required={blockSent(b)}
        statusInTitle
        onChange={(id, v) => setDetail(b.prioId, id, v)}
      />
    </CollapsiblePanel>
  );

  const renderLine = (b: Block, l: LineRow): React.ReactElement => (
    <CollapsiblePanel
      key={l.id}
      label={l.rfName}
      title={
        <LineHead name={l.rfName} chips={fundedLineChips(l.funded, l.fund, l.sag, l.pg)} cardTitle="Sending" amount={lineSent(l)} />
      }
    >
      <Text className={styles.fieldLabel}>Sending</Text>
      <div className={styles.sendList}>
        <AmountInput aria-label={`Send from ${l.rfName}`} value={l.amount} onChange={(v) => setAmount(b.prioId, l.id, v)} />
        {l.allocations.map((a) => (
          <span key={a.key} className={styles.wrapChip} title={a.prio ? `${a.prio} — ${a.line}` : undefined}>
            <Chip
              type="allocated"
              label="Allocated to"
              value={a.amount === undefined ? a.line : `${a.line} (${money(a.amount)})`}
            />
          </span>
        ))}
      </div>
      {lineOver(l) && (
        <ErrorBar>This line sends more than its funding, or an amount is negative.</ErrorBar>
      )}
    </CollapsiblePanel>
  );

  const renderBlock = (b: Block): React.ReactElement => (
    <div key={b.prioId} className={styles.section}>
      <div className={styles.balanceRow}>
        {/* Title, its Itemized tag directly underneath. The balance label lives in the
            Itemized panel's title only. */}
        <div className={styles.prioTitleStack}>
          <Text className={styles.prioTitleSend}>{b.prioName}</Text>
          {b.itemized && <TagLabel>Itemized</TagLabel>}
        </div>
        <span className={styles.spacer} />
        <Button
          appearance="subtle"
          size="small"
          className={mergeClasses(styles.destructive, bordered, buttons.minorAction)}
          icon={<DeleteIcon />}
          aria-label={`Remove ${b.prioName}`}
          onClick={() => removePrio(b.prioId)}
        >
          Remove
        </Button>
      </div>
      {b.loading ? (
        <Spinner size="tiny" label={`Loading ${b.prioName}…`} />
      ) : b.lines.length === 0 ? (
        <Text className={styles.muted}>This Prioritization has no funded Requirement Funding lines.</Text>
      ) : (
        b.lines.map((l) => renderLine(b, l))
      )}
      {detailsShown(b) && detailPanel(b)}
    </div>
  );

  const available = prios.filter((p) => !blocks.some((b) => b.prioId === p.id));
  const options = available.filter((p) => matches(p.name, picker));

  return (
    <CollapsiblePanel
      title={`Sending ${money(total)} to ${otherState.name}`}
      aside={<FlowLabel status={status} />}
      tone="blue"
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
    >
      <div className={styles.pickerField}>
        <Text className={styles.fieldLabel}>Add a Prioritization ({myState.name})</Text>
        <Combobox
          appearance="filled-lighter"
          className={styles.editable}
          listbox={{ className: styles.listbox }}
          placeholder="Search by Prioritization name"
          selectedOptions={[]}
          value={picker}
          onChange={(e) => setPicker(e.target.value)}
          onOptionSelect={(_, d) => {
            const p = prios.find((x) => x.id === d.optionValue);
            setPicker("");
            if (p) void addPrio(p.id, p.name);
          }}
        >
          {options.map((p) => (
            <Option key={p.id} value={p.id} text={p.name}>
              {`${p.name} — Funded ${moneyShort(p.funded)}`}
            </Option>
          ))}
          {options.length === 0 && (
            <Option key="__none" value="" text="" disabled>
              {available.length === 0 ? "No more Prioritizations to add" : "No Prioritizations match your search"}
            </Option>
          )}
        </Combobox>
        <Text className={styles.muted}>
          Enter what each Fund/SAG line sends. {otherState.name} can split it into parts and picks the line each part
          lands on (same appropriation and Fiscal Year). Requested is not reduced.
        </Text>
      </div>

      {/* A strong rule above every Prioritization. */}
      {blocks.map((b) => (
        <React.Fragment key={b.prioId}>
          <Separator strong />
          {renderBlock(b)}
        </React.Fragment>
      ))}

      {/* Confirm sits at the bottom of the module, below a separator. */}
      <Separator />
      {blocks.some((b) => !b.loading && b.itemized && !detailBalanced(b.details, blockSent(b))) && !saving && (
        <Text className={styles.muted}>
          Each itemized Prioritization must reduce its details by what it sends before saving.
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
          {saving ? "Sending…" : "Send"}
        </Button>
      </div>
    </CollapsiblePanel>
  );
};
