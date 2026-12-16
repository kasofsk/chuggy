import type { SessionPlacementResponse } from "../../../src/contract/responses.ts";
import type {
  PlacementRoute,
  SessionRunnerStanding,
} from "../../../src/contract/rosters.ts";

export function sessionPlacementBody(
  input: {
    readonly thread?: PlacementRoute;
    readonly mine?: SessionRunnerStanding;
    readonly inquiry?: SessionRunnerStanding;
    readonly project?: SessionRunnerStanding;
  } = {},
): SessionPlacementResponse {
  return {
    thread: { route: input.thread ?? "Pool", source: "Default" },
    lead: { route: "InCluster", source: "Default" },
    leadOffering: "Own",
    leadOfferings: ["Own"],
    choices: ["Pool"],
    runners: {
      mine: input.mine ?? "Live",
      inquiry: input.inquiry ?? "Live",
      project: input.project ?? "Live",
    },
  };
}
