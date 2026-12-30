import * as React from "react";
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import { UfrSpendPlanGridApp } from "./components/UfrSpendPlanGridApp";

export class UfrSpendPlanGrid
  implements ComponentFramework.ReactControl<IInputs, IOutputs>
{
  constructor() {
    // Empty
  }

  public init(context: ComponentFramework.Context<IInputs>): void {
    context.mode.trackContainerResize(true);
  }

  public updateView(
    context: ComponentFramework.Context<IInputs>
  ): React.ReactElement {
    // contextInfo is undocumented but stable: the id of the form's record (the UFR).
    const contextInfo = (context.mode as unknown as {
      contextInfo?: { entityId?: string };
    }).contextInfo;
    return React.createElement(UfrSpendPlanGridApp, {
      webAPI: context.webAPI,
      isDisabled: context.mode.isControlDisabled,
      width: context.mode.allocatedWidth,
      ufrId: contextInfo?.entityId ?? null,
    });
  }

  public getOutputs(): IOutputs {
    return {};
  }

  public destroy(): void {
    // no-op
  }
}
