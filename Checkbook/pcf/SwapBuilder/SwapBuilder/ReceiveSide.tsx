import * as React from "react";
import { Button, Combobox, Option, Spinner, Text, mergeClasses } from "@fluentui/react-components";
import {
  WebApi,
  PRIO_FUNDING,
  SWAP_ITEM,
  SET,
  Part,
  Adjustment,
  FlowStatus,
  StateRef,
  PfLine,
  FundInfo,
  DetailRow,
  PF_SELECT,
  readPfLine,
  eligiblePfFilter,
  loadDetails,
  loadFunds,
  compatibleFunds,
  saveAdjustments,
  loadParts,
  packagesOf,
  sumAmounts,
  removePart,
  EPS,
  num,
  money,
  matches,
  errorText,
  useStyles,
} from "./shared";
import {
  AmountInput,
  DetailGrid,
  DetailStatus,
  FlowLabel,
  LineHead,
  detailBalanced,
  detailInvalid,
  sourceChips,
} from "./details";
import {
  AddIcon,
  CB,
  ChipList,
  CloseIcon,
  CollapsiblePanel,
  DeleteIcon,
  ErrorBar,
  SaveIcon,
  Separator,
  StatusLabel,
  TagLabel,
  borderedClass,
  moneyShort,
  useButtonStyles,
} from "./designSystem";

/**
 * Receiving side: the other state sends one package per line. The user can split a package
 * into parts and, for each part, picks the line it lands on — a funded Prioritization
 * Funding line on one of this state's NPM Review Prioritizations, whose Fund has the same
 * appropriation and Fiscal Year as the package's (Fund, PG and SAG may differ). The parts
 * must add up to the package. Itemized Prioritizations increase their details by what they
 * receive. Only the parts of incoming packages and this state's increases are written.
 * A saved pick can be changed but not cleared.
 */
export interface ReceiveSideProps {
  webAPI: WebApi;
  swapId: string;
  fiscalYear: number;
  myState: StateRef;
  otherState: StateRef;
  incoming: Part[];
  myIncreases: Adjustment[];
  /** Whether this state has saved its allocation of what it receives (saved data). */
  status: FlowStatus;
  onSaved: () => void;
  /** Whether the panel starts open; the shell keeps it across the remount after a save. */
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
}

interface DetailBlock {
  loading: boolean;
  rows: DetailRow[];
}

/** A part being edited; `saved` is the record behind it, absent for a new part. */
interface Draft {
  key: string;
  saved?: Part;
  amount: string;
  pick: string;
}

/** What the sender sent from one line, and the parts it is being divided into. */
interface Package {
  pfId: string;
  source: Part;
  total: number;
  parts: Draft[];
}

let nextKey = 0;

/** An unsplit part is always the whole package, so it has no amount box of its own. */
const amountOf = (pkg: Package, d: Draft): number => (pkg.parts.length === 1 ? pkg.total : num(d.amount));
const allocated = (pkg: Package): number => pkg.parts.reduce((s, d) => s + amountOf(pkg, d), 0);
/** The package's "Allocated" card: Σ amounts of the parts that have a landing line picked. */
const placed = (pkg: Package): number => pkg.parts.reduce((s, d) => s + (d.pick ? amountOf(pkg, d) : 0), 0);
const packageOk = (pkg: Package): boolean =>
  Math.abs(allocated(pkg) - pkg.total) < EPS && pkg.parts.every((d) => amountOf(pkg, d) > EPS);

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
  defaultOpen,
  onOpenChange,
}) => {
  const styles = useStyles();
  const buttons = useButtonStyles();
  const bordered = borderedClass(buttons);
  const [candidates, setCandidates] = React.useState<PfLine[] | null>(null);
  const [funds, setFunds] = React.useState<Map<string, FundInfo>>(new Map());
  // A string, so the load below doesn't rerun just because the parent re-filtered the parts.
  const sourceFundIds = incoming.map((l) => l.fundId).join(",");
  const [packages, setPackages] = React.useState<Package[]>(() =>
    [...packagesOf(incoming)].map(([pfId, parts]) => ({
      pfId,
      source: parts[0],
      total: sumAmounts(parts),
      parts: parts.map((p) => ({
        key: p.id,
        saved: p,
        amount: String(p.amount),
        pick: p.creditPfId,
      })),
    }))
  );
  const [details, setDetails] = React.useState<Record<string, DetailBlock>>({});
  // Text typed into a part's "Allocate to" box; undefined shows the picked line.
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
        const lines = res.entities.map(readPfLine).sort((a, b) => a.prioName.localeCompare(b.prioName));
        const info = await loadFunds(webAPI, [...sourceFundIds.split(","), ...lines.map((c) => c.fundId)]);
        if (!cancelled) {
          setFunds(info);
          setCandidates(lines);
        }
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
  }, [webAPI, myState.id, fiscalYear, sourceFundIds]);

  const byId = React.useMemo(() => new Map((candidates ?? []).map((c) => [c.id, c])), [candidates]);

  const drafts = packages.flatMap((pkg) => pkg.parts.map((d) => ({ pick: d.pick, amount: amountOf(pkg, d) })));

  // Σ parts landing on each itemized Prioritization — what its detail increases must total.
  const itemizedRequired = new Map<string, { name: string; amount: number }>();
  // How many parts land on each: with one, its Itemized Details sit inside that part's
  // "Allocate to" section; with several, after all packages (they share them).
  const partsPerPrio = new Map<string, number>();
  for (const d of drafts) {
    const c = byId.get(d.pick);
    if (!c?.itemized) continue;
    const cur = itemizedRequired.get(c.prioId);
    itemizedRequired.set(c.prioId, {
      name: c.prioName,
      amount: (cur?.amount ?? 0) + d.amount,
    });
    partsPerPrio.set(c.prioId, (partsPerPrio.get(c.prioId) ?? 0) + 1);
  }
  const itemizedIds = [...itemizedRequired.keys()].join(",");

  // Load the details of each itemized Prioritization once it receives a part.
  React.useEffect(() => {
    const prefill = new Map(myIncreases.map((a) => [a.detailId, a.amount]));
    for (const prioId of itemizedIds.split(",").filter(Boolean)) {
      if (details[prioId]) continue;
      setDetails((d) => ({ ...d, [prioId]: { loading: true, rows: [] } }));
      loadDetails(webAPI, prioId, prefill)
        .then((rows) => setDetails((d) => ({ ...d, [prioId]: { loading: false, rows } })))
        .catch((e) => setError(errorText(e, "Could not load the Itemized Details.")));
    }
  }, [itemizedIds, details, myIncreases, webAPI]);

  const setDetail = (prioId: string, detailId: string, value: string): void =>
    setDetails((d) => ({
      ...d,
      [prioId]: {
        ...d[prioId],
        rows: d[prioId].rows.map((r) => (r.id === detailId ? { ...r, value } : r)),
      },
    }));

  const setParts = (pfId: string, f: (pkg: Package) => Draft[]): void =>
    setPackages((ps) => ps.map((pkg) => (pkg.pfId === pfId ? { ...pkg, parts: f(pkg) } : pkg)));
  const setPart = (pfId: string, key: string, change: Partial<Draft>): void =>
    setParts(pfId, (pkg) => pkg.parts.map((d) => (d.key === key ? { ...d, ...change } : d)));
  const addPart = (pfId: string): void =>
    setParts(pfId, (pkg) => {
      // Splitting a whole package: the first part keeps it all until the user moves some over.
      const parts = pkg.parts.length === 1 ? [{ ...pkg.parts[0], amount: String(pkg.total) }] : pkg.parts;
      const left = Math.round((pkg.total - parts.reduce((s, d) => s + num(d.amount), 0)) * 100) / 100;
      return [
        ...parts,
        {
          key: `new-${nextKey++}`,
          amount: left > 0 ? String(left) : "",
          pick: "",
        },
      ];
    });
  const removeDraft = (pfId: string, key: string): void =>
    setParts(pfId, (pkg) => pkg.parts.filter((d) => d.key !== key));

  const blocksOk = [...itemizedRequired].every(([prioId, req]) => {
    const b = details[prioId];
    return b && !b.loading && !detailInvalid(b.rows, "increase") && detailBalanced(b.rows, req.amount);
  });
  const packagesOk = packages.every(packageOk);
  const keptIds = new Set(packages.flatMap((pkg) => pkg.parts.map((d) => d.saved?.id)));
  const changed =
    incoming.some((p) => !keptIds.has(p.id)) ||
    packages.some((pkg) =>
      pkg.parts.some(
        (d) => !d.saved || d.pick !== d.saved.creditPfId || Math.abs(amountOf(pkg, d) - d.saved.amount) >= EPS
      )
    ) ||
    itemizedRequired.size > 0 ||
    myIncreases.length > 0;
  const canSave = !saving && candidates !== null && packagesOk && blocksOk && changed;

  const save = async (): Promise<void> => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      // The sender may have changed an amount since this panel loaded.
      const now = packagesOf(
        (await loadParts(webAPI, swapId)).filter((p) => p.debitStateId === incoming[0]?.debitStateId)
      );
      const stale =
        now.size !== packages.length ||
        packages.some((pkg) => Math.abs(sumAmounts(now.get(pkg.pfId) ?? []) - pkg.total) >= EPS);
      if (stale) throw new Error(`${otherState.name} changed what it sends. Refresh the page, then allocate again.`);

      const bind = (pick: string): ComponentFramework.WebApi.Entity =>
        pick
          ? {
              "book_CreditPrioritizationFunding@odata.bind": `/${SET.pf}(${pick})`,
            }
          : {};
      // New parts first, then changes, then removals: if creating one fails, nothing has changed.
      for (const pkg of packages) {
        for (const d of pkg.parts.filter((x) => !x.saved)) {
          await webAPI.createRecord(SWAP_ITEM, {
            book_newamount: amountOf(pkg, d),
            "book_StateSwap@odata.bind": `/${SET.swap}(${swapId})`,
            "book_DebitPrioritizationFunding@odata.bind": `/${SET.pf}(${pkg.pfId})`,
            ...bind(d.pick),
          });
        }
      }
      for (const pkg of packages) {
        for (const d of pkg.parts) {
          if (!d.saved) continue;
          const change: ComponentFramework.WebApi.Entity = d.pick !== d.saved.creditPfId ? bind(d.pick) : {};
          if (Math.abs(amountOf(pkg, d) - d.saved.amount) >= EPS) change.book_newamount = amountOf(pkg, d);
          if (Object.keys(change).length > 0) await webAPI.updateRecord(SWAP_ITEM, d.saved.id, change);
        }
      }
      for (const p of incoming) if (!keptIds.has(p.id)) await removePart(webAPI, p.id);

      const increases = [...itemizedRequired.keys()].flatMap((prioId) =>
        (details[prioId]?.rows ?? [])
          .filter((r) => num(r.value) > 0)
          .map((r) => ({ detailId: r.id, amount: num(r.value) }))
      );
      await saveAdjustments(webAPI, swapId, "increase", myIncreases, increases);
      onSaved();
    } catch (e) {
      setError(errorText(e, "Could not save where the incoming parts land."));
      setSaving(false);
    }
  };

  // Fund and SAG are spelled out: a line can differ from the package on either.
  const optionText = (c: PfLine): string => {
    const where = [c.fund && `Fund ${c.fund}`, c.sag && `SAG ${c.sag}`, `Funded ${moneyShort(c.funded)}`];
    return `${c.prioName} — ${c.rfName} (${where.filter(Boolean).join(", ")})`;
  };
  const total = packages.reduce((s, pkg) => s + pkg.total, 0);
  const unpicked = drafts.filter((d) => !d.pick).length;

  const detailBlock = (prioId: string, required: number, name: string, statusInTitle = false): React.ReactElement => {
    const b = details[prioId];
    return !b || b.loading ? (
      <Spinner size="tiny" label={`Loading ${name}…`} />
    ) : (
      // Table 2 — Itemized: the details rise by what this Prioritization receives.
      <DetailGrid
        mode="increase"
        rows={b.rows}
        required={required}
        statusInTitle={statusInTitle}
        onChange={(id, v) => setDetail(prioId, id, v)}
      />
    );
  };
  /** Balance label for a collapsible "Allocate to" title; nothing until the details load. */
  const detailStatus = (prioId: string, required: number): React.ReactNode => {
    const b = details[prioId];
    return b && !b.loading ? <DetailStatus mode="increase" rows={b.rows} required={required} /> : undefined;
  };

  const renderPart = (pkg: Package, d: Draft, index: number): React.ReactElement => {
    const sourceName = pkg.source.debitLine || pkg.source.debitPrioName;
    const split = pkg.parts.length > 1;
    const partName = split ? `part ${index + 1} of ${sourceName}` : sourceName;
    const compatible = (candidates ?? []).filter((c) =>
      compatibleFunds(funds.get(pkg.source.fundId), funds.get(c.fundId))
    );
    // A Prioritization another part of this package already lands on isn't offered again
    // (this part's own pick always stays listed).
    const taken = new Set(pkg.parts.filter((x) => x.key !== d.key && x.pick).map((x) => byId.get(x.pick)?.prioId));
    const fits = compatible.filter((c) => c.id === d.pick || !taken.has(c.prioId));
    const picked = byId.get(d.pick);
    const label = picked ? optionText(picked) : d.pick ? `${d.saved?.creditPrioName} — ${d.saved?.creditLine}` : "";
    const query = typed[d.key];
    const shown = fits.filter((c) => matches(optionText(c), query));
    const clearTyped = (): void => setTyped((t) => ({ ...t, [d.key]: undefined }));

    const picker =
      fits.length === 0 && !d.pick ? (
        <Text className={styles.muted}>
          {compatible.length === 0
            ? "No funded line of yours has the same appropriation and Fiscal Year."
            : "Every matching Prioritization is already used by another part."}
        </Text>
      ) : (
        <div className={styles.pickerRow}>
          <Combobox
            appearance="filled-lighter"
            className={mergeClasses(styles.editable, styles.lineSelect)}
            listbox={{ className: styles.listbox }}
            aria-label={`Allocate ${money(amountOf(pkg, d))} from ${partName} to`}
            placeholder="Type to search your lines"
            value={query ?? label}
            selectedOptions={d.pick ? [d.pick] : []}
            onChange={(e) => setTyped((t) => ({ ...t, [d.key]: e.target.value }))}
            onOptionSelect={(_, o) => {
              // Fluent "clears the selection" (no optionValue) as soon as the text is emptied or
              // stops matching it. Ignore that: keep what the user typed so they can search again,
              // and keep the pick (it can be changed, not cleared) — closing without choosing
              // shows it again.
              if (!o.optionValue) return;
              setPart(pkg.pfId, d.key, { pick: o.optionValue });
              clearTyped();
            }}
            onOpenChange={(_, o) => {
              if (!o.open) clearTyped();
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
          {/* Gray X right of the box: empties it and puts the cursor back in to search again.
            The current pick stays until another line is chosen (closing the list without
            choosing shows it again). */}
          <Button
            appearance="subtle"
            size="small"
            className={styles.iconButton}
            icon={<CloseIcon size={14} />}
            aria-label={`Clear the Allocate to box for ${partName}`}
            title="Clear"
            disabled={(query ?? label) === ""}
            // Keep focus in the box, so the list doesn't close and restore the pick.
            onMouseDown={(e) => e.preventDefault()}
            onClick={(e) => {
              setTyped((t) => ({ ...t, [d.key]: "" }));
              e.currentTarget.parentElement?.querySelector("input")?.focus();
            }}
          />
        </div>
      );
    // The picked line, spelled out under the box: the option text hides its SAG in the long
    // name. Chips in the package head's order (SAG · PG · FUND) so the two compare at a glance.
    const pickedSummary = d.pick ? (
      <div className={styles.pickedLine}>
        <Text className={styles.pickedLineName}>{picked ? picked.rfName : d.saved?.creditLine}</Text>
        {picked && <ChipList chips={sourceChips(picked.fund, picked.sag, picked.pg)} />}
      </div>
    ) : null;

    const inline = picked?.itemized && partsPerPrio.get(picked.prioId) === 1 ? picked : undefined;
    return (
      <div key={d.key} className={styles.partEntry}>
        {split && (
          <>
            <div className={styles.balanceRow}>
              <Text className={styles.partTitle}>Part {index + 1}</Text>
              <span className={styles.spacer} />
              {/* Same Remove button as a Prioritization block on the Sending side. */}
              <Button
                appearance="subtle"
                size="small"
                className={mergeClasses(styles.destructive, bordered, buttons.minorAction)}
                icon={<DeleteIcon />}
                aria-label={`Remove ${partName}`}
                onClick={() => removeDraft(pkg.pfId, d.key)}
              >
                Remove
              </Button>
            </div>
            <div className={styles.partLine}>
              <Text className={styles.fieldLabel}>Allocate:</Text>
              <AmountInput
                aria-label={`Amount of ${partName}`}
                value={d.amount}
                onChange={(v) => setPart(pkg.pfId, d.key, { amount: v })}
              />
            </div>
          </>
        )}
        {inline ? (
          <CollapsiblePanel
            label={`Allocate to, ${partName}`}
            title={
              <>
                Allocate to <span className={styles.pickedHint}>· {inline.prioName}</span>
              </>
            }
            // In the title, so the balance shows while the panel is folded.
            aside={detailStatus(inline.prioId, itemizedRequired.get(inline.prioId)?.amount ?? 0)}
          >
            {picker}
            {pickedSummary}
            {detailBlock(inline.prioId, itemizedRequired.get(inline.prioId)?.amount ?? 0, inline.prioName, true)}
          </CollapsiblePanel>
        ) : (
          <div className={styles.pickerField}>
            <Text className={styles.fieldLabel}>Allocate to</Text>
            {picker}
            {pickedSummary}
          </div>
        )}
      </div>
    );
  };

  const renderPackage = (pkg: Package): React.ReactElement => {
    const name = pkg.source.debitLine || pkg.source.debitPrioName;
    const left = pkg.total - allocated(pkg);
    return (
      <div key={pkg.pfId} className={styles.packageSection}>
        <LineHead
          name={name}
          nameClassName={styles.prioTitleReceive}
          chips={sourceChips(pkg.source.fundName, pkg.source.sagName, pkg.source.pgName)}
          cardTitle="Receiving"
          amount={pkg.total}
          second={{
            title: "Allocated",
            amount: placed(pkg),
            tone: Math.abs(placed(pkg) - pkg.total) < EPS ? "success" : "warning",
          }}
        />
        {/* Rule between what was sent and how it is being allocated. */}
        <Separator />
        {/* Split: a rule between parts (the one above Part 1 is the rule under the package
            head); none after the last part, so Split follows it directly. */}
        <div className={styles.partList}>
          {pkg.parts.map((d, i) => (
            <React.Fragment key={d.key}>
              {i > 0 && <Separator />}
              {renderPart(pkg, d, i)}
            </React.Fragment>
          ))}
        </div>
        {/* Only problems are called out here; the Allocated card shows progress. */}
        {pkg.parts.length > 1 && !packageOk(pkg) && (
          <div className={styles.balanceRow}>
            {Math.abs(left) >= EPS ? (
              <StatusLabel kind={left < 0 ? "danger" : "warning"}>
                {left > 0 ? `${money(left)} left to allocate` : `${money(-left)} over`}
              </StatusLabel>
            ) : (
              <StatusLabel kind="danger">Every part needs an amount above zero</StatusLabel>
            )}
          </div>
        )}
        <div className={styles.centerRow}>
          <Button
            appearance="subtle"
            size="small"
            className={mergeClasses(buttons.add, bordered, buttons.minorAction)}
            icon={<AddIcon size={16} />}
            aria-label={`Split ${name} into another part`}
            onClick={() => addPart(pkg.pfId)}
          >
            Split
          </Button>
        </div>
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
              · {unpicked} part{unpicked === 1 ? "" : "s"} not placed yet
            </span>
          )}
        </>
      }
      label={`Receiving from ${otherState.name}`}
      aside={<FlowLabel status={status} />}
      tone="aquamarine"
      defaultOpen={defaultOpen}
      onOpenChange={onOpenChange}
    >
      {incoming.length === 0 ? (
        <Text className={styles.muted}>
          {otherState.name} has not sent anything to {myState.name} yet.
        </Text>
      ) : candidates === null ? (
        <Spinner size="tiny" label="Loading your funded lines…" />
      ) : (
        <>
          <Text className={styles.muted}>
            Allocate what you receive to a funded line on one of your NPM Review Prioritizations whose Fund has the same
            appropriation and Fiscal Year. The Fund, PG and SAG can differ. Split an amount into parts to land it on
            more than one line. Requested is raised only when the new Funded would exceed it.
          </Text>
          {/* A strong rule above every package, so one package's Split doesn't run into the
              next package's title. */}
          <div>
            {packages.map((pkg) => (
              <React.Fragment key={pkg.pfId}>
                <Separator strong />
                {renderPackage(pkg)}
              </React.Fragment>
            ))}
          </div>

          {[...itemizedRequired]
            .filter(([prioId]) => (partsPerPrio.get(prioId) ?? 0) > 1)
            .map(([prioId, req]) => (
              <div key={prioId} className={styles.section}>
                <Separator strong />
                <div className={styles.balanceRow}>
                  <Text className={styles.prioTitleReceive}>{req.name}</Text>
                  <TagLabel>Itemized</TagLabel>
                  {detailStatus(prioId, req.amount)}
                </div>
                {detailBlock(prioId, req.amount, req.name, true)}
              </div>
            ))}
        </>
      )}

      {/* Confirm sits at the bottom of the module, below a separator. */}
      <Separator />
      {candidates !== null && !packagesOk && !saving && (
        <Text className={styles.muted}>The parts must add up to the amount received before saving.</Text>
      )}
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
          {saving ? "Allocating…" : "Allocate"}
        </Button>
      </div>
    </CollapsiblePanel>
  );
};
