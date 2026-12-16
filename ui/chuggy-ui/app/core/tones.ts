import type { AccessInviteLink } from "../../../../src/contract/accessPlane.ts";
import type { allActionReaches } from "../../../../src/contract/actionReach.ts";
import type {
  EpicSummaryResponse,
  ProjectRepositoryWorkerReachResponse,
} from "../../../../src/contract/responses.ts";
import type {
  ForgeInstallationPermissionsName,
  SessionRunnerStanding,
  SessionTurnState,
  ThreadStanding,
  TicketLandingState,
  TicketPhase,
} from "../../../../src/contract/rosters.ts";
import type { AccessTokenStatus } from "./accessTokens.ts";
import type {
  ConversationRunningState,
  ConversationStanding,
} from "./conversation.ts";
import type { ForgeAppStanding } from "./forgeInstallation.ts";
import {
  repositoryImportFaultless,
  type RepositoryImportLine,
} from "./repositoryImport.ts";
import type { RunCommandEnd } from "./runResult.ts";
import type { SetVerdict } from "./ticketLedger.ts";
import type { Copy } from "./copy.ts";

type EpicStatus = EpicSummaryResponse["status"];

export const toneRoster = [
  "pass",
  "fail",
  "live",
  "evaluation",
  "finalization",
  "queued",
  "parked",
  "retired",
  "neutral",
] as const;

export type Tone = (typeof toneRoster)[number];

export function phaseTone(phase: TicketPhase): Tone {
  switch (phase) {
    case "Pending":
      return "queued";
    case "Work":
      return "live";
    case "Evaluation":
      return "evaluation";
    case "Finalization":
      return "finalization";
    case "Escalated":
      return "parked";
    case "Done":
      return "pass";
    case "Revoked":
      return "retired";
  }
}

export function epicStatusTone(status: EpicStatus): Tone {
  switch (status) {
    case "empty":
      return "retired";
    case "not_started":
      return "queued";
    case "in_progress":
      return "live";
    case "attention":
      return "parked";
    case "done":
      return "pass";
  }
}

export function verdictTone(verdict: SetVerdict): Tone {
  switch (verdict) {
    case "Passed":
      return "pass";
    case "Failed":
      return "fail";
    case "Starting":
      return "queued";
    case "Running":
      return "live";
    case "Awaiting":
    case "Blocked":
      return "parked";
    case "Cancelled":
      return "retired";
  }
}

export function runCommandTone(end: RunCommandEnd): Tone {
  switch (end) {
    case "Passed":
      return "pass";
    case "Failed":
    case "Killed":
      return "fail";
  }
}

export function ticketLandingTone(state: TicketLandingState): Tone {
  switch (state) {
    case "Running":
      return "live";
    case "Held":
    case "AwaitingMerge":
    case "Unavailable":
      return "parked";
    case "Failed":
      return "fail";
    case "Landed":
    case "Proposed":
      return "pass";
    case "Invalidated":
      return "retired";
  }
}

export function threadStandingTone(standing: ThreadStanding): Tone {
  switch (standing) {
    case "Open":
      return "live";
    case "Closed":
      return "retired";
    case "Orphaned":
      return "parked";
  }
}

export function inviteLinkStateTone(state: AccessInviteLink["state"]): Tone {
  switch (state) {
    case "Open":
      return "live";
    case "Used":
      return "pass";
    case "Revoked":
    case "Expired":
      return "retired";
  }
}

export function accessTokenStatusTone(status: AccessTokenStatus): Tone {
  switch (status) {
    case "Active":
      return "live";
    case "Expiring":
      return "parked";
    case "Expired":
      return "retired";
  }
}

export function runnerStandingTone(standing: SessionRunnerStanding): Tone {
  switch (standing) {
    case "Live":
      return "live";
    case "Offline":
      return "parked";
    case "Unregistered":
      return "retired";
  }
}

export function forgeAppStandingTone(standing: ForgeAppStanding): Tone {
  switch (standing) {
    case "Installed":
      return "pass";
    case "Missing":
      return "parked";
  }
}

export function repositoryWorkerReachTone(
  reach: ProjectRepositoryWorkerReachResponse["reach"],
): Tone {
  switch (reach) {
    case "Unselected":
    case "Unclaimed":
      return "parked";
    case "Unknown":
      return "neutral";
  }
}

export function forgeInstallationPermissionsTone(
  permissions: ForgeInstallationPermissionsName,
): Tone {
  switch (permissions) {
    case "Current":
      return "pass";
    case "Behind":
      return "parked";
  }
}

export function repositoryImportTone(word: RepositoryImportLine["word"]): Tone {
  if (repositoryImportFaultless(word)) return "neutral";
  switch (word) {
    case "Imported":
      return "pass";
    case "Missing":
    case "Unreadable":
    case "Invalid":
    case "Conflict":
      return "fail";
    case "Unavailable":
    case "Stale":
      return "parked";
  }
}

export function sessionTurnStateTone(state: SessionTurnState): Tone {
  switch (state) {
    case "Queued":
      return "queued";
    case "Claimed":
      return "live";
    case "Answered":
      return "pass";
    case "Failed":
      return "fail";
    case "Abandoned":
      return "retired";
  }
}

export type ActionReach = (typeof allActionReaches)[number];

export interface ActionReachArm {
  readonly word: Copy;
  readonly tone: Tone;
}

export function actionReachArm(reach: ActionReach): ActionReachArm {
  switch (reach) {
    case "Reached":
      return { word: { id: "tones-reach-reached" }, tone: "pass" };
    case "NotYet":
      return { word: { id: "tones-reach-not-yet" }, tone: "queued" };
    case "Failed":
      return { word: { id: "tones-reach-failed" }, tone: "fail" };
    case "RolledBack":
      return { word: { id: "tones-reach-rolled-back" }, tone: "retired" };
    case "Unknown":
      return { word: { id: "tones-reach-unknown" }, tone: "neutral" };
  }
}

function conversationRunningTone(state: ConversationRunningState): Tone {
  switch (state) {
    case "Queued":
    case "Claimed":
      return sessionTurnStateTone(state);
    case "Waiting":
      return "parked";
  }
}

export interface ConversationStandingArm {
  readonly word: Copy;
  readonly tone: Tone;
}

function conversationRunningWord(
  state: ConversationRunningState,
  begun: boolean,
): Copy {
  switch (state) {
    case "Queued":
      return { id: "tones-exchange-queued" };
    case "Claimed":
      return begun
        ? { id: "tones-exchange-working" }
        : { id: "tones-exchange-starting" };
    case "Waiting":
      return { id: "tones-exchange-waiting" };
  }
}

export function conversationStandingArm(
  standing: Exclude<ConversationStanding, { readonly standing: "Markers" }>,
  begun: boolean,
): ConversationStandingArm {
  switch (standing.standing) {
    case "Answered":
      return {
        word: { id: "tones-exchange-answered" },
        tone: sessionTurnStateTone("Answered"),
      };
    case "Running":
      return {
        word: conversationRunningWord(standing.state, begun),
        tone: conversationRunningTone(standing.state),
      };
    case "Failed":
      return {
        word: { id: "tones-exchange-failed" },
        tone: sessionTurnStateTone("Failed"),
      };
    case "Abandoned":
      return {
        word: { id: "tones-exchange-abandoned" },
        tone: sessionTurnStateTone("Abandoned"),
      };
    case "Stopped":
      return {
        word: { id: "tones-exchange-stopped" },
        tone: sessionTurnStateTone("Abandoned"),
      };
    case "Open":
      return { word: { id: "tones-exchange-open" }, tone: "live" };
  }
}
