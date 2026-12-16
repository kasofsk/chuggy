import { agentAccountSettingsSchema } from "../../../../src/contract/requests.ts";
import {
  agentAccountCredentialInUseCode,
  agentAccountCredentialsOffFullCode,
  type AgentAccount,
  type AgentAccountCredential,
  type AgentPause,
} from "../../../../src/contract/responses.ts";
import type {
  AgentPauseReason,
  RunUsageWindow,
} from "../../../../src/contract/rosters.ts";
import type { ApiFailure } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import { failureWords } from "./failureWords.ts";

export type AgentAccountSettings = AgentAccount["settings"];

export type AgentAccountReading = AgentAccount["readings"][number];

export const agentPausedWord: Copy = { id: "usage-paused" };

export const agentPausePressedLine: Copy = { id: "usage-pressed" };

export function runUsageWindowLabel(window: RunUsageWindow): Copy {
  switch (window) {
    case "five_hour":
      return { id: "usage-window-five-hour" };
    case "seven_day":
      return { id: "usage-window-seven-day" };
  }
}

export function agentPauseReasonLabel(reason: AgentPauseReason): Copy {
  switch (reason) {
    case "five_hour":
    case "seven_day":
      return runUsageWindowLabel(reason);
    case "limit":
      return { id: "usage-provider-limit" };
    case "off":
      return { id: "usage-reason-off" };
  }
}

export function agentPauseParts(pause: AgentPause): readonly Copy[] {
  return [agentPausedWord, ...pause.reasons.map(agentPauseReasonLabel)];
}

export function agentPauseHard(pause: AgentPause): boolean {
  return pause.reasons.includes("limit");
}

export function agentPausePressable(pause: AgentPause | undefined): boolean {
  return pause !== undefined && agentPauseHard(pause) && !pause.pressed;
}

export function agentAccountReading(
  held: Pick<AgentAccount, "readings">,
  window: RunUsageWindow,
): AgentAccountReading | undefined {
  return held.readings.find((reading) => reading.window === window);
}

export const agentAccountReadingStaleWord: Copy = { id: "usage-stale" };

export const agentAccountReadingStaleLine: Copy = { id: "usage-stale-line" };

export function agentAccountReadingStale(
  reading: AgentAccountReading,
  nowMs: number,
): boolean {
  const resetsAtMs = Date.parse(reading.resetsAt);
  return !Number.isFinite(resetsAtMs) || resetsAtMs <= nowMs;
}

export function agentAccountCredentialCurrent(
  credential: AgentAccountCredential,
  nowMs: number,
): boolean {
  return (
    credential.pause !== undefined ||
    credential.readings.some(
      (reading) => !agentAccountReadingStale(reading, nowMs),
    )
  );
}

export function agentAccountCredentialOff(
  credential: AgentAccountCredential,
): boolean {
  return credential.pause?.off === true;
}

export const agentAccountCredentialOffWord: Copy = agentPauseReasonLabel("off");

export function agentAccountCredentialsDrawn(
  account: AgentAccount,
  nowMs: number,
): readonly AgentAccountCredential[] | undefined {
  const credentials = account.credentials ?? [];
  if (credentials.length <= 1 && !credentials.some(agentAccountCredentialOff))
    return undefined;
  return credentials.filter((credential) =>
    agentAccountCredentialCurrent(credential, nowMs),
  );
}

export interface AgentAccountDraft {
  readonly fiveHourPercent: string;
  readonly sevenDayPercent: string;
  readonly pausesThreads: boolean;
}

export type AgentAccountPercentName = "fiveHourPercent" | "sevenDayPercent";

export const agentAccountPercentWindows: Readonly<
  Record<AgentAccountPercentName, RunUsageWindow>
> = { fiveHourPercent: "five_hour", sevenDayPercent: "seven_day" };

const agentAccountPercentSchema =
  agentAccountSettingsSchema.shape.fiveHourPercent;

export const agentAccountPercentFault: Copy = {
  id: "usage-percent-fault",
  args: {
    min: String(agentAccountPercentSchema.minValue),
    max: String(agentAccountPercentSchema.maxValue),
  },
};

export function agentAccountDraftOf(
  settings: AgentAccountSettings,
): AgentAccountDraft {
  return {
    ...settings,
    fiveHourPercent: String(settings.fiveHourPercent),
    sevenDayPercent: String(settings.sevenDayPercent),
  };
}

function agentAccountDraftPercent(typed: string): number {
  const trimmed = typed.trim();
  return /^\d+$/u.test(trimmed) ? Number(trimmed) : NaN;
}

export type AgentAccountDraftRead =
  | { readonly settings: AgentAccountSettings; readonly faults: undefined }
  | {
      readonly settings: undefined;
      readonly faults: ReadonlySet<AgentAccountPercentName>;
    };

export function agentAccountDraftRead(
  draft: AgentAccountDraft,
): AgentAccountDraftRead {
  const read = agentAccountSettingsSchema.safeParse({
    ...draft,
    fiveHourPercent: agentAccountDraftPercent(draft.fiveHourPercent),
    sevenDayPercent: agentAccountDraftPercent(draft.sevenDayPercent),
  });
  if (read.success) return { settings: read.data, faults: undefined };
  const faults = new Set<AgentAccountPercentName>();
  for (const issue of read.error.issues) {
    const name = issue.path[0];
    if (name === "fiveHourPercent" || name === "sevenDayPercent")
      faults.add(name);
  }
  return { settings: undefined, faults };
}

export function agentAccountDraftSame(
  draft: AgentAccountDraft,
  settings: AgentAccountSettings,
): boolean {
  const read = agentAccountDraftRead(draft).settings;
  return (
    read !== undefined &&
    read.fiveHourPercent === settings.fiveHourPercent &&
    read.sevenDayPercent === settings.sevenDayPercent &&
    read.pausesThreads === settings.pausesThreads
  );
}

export function agentAccountPressRefusal(failure: ApiFailure): Copy {
  return failure.outcome === "Conflict" && failure.code === "NotHardPaused"
    ? { id: "usage-press-unheld" }
    : failureWords(failure).word;
}

export function agentAccountRetireRefusal(failure: ApiFailure): Copy {
  return failure.outcome === "Conflict" &&
    failure.code === agentAccountCredentialInUseCode
    ? { id: "usage-retire-in-use" }
    : failureWords(failure).word;
}

export function agentAccountTurnOffRefusal(failure: ApiFailure): Copy {
  return failure.outcome === "Conflict" &&
    failure.code === agentAccountCredentialsOffFullCode
    ? { id: "usage-turn-off-full" }
    : failureWords(failure).word;
}
