import type {
  ExecutionPlacementResponse,
  SessionPlacementResponse,
} from "../../../../src/contract/responses.ts";
import { hostedRunsNotGrantedCode } from "../../../../src/contract/rosters.ts";
import {
  workerPoolCapabilitySchema,
  workerPoolTokenCharsMax,
} from "../../../../src/contract/workerPool.ts";
import type {
  LeadOffering,
  PlacementRoute,
  PlacementRouteSource,
  SessionRunnerStanding,
} from "../../../../src/contract/rosters.ts";
import type { ApiFailure } from "./apiRequest.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import { failureWords } from "./failureWords.ts";

export interface RunnerPackage {
  readonly label: Copy;
  readonly program: string;
  readonly needs: Copy;
  readonly installCommand: string;
  readonly guideAddress: string;
  readonly restartIntervalSecs: number;
  readonly exitsMeant: Readonly<Partial<Record<number, RunnerExitMeant>>>;
}

export type RunnerExitMeant = "Unrestarted" | "Updated";

const runnerReleasePattern =
  /^(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)$/u;

export function runnerOutdated(
  version: string,
  pinned: string | undefined,
): boolean {
  if (pinned === undefined) return false;
  const have = runnerReleasePattern.exec(version);
  const want = runnerReleasePattern.exec(pinned);
  if (have === null || want === null) return false;
  for (let part = 1; part <= 3; part++) {
    const behind = Number(have[part]) - Number(want[part]);
    if (behind !== 0) return behind < 0;
  }
  return false;
}

export function runnerInstalledVersion(
  offered: RunnerPackage,
): string | undefined {
  return /-([0-9]+\.[0-9]+\.[0-9]+)\.tgz$/u.exec(offered.installCommand)?.[1];
}

export const runnerPackages = {
  linux: {
    label: { id: "runners-package-linux" },
    program: "chuggy-linux",
    needs: { id: "runners-package-needs-linux" },
    installCommand:
      "npm i -g https://github.com/kasofsk/chuggy-linux/releases/download/v0.63.0/chuggy-linux-0.63.0.tgz",
    guideAddress: "https://github.com/kasofsk/chuggy-linux#configure",
    restartIntervalSecs: 10,
    exitsMeant: {
      3: "Unrestarted",
      75: "Updated",
    },
  },
  darwin: {
    label: { id: "runners-package-darwin" },
    program: "chuggy-darwin",
    needs: { id: "runners-package-needs-darwin" },
    installCommand:
      "npm i -g https://github.com/kasofsk/chuggy-darwin/releases/download/v0.33.0/chuggy-darwin-0.33.0.tgz",
    guideAddress: "https://github.com/kasofsk/chuggy-darwin#run",
    restartIntervalSecs: 10,
    exitsMeant: {
      0: "Unrestarted",
      75: "Updated",
    },
  },
} as const satisfies Record<string, RunnerPackage>;

export type RunnerPackageName = keyof typeof runnerPackages;

export interface RunnerAsk {
  readonly package: RunnerPackageName;
  readonly host: boolean;
  readonly capabilities: readonly string[];
}

export const runnerAskDefault: RunnerAsk = {
  package: "linux",
  host: false,
  capabilities: [],
};

function runnerCapabilityFault(capability: string): Copy {
  if (capability.length > workerPoolTokenCharsMax)
    return {
      id: "runners-capability-too-long",
      args: { chars: workerPoolTokenCharsMax },
    };
  if (!/^[A-Za-z0-9]/u.test(capability))
    return { id: "runners-capability-start" };
  return { id: "runners-capability-characters" };
}

export function runnerCapabilitiesTyped(
  typed: string,
): { readonly capabilities: readonly string[] } | { readonly refused: Copy } {
  const capabilities = typed.split(/[\s,]+/u).filter((word) => word !== "");
  for (const capability of capabilities) {
    if (!workerPoolCapabilitySchema.safeParse(capability).success)
      return {
        refused: {
          id: "runners-capability-refused",
          args: { capability, fault: runnerCapabilityFault(capability) },
        },
      };
    if (capability.startsWith("Platform:"))
      return {
        refused: { id: "runners-capability-detected", args: { capability } },
      };
  }
  if (new Set(capabilities).size !== capabilities.length)
    return { refused: { id: "runners-capability-twice" } };
  return { capabilities };
}

export const runnerTokenLifetimeSecs = 3600;

export function runnerRouteLabel(route: PlacementRoute): Copy {
  switch (route) {
    case "InCluster":
      return { id: "runners-route-hosted" };
    case "Pool":
      return { id: "runners-route-pool" };
  }
}

export function runnerRouteSourceLabel(source: PlacementRouteSource): Copy {
  switch (source) {
    case "Override":
      return { id: "runners-source-override" };
    case "Project":
      return { id: "runners-source-project" };
    case "Default":
      return { id: "runners-source-default" };
  }
}

export function runnerStandingLabel(standing: SessionRunnerStanding): Copy {
  switch (standing) {
    case "Unregistered":
      return { id: "runners-standing-none" };
    case "Offline":
      return { id: "runners-standing-offline" };
    case "Live":
      return { id: "runners-standing-live" };
  }
}

export function runnerCapabilityLabel(capability: string): string {
  const platform = /^Platform:(.+)$/u.exec(capability);
  return platform?.[1] === undefined
    ? capability
    : platform[1].replaceAll(":", " ");
}

export type RunnerKind = "Personal" | "ChatHost";

export function runnerAskRead(
  chosen: RunnerPackageName,
  host: boolean,
  typed: string,
): { readonly ask: RunnerAsk } | { readonly refused: Copy } {
  const read = runnerCapabilitiesTyped(typed);
  if ("refused" in read) return read;
  return { ask: { package: chosen, host, capabilities: read.capabilities } };
}

export function runnerRegisterCommand(
  installed: RunnerPackage,
  origin: string,
  token: string,
  kind: RunnerKind,
  ask: Pick<RunnerAsk, "host" | "capabilities"> = runnerAskDefault,
): string {
  const personal = kind === "Personal" ? " --personal" : "";
  const chat = kind === "ChatHost" ? " --chat" : "";
  const host = ask.host ? " --host" : "";
  const declared = ask.capabilities
    .map((capability) => ` --capability ${capability}`)
    .join("");
  return `${installed.program} register${personal} --api ${origin} --token=${token}${chat}${host}${declared}`;
}

export interface RunnersLeadPlacement {
  readonly route: PlacementRoute;
  readonly offering: LeadOffering;
}

export interface RunnersPlacementDraft {
  readonly work: PlacementRoute;
  readonly evaluation: PlacementRoute;
  readonly thread: PlacementRoute;
  readonly lead: RunnersLeadPlacement;
}

export function runnersPlacementDraft(
  execution: ExecutionPlacementResponse,
  session: SessionPlacementResponse,
): RunnersPlacementDraft {
  return {
    work: execution.work.route,
    evaluation: execution.evaluation.route,
    thread: session.thread.route,
    lead: { route: session.lead.route, offering: session.leadOffering },
  };
}

export type RunnersPlacementMoves = Partial<
  Omit<RunnersPlacementDraft, "lead">
>;

export function runnersPlacementMoved(
  read: RunnersPlacementDraft,
  moves: RunnersPlacementMoves,
): RunnersPlacementDraft {
  return { ...read, ...moves };
}

export interface RunnersPlacementOption {
  readonly choice: PlacementRoute;
  readonly choosable: boolean;
}

export function runnersPlacementOptions(
  read: PlacementRoute,
  choices: readonly PlacementRoute[],
): readonly RunnersPlacementOption[] {
  const offered = choices.map((choice) => ({ choice, choosable: true }));
  return choices.includes(read)
    ? offered
    : [{ choice: read, choosable: false }, ...offered];
}

export interface RunnersPlacementWrites {
  readonly execution:
    | { readonly work: PlacementRoute; readonly evaluation: PlacementRoute }
    | undefined;
  readonly session:
    | {
        readonly thread: PlacementRoute;
        readonly lead: PlacementRoute;
        readonly leadOffering: LeadOffering;
      }
    | undefined;
}

export function runnersPlacementWrites(
  read: RunnersPlacementDraft,
  draft: RunnersPlacementDraft,
): RunnersPlacementWrites {
  return {
    execution:
      draft.work === read.work && draft.evaluation === read.evaluation
        ? undefined
        : { work: draft.work, evaluation: draft.evaluation },
    session:
      draft.thread === read.thread
        ? undefined
        : {
            thread: draft.thread,
            lead: read.lead.route,
            leadOffering: read.lead.offering,
          },
  };
}

export function runnersPlacementUnhosted(failure: ApiFailure): boolean {
  return (
    failure.outcome === "Rejected" && failure.code === hostedRunsNotGrantedCode
  );
}

export function runnersPlacementRefusal(failure: ApiFailure): CopyOrData {
  return runnersPlacementUnhosted(failure)
    ? { id: "runners-placement-unhosted" }
    : failureWords(failure).word;
}
