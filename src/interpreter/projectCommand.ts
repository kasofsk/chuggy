import type { TicketCommand } from "../actor/command.ts";
import type { ConfigurationOverrides } from "../contract/configurationOverrides.ts";
import type { FinalizationUnavailableKind } from "../contract/rosters.ts";
import type { FinalizationResult } from "../domain/generated/modelTypes.ts";
import type { TicketId } from "../domain/ids.ts";
import type { DispatchViewToken } from "./dispatchView.ts";

export type OperationTicketCommand = Exclude<
  TicketCommand,
  {
    readonly type:
      | "CreateTicket"
      | "UpdateTicket"
      | "ReportFinalizationResult"
      | "ReportTaskTerminal"
      | "DispatchTicket"
      | "InvalidateEvaluation";
  }
>;

export type CompletionTicketCommand = Extract<
  TicketCommand,
  { readonly type: "ReportTaskTerminal" }
>;

export const completionCommandTypes = [
  "ReportTaskTerminal",
] as const satisfies readonly CompletionTicketCommand["type"][];

export function isCompletionTicketCommand(
  command: TicketCommand,
): command is CompletionTicketCommand {
  return completionCommandTypes.some((type) => type === command.type);
}

export const nativeActionResolutions = {
  TicketEscalation: ["Resume", "Revoke"],
  EvaluationApproval: ["Approve", "Reject"],
} as const;

export type NativeActionKind = keyof typeof nativeActionResolutions;

export const allNativeActionKinds = Object.keys(
  nativeActionResolutions,
) as readonly NativeActionKind[];

export type EscalationResolution =
  (typeof nativeActionResolutions)["TicketEscalation"][number];

export type EvaluationApprovalResolution =
  (typeof nativeActionResolutions)["EvaluationApproval"][number];

export type NativeActionResolution =
  EscalationResolution | EvaluationApprovalResolution;

export const allNativeActionResolutions: readonly NativeActionResolution[] = [
  ...new Set(
    allNativeActionKinds.flatMap((kind) => [...nativeActionResolutions[kind]]),
  ),
];

export const safetyResolution: NativeActionResolution = "Revoke";

export function isEscalationResolution(
  resolution: NativeActionResolution,
): resolution is EscalationResolution {
  return nativeActionResolutions.TicketEscalation.some(
    (each) => each === resolution,
  );
}

export function asOperationTicketCommand(
  command: TicketCommand,
): OperationTicketCommand {
  if (
    command.type === "CreateTicket" ||
    command.type === "UpdateTicket" ||
    command.type === "ReportFinalizationResult" ||
    command.type === "DispatchTicket" ||
    command.type === "InvalidateEvaluation" ||
    isCompletionTicketCommand(command)
  ) {
    throw new RangeError("command is not a public ticket command");
  }
  return command;
}

export type ProjectCommand =
  | {
      readonly version: 1;
      readonly command: "Decide";
      readonly ticketCommand: OperationTicketCommand;
      readonly expectedRevision?: number;
    }
  | {
      readonly version: 1;
      readonly command: "ResolveNativeAction";
      readonly action: string;
      readonly authorizingSeq: number;
      readonly resolution: NativeActionResolution;
      readonly feedback?: string;
    }
  | {
      readonly version: 1;
      readonly command: "ReleaseDraft";
      readonly ticket: TicketId;
      readonly authoringVersion: number;
      readonly configurationRevision: string;
    }
  | {
      readonly version: 1;
      readonly command: "UpdateTicket";
      readonly ticket: TicketId;
      readonly expectedRevision: number;
      readonly authoringVersion: number;
      readonly configurationRevision: string;
    }
  | {
      readonly version: 1;
      readonly command: "ChangeTicketOverrides";
      readonly ticket: TicketId;
      readonly action: string;
      readonly authorizingSeq: number;
      readonly overrides: ConfigurationOverrides;
    }
  | {
      readonly version: 1;
      readonly command: "ManualDispatch";
      readonly ticket: TicketId;
      readonly expectedTicketVersion: number;
    }
  | {
      readonly version: 1;
      readonly command: "ProposeDispatch";
      readonly ticket: TicketId;
      readonly expectedTicketVersion: number;
      readonly observedViewToken: DispatchViewToken;
      readonly selectorDecisionReference: string;
    };

export type FinalizationOutcome = FinalizationResult["type"];

export interface FinalizationSubmission {
  readonly version: 1;
  readonly command: "SubmitFinalizationResult";
  readonly request: string;
  readonly attempt?: string;
  readonly requestGeneration: number;
  readonly recoveryEpoch: string;
  readonly outcome: FinalizationOutcome;
  readonly kind?: FinalizationUnavailableKind;
}

export interface SchedulerCompletion {
  readonly version: 1;
  readonly command: "Decide";
  readonly ticketCommand: CompletionTicketCommand;
}

export interface StackInvalidationSubmission {
  readonly version: 1;
  readonly command: "SubmitStackInvalidation";
  readonly ticket: TicketId;
  readonly workCycle: number;
  readonly evidence: number;
}

export type StoredProjectCommand =
  | ProjectCommand
  | FinalizationSubmission
  | SchedulerCompletion
  | StackInvalidationSubmission;

export function isSchedulerCompletion(
  command: StoredProjectCommand,
): command is SchedulerCompletion {
  return (
    command.command === "Decide" &&
    isCompletionTicketCommand(command.ticketCommand)
  );
}
