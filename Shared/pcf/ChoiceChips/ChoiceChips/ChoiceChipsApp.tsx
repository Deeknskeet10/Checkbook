import * as React from "react";
import { Choice, clampRows, setAll, splitChoices, toggleValue } from "./choices";

export interface ChoiceChipsProps {
  /** Unique per control instance: groups the radio buttons of a single-select column. */
  name: string;
  /** Column label, read by screen readers. */
  label: string;
  choices: Choice[];
  selected: number[];
  multiSelect: boolean;
  selectAll: boolean;
  prioritized: string | null;
  rowHeight: number | null;
  disabled: boolean;
  onChange: (selected: number[]) => void;
}

export const ChoiceChipsApp: React.FC<ChoiceChipsProps> = (props) => {
  const { name, label, choices, multiSelect, disabled, onChange } = props;

  // Local copy, so a click shows at once. index.ts passes a new array on every
  // updateView, which makes the form's value win again each time.
  const [selected, setSelected] = React.useState(props.selected);
  React.useEffect(() => setSelected(props.selected), [props.selected]);

  const commit = (next: number[]) => {
    setSelected(next);
    onChange(next);
  };

  if (choices.length === 0) {
    return <div className="choice-chips choice-chips-empty">No choices available.</div>;
  }

  const { priority, normal } = splitChoices(choices, props.prioritized);

  const renderChip = (choice: Choice) => {
    const checked = selected.includes(choice.value);
    const className =
      "choice-chips-chip" + (checked ? " is-checked" : "") + (disabled ? " is-disabled" : "");
    return (
      <label key={choice.value} className={className} title={choice.label}>
        {multiSelect ? (
          <input
            type="checkbox"
            checked={checked}
            disabled={disabled}
            onChange={() => commit(toggleValue(selected, choice.value))}
          />
        ) : (
          <input
            type="radio"
            name={name}
            checked={checked}
            disabled={disabled}
            onChange={() => commit([choice.value])}
            // A radio button can't be unchecked, so clicking the selected chip clears the column.
            onClick={() => {
              if (checked) commit([]);
            }}
          />
        )}
        <span>{choice.label}</span>
      </label>
    );
  };

  const selectedCount = choices.filter((c) => selected.includes(c.value)).length;
  const allSelected = selectedCount === choices.length;

  return (
    <div
      className="choice-chips"
      role={multiSelect ? "group" : "radiogroup"}
      aria-label={label}
      style={{ "--choice-chips-rows": clampRows(props.rowHeight) } as React.CSSProperties}
    >
      {multiSelect && props.selectAll && (
        <label className={"choice-chips-all" + (disabled ? " is-disabled" : "")}>
          <input
            type="checkbox"
            checked={allSelected}
            disabled={disabled}
            ref={(el) => {
              if (el) el.indeterminate = selectedCount > 0 && !allSelected;
            }}
            onChange={() => commit(setAll(selected, choices, !allSelected))}
          />
          <span>Select all</span>
        </label>
      )}
      {priority.length > 0 && (
        <div className="choice-chips-section choice-chips-priority">{priority.map(renderChip)}</div>
      )}
      {normal.length > 0 && (
        <div className="choice-chips-section choice-chips-normal">{normal.map(renderChip)}</div>
      )}
    </div>
  );
};
