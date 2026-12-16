import { createContext, useContext } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type {
  EpicGraphResponse,
  EpicHistoryResponse,
  EpicViewResponse,
  LandingQueuesResponse,
} from "../../../../../src/contract/responses.ts";
import type { PanelState } from "../../core/freshness.ts";
import type { ProjectTicketRows } from "../../core/projectTicketPages.ts";

export interface EpicPageHeld {
  readonly partition: PartitionIdentity;
  readonly epic: number;
  readonly epicState: PanelState<EpicViewResponse>;
  readonly graphState: PanelState<EpicGraphResponse>;
  readonly historyState: PanelState<EpicHistoryResponse>;
  readonly rowsState: PanelState<ProjectTicketRows>;
  readonly creatorNames: ReadonlyMap<string, string>;
  readonly queues: LandingQueuesResponse | undefined;
  readonly writing: boolean;
  readonly nowMs: number;
}

const EpicPageContext = createContext<EpicPageHeld | undefined>(undefined);

export const EpicPageHeldProvider = EpicPageContext.Provider;

export function useEpicPageHeld(): EpicPageHeld {
  const held = useContext(EpicPageContext);
  if (held === undefined)
    throw new Error("an epic tab is drawn only under the epic page");
  return held;
}
