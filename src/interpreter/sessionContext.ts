import {
  sessionContextPageTurnsMax,
  sessionTurnContextReadingsMax,
} from "../contract/http.ts";
import type { SessionContextReading } from "../contract/responses.ts";
import type { SessionId, SessionTurnId } from "./agentSession.ts";
import type { Partition } from "./projectStore.ts";

export interface SessionContextTurn {
  readonly turn: SessionTurnId;
  readonly ordinal: number;
  readonly readings: readonly SessionContextReading[];
}

export interface SessionContextOpening {
  readonly systemPrompt?: string;
}

export interface SessionContextRead {
  turns(input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly after: number;
    readonly limit: number;
  }): Promise<readonly SessionContextTurn[]>;
  opening(
    partition: Partition,
    session: SessionId,
  ): Promise<SessionContextOpening>;
}

export interface SessionContextQuery {
  readonly after: number;
  readonly limit: number;
}

export interface SessionContextPage extends SessionContextOpening {
  readonly turns: readonly SessionContextTurn[];
  readonly nextAfter?: number;
}

export type SessionContextPageRead =
  | { readonly read: "NotFound" }
  | { readonly read: "Page"; readonly page: SessionContextPage };

export function checkedSessionContextQuery(
  query: SessionContextQuery,
): SessionContextQuery {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > sessionContextPageTurnsMax
  )
    throw new RangeError(
      `session context limit must be between 1 and ${String(sessionContextPageTurnsMax)}`,
    );
  if (!Number.isSafeInteger(query.after) || query.after < 0)
    throw new RangeError("session context cursor must be a turn ordinal");
  return query;
}

export async function sessionContextPage(
  read: SessionContextRead,
  partition: Partition,
  session: SessionId,
  query: SessionContextQuery,
): Promise<SessionContextPage> {
  const asked = checkedSessionContextQuery(query);
  const turns = await read.turns({ partition, session, ...asked });
  if (turns.length > asked.limit)
    throw new Error("session context: the store answered past the page");
  let previous = asked.after;
  for (const turn of turns) {
    if (turn.ordinal <= previous)
      throw new Error("session context: the store answered turns out of order");
    if (
      turn.readings.length < 1 ||
      turn.readings.length > sessionTurnContextReadingsMax
    )
      throw new Error(
        "session context: a turn answered no reading or too many",
      );
    previous = turn.ordinal;
  }
  const last = turns.at(-1)?.ordinal;
  return {
    ...(asked.after === 0 ? await read.opening(partition, session) : {}),
    turns,
    ...(turns.length < asked.limit || last === undefined
      ? {}
      : { nextAfter: last }),
  };
}
