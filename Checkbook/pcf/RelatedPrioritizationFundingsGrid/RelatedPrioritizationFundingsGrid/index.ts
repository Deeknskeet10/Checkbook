import * as React from "react";
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import {
  RelatedPrioritizationFundingsGridApp,
  RelatedPrioritizationFundingsGridProps,
} from "./components/RelatedPrioritizationFundingsGridApp";

export class RelatedPrioritizationFundingsGrid
  implements ComponentFramework.ReactControl<IInputs, IOutputs>
{
  private notifyOutputChanged: () => void;

  constructor() {
    // Empty
  }

  public init(
    context: ComponentFramework.Context<IInputs>,
    notifyOutputChanged: () => void
  ): void {
    this.notifyOutputChanged = notifyOutputChanged;
    context.mode.trackContainerResize(true);

    // A subgrid hands the control only its "Rows" page (often 5). Ask for a
    // large page so a Requirement Funding with many allocations renders whole.
    const paging = context.parameters.prioritizationFundings?.paging as
      | (ComponentFramework.PropertyTypes.DataSet["paging"] & {
          setPageSize?: (size: number) => void;
        })
      | undefined;
    if (paging && typeof paging.setPageSize === "function") {
      paging.setPageSize(250);
    }
  }

  public updateView(
    context: ComponentFramework.Context<IInputs>
  ): React.ReactElement {
    // The totals row must cover every allocation, not just the loaded page, so
    // pull any remaining pages. Each loadNextPage triggers another updateView;
    // this converges when hasNextPage is false.
    const paging = context.parameters.prioritizationFundings?.paging;
    if (paging && paging.hasNextPage && typeof paging.loadNextPage === "function") {
      paging.loadNextPage();
    }

    const ctxInfo = (context.mode as unknown as {
      contextInfo?: { entityId?: string; entityRecordName?: string };
    }).contextInfo;

    const props: RelatedPrioritizationFundingsGridProps = {
      dataset: context.parameters.prioritizationFundings,
      webAPI: context.webAPI,
      navigation: (context as unknown as { navigation: ComponentFramework.Navigation })
        .navigation,
      requirementFundingId: ctxInfo?.entityId,
    };
    return React.createElement(RelatedPrioritizationFundingsGridApp, props);
  }

  public getOutputs(): IOutputs {
    return {};
  }

  public destroy(): void {
    // no-op
  }
}
