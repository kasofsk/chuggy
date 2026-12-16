import { createHash } from "node:crypto";

import {
  sessionIdentityCharsMax,
  sessionStoreStreamCharsMax,
} from "../contract/http.ts";
import {
  isSessionStoreStream,
  sessionBearerPattern,
} from "../contract/sessionPlane.ts";
import { asBoundedText } from "./boundedText.ts";
import type { Principal } from "./principal.ts";
import { asProjectId, type Partition, type TenantId } from "./projectStore.ts";
import type { CapacityAccountId, ClusterId } from "./schedulerIdentity.ts";

declare const sessionIdBrand: unique symbol;
declare const sessionTurnIdBrand: unique symbol;
declare const sessionAttemptIdBrand: unique symbol;
declare const sessionBearerIdBrand: unique symbol;
declare const sessionBearerSecretBrand: unique symbol;
declare const sessionStoreStreamBrand: unique symbol;

export type SessionId = string & { readonly [sessionIdBrand]: true };

export type SessionTurnId = string & { readonly [sessionTurnIdBrand]: true };

export type SessionAttemptId = string & {
  readonly [sessionAttemptIdBrand]: true;
};

export type SessionBearerId = string & {
  readonly [sessionBearerIdBrand]: true;
};

export type SessionBearerSecret = string & {
  readonly [sessionBearerSecretBrand]: true;
};

export type SessionStoreStream = string & {
  readonly [sessionStoreStreamBrand]: true;
};

export { sessionIdentityCharsMax };

function asSessionText(value: string, what: string): string {
  return asBoundedText(value, what, sessionIdentityCharsMax);
}

export function asSessionId(value: string): SessionId {
  return asSessionText(value, "session id") as SessionId;
}

export function asSessionTurnId(value: string): SessionTurnId {
  return asSessionText(value, "session turn id") as SessionTurnId;
}

export function asSessionAttemptId(value: string): SessionAttemptId {
  return asSessionText(value, "session attempt id") as SessionAttemptId;
}

export function asSessionBearerId(value: string): SessionBearerId {
  return asSessionText(value, "session bearer id") as SessionBearerId;
}

export function asSessionStoreStream(value: string): SessionStoreStream {
  const bounded = asBoundedText(
    value,
    "store stream",
    sessionStoreStreamCharsMax,
  );
  if (!isSessionStoreStream(bounded)) {
    throw new RangeError(
      "store stream: a control or whitespace character is not a value a directory name and a stored key agree on",
    );
  }
  return bounded as SessionStoreStream;
}

export function asSessionBearerSecret(value: string): SessionBearerSecret {
  const bounded = asSessionText(value, "session bearer secret");
  if (!sessionBearerPattern.test(bounded)) {
    throw new RangeError(
      "session bearer secret: a secret outside the bearer language is a token the API would route to the wrong authority",
    );
  }
  return bounded as SessionBearerSecret;
}

export const allSessionKinds = ["Thread"] as const;
export type SessionKind = (typeof allSessionKinds)[number];

export const allSessionScopes = ["Project", "Member"] as const;
export type SessionScope = (typeof allSessionScopes)[number];

export function memberScopePartition(
  tenant: TenantId,
  principal: Principal,
): Partition {
  return {
    tenant,
    project: asProjectId(
      `@member-${createHash("sha256").update(principal, "utf8").digest("hex")}`,
    ),
  };
}

export function memberScopeReserved(partition: Partition): boolean {
  return partition.project.startsWith("@");
}

export const allSessionStates = ["Open", "Closed"] as const;
export type SessionState = (typeof allSessionStates)[number];

export const allSessionCapabilities = [
  "RepositoryRead",
  "RepositoryWrite",
  "RunCommands",
  "ProjectRead",
  "DraftAuthor",
  "DraftOriginate",
  "TicketDispatch",
  "MemberRead",
  "ThreadOffer",
] as const;
export type SessionCapability = (typeof allSessionCapabilities)[number];

export const sessionCapabilitiesMax = 16;

export const allSessionTurnInputKinds = [
  "UserMessage",
  "Wake",
  "OfferReply",
] as const;
export type SessionTurnInputKind = (typeof allSessionTurnInputKinds)[number];

export const allSessionTurnStates = [
  "Queued",
  "Claimed",
  "Answered",
  "Failed",
  "Abandoned",
] as const;
export type SessionTurnState = (typeof allSessionTurnStates)[number];

export const allAgentReportedTurnFailures = [
  "AgentFailed",
  "AgentRateLimited",
  "AgentTurnsExhausted",
  "AgentBudgetExhausted",
  "StoreRefused",
] as const;

export const allPlatformTurnFailures = [
  "AttemptLost",
  "SessionClosed",
  "TurnWithdrawn",
  "TurnStopped",
  "TurnStoppedQueued",
] as const;

export const allSessionTurnFailures = [
  ...allAgentReportedTurnFailures,
  ...allPlatformTurnFailures,
] as const;
export type SessionTurnFailure = (typeof allSessionTurnFailures)[number];

export interface SessionTurnMeasured {
  readonly model: string;
  readonly tokens: number;
  readonly costMicros: number;
  readonly durationMs: number;
  readonly tools: readonly string[];
}

export type AgentSessionOpened = "Opened" | "AlreadyOpen" | "Conflict";

export interface AgentSessionOpening {
  readonly partition: Partition;
  readonly session: SessionId;
  readonly kind: SessionKind;
  readonly principal: Principal;
  readonly capabilities: readonly SessionCapability[];
  readonly credentialSlot: string;
  readonly systemPrompt?: string;
}

export interface SessionTurnOffering {
  readonly partition: Partition;
  readonly session: SessionId;
  readonly turn: SessionTurn["turn"];
  readonly inputKind: SessionTurnInputKind;
  readonly input: string;
}

export type SessionTurnEnqueued =
  | {
      readonly enqueued: "Enqueued" | "AlreadyEnqueued";
      readonly ordinal: number;
    }
  | { readonly enqueued: "Closed" | "Backlogged" };

export interface AgentSessionWriter {
  readonly role: string;
  readonly canExecute: boolean;
}

export interface AgentSessionStore {
  writer(): Promise<AgentSessionWriter>;

  open(opening: AgentSessionOpening): Promise<AgentSessionOpened>;

  close(partition: Partition, session: SessionId): Promise<boolean>;

  enqueue(offering: SessionTurnOffering): Promise<SessionTurnEnqueued>;

  session(
    partition: Partition,
    session: SessionId,
  ): Promise<AgentSession | undefined>;

  setCapabilities(
    partition: Partition,
    session: SessionId,
    capabilities: readonly SessionCapability[],
  ): Promise<SessionCapabilitiesSet>;

  turns(
    partition: Partition,
    session: SessionId,
    turnsMax: number,
  ): Promise<readonly SessionTurn[]>;
}

export type SessionCapabilitiesSet = "Set" | "Unchanged" | "NoSession";

export interface SessionBearerIdentity {
  readonly partition: Partition;
  readonly session: SessionId;
  readonly kind: SessionKind;
  readonly principal: Principal;
  readonly scope: SessionScope;
  readonly capabilities: readonly SessionCapability[];
}

export interface SessionBearerAuthority {
  authenticate(
    secret: SessionBearerSecret,
  ): Promise<SessionBearerIdentity | undefined>;
}

export interface AgentSession {
  readonly partition: Partition;
  readonly session: SessionId;
  readonly kind: SessionKind;
  readonly principal: Principal;
  readonly agentReference?: string;
  readonly capabilities: readonly SessionCapability[];
  readonly credentialSlot: string;
  readonly account?: CapacityAccountId;
  readonly cluster?: ClusterId;
  readonly state: SessionState;
}

export interface SessionTurn {
  readonly partition: Partition;
  readonly session: SessionId;
  readonly turn: SessionTurnId;
  readonly ordinal: number;
  readonly inputKind: SessionTurnInputKind;
  readonly input: string;
  readonly state: SessionTurnState;
  readonly attempt?: SessionAttemptId;
  readonly attemptsSpent: number;
  readonly result?: string;
  readonly failure?: SessionTurnFailure;
  readonly batchFirst?: number;
  readonly batchLast?: number;
}
