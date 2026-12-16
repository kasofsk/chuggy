import type {
  ExecutionPlacementResponse,
  PersonalRunnerResponse,
} from "../../../../src/contract/responses.ts";
import type { SessionRunnerStanding } from "../../../../src/contract/rosters.ts";

import type { PanelState } from "./freshness.ts";

export interface WorkRunnerRead<T> {
  readonly state: PanelState<T>;
  readonly settled: boolean;
}

export type WorkRunner = "Held" | "NoRunner" | "Clear";

export type WorkRunnerOwner = "Reader" | "Unknown";

function workRunnerFailed(read: WorkRunnerRead<unknown>): boolean {
  return read.state.state !== "Ready" && read.settled;
}

export function workRunnerPersonal(
  personal: PersonalRunnerResponse | undefined,
  project: string,
): SessionRunnerStanding {
  if (
    personal === undefined ||
    !personal.projects.some((served) => served.project === project)
  )
    return "Unregistered";
  return personal.runners.some((runner) => runner.live) ? "Live" : "Offline";
}

export function workRunnerPersonalRead(
  read: WorkRunnerRead<PersonalRunnerResponse>,
  project: string,
): WorkRunnerRead<SessionRunnerStanding> {
  switch (read.state.state) {
    case "Ready":
      return {
        state: {
          ...read.state,
          value: workRunnerPersonal(read.state.value, project),
        },
        settled: read.settled,
      };
    case "Absent":
      return {
        state: {
          state: "Ready",
          value: "Unregistered",
          observedAtMs: undefined,
        },
        settled: read.settled,
      };
    case "Pending":
    case "Failed":
      return { state: read.state, settled: read.settled };
  }
}

export function workRunner(
  placement: WorkRunnerRead<ExecutionPlacementResponse>,
  personal: WorkRunnerRead<SessionRunnerStanding>,
  owner: WorkRunnerOwner,
): WorkRunner {
  if (owner === "Unknown") return "Clear";
  if ([placement, personal].some(workRunnerFailed)) return "Clear";
  const route =
    placement.state.state === "Ready"
      ? placement.state.value.work.route
      : undefined;
  const standing =
    personal.state.state === "Ready" ? personal.state.value : undefined;
  if (route === "InCluster") return "Clear";
  if (standing !== undefined && standing !== "Unregistered") return "Clear";
  return route === undefined || standing === undefined ? "Held" : "NoRunner";
}
