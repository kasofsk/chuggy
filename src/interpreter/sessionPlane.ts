import type {
  SessionAttemptId,
  SessionBearerIdentity,
  SessionBearerSecret,
  SessionCapability,
  SessionId,
  SessionKind,
  SessionStoreStream,
  SessionTurnFailure,
  SessionTurnId,
  SessionTurnInputKind,
  SessionTurnMeasured,
} from "./agentSession.ts";
import type { SessionEffort } from "../contract/http.ts";
import type { SessionContextOffered } from "../contract/responses.ts";
import type { SessionContainerEnd } from "../contract/rosters.ts";
import type { SessionLiveEvent } from "../contract/sessionLive.ts";
import type {
  ThreadTicketWakeSetting,
  ThreadTicketWakes,
} from "../contract/threadWake.ts";
import type { Partition } from "./projectStore.ts";
import {
  sessionPodEvidence,
  type SessionAttemptEvidence,
  type SessionPodEnding,
} from "./sessionScheduler.ts";
import type { SessionStoreRecorded } from "./sessionStore.ts";

export interface SessionPlaneIdentity {
  readonly partition: Partition;
  readonly session: SessionId;
  readonly attempt: SessionAttemptId;
  readonly generation: number;
  readonly kind: SessionKind;
  readonly capabilities: readonly SessionCapability[];
  readonly credentialSlot: string;
  readonly agentReference?: string;
  readonly systemPrompt?: string;
  readonly model?: string;
  readonly effort?: SessionEffort;
  readonly shellCredentialHanded?: true;
  readonly live: boolean;
}

export interface SessionPlaneAuthority {
  authenticate(
    secret: SessionBearerSecret,
  ): Promise<SessionPlaneIdentity | undefined>;
}

export interface SessionAttemptBindingPort {
  binding(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
  }): Promise<
    Omit<SessionBearerIdentity, "scope" | "capabilities"> | undefined
  >;
}

export interface SessionAttemptLossPort {
  lose(
    secret: SessionBearerSecret,
    generation: number,
    evidence: SessionAttemptEvidence,
  ): Promise<boolean>;
  turnFailure(
    secret: SessionBearerSecret,
    generation: number,
  ): Promise<SessionPodEnding>;
}

export async function sessionContainerEnded(
  losses: SessionAttemptLossPort,
  secret: SessionBearerSecret,
  generation: number,
  phase: SessionContainerEnd,
): Promise<boolean> {
  const ending = await losses.turnFailure(secret, generation);
  return losses.lose(secret, generation, sessionPodEvidence(phase, ending));
}

export interface SessionAttemptHoldPort {
  hold(secret: SessionBearerSecret, generation: number): Promise<boolean>;
}

export interface SessionHeartbeatPort {
  heartbeat(
    secret: SessionBearerSecret,
    generation: number,
    leaseSecs: number,
  ): Promise<boolean>;
}

export type SessionReferenceBound =
  "Bound" | "AlreadyBound" | "Conflict" | "Fenced";

export interface SessionReferencePort {
  bind(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
    readonly reference: string;
  }): Promise<SessionReferenceBound>;
}

export type SessionStandingRecorded =
  "Recorded" | "Fenced" | "NotChatHostThread";

export interface SessionStandingPort {
  stand(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
    readonly standing: boolean;
  }): Promise<SessionStandingRecorded>;
}

export type SessionTicketWakesChosen =
  | { readonly chosen: "Recorded"; readonly wakes: ThreadTicketWakes }
  | { readonly chosen: "Fenced" | "NotThread" };

export interface SessionTicketWakesPort {
  readTicketWakes(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
  }): Promise<ThreadTicketWakes | undefined>;
  chooseTicketWakes(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
    readonly thread?: ThreadTicketWakeSetting;
  }): Promise<SessionTicketWakesChosen>;
}

export interface SessionTurnClaimed {
  readonly turn: SessionTurnId;
  readonly ordinal: number;
  readonly inputKind: SessionTurnInputKind;
  readonly input: string;
}

export interface SessionTurnClaimPort {
  claim(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
  }): Promise<SessionTurnClaimed | undefined>;
}

export type SessionTurnAnswered =
  "Answered" | "AlreadyAnswered" | "Stopped" | "Conflict" | "Fenced";

export type SessionTurnFailed =
  "Failed" | "AlreadyFailed" | "Stopped" | "Conflict" | "Fenced";

export type SessionTurnWatched = "Stopped" | "Held";

export interface SessionTurnWatchPort {
  watched(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
    readonly turn: SessionTurnId;
  }): Promise<SessionTurnWatched | undefined>;
}

export interface SessionTurnSettlePort {
  answer(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
    readonly turn: SessionTurnId;
    readonly result: string;
    readonly batchFirst?: number;
    readonly batchLast?: number;
    readonly measured?: SessionTurnMeasured;
    readonly readings?: readonly SessionContextOffered[];
  }): Promise<SessionTurnAnswered>;
  fail(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
    readonly turn: SessionTurnId;
    readonly failure: SessionTurnFailure;
  }): Promise<SessionTurnFailed>;
}

export interface SessionStoreRecordPort {
  record(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
    readonly stream: SessionStoreStream;
    readonly batch: number;
    readonly digest: string;
    readonly bytes: number;
    readonly events: number;
  }): Promise<SessionStoreRecorded>;
}

export interface SessionStoreBatchRow {
  readonly batch: number;
  readonly digest: string;
  readonly bytes: number;
}

export interface SessionStoreBatchWritten extends SessionStoreBatchRow {
  readonly session: SessionId;
}

export interface SessionStoreStreamRow {
  readonly stream: SessionStoreStream;
  readonly batches: number;
}

export interface SessionStoreQueryPort {
  batches(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
    readonly stream: SessionStoreStream;
    readonly after: number;
    readonly limit: number;
  }): Promise<readonly SessionStoreBatchWritten[]>;
  streams(input: {
    readonly secret: SessionBearerSecret;
    readonly generation: number;
  }): Promise<readonly SessionStoreStreamRow[]>;
}

export function sessionLiveKey(
  partition: Partition,
  session: SessionId,
): string {
  const { tenant, project } = partition;
  return `${String(tenant.length)}:${tenant}${String(project.length)}:${project}${session}`;
}

export type SessionLivePublished = "Published" | "Unheld" | "Unavailable";

export interface SessionLivePublishPort {
  publish(input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly turn: SessionTurnId;
    readonly events: readonly SessionLiveEvent[];
  }): Promise<SessionLivePublished>;
}
