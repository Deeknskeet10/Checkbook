import * as React from "react";
import { FluentProvider, Spinner, Text, mergeClasses } from "@fluentui/react-components";
import {
  WebApi,
  SWAP,
  STATE,
  FV,
  ITEMS_SAVED_EVENT,
  STATECODE_ACTIVE,
  FIRST_PF_PART_FY,
  Part,
  Adjustment,
  StateRef,
  loadParts,
  packagesOf,
  sumAmounts,
  loadAdjustments,
  num,
  money,
  cleanId,
  errorText,
  flowStatus,
  FlowStatus,
  crossSagPairs,
  CrossSagPair,
  useStyles,
} from "./shared";
import { ChevronIcon, CollapsiblePanel, ErrorBar, NoticeBar, checkbookTheme, StatusLabel } from "./designSystem";
import { FlowLabel, NameCell, detailChips, lineChips, sourceChips } from "./details";
import { SendSide } from "./SendSide";
import { ReceiveSide } from "./ReceiveSide";

export interface SwapBuilderProps {
  webAPI: WebApi;
  recordId?: string;
  userId?: string;
}

// Administrators see (and can act for) both states, side by side.
const ADMIN_ROLES = ["System Administrator", "Book - Checkbook Administrator"];
type Side = "A" | "B";

interface Loaded {
  active: boolean;
  approved: boolean; // either state or BE — SwapLineLock freezes the lines
  stateAApproved: boolean;
  stateBApproved: boolean;
  /** book_crosssag, kept by SwapRollupPlugin (sync) on every part save: BE must approve. */
  crossSag: boolean;
  fy: number | null;
  stateA: StateRef | null;
  stateB: StateRef | null;
  stateABu: string;
  stateBBu: string;
  userBu: string;
  isAdmin: boolean;
  parts: Part[];
  reductions: Adjustment[];
  increases: Adjustment[];
  /** The reload this data came from. The editable sides are keyed on it, not on reloadKey:
   *  they seed their state from props on mount, so they must remount only once the fresh
   *  data has arrived — remounting on the save event would seed them with the old data. */
  version: number;
}

/**
 * FY27 State Swap entry (docs/StateSwap-FY27-Redesign.md §7). Each state has its own panel:
 * what it sends (+ detail reductions) and where the parts sent to it land (+ detail increases).
 * A user sees only the panel of the state whose business unit they belong to (the same test
 * SwapValidator uses for approvals); an administrator sees both, 50 / 50, and can fold either
 * one (never both) to a narrow rail showing the state abbreviation. Users outside both
 * states see both read-only. Once either state approves, SwapLineLock freezes everything
 * and every panel shows its read-only summary.
 */
export const SwapBuilderApp: React.FC<SwapBuilderProps> = ({ webAPI, recordId, userId }) => {
  const styles = useStyles();
  const id = cleanId(recordId);
  const [loading, setLoading] = React.useState(true);
  const [data, setData] = React.useState<Loaded | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [reloadKey, setReloadKey] = React.useState(0);
  // Admin (two-panel) view only: the side folded to its abbreviation rail. One at most —
  // collapsing the open side while the other is collapsed swaps them.
  const [collapsed, setCollapsed] = React.useState<Side | null>(null);
  // Each state panel shows its own flow first: State A Sending → Receiving, State B
  // Receiving → Sending. The second one starts collapsed. Kept here, not in the panel, so
  // a panel the user opened stays open when the sides remount after a save.
  const [secondOpen, setSecondOpen] = React.useState<Record<Side, boolean>>({ A: false, B: false });

  React.useEffect(() => {
    const onSaved = (): void => setReloadKey((k) => k + 1);
    window.addEventListener(ITEMS_SAVED_EVENT, onSaved);
    return () => window.removeEventListener(ITEMS_SAVED_EVENT, onSaved);
  }, []);

  React.useEffect(() => {
    if (!id) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const uid = cleanId(userId);
        // Role query mirrors UserRoleHelper: direct OR team-derived roles.
        const roleQuery = uid
          ? webAPI.retrieveMultipleRecords(
              "role",
              "?$select=name&$filter=" +
                `systemuserroles_association/any(o:o/systemuserid eq ${uid})` +
                ` or teamroles_association/any(t:t/teammembership_association/any(m:m/systemuserid eq ${uid}))`
            )
          : Promise.resolve({ entities: [] as ComponentFramework.WebApi.Entity[], nextLink: "" });
        const userQuery = uid
          ? webAPI.retrieveRecord("systemuser", uid, "?$select=_businessunitid_value")
          : Promise.resolve({} as ComponentFramework.WebApi.Entity);
        const [rec, roles, user, parts, reductions, increases] = await Promise.all([
          webAPI.retrieveRecord(
            SWAP,
            id,
            "?$select=statecode,book_newfiscalyear,_book_statea_value,_book_stateb_value," +
              "book_stateaapproved,book_statebapproved,book_beapproved,book_crosssag"
          ),
          roleQuery,
          userQuery,
          loadParts(webAPI, id),
          loadAdjustments(webAPI, id, "reduction"),
          loadAdjustments(webAPI, id, "increase"),
        ]);
        const stateRef = (attr: string): StateRef | null =>
          rec[`_${attr}_value`]
            ? { id: cleanId(rec[`_${attr}_value`]), name: (rec[`_${attr}_value${FV}`] as string) ?? "" }
            : null;
        const stateA = stateRef("book_statea");
        const stateB = stateRef("book_stateb");
        // One read per state: its owning BU (party test) and abbreviation (collapsed panel).
        const buOf = async (s: StateRef | null): Promise<string> => {
          if (!s) return "";
          const st = await webAPI.retrieveRecord(STATE, s.id, "?$select=_owningbusinessunit_value,book_abbreviation");
          s.abbr = ((st.book_abbreviation as string | null) ?? "").trim() || undefined;
          return cleanId(st._owningbusinessunit_value);
        };
        const [stateABu, stateBBu] = await Promise.all([buOf(stateA), buOf(stateB)]);
        if (cancelled) return;
        setData({
          active: num(rec.statecode) === STATECODE_ACTIVE,
          approved: rec.book_stateaapproved === true || rec.book_statebapproved === true || rec.book_beapproved === true,
          stateAApproved: rec.book_stateaapproved === true,
          stateBApproved: rec.book_statebapproved === true,
          crossSag: rec.book_crosssag === true,
          fy: rec.book_newfiscalyear == null ? null : num(rec.book_newfiscalyear),
          stateA,
          stateB,
          stateABu,
          stateBBu,
          userBu: cleanId(user._businessunitid_value),
          isAdmin: roles.entities.some((r) => ADMIN_ROLES.includes(r.name as string)),
          parts,
          reductions,
          increases,
          version: reloadKey,
        });
        setError(null);
      } catch (e) {
        if (!cancelled) setError(errorText(e, "Could not load the State Swap."));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [webAPI, id, userId, reloadKey]);

  const wrap = (child: React.ReactNode): React.ReactElement => (
    <FluentProvider theme={checkbookTheme} style={{ width: "100%" }}>
      <div className={styles.root}>{child}</div>
    </FluentProvider>
  );
  // §8 "Waiting for data": one sentence on a grey panel.
  const awaiting = (text: string): React.ReactElement =>
    wrap(
      <div className={styles.awaiting}>
        <Text>{text}</Text>
      </div>
    );
  // §8 feedback bars: error / warning / info share one design (tint, left rule, no icon).
  const banner = (intent: "info" | "warning" | "error", text: string): React.ReactElement =>
    intent === "error" ? <ErrorBar>{text}</ErrorBar> : <NoticeBar kind={intent}>{text}</NoticeBar>;

  if (!id) return awaiting("Save the State Swap first (Name, Fiscal Year, State A and State B) to build the swap.");
  if (loading && !data) return wrap(<Spinner size="tiny" label="Loading State Swap…" />);
  if (error || !data) return wrap(banner("error", error ?? "Could not load the State Swap."));
  if (data.fy == null) return awaiting("Set the Fiscal Year and save to build the swap.");
  if (data.fy < FIRST_PF_PART_FY) return awaiting("FY26 State Swaps use the Swap Items grid below.");
  if (!data.stateA || !data.stateB) return awaiting("Set State A and State B and save to build the swap.");

  const fy = data.fy;
  const stateA = data.stateA;
  const stateB = data.stateB;
  const party: Side | null =
    data.userBu && data.userBu === data.stateABu ? "A" : data.userBu && data.userBu === data.stateBBu ? "B" : null;
  // Admins see both; a party sees only its own state; anyone else sees neither.
  const sides: Side[] = data.isAdmin ? ["A", "B"] : party ? [party] : [];
  const locked = !data.active || data.approved;
  const canEdit = (side: Side): boolean => !locked && (data.isAdmin || party === side);
  // The listener above reloads this control too (and the approval bar re-reads readiness).
  const done = (): void => {
    window.dispatchEvent(new CustomEvent(ITEMS_SAVED_EVENT, { detail: { id } }));
  };

  // Cross-SAG notice, from saved data: shown once any part has a landing line (until then
  // there is nothing to compare). Colour follows the server's book_crosssag; the SAG pairs
  // are named from the parts.
  const nameOf = (stateId: string): string => (stateId === stateA.id ? stateA.name : stateB.name);
  const otherOf = (stateId: string): string => (stateId === stateA.id ? stateB.name : stateA.name);
  const anyPlaced = data.parts.some((p) => p.creditPfId);
  const pairs = data.crossSag ? crossSagPairs(data.parts, nameOf, otherOf) : [];
  const crossSagNotice = !anyPlaced
    ? null
    : data.crossSag
      ? banner(
          "warning",
          `${crossSagText(pairs)} BE Approval is required.`
        )
      : banner("info", "This Swap doesn't include any cross-SAG allocation, no BE approval is needed.");

  return wrap(
    <>
      {locked &&
        banner(
          "warning",
          "A state has approved this swap (or it has been processed), so it is locked. A denial re-opens editing."
        )}
      {sides.length === 0 &&
        banner("info", `Only ${stateA.name} and ${stateB.name} users can view this swap.`)}
      {crossSagNotice}
      <div
        className={mergeClasses(
          styles.panels,
          sides.length === 2 && styles.panelsTwo,
          sides.length === 2 && collapsed === "A" && styles.panelsCollapsedA,
          sides.length === 2 && collapsed === "B" && styles.panelsCollapsedB
        )}
      >
        {sides.map((side) => {
          const mine = side === "A" ? stateA : stateB;
          const canCollapse = sides.length === 2;
          const isCollapsed = canCollapse && collapsed === side;
          const abbr = mine.abbr ?? mine.name.slice(0, 2).toUpperCase();
          // State A sits on the left, so it folds leftward; State B folds rightward.
          const arrow = (pointLeft: boolean): React.ReactElement =>
            pointLeft ? (
              <span className={styles.flip}>
                <ChevronIcon open={false} size={20} />
              </span>
            ) : (
              <ChevronIcon open={false} size={20} />
            );
          const other = side === "A" ? stateB : stateA;
          const sent = data.parts.filter((l) => l.debitStateId === mine.id);
          const incoming = data.parts.filter((l) => l.debitStateId === other.id);
          const myReductions = data.reductions.filter((a) => a.stateId === mine.id);
          const myIncreases = data.increases.filter((a) => a.stateId === mine.id);
          // Pending / Accepted: has the receiver allocated each direction? (saved data)
          const sendStatus = flowStatus(sent, data.increases.filter((a) => a.stateId === other.id));
          const receiveStatus = flowStatus(incoming, myIncreases);
          const receiveFirst = side === "B";
          const second = {
            defaultOpen: secondOpen[side],
            onOpenChange: (open: boolean) => setSecondOpen((s) => ({ ...s, [side]: open })),
          };
          const sendSide = (
            <SendSide
              key={`send-${side}-${data.version}`}
              webAPI={webAPI}
              swapId={id}
              fiscalYear={fy}
              myState={mine}
              otherState={other}
              myParts={sent}
              myReductions={myReductions}
              status={sendStatus}
              onSaved={done}
              {...(receiveFirst ? second : {})}
            />
          );
          const receiveSide = (
            <ReceiveSide
              key={`receive-${side}-${data.version}`}
              webAPI={webAPI}
              swapId={id}
              fiscalYear={fy}
              myState={mine}
              otherState={other}
              incoming={incoming}
              myIncreases={myIncreases}
              status={receiveStatus}
              onSaved={done}
              {...(receiveFirst ? {} : second)}
            />
          );
          return (
            <section
              key={side}
              className={mergeClasses(styles.panel, isCollapsed && styles.panelCollapsed)}
              aria-label={`State ${side}: ${mine.name}`}
            >
              {isCollapsed && (
                <button
                  type="button"
                  className={styles.rail}
                  aria-expanded={false}
                  aria-label={`Expand ${mine.name}`}
                  title={`Expand ${mine.name}`}
                  onClick={() => setCollapsed(null)}
                >
                  <span className={styles.railAbbr}>{abbr}</span>
                </button>
              )}
              <div className={mergeClasses(styles.panelBody, isCollapsed && styles.panelBodyHidden)}>
              <div className={styles.panelHead}>
                <div className={styles.panelTitle}>
                  <span className={styles.stateName}>{mine.name}</span>
                </div>
                <span className={styles.spacer} />
                {(side === "A" ? data.stateAApproved : data.stateBApproved) ? (
                  <StatusLabel kind="success">Approved</StatusLabel>
                ) : (
                  <StatusLabel kind="neutral">Not Yet Approved</StatusLabel>
                )}
                {canCollapse && (
                  <button
                    type="button"
                    className={styles.panelToggle}
                    aria-expanded={true}
                    aria-label={`Collapse ${mine.name}`}
                    title={`Collapse ${mine.name}`}
                    onClick={() => setCollapsed(side)}
                  >
                    {arrow(side === "A")}
                  </button>
                )}
              </div>
              {canEdit(side) ? (
                receiveFirst ? (
                  <>
                    {receiveSide}
                    {sendSide}
                  </>
                ) : (
                  <>
                    {sendSide}
                    {receiveSide}
                  </>
                )
              ) : (
                <StateSummary
                  me={mine}
                  other={other}
                  sent={sent}
                  incoming={incoming}
                  reductions={myReductions}
                  increases={myIncreases}
                  sendStatus={sendStatus}
                  receiveStatus={receiveStatus}
                  receiveFirst={receiveFirst}
                  second={second}
                />
              )}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );
};

/** Most cross-SAG pairs the banner spells out; beyond that it lists the first few and "...". */
const MAX_PAIRS_SHOWN = 3;

/**
 * First sentence of the cross-SAG banner.
 * Up to 3 pairs: "… from California SAG: 1G to Idaho SAG: 1H and Idaho SAG: 131 to California SAG: 121."
 * More: "… cross-SAG allocations of money (111 to 113 | 112 to 114 | 113 to 115...)."
 */
const crossSagText = (pairs: CrossSagPair[]): string => {
  if (pairs.length === 0) return "This Swap includes a cross-SAG allocation.";
  if (pairs.length > MAX_PAIRS_SHOWN) {
    const shown = pairs.slice(0, MAX_PAIRS_SHOWN).map((p) => `${p.from} to ${p.to}`);
    return `This Swap includes cross-SAG allocations of money (${shown.join(" | ")}...).`;
  }
  const full = pairs.map((p) => `${p.fromState} ${p.kind}: ${p.from} to ${p.toState} ${p.kind}: ${p.to}`);
  const joined = full.length === 1 ? full[0] : `${full.slice(0, -1).join(", ")} and ${full[full.length - 1]}`;
  return `This Swap includes allocation of money from ${joined}.`;
};

/** Read-only view of one state's side: what it sends, what it receives, and its detail adjustments. */
const StateSummary: React.FC<{
  me: StateRef;
  other: StateRef;
  sent: Part[];
  incoming: Part[];
  reductions: Adjustment[];
  increases: Adjustment[];
  sendStatus: FlowStatus;
  receiveStatus: FlowStatus;
  /** State B: Receiving above Sending. */
  receiveFirst: boolean;
  /** Open state of the second (lower) panel, kept by the shell. */
  second: { defaultOpen: boolean; onOpenChange: (open: boolean) => void };
}> = ({ me, other, sent, incoming, reductions, increases, sendStatus, receiveStatus, receiveFirst, second }) => {
  const styles = useStyles();

  // One row per package; a split one lists where each part lands.
  const landsOn = (parts: Part[]): React.ReactElement[] =>
    parts.map((p, i) => (
      <div key={p.id}>
        {parts.length > 1 && (
          <div className={styles.partLabel}>
            Part {i + 1}: {money(p.amount)}
          </div>
        )}
        {p.creditPfId ? (
          <>
            <div>{p.creditPrioName}</div>
            <div className={styles.muted}>{p.creditLine}</div>
          </>
        ) : (
          <span className={styles.muted}>Not chosen yet</span>
        )}
      </div>
    ));

  const adjustments = (rows: Adjustment[], header: string, sign: string): React.ReactElement | null =>
    rows.length === 0 ? null : (
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th className={styles.th}>Item</th>
              <th className={mergeClasses(styles.th, styles.num)}>{header}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={styles.row}>
                <td className={mergeClasses(styles.td, styles.identity)}>
                  <NameCell name={r.item} chips={detailChips(r.tdc, r.mdep)} />
                </td>
                <td className={mergeClasses(styles.td, styles.num)}>
                  {sign}
                  {money(r.amount)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );

  // Sent packages grouped by Prioritization, as the editor shows them.
  const groups = new Map<string, Part[][]>();
  for (const parts of packagesOf(sent).values()) {
    const name = parts[0].debitPrioName;
    groups.set(name, [...(groups.get(name) ?? []), parts]);
  }

  const sendingPanel = (
    <CollapsiblePanel
      title={`Sending ${money(sent.reduce((s, l) => s + l.amount, 0))} to ${other.name}`}
      aside={<FlowLabel status={sendStatus} />}
      tone="blue"
      {...(receiveFirst ? second : {})}
    >
      {sent.length === 0 ? (
        <Text className={styles.muted}>Nothing sent to {other.name} yet.</Text>
      ) : (
        <>
          {[...groups].map(([prioName, packages]) => (
            <div key={prioName} className={styles.section}>
              <Text className={styles.blockTitle}>{prioName}</Text>
              <div className={styles.tableWrap}>
                <table className={styles.table}>
                  <thead>
                    <tr>
                      <th className={styles.th}>Requirement Fundings</th>
                      <th className={mergeClasses(styles.th, styles.num)}>Sending</th>
                      <th className={styles.th}>Lands On</th>
                    </tr>
                  </thead>
                  <tbody>
                    {packages.map((parts) => (
                      <tr key={parts[0].debitPfId} className={styles.row}>
                        <td className={mergeClasses(styles.td, styles.identity)}>
                          <NameCell
                            name={parts[0].debitLine || prioName}
                            chips={lineChips(parts[0].fundName, parts[0].sagName)}
                          />
                        </td>
                        <td className={mergeClasses(styles.td, styles.num)}>{money(sumAmounts(parts))}</td>
                        <td className={styles.td}>{landsOn(parts)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ))}
          {adjustments(reductions, "Reduced By", "−")}
        </>
      )}
    </CollapsiblePanel>
  );
  const receivingPanel = (
    <CollapsiblePanel
      title={`Receiving ${money(incoming.reduce((s, l) => s + l.amount, 0))} from ${other.name}`}
      aside={<FlowLabel status={receiveStatus} />}
      tone="aquamarine"
      {...(receiveFirst ? {} : second)}
    >
      {incoming.length === 0 ? (
        <Text className={styles.muted}>
          {other.name} has not sent anything to {me.name} yet.
        </Text>
      ) : (
        <>
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th className={styles.th}>From {other.name}</th>
                  <th className={mergeClasses(styles.th, styles.num)}>Amount</th>
                  <th className={styles.th}>Lands On</th>
                </tr>
              </thead>
              <tbody>
                {[...packagesOf(incoming).values()].map((parts) => (
                  <tr key={parts[0].debitPfId} className={styles.row}>
                    <td className={mergeClasses(styles.td, styles.identity)}>
                      <NameCell
                        name={parts[0].debitLine || parts[0].debitPrioName}
                        chips={sourceChips(parts[0].fundName, parts[0].sagName, parts[0].pgName)}
                      />
                    </td>
                    <td className={mergeClasses(styles.td, styles.num)}>{money(sumAmounts(parts))}</td>
                    <td className={styles.td}>{landsOn(parts)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {adjustments(increases, "Increased By", "+")}
        </>
      )}
    </CollapsiblePanel>
  );

  return receiveFirst ? (
    <>
      {receivingPanel}
      {sendingPanel}
    </>
  ) : (
    <>
      {sendingPanel}
      {receivingPanel}
    </>
  );
};
