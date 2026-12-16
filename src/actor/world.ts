import type { TicketEvent } from "../domain/generated/modelTypes.ts";
import { eventTicket } from "../domain/evolve.ts";
import type { TicketId } from "../domain/ids.ts";
import type { Entry } from "./journal.ts";
import type { ActorState } from "./state.ts";

export function isSpawnFor(event: TicketEvent, ticket: TicketId): boolean {
  if (eventTicket(event) !== ticket) return false;
  switch (event.type) {
    case "TicketDispatched":
    case "TicketWorkResumed":
    case "TicketEvaluationReworkStarted":
    case "TicketEvaluationInvalidated":
    case "TicketEvaluationFailureInvalidated":
    case "TicketFinalizationNeedsWork":
      return true;
    case "TicketCreated":
    case "TicketUpdated":
    case "TicketRevoked":
    case "TicketEvaluationResumed":
    case "TicketFinalizationResumed":
    case "TicketWorkResultAccepted":
    case "TicketWorkProcessFailed":
    case "TicketWorkExecutionUnavailable":
    case "TicketEvaluationProgressed":
    case "TicketEvaluationPassed":
    case "TicketEvaluationFailureEscalated":
    case "TicketEvaluationBlocked":
    case "TicketFinalizationSucceeded":
    case "TicketFinalizationUnavailable":
      return false;
  }
}

export function isCompletionFor(event: TicketEvent, ticket: TicketId): boolean {
  return (
    eventTicket(event) === ticket &&
    event.type === "TicketFinalizationSucceeded"
  );
}

function worldCountOn(
  journal: readonly Entry[],
  worldEffects: ReadonlySet<number>,
  orphans: readonly TicketEvent[],
  ticket: TicketId,
  counts: (event: TicketEvent, subject: TicketId) => boolean,
): number {
  return (
    journal.filter(
      (entry, index) =>
        worldEffects.has(index + 1) && counts(entry.event, ticket),
    ).length + orphans.filter((event) => counts(event, ticket)).length
  );
}

function journalCountOn(
  journal: readonly Entry[],
  ticket: TicketId,
  counts: (event: TicketEvent, subject: TicketId) => boolean,
): number {
  return journal.filter((entry) => counts(entry.event, ticket)).length;
}

export function worldSpawnsOn(
  journal: readonly Entry[],
  worldEffects: ReadonlySet<number>,
  orphans: readonly TicketEvent[],
  ticket: TicketId,
): number {
  return worldCountOn(journal, worldEffects, orphans, ticket, isSpawnFor);
}

export function worldCompletionsOn(
  journal: readonly Entry[],
  worldEffects: ReadonlySet<number>,
  orphans: readonly TicketEvent[],
  ticket: TicketId,
): number {
  return worldCountOn(journal, worldEffects, orphans, ticket, isCompletionFor);
}

export function journalSpawnsOn(
  journal: readonly Entry[],
  ticket: TicketId,
): number {
  return journalCountOn(journal, ticket, isSpawnFor);
}

export function journalCompletionsOn(
  journal: readonly Entry[],
  ticket: TicketId,
): number {
  return journalCountOn(journal, ticket, isCompletionFor);
}

export function worldSpawns(state: ActorState, ticket: TicketId): number {
  return worldSpawnsOn(
    state.journal,
    state.worldEffects,
    state.orphans,
    ticket,
  );
}

export function worldCompletions(state: ActorState, ticket: TicketId): number {
  return worldCompletionsOn(
    state.journal,
    state.worldEffects,
    state.orphans,
    ticket,
  );
}

export function journalSpawns(state: ActorState, ticket: TicketId): number {
  return journalSpawnsOn(state.journal, ticket);
}

export function journalCompletions(
  state: ActorState,
  ticket: TicketId,
): number {
  return journalCompletionsOn(state.journal, ticket);
}
