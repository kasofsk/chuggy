import {
  createTicketCommand,
  dispatchTicketCommand,
  invalidateEvaluationCommand,
  reportFinalizationResultCommand,
  resumeTicketCommand,
  revokeTicketCommand,
  updateTicketCommand,
  type TicketCommand,
} from "../actor/command.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { TicketId } from "../domain/ids.ts";
import type { ReleaseAuthoring } from "./authoring.ts";
import type {
  EscalationResolution,
  FinalizationOutcome,
  StoredProjectCommand,
} from "./projectCommand.ts";
import {
  releasedTicketDefinition,
  type TicketDefinitionMaterial,
} from "./ticketDefinition.ts";

export type CommandMaterials =
  | {
      readonly envelope: "Decide";
      readonly command: Extract<StoredProjectCommand, { command: "Decide" }>;
    }
  | {
      readonly envelope: "ReleaseDraft";
      readonly ticket: TicketId;
      readonly authoring: ReleaseAuthoring;
      readonly material: TicketDefinitionMaterial;
    }
  | {
      readonly envelope: "UpdateTicket";
      readonly ticket: TicketId;
      readonly expectedRevision: number;
      readonly authoring: ReleaseAuthoring;
      readonly material: TicketDefinitionMaterial;
    }
  | {
      readonly envelope: "Dispatch";
      readonly ticket: TicketId;
      readonly source: number;
    }
  | {
      readonly envelope: "ResolveNativeAction";
      readonly ticket: TicketId;
      readonly resolution: EscalationResolution;
    }
  | {
      readonly envelope: "SubmitFinalizationResult";
      readonly ticket: TicketId;
      readonly workCycle: number;
      readonly generation: number;
      readonly outcome: FinalizationOutcome;
      readonly evidence: number;
    }
  | {
      readonly envelope: "SubmitStackInvalidation";
      readonly ticket: TicketId;
      readonly workCycle: number;
      readonly evidence: number;
    };

function commandMapResolution(
  ticket: TicketId,
  resolution: EscalationResolution,
): TicketCommand {
  switch (resolution) {
    case "Resume":
      return resumeTicketCommand(ticket);
    case "Revoke":
      return revokeTicketCommand(ticket);
    default:
      return assertNever(resolution);
  }
}

export function ticketCommandOf(materials: CommandMaterials): TicketCommand {
  switch (materials.envelope) {
    case "Decide":
      return materials.command.ticketCommand;
    case "ReleaseDraft":
      return createTicketCommand(
        releasedTicketDefinition(
          materials.ticket,
          materials.authoring,
          materials.material,
        ),
      );
    case "UpdateTicket":
      return updateTicketCommand(
        materials.ticket,
        materials.expectedRevision,
        releasedTicketDefinition(
          materials.ticket,
          materials.authoring,
          materials.material,
        ),
      );
    case "Dispatch":
      return dispatchTicketCommand(materials.ticket, materials.source);
    case "ResolveNativeAction":
      return commandMapResolution(materials.ticket, materials.resolution);
    case "SubmitFinalizationResult":
      return reportFinalizationResultCommand(
        materials.ticket,
        materials.workCycle,
        materials.generation,
        { type: materials.outcome, value: materials.evidence },
      );
    case "SubmitStackInvalidation":
      return invalidateEvaluationCommand(
        materials.ticket,
        materials.workCycle,
        materials.evidence,
      );
    default:
      return assertNever(materials);
  }
}
