import * as React from "react";
import { Text, mergeClasses } from "@fluentui/react-components";
import { DetailRow, EPS, FlowStatus, num, money, useStyles } from "./shared";
import { CB, ChipData, ChipList, ErrorBar, ItemName, MoneyCard, MoneyInput, StatusLabel, moneyShort } from "./designSystem";

// ---- shared cells ------------------------------------------------------------

/**
 * Money box (Design Documentation §6.2) over the builders' string state: "" = blank.
 * `live` so totals, balance labels and the Save button track typing.
 */
export const AmountInput: React.FC<{
  value: string;
  onChange: (value: string) => void;
  "aria-label": string;
}> = ({ value, onChange, "aria-label": ariaLabel }) => {
  const styles = useStyles();
  return (
    <MoneyInput
      live
      aria-label={ariaLabel}
      className={styles.amtInput}
      value={value.trim() === "" ? null : num(value)}
      onCommit={(v) => onChange(v === null ? "" : String(v))}
    />
  );
};

const chips = (pairs: [string, string, string][]): ChipData[] =>
  pairs.filter(([, , value]) => value !== "").map(([type, label, value]) => ({ type, label, value }));

/** FUND / SAG chips under a Requirement Funding name (Table 1). */
export const lineChips = (fund: string, sag: string): ChipData[] =>
  chips([
    ["fund", "FUND", fund],
    ["sag", "SAG", sag],
  ]);
/** FUNDED (abbreviated) / SAG / PG / FUND chips under a Requirement Funding line being sent.
 *  SAG comes early so it stays visible when ChipList folds the rest into "+N"
 *  (SAG · PG · FUND in the same order as the Receiving side, so the two compare at a glance). */
export const fundedLineChips = (funded: number, fund: string, sag: string, pg: string): ChipData[] =>
  chips([
    ["funded", "FUNDED", moneyShort(funded)],
    ["sag", "SAG", sag],
    ["pg", "PG", pg],
    ["fund", "FUND", fund],
  ]);
/** SAG / PG / FUND chips under an incoming amount: where the money comes from. */
export const sourceChips = (fund: string, sag: string, pg: string): ChipData[] =>
  chips([
    ["sag", "SAG", sag],
    ["pg", "PG", pg],
    ["fund", "FUND", fund],
  ]);
/** TDC / MDEP chips under an item name (Table 2), as on the Itemized Details Grid. */
export const detailChips = (tdc: string, mdep: string): ChipData[] =>
  chips([
    ["tdc", "TDC", tdc],
    ["mdep", "MDEP", mdep],
  ]);

/** Identity cell: name (600) with its Label: Value chips underneath (§7 / §8). */
export const NameCell: React.FC<{ name: string; chips: ChipData[] }> = ({ name, chips: list }) => (
  <>
    <ItemName name={name} />
    <ChipList chips={list} />
  </>
);

/**
 * Line / package heading (no table header): name + chips left, compacted money card right.
 * An optional second card sits to the right of the first (Receiving → Allocated).
 */
export const LineHead: React.FC<{
  name: string;
  chips: ChipData[];
  cardTitle: string;
  amount: number;
  second?: { title: string; amount: number; tone?: "success" | "warning" };
  /** Restyles the name (e.g. the Receiving package title: 16px aquamarine). */
  nameClassName?: string;
}> = ({ name, chips: list, cardTitle, amount, second, nameClassName }) => {
  const styles = useStyles();
  const first = <MoneyCard compacted title={cardTitle} amount={amount} />;
  return (
    <div className={styles.lineHead}>
      <div className={styles.lineName}>
        <ItemName name={nameClassName ? <span className={nameClassName}>{name}</span> : name} />
        <ChipList chips={list} />
      </div>
      {second ? (
        // Two cards: 40px apart, so the pair reads as two figures, not one wide one.
        <div className={styles.cardPair}>
          {first}
          <MoneyCard compacted title={second.title} amount={second.amount} tone={second.tone} />
        </div>
      ) : (
        first
      )}
    </div>
  );
};

/** Pending fund allocation / Accepted status labels for a Sending or Receiving panel header. */
export const FlowLabel: React.FC<{ status: FlowStatus }> = ({ status }) =>
  status === "accepted" ? (
    <StatusLabel kind="success">Accepted</StatusLabel>
  ) : status === "pending" ? (
    <StatusLabel kind="warning">Pending fund allocation</StatusLabel>
  ) : null;

/**
 * Funded before → after: the current amount, then (when the entry is above zero) the change
 * and the new amount (bold). Increases are green, reductions blue; a reduction larger than
 * the funding turns both red.
 */
export const FundedChange: React.FC<{ funded: number; change: number; mode: DetailMode }> = ({ funded, change, mode }) => {
  const styles = useStyles();
  if (!(change > EPS)) return <>{money(funded)}</>;
  const reduce = mode === "reduce";
  const color = reduce && change > funded + EPS ? CB.danger : reduce ? CB.brandPressed : CB.addText;
  return (
    <div className={styles.stack}>
      <span>{money(funded)}</span>
      <span style={{ color }}>
        ({reduce ? "−" : "+"}
        {money(change)})
      </span>
      <span style={{ color, fontWeight: 600 }}>{money(reduce ? funded - change : funded + change)}</span>
    </div>
  );
};

// ---- Table 2: Itemized ---------------------------------------------------------

/**
 * Itemized Detail grid for one Prioritization. Reductions (sending side) and increases
 * (receiving side) are Prio-level amounts: they must total exactly what the Prioritization
 * sends / receives across all its parts, but which detail pairs with which line doesn't
 * matter (docs/StateSwap-FY27-Redesign.md §2). SwapRules enforces the same at approval.
 */
export type DetailMode = "reduce" | "increase";

export const detailTotal = (rows: DetailRow[]): number => rows.reduce((s, r) => s + num(r.value), 0);
export const detailInvalid = (rows: DetailRow[], mode: DetailMode): boolean =>
  rows.some((r) => num(r.value) < 0 || (mode === "reduce" && num(r.value) > r.funded + EPS));
export const detailBalanced = (rows: DetailRow[], required: number): boolean =>
  Math.abs(detailTotal(rows) - required) < EPS;

/**
 * Balance of an Itemized Detail grid. Red for anything invalid (an amount below zero or above
 * a detail's funding, or a total over what's required); yellow only while some is left to enter.
 * Shown in the grid's Total row, or by the caller in a collapsible panel's title so it stays
 * visible while the panel is folded.
 */
export const DetailStatus: React.FC<{ mode: DetailMode; rows: DetailRow[]; required: number }> = ({
  mode,
  rows,
  required,
}) => {
  if (rows.length === 0) return null;
  const left = required - detailTotal(rows);
  const invalid = detailInvalid(rows, mode);
  return detailBalanced(rows, required) ? (
    invalid ? (
      <StatusLabel kind="danger">Invalid amount</StatusLabel>
    ) : (
      <StatusLabel kind="success">Balanced</StatusLabel>
    )
  ) : (
    <StatusLabel kind={invalid || left < 0 ? "danger" : "warning"}>
      {left > 0 ? `${money(left)} remaining` : `${money(-left)} over`}
    </StatusLabel>
  );
};

export const DetailGrid: React.FC<{
  mode: DetailMode;
  rows: DetailRow[];
  required: number;
  onChange: (detailId: string, value: string) => void;
  /** The caller shows <DetailStatus> in its panel title, so the Total row leaves it out. */
  statusInTitle?: boolean;
}> = ({ mode, rows, required, onChange, statusInTitle }) => {
  const styles = useStyles();
  const entered = detailTotal(rows);
  const verb = mode === "reduce" ? "reduce" : "increase";
  const invalid = detailInvalid(rows, mode);
  return (
    <div className={styles.section}>
      <Text className={styles.muted}>
        Itemized: {verb} its details by a total of {money(required)}
        {mode === "reduce" ? " (Funded and Requested drop together)." : "."}
      </Text>
      {rows.length === 0 ? (
        <Text className={styles.muted}>This Prioritization has no Itemized Details.</Text>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th className={styles.th}>Item</th>
                <th className={mergeClasses(styles.th, styles.num)}>Funded</th>
                <th className={mergeClasses(styles.th, styles.num)}>Requested</th>
                <th className={mergeClasses(styles.th, styles.num)}>
                  {mode === "reduce" ? "Reduced By" : "Allocation"}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={styles.row}>
                  <td className={mergeClasses(styles.td, styles.identity)}>
                    <NameCell name={r.item} chips={detailChips(r.tdc, r.mdep)} />
                  </td>
                  <td className={mergeClasses(styles.td, styles.num)}>
                    <FundedChange funded={r.funded} change={num(r.value)} mode={mode} />
                  </td>
                  <td className={mergeClasses(styles.td, styles.num)}>{money(r.requested)}</td>
                  <td className={mergeClasses(styles.td, styles.num)}>
                    <AmountInput
                      aria-label={`${mode === "reduce" ? "Reduce" : "Increase"} ${r.item} (${r.name}) by`}
                      value={r.value}
                      onChange={(v) => onChange(r.id, v)}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className={styles.totalRow}>
                <td className={styles.td} colSpan={3}>
                  <div className={styles.balanceRow}>
                    <span>Total</span>
                    {!statusInTitle && <DetailStatus mode={mode} rows={rows} required={required} />}
                  </div>
                </td>
                <td className={mergeClasses(styles.td, styles.num)}>
                  <div className={styles.stack}>
                    <span>{money(entered)}</span>
                    <span className={styles.muted}>of {money(required)}</span>
                  </div>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
      {invalid && (
        <ErrorBar>
          {mode === "reduce"
            ? "A reduction is negative or exceeds the funding on that Itemized Detail."
            : "An increase is negative."}
        </ErrorBar>
      )}
    </div>
  );
};
