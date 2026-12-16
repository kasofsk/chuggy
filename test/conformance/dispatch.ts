import {
  alwaysPolicy,
  decide,
  unaskedDisposition,
} from "../../src/domain/deciders.ts";
import type {
  EvaluationFailureDisposition,
  StageDefinition,
  TicketCommand,
  TicketDecision,
  TicketGraph,
} from "../../src/domain/generated/modelTypes.ts";
import { releasedTicketOf } from "../../src/domain/config.ts";
import { invalidationOf, updateOf } from "../../src/domain/enablement.ts";
import { ticketAt } from "../../src/domain/ticketGraph.ts";
import { attemptGeneration } from "../../src/domain/ticket.ts";
import {
  decodeEvaluationFailureDisposition,
  decodeFinalizationResult,
  decodeStageDefinition,
  decodeTicketCommand,
  decodeTaskTerminalReport,
} from "../../src/generated/model-api.ts";
import type { TicketId } from "../../src/domain/ids.ts";
import type { ItfValue } from "../itf/decode.ts";
import { decodeTicketId, itfToWire } from "../itf/vocabulary.ts";

export const replayActions: readonly string[] = [
  "releaseTicket",
  "updateDefinition",
  "revoke",
  "dispatch",
  "taskDone",
  "finalizationResult",
  "resumeTicket",
  "invalidateEvaluation",
  "refuse",
  "settle",
];

export const emitterActions: readonly string[] = ["refuseUpdate"];

export const unknownActionMessage = "is not an action of this machine";

export interface Picks {
  readonly ticket: ItfValue | undefined;
  readonly dependencies: ItfValue | undefined;
  readonly stages: ItfValue | undefined;
  readonly source: ItfValue | undefined;
  readonly onFailure: ItfValue | undefined;
  readonly report: ItfValue | undefined;
  readonly result: ItfValue | undefined;
  readonly command: ItfValue | undefined;
}

function drawnIds(value: ItfValue): readonly number[] {
  const raw = itfToWire(value);
  if (!Array.isArray(raw))
    throw new Error("replay: a dependency draw is a set");
  return raw.map(Number);
}

function drawnStages(value: ItfValue): readonly StageDefinition[] {
  const raw = itfToWire(value);
  if (!Array.isArray(raw)) throw new Error("replay: a plan draw is a list");
  return raw.map((stage) => decodeStageDefinition(stage));
}

function drawnReference(value: ItfValue): number {
  const raw = itfToWire(value);
  if (typeof raw !== "number")
    throw new Error("replay: a reference draw is an integer");
  return raw;
}

function drawn(
  value: ItfValue | undefined,
  name: string,
  action: string,
): ItfValue {
  if (value === undefined) {
    throw new Error(
      `replay: ${action} draws ${name}, and this state records no such pick`,
    );
  }
  return value;
}

interface Sent {
  readonly command: TicketCommand;
  readonly onFailure: EvaluationFailureDisposition;
}

function finalizationCommand(
  pre: TicketGraph,
  ticket: TicketId,
  result: ItfValue,
): TicketCommand {
  const held = ticketAt(pre, ticket);
  return {
    type: "ReportFinalizationResult",
    value: {
      ticket,
      workCycle: held.workCyclesStarted,
      generation: attemptGeneration(held),
      result: decodeFinalizationResult(itfToWire(result)),
    },
  };
}

function unasked(command: TicketCommand): Sent {
  return { command, onFailure: unaskedDisposition };
}

function invalidationCommand(
  pre: TicketGraph,
  ticket: TicketId,
): TicketCommand {
  return invalidationOf(ticket, ticketAt(pre, ticket).workCyclesStarted);
}

function commandOf(
  pre: TicketGraph,
  action: string,
  picks: Picks,
): Sent | undefined {
  const need = (value: ItfValue | undefined, name: string): ItfValue =>
    drawn(value, name, action);
  const j = (): TicketId => decodeTicketId(need(picks.ticket, "j"));
  switch (action) {
    case "releaseTicket":
      return unasked({
        type: "CreateTicket",
        value: releasedTicketOf(
          j(),
          new Set(drawnIds(need(picks.dependencies, "dependencies_"))),
          drawnStages(need(picks.stages, "stages")),
        ),
      });
    case "updateDefinition":
      return unasked(
        updateOf(
          ticketAt(pre, j()),
          new Set(drawnIds(need(picks.dependencies, "dependencies_"))),
          drawnStages(need(picks.stages, "stages")),
        ),
      );
    case "revoke":
      return unasked({ type: "RevokeTicket", value: j() });
    case "dispatch":
      return unasked({
        type: "DispatchTicket",
        value: {
          ticket: j(),
          source: drawnReference(need(picks.source, "source")),
        },
      });
    case "taskDone":
      return {
        command: {
          type: "ReportTaskTerminal",
          value: decodeTaskTerminalReport(
            itfToWire(need(picks.report, "report")),
          ),
        },
        onFailure: decodeEvaluationFailureDisposition(
          itfToWire(need(picks.onFailure, "onFailure")),
        ),
      };
    case "finalizationResult":
      return unasked(
        finalizationCommand(pre, j(), need(picks.result, "result")),
      );
    case "resumeTicket":
      return unasked({ type: "ResumeTicket", value: j() });
    case "invalidateEvaluation":
      return unasked(invalidationCommand(pre, j()));
    case "refuse":
    case "refuseUpdate":
      return unasked(
        decodeTicketCommand(itfToWire(need(picks.command, "command"))),
      );
    case "settle":
      return undefined;
    default:
      throw new Error(`replay: ${action} ${unknownActionMessage}`);
  }
}

export function replayStep(
  pre: TicketGraph,
  action: string,
  picks: Picks,
): TicketDecision | undefined {
  const sent = commandOf(pre, action, picks);
  return sent === undefined
    ? undefined
    : decide(pre, sent.command, alwaysPolicy(sent.onFailure));
}
