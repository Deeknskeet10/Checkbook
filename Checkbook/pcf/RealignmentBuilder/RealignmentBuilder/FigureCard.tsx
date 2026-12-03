import * as React from "react";
import { mergeClasses } from "@fluentui/react-components";
import { money, moneyShort, usd, useStyles } from "./shared";

/**
 * Figure card (same design as TurnInBuilder): 13px title, 20px short amount ($1.00M),
 * 14px exact amount beneath. `tone` tints it: available = blue, success = green, else grey.
 * `delta` adds a "(+$x)" / "(-$x)" line under the exact amount — previews the credit (+) and
 * debit (-) side of the move. warning = yellow.
 */
export const FigureCard: React.FC<{
  title: string;
  value: number;
  tone?: "neutral" | "available" | "success" | "warning" | "danger";
  delta?: number;
}> = ({ title, value, tone = "neutral", delta = 0 }) => {
  const styles = useStyles();
  return (
    <div
      className={mergeClasses(
        styles.card,
        tone === "available" && styles.cardAvailable,
        tone === "success" && styles.cardSuccess,
        tone === "warning" && styles.cardWarning,
        tone === "danger" && styles.cardDanger
      )}
    >
      <span className={styles.cardTitle}>{title}</span>
      <span className={styles.cardValue}>{moneyShort(value)}</span>
      <span className={styles.cardSub}>${money(value)}</span>
      {delta !== 0 && (
        <span className={styles.cardDelta}>({delta > 0 ? "+" : ""}{usd(delta)})</span>
      )}
    </div>
  );
};
