import * as React from "react";
import { IInputs, IOutputs } from "./generated/ManifestTypes";
import {
  UnfundedRequestsGridOprApp,
  UnfundedRequestsGridOprProps,
} from "./components/UnfundedRequestsGridOprApp";

export class UnfundedRequestsGridOpr
  implements ComponentFramework.ReactControl<IInputs, IOutputs>
{
  constructor() {
    // Empty
  }

  public init(context: ComponentFramework.Context<IInputs>): void {
    context.mode.trackContainerResize(true);

    // A subgrid hands the control only its "Rows" page. Ask for a large page so
    // an OPR UFR with many State UFRs renders whole.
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
    // The cards and totals must cover every State UFR, not just the loaded page.
    // Each loadNextPage triggers another updateView; this converges when
    // hasNextPage is false.
    const paging = context.parameters.unfundedRequests?.paging;
    if (paging && paging.hasNextPage && typeof paging.loadNextPage === "function") {
      paging.loadNextPage();
    }

    const props: UnfundedRequestsGridOprProps = {
      dataset: context.parameters.unfundedRequests,
      webAPI: context.webAPI,
      navigation: context.navigation,
      userSettings: context.userSettings,
    };
    return React.createElement(UnfundedRequestsGridOprApp, props);
  }

  public getOutputs(): IOutputs {
    return {};
  }

  public destroy(): void {
    // no-op
  }
}
