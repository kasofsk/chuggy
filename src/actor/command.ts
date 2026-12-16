import type {
  FinalizationResult,
  ReleasedTicket,
  TaskTerminalReport,
  TicketCommand,
} from "../domain/generated/modelTypes.ts";
import { asTicketId, type TicketId } from "../domain/ids.ts";

export { ticketCommandTags } from "../domain/generated/modelTypes.ts";
export type { TicketCommand };

export function createTicketCommand(definition: ReleasedTicket): TicketCommand {
  return { type: "CreateTicket", value: definition };
}

export function updateTicketCommand(
  ticket: TicketId,
  expectedRevision: number,
  definition: ReleasedTicket,
): TicketCommand {
  return {
    type: "UpdateTicket",
    value: { ticket, expectedRevision, definition },
  };
}

export function revokeTicketCommand(ticket: TicketId): TicketCommand {
  return { type: "RevokeTicket", value: ticket };
}

export function dispatchTicketCommand(
  ticket: TicketId,
  source: number,
): TicketCommand {
  return { type: "DispatchTicket", value: { ticket, source } };
}

export function invalidateEvaluationCommand(
  ticket: TicketId,
  workCycle: number,
  evidence: number,
): TicketCommand {
  return {
    type: "InvalidateEvaluation",
    value: { ticket, workCycle, evidence },
  };
}

export function reportTaskTerminalCommand(
  report: TaskTerminalReport,
): TicketCommand {
  return { type: "ReportTaskTerminal", value: report };
}

export function reportFinalizationResultCommand(
  ticket: TicketId,
  workCycle: number,
  generation: number,
  result: FinalizationResult,
): TicketCommand {
  return {
    type: "ReportFinalizationResult",
    value: { ticket, workCycle, generation, result },
  };
}

export function resumeTicketCommand(ticket: TicketId): TicketCommand {
  return { type: "ResumeTicket", value: ticket };
}

export function commandSubject(command: TicketCommand): TicketId {
  switch (command.type) {
    case "CreateTicket":
      return asTicketId(command.value.id);
    case "UpdateTicket":
    case "DispatchTicket":
    case "ReportFinalizationResult":
    case "InvalidateEvaluation":
      return asTicketId(command.value.ticket);
    case "ReportTaskTerminal":
      return asTicketId(command.value.value.ticket);
    case "RevokeTicket":
    case "ResumeTicket":
      return asTicketId(command.value);
  }
}
