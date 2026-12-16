import { nativeHttpRoutes } from "../../../../src/contract/http.ts";
import { agentAccountSettingsSchema } from "../../../../src/contract/requests.ts";
import type { AgentAccount } from "../../../../src/contract/responses.ts";
import type {
  AccountAgent,
  RunUsageWindow,
} from "../../../../src/contract/rosters.ts";
import { runUsageWindows } from "../../../../src/contract/rosters.ts";

import {
  agentAccountPercentFault,
  agentAccountReadingStale,
  agentPauseHard,
} from "./agentAccounts.ts";
import type { AgentAccountSettings } from "./agentAccounts.ts";
import type { ApiPorts } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import { apiAgentAccounts, apiWriteAgentAccountSettings } from "./apiRoutes.ts";
import { failureWords } from "./failureWords.ts";
import { sharePercent } from "./figures.ts";
import type { SetupUsageRaised } from "./setupArguments.ts";

export const setupUsageAgent: AccountAgent = "Claude";

export const setupUsageOfferedStep = 5;

export const setupUsageFullPercent = 95;

const setupUsageWhole = 100;

export interface SetupUsageOver {
  readonly window: RunUsageWindow;
  readonly reading: number;
  readonly threshold: number;
  readonly offered: number;
}

export type SetupUsageHeld =
  | {
      readonly held: "Full";
      readonly window: RunUsageWindow;
      readonly reading: number;
      readonly resetsAt: string;
    }
  | { readonly held: "Limit"; readonly resetsAt: string | undefined };

export interface SetupUsage {
  readonly held:
    { readonly by: SetupUsageHeld; readonly starts: boolean } | undefined;
  readonly over: readonly SetupUsageOver[];
}

export type SetupUsageAnswered =
  | {
      readonly answered: "Raised";
      readonly raised: readonly {
        readonly window: RunUsageWindow;
        readonly percent: number;
      }[];
    }
  | { readonly answered: "Refused"; readonly refusal: Copy }
  | { readonly answered: "Failed"; readonly failure: Copy };

export const setupUsageFields = {
  five_hour: "fiveHourPercent",
  seven_day: "sevenDayPercent",
} as const satisfies Readonly<
  Record<RunUsageWindow, keyof Omit<AgentAccountSettings, "pausesThreads">>
>;

export function setupUsageOffered(reading: number): number {
  const step = setupUsageOfferedStep;
  return Math.min(setupUsageWhole, Math.ceil(reading / step) * step + step);
}

function setupUsageOverOf(
  account: AgentAccount,
  nowMs: number,
): readonly (SetupUsageOver & { readonly resetsAt: string })[] {
  return account.readings.flatMap((reading) => {
    const threshold = account.settings[setupUsageFields[reading.window]];
    if (agentAccountReadingStale(reading, nowMs)) return [];
    if (reading.utilization < threshold / setupUsageWhole) return [];
    const percent = sharePercent(reading.utilization);
    return [
      {
        window: reading.window,
        reading: percent,
        threshold,
        offered: setupUsageOffered(percent),
        resetsAt: reading.resetsAt,
      },
    ];
  });
}

function setupUsageLiftMs(held: SetupUsageHeld): number | undefined {
  return held.resetsAt === undefined ? undefined : Date.parse(held.resetsAt);
}

function setupUsageHeldOf(
  holds: readonly SetupUsageHeld[],
): { readonly by: SetupUsageHeld; readonly before: boolean } | undefined {
  const unnamed = holds.filter((held) => setupUsageLiftMs(held) === undefined);
  const named = holds
    .filter((held) => setupUsageLiftMs(held) !== undefined)
    .toSorted(
      (one, other) =>
        (setupUsageLiftMs(one) ?? 0) - (setupUsageLiftMs(other) ?? 0),
    );
  const last = unnamed[0] ?? named.at(-1);
  if (last === undefined) return undefined;
  return { by: last, before: unnamed.length === 0 || holds.length === 1 };
}

export function setupUsageOf(
  account: AgentAccount,
  nowMs: number,
): SetupUsage | undefined {
  const overAll = setupUsageOverOf(account, nowMs);
  const full = overAll.filter((each) => each.reading >= setupUsageFullPercent);
  const over = overAll.filter((each) => each.reading < setupUsageFullPercent);
  const limit: readonly SetupUsageHeld[] =
    account.pause !== undefined && agentPauseHard(account.pause)
      ? [{ held: "Limit", resetsAt: account.limit?.resetsAt }]
      : [];
  const held = setupUsageHeldOf([
    ...limit,
    ...full.map(({ window, reading, resetsAt }): SetupUsageHeld => ({
      held: "Full",
      window,
      reading,
      resetsAt,
    })),
  ]);
  if (held === undefined && over.length === 0) return undefined;
  for (const each of over)
    if (each.offered <= each.reading || each.offered <= each.threshold)
      throw new Error("a threshold offered is above the reading it lifts");
  return {
    held:
      held === undefined
        ? undefined
        : { by: held.by, starts: held.before && over.length === 0 },
    over: over.map(({ window, reading, threshold, offered }) => ({
      window,
      reading,
      threshold,
      offered,
    })),
  };
}

async function setupUsageAccount(
  ports: ApiPorts,
): Promise<
  | { readonly read: "Got"; readonly account: AgentAccount | undefined }
  | { readonly read: "Failed"; readonly failure: Copy }
> {
  const result = await apiAgentAccounts(ports);
  if (result.outcome !== "Ok")
    return { read: "Failed", failure: failureWords(result).word };
  return {
    read: "Got",
    account: result.value.accounts.find(
      (held) => held.agent === setupUsageAgent,
    ),
  };
}

export async function setupUsageRead(
  ports: ApiPorts,
  nowMs: number,
): Promise<SetupUsage | undefined> {
  const held = await setupUsageAccount(ports);
  return held.read === "Got" && held.account !== undefined
    ? setupUsageOf(held.account, nowMs)
    : undefined;
}

export function setupUsageWrites(): readonly string[] {
  const path = nativeHttpRoutes.agentAccountSettings.replace(
    ":agent",
    encodeURIComponent(setupUsageAgent),
  );
  return [`PUT ${path}`];
}

function setupUsageSettings(
  read: AgentAccountSettings,
  raised: SetupUsageRaised,
): AgentAccountSettings {
  let settings = read;
  for (const window of runUsageWindows) {
    const percent = raised[window];
    if (percent !== undefined)
      settings = { ...settings, [setupUsageFields[window]]: percent };
  }
  return settings;
}

export async function setupUsageRaise(
  ports: ApiPorts,
  raised: SetupUsageRaised,
): Promise<SetupUsageAnswered> {
  const held = await setupUsageAccount(ports);
  if (held.read === "Failed")
    return { answered: "Failed", failure: held.failure };
  if (held.account === undefined)
    throw new Error("an account read names every agent of the roster");
  const settings = setupUsageSettings(held.account.settings, raised);
  if (!agentAccountSettingsSchema.safeParse(settings).success)
    return { answered: "Refused", refusal: agentAccountPercentFault };
  const written = await apiWriteAgentAccountSettings(
    ports,
    setupUsageAgent,
    settings,
  );
  if (written.outcome !== "Ok")
    return { answered: "Failed", failure: failureWords(written).word };
  return {
    answered: "Raised",
    raised: runUsageWindows.flatMap((window) => {
      const percent = raised[window];
      return percent === undefined ? [] : [{ window, percent }];
    }),
  };
}
