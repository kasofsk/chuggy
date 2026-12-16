import type { SessionPlacementResponse } from "../../../../src/contract/responses.ts";
import { noRunnerCode } from "../../../../src/contract/rosters.ts";
import type {
  PlacementRoute,
  SessionRunnerStanding,
} from "../../../../src/contract/rosters.ts";
import type { ApiResult } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";

export const sessionPlacementPolledMs = 15_000;

export type SessionRunnerShort = "NoRunner" | "RunnerOffline";

export function sessionRunnerShort(
  route: PlacementRoute,
  standing: SessionRunnerStanding,
): SessionRunnerShort | undefined {
  if (route === "InCluster") return undefined;
  switch (standing) {
    case "Unregistered":
      return "NoRunner";
    case "Offline":
      return "RunnerOffline";
    case "Live":
      return undefined;
  }
}

export function sessionRefusedNoRunner(result: ApiResult<unknown>): boolean {
  return result.outcome === "Rejected" && result.code === noRunnerCode;
}

export function sessionRunnerShortWord(short: SessionRunnerShort): Copy {
  switch (short) {
    case "NoRunner":
      return { id: "runners-short-none" };
    case "RunnerOffline":
      return { id: "runners-short-offline" };
  }
}

export function sessionRunnerNoticeWord(short: SessionRunnerShort): Copy {
  switch (short) {
    case "NoRunner":
      return { id: "runners-chat-host-none" };
    case "RunnerOffline":
      return { id: "runners-chat-host-offline" };
  }
}

export function sessionPlacementShort(
  read: SessionPlacementResponse | undefined,
  runners: keyof SessionPlacementResponse["runners"],
): SessionRunnerShort | undefined {
  const standing = read?.runners[runners];
  return read === undefined || standing === undefined
    ? undefined
    : sessionRunnerShort(read.thread.route, standing);
}
