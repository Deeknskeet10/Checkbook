import * as React from "react";
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { ChoiceChipsApp, ChoiceChipsProps } from "./ChoiceChipsApp";

type ChoiceProperty =
  | ComponentFramework.PropertyTypes.OptionSetProperty
  | ComponentFramework.PropertyTypes.MultiSelectOptionSetProperty;

let instances = 0;

/**
 * The column's own type decides. The property type comes from the form's binding, which
 * can say MultiSelectOptionSet for a single-select column, so it is only the fallback.
 */
function isMultiSelect(property: ChoiceProperty): boolean {
  const columnType = (property.attributes as { Type?: string } | undefined)?.Type;
  if (columnType) return /multi/i.test(columnType);
  return Array.isArray(property.raw) || /multi/i.test(property.type);
}

export class ChoiceChips implements ComponentFramework.ReactControl<IInputs, IOutputs> {
  private readonly name = `choice-chips-${++instances}`;
  private notifyOutputChanged: () => void;
  private multiSelect = false;
  private selected: number[] = [];

  constructor() {
    // Empty
  }

  public init(
    context: ComponentFramework.Context<IInputs>,
    notifyOutputChanged: () => void
  ): void {
    this.notifyOutputChanged = notifyOutputChanged;
  }

  public updateView(context: ComponentFramework.Context<IInputs>): React.ReactElement {
    const property = context.parameters.choice as ChoiceProperty;

    // Column security: the user may not be allowed to see the value.
    if (property.security && !property.security.readable) {
      return React.createElement("div", { className: "choice-chips choice-chips-empty" }, "•••••");
    }

    const { raw } = property;
    this.multiSelect = isMultiSelect(property);
    this.selected = Array.isArray(raw) ? [...raw] : raw === null || raw === undefined ? [] : [raw];

    const props: ChoiceChipsProps = {
      name: this.name,
      label: [context.mode.label, property.attributes?.DisplayName].find(Boolean) ?? "Choices",
      choices: (property.attributes?.Options ?? []).map((o) => ({ value: o.Value, label: o.Label })),
      selected: this.selected,
      multiSelect: this.multiSelect,
      selectAll: context.parameters.selectAll?.raw === "Yes",
      prioritized: context.parameters.prioritized?.raw ?? null,
      rowHeight: context.parameters.rowHeight?.raw ?? null,
      disabled: context.mode.isControlDisabled || property.security?.editable === false,
      onChange: (selected) => {
        this.selected = selected;
        this.notifyOutputChanged();
      },
    };
    return React.createElement(ChoiceChipsApp, props);
  }

  public getOutputs(): IOutputs {
    // An empty column is null in Dataverse, for Choice and Choices alike.
    if (this.selected.length === 0) return { choice: null };
    return { choice: this.multiSelect ? this.selected : this.selected[0] };
  }

  public destroy(): void {
    // no-op
  }
}
