import type { ExecutionPlacementResponse } from "../../../src/contract/responses.ts";
import type {
  PlacementRoute,
  SessionRunnerStanding,
} from "../../../src/contract/rosters.ts";
import type { WorkRunnerRead } from "../app/core/workRunner.ts";

export function executionPlacementBody(
  work: PlacementRoute = "Pool",
): ExecutionPlacementResponse {
  return {
    work: { route: work, source: "Default" },
    evaluation: { route: "Pool", source: "Default" },
    choices: ["Pool"],
  };
}

export function workRunnerAnswered<T>(value: T): WorkRunnerRead<T> {
  return {
    state: { state: "Ready", value, observedAtMs: undefined },
    settled: true,
  };
}

export const workRunnerNoPersonal: WorkRunnerRead<SessionRunnerStanding> =
  workRunnerAnswered("Unregistered");

export const workRunnerUnread: WorkRunnerRead<never> = {
  state: { state: "Pending" },
  settled: false,
};

export const workRunnerFailed: WorkRunnerRead<never> = {
  state: {
    state: "Failed",
    failure: { outcome: "Unreachable", reason: "the read failed" },
  },
  settled: true,
};

export const workRunnerRetried: WorkRunnerRead<never> = {
  state: { state: "Pending" },
  settled: true,
};
