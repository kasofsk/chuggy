import {
  threadTicketWakeSettings,
  type ThreadTicketWakes,
} from "../../contract/threadWake.ts";
import {
  allSessionCapabilities,
  allSessionKinds,
  allSessionStates,
  allSessionTurnFailures,
  allSessionTurnInputKinds,
  allSessionTurnStates,
  asSessionAttemptId,
  asSessionId,
  asSessionStoreStream,
  asSessionTurnId,
  type AgentSession,
  type SessionCapability,
  type SessionId,
  type SessionState,
  type SessionTurn,
  type SessionTurnFailure,
  type SessionTurnId,
  type SessionTurnInputKind,
  type SessionTurnMeasured,
  type SessionTurnState,
} from "../../interpreter/agentSession.ts";
import { asPrincipal } from "../../interpreter/principal.ts";
import type { SessionStoreStreamRow } from "../../interpreter/sessionPlane.ts";
import type { SessionPodEnding } from "../../interpreter/sessionScheduler.ts";
import { asProjectId, asTenantId } from "../../interpreter/projectStore.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import {
  asCapacityAccountId,
  asClusterId,
} from "../../interpreter/schedulerIdentity.ts";
import { projectRowCounter } from "./rows.ts";

export interface AgentSessionRow {
  readonly tenant: string | null;
  readonly project: string | null;
  readonly session: string | null;
  readonly kind: string;
  readonly principal: string | null;
  readonly agent_reference: string | null;
  readonly capabilities: string[] | null;
  readonly credential_slot: string | null;
  readonly account: string | null;
  readonly cluster: string | null;
  readonly state: string | null;
}

export interface SessionTurnRow {
  readonly turn: string | null;
  readonly ordinal: string | null;
  readonly input_kind: string | null;
  readonly input: string | null;
  readonly state: string | null;
  readonly attempt: string | null;
  readonly attempts_spent: string | null;
  readonly result: string | null;
  readonly failure: string | null;
  readonly batch_first: string | null;
  readonly batch_last: string | null;
}

export function sessionRowText(value: string | null, what: string): string {
  if (value === null) throw new Error(`agent session row: ${what} is null`);
  return value;
}

export function sessionRowMember<Member extends string>(
  roster: readonly Member[],
  value: string | null,
  what: string,
): Member {
  const found = roster.find((member) => member === value);
  if (found === undefined)
    throw new Error(
      `agent session row: ${value} is not a ${what} this code knows`,
    );
  return found;
}

export function sessionTurnFailureOf(
  value: string | null | undefined,
): SessionTurnFailure | undefined {
  return value === null || value === undefined
    ? undefined
    : sessionRowMember<SessionTurnFailure>(
        [...allSessionTurnFailures],
        value,
        "session turn failure",
      );
}

export function sessionPodEndingOf(
  row: { failure: string | null; closed: boolean | null } | undefined,
): SessionPodEnding {
  return {
    turnFailure: sessionTurnFailureOf(row?.failure),
    sessionClosed: row?.closed === true,
  };
}

export function sessionRowCapabilities(
  values: readonly string[] | null,
): readonly SessionCapability[] {
  if (values === null)
    throw new Error("agent session row: the capability roster is null");
  return values.map((value) =>
    sessionRowMember(allSessionCapabilities, value, "session capability"),
  );
}

export function agentSessionRowOf(row: AgentSessionRow): AgentSession {
  return {
    partition: {
      tenant: asTenantId(sessionRowText(row.tenant, "tenant")),
      project: asProjectId(sessionRowText(row.project, "project")),
    },
    session: asSessionId(sessionRowText(row.session, "session")),
    kind: sessionRowMember(allSessionKinds, row.kind, "session kind"),
    principal: asPrincipal(sessionRowText(row.principal, "principal")),
    ...(row.agent_reference === null
      ? {}
      : { agentReference: row.agent_reference }),
    capabilities: sessionRowCapabilities(row.capabilities),
    credentialSlot: sessionRowText(row.credential_slot, "credential slot"),
    ...(row.account === null && row.cluster === null
      ? {}
      : {
          account: asCapacityAccountId(sessionRowText(row.account, "account")),
          cluster: asClusterId(sessionRowText(row.cluster, "cluster")),
        }),
    state: sessionRowMember<SessionState>(
      allSessionStates,
      row.state,
      "session state",
    ),
  };
}

export function sessionTurnRowOf(partition: Partition, session: SessionId) {
  return (row: SessionTurnRow): SessionTurn => ({
    partition,
    session,
    turn: asSessionTurnId(sessionRowText(row.turn, "turn")),
    ordinal: projectRowCounter(
      sessionRowText(row.ordinal, "turn ordinal"),
      "session turn ordinal",
    ),
    inputKind: sessionRowMember<SessionTurnInputKind>(
      allSessionTurnInputKinds,
      row.input_kind,
      "session turn input kind",
    ),
    input: sessionRowText(row.input, "turn input"),
    state: sessionRowMember<SessionTurnState>(
      allSessionTurnStates,
      row.state,
      "session turn state",
    ),
    ...(row.attempt === null
      ? {}
      : { attempt: asSessionAttemptId(row.attempt) }),
    attemptsSpent: projectRowCounter(
      sessionRowText(row.attempts_spent, "attempts spent"),
      "session turn attempts spent",
    ),
    ...(row.result === null ? {} : { result: row.result }),
    ...(row.failure === null
      ? {}
      : {
          failure: sessionRowMember<SessionTurnFailure>(
            allSessionTurnFailures,
            row.failure,
            "session turn failure",
          ),
        }),
    ...(row.batch_first === null
      ? {}
      : { batchFirst: projectRowCounter(row.batch_first, "first batch") }),
    ...(row.batch_last === null
      ? {}
      : { batchLast: projectRowCounter(row.batch_last, "last batch") }),
  });
}

export interface SessionTurnStandingRow extends SessionTurnMeasureRow {
  readonly turn: string | null;
  readonly turn_ordinal: string | null;
  readonly input_kind: string | null;
  readonly turn_state: string | null;
  readonly failure: string | null;
  readonly batch_first: string | null;
  readonly batch_last: string | null;
}

export interface SessionTurnStanding {
  readonly turn: SessionTurnId;
  readonly ordinal: number;
  readonly inputKind: SessionTurnInputKind;
  readonly state: SessionTurnState;
  readonly failure?: SessionTurnFailure;
  readonly measured?: SessionTurnMeasured;
  readonly batchFirst?: number;
  readonly batchLast?: number;
}

export function sessionTurnStandingOf(
  row: SessionTurnStandingRow,
): SessionTurnStanding | undefined {
  if (row.turn === null) return undefined;
  const measured = sessionTurnMeasuredOf(row);
  return {
    turn: asSessionTurnId(row.turn),
    ordinal: projectRowCounter(
      sessionRowText(row.turn_ordinal, "turn ordinal"),
      "session turn ordinal",
    ),
    inputKind: sessionRowMember(
      allSessionTurnInputKinds,
      row.input_kind,
      "session turn input kind",
    ),
    state: sessionRowMember(
      allSessionTurnStates,
      row.turn_state,
      "session turn state",
    ),
    ...(row.failure === null
      ? {}
      : {
          failure: sessionRowMember(
            allSessionTurnFailures,
            row.failure,
            "session turn failure",
          ),
        }),
    ...(measured === undefined ? {} : { measured }),
    ...(row.batch_first === null
      ? {}
      : { batchFirst: projectRowCounter(row.batch_first, "first batch") }),
    ...(row.batch_last === null
      ? {}
      : { batchLast: projectRowCounter(row.batch_last, "last batch") }),
  };
}

export interface SessionStoreStreamCountRow {
  readonly stream: string | null;
  readonly batches: string | null;
}

export function sessionStoreStreamRowsOf(
  rows: readonly SessionStoreStreamCountRow[],
): readonly SessionStoreStreamRow[] {
  return rows.map((row) => ({
    stream: asSessionStoreStream(sessionRowText(row.stream, "stream")),
    batches: projectRowCounter(
      sessionRowText(row.batches, "stream batches"),
      "stream batches",
    ),
  }));
}

export interface SessionTurnMeasureRow {
  readonly model: string | null;
  readonly tokens: string | null;
  readonly cost_micros: string | null;
  readonly duration_ms: string | null;
  readonly tools: string[] | null;
}

export function sessionTurnMeasuredOf(
  row: SessionTurnMeasureRow,
): SessionTurnMeasured | undefined {
  if (row.model === null) return undefined;
  return {
    model: row.model,
    tokens: projectRowCounter(
      sessionRowText(row.tokens, "tokens"),
      "session turn tokens",
    ),
    costMicros: projectRowCounter(
      sessionRowText(row.cost_micros, "cost"),
      "session turn cost",
    ),
    durationMs: projectRowCounter(
      sessionRowText(row.duration_ms, "duration"),
      "session turn duration",
    ),
    tools: row.tools ?? [],
  };
}

export function threadTicketWakesOf(
  thread: string | null,
  host: string | null,
): ThreadTicketWakes {
  return {
    ...(thread === null
      ? {}
      : {
          thread: sessionRowMember(
            threadTicketWakeSettings,
            thread,
            "thread ticket wakes",
          ),
        }),
    ...(host === null
      ? {}
      : {
          host: sessionRowMember(
            threadTicketWakeSettings,
            host,
            "chat host ticket wakes",
          ),
        }),
  };
}
