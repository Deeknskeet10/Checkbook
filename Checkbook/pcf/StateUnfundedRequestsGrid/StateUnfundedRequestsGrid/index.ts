import * as React from "react";
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import {
  StateUnfundedRequestsGridApp,
  StateUnfundedRequestsGridProps,
} from "./components/StateUnfundedRequestsGridApp";

export class StateUnfundedRequestsGrid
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
    // large page so a Requirement Funding with many State UFRs renders whole.
    const paging = context.parameters.unfundedRequests?.paging as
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
    // The totals must cover every State UFR, not just the loaded page, so pull
    // any remaining pages. Each loadNextPage triggers another updateView; this
    // converges when hasNextPage is false.
    const paging = context.parameters.unfundedRequests?.paging;
    if (paging && paging.hasNextPage && typeof paging.loadNextPage === "function") {
      paging.loadNextPage();
    }

    const props: StateUnfundedRequestsGridProps = {
      dataset: context.parameters.unfundedRequests,
      navigation: (context as unknown as { navigation: ComponentFramework.Navigation })
        .navigation,
    };
    return React.createElement(StateUnfundedRequestsGridApp, props);
  }

  public getOutputs(): IOutputs {
    return {};
  }

  public destroy(): void {
    // no-op
  }
}
