import * as React from "react";
import { MessageBar, MessageBarBody, Text, mergeClasses } from "@fluentui/react-components";
import { DetailRow, EPS, num, money, useStyles } from "./shared";
import { ChipData, ChipList, ItemName, MoneyInput, StatusLabel } from "./designSystem";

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
/** FUND / SAG / PG chips under an incoming leg: a leg lands on a line with the same Fund and PG. */
export const legChips = (fund: string, sag: string, pg: string): ChipData[] =>
  chips([
    ["fund", "FUND", fund],
    ["sag", "SAG", sag],
    ["pg", "PG", pg],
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

// ---- Table 2: Itemized ---------------------------------------------------------

/**
 * Itemized Detail grid for one Prioritization. Reductions (sending side) and increases
 * (receiving side) are Prio-level amounts: they must total exactly what the Prioritization
 * sends / receives across all its legs, but which detail pairs with which line doesn't
 * matter (docs/StateSwap-FY27-Redesign.md §2). SwapRules enforces the same at approval.
 */
export type DetailMode = "reduce" | "increase";

export const detailTotal = (rows: DetailRow[]): number => rows.reduce((s, r) => s + num(r.value), 0);
export const detailInvalid = (rows: DetailRow[], mode: DetailMode): boolean =>
  rows.some((r) => num(r.value) < 0 || (mode === "reduce" && num(r.value) > r.funded + EPS));
export const detailBalanced = (rows: DetailRow[], required: number): boolean =>
  Math.abs(detailTotal(rows) - required) < EPS;

export const DetailGrid: React.FC<{
  mode: DetailMode;
  rows: DetailRow[];
  required: number;
  onChange: (detailId: string, value: string) => void;
}> = ({ mode, rows, required, onChange }) => {
  const styles = useStyles();
  const entered = detailTotal(rows);
  const left = required - entered;
  const verb = mode === "reduce" ? "reduce" : "increase";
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
                  {mode === "reduce" ? "Reduced By" : "Increased By"}
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id} className={styles.row}>
                  <td className={mergeClasses(styles.td, styles.identity)}>
                    <NameCell name={r.item} chips={detailChips(r.tdc, r.mdep)} />
                  </td>
                  <td className={mergeClasses(styles.td, styles.num)}>{money(r.funded)}</td>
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
                    {detailBalanced(rows, required) ? (
                      <StatusLabel kind="success">Balanced</StatusLabel>
                    ) : (
                      <StatusLabel kind="warning">
                        {left > 0 ? `${money(left)} left to ${verb}` : `${money(-left)} over`}
                      </StatusLabel>
                    )}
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
      {detailInvalid(rows, mode) && (
        <MessageBar intent="error">
          <MessageBarBody>
            {mode === "reduce"
              ? "A reduction is negative or exceeds the funding on that Itemized Detail."
              : "An increase is negative."}
          </MessageBarBody>
        </MessageBar>
      )}
    </div>
  );
};
