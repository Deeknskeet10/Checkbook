import * as React from "react";
import { MoneyInput } from "./designSystem";
import { num, useStyles } from "./shared";

/**
 * §6.2 money box over the builder's string-backed amount state ("" = blank).
 * `live` keeps the running totals and Save state in step with typing.
 */
export const AmountBox = ({
  value,
  onChange,
  disabled,
  large,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  /** Bigger box + font, for the headline Amount to move field. */
  large?: boolean;
  "aria-label": string;
}): JSX.Element => {
  const styles = useStyles();
  return (
    <MoneyInput
      live
      aria-label={ariaLabel}
      className={large ? styles.amtInputLarge : styles.amtInput}
      disabled={disabled}
      value={value.trim() === "" ? null : num(value)}
      onCommit={(v) => onChange(v === null ? "" : String(v))}
    />
  );
};
