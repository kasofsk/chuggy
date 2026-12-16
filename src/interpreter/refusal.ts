import {
  ticketRefusalTags,
  type TicketRefusal,
} from "../domain/generated/modelTypes.ts";

export type BoundaryRefusalCode =
  | "AuthoringChanged"
  | "ConfigurationInvalid"
  | "TicketChanged"
  | "SelectionChanged"
  | "ExecutionSourceUnreadable"
  | "ExecutionSourceDenied"
  | "BriefNamesNoRepository"
  | "BriefChecksUncommanded"
  | "ConfigurationFromAnotherRepository"
  | "SelectionUnknown"
  | "SelectionUnsupported"
  | "ProgramExceedsPlan"
  | "ProgramSkipsBriefChecks"
  | "ProgramStageOutOfPosition"
  | "OverridesUnsupported"
  | "OverridesUnknown"
  | "TicketCapacityReached"
  | "FinalizationRequestClosed"
  | "OverridesMoveDefinition"
  | "ApprovalAsWork"
  | "OverridesChangeApprovalRunner"
  | "OverridesReachConnectorWorkload"
  | "BriefChecksReachConnectorWorkload"
  | "ApprovalNotRunnable"
  | "ApprovalNotAnswerable";

export const allBoundaryRefusalCodes: readonly BoundaryRefusalCode[] = [
  "AuthoringChanged",
  "ConfigurationInvalid",
  "TicketChanged",
  "SelectionChanged",
  "ExecutionSourceUnreadable",
  "ExecutionSourceDenied",
  "BriefNamesNoRepository",
  "BriefChecksUncommanded",
  "ConfigurationFromAnotherRepository",
  "SelectionUnknown",
  "SelectionUnsupported",
  "ProgramExceedsPlan",
  "ProgramSkipsBriefChecks",
  "ProgramStageOutOfPosition",
  "OverridesUnsupported",
  "OverridesUnknown",
  "TicketCapacityReached",
  "FinalizationRequestClosed",
  "OverridesMoveDefinition",
  "ApprovalAsWork",
  "OverridesChangeApprovalRunner",
  "OverridesReachConnectorWorkload",
  "BriefChecksReachConnectorWorkload",
  "ApprovalNotRunnable",
  "ApprovalNotAnswerable",
];

export type RefusalCode = TicketRefusal["type"] | BoundaryRefusalCode;

export const allRefusalCodes: readonly RefusalCode[] = [
  ...ticketRefusalTags,
  ...allBoundaryRefusalCodes,
];

export type Refusal = TicketRefusal | { readonly type: BoundaryRefusalCode };

export function isTicketRefusal(refusal: Refusal): refusal is TicketRefusal {
  return ticketRefusalTags.some((tag) => tag === refusal.type);
}

export function boundaryRefusal(code: BoundaryRefusalCode): Refusal {
  return { type: code };
}
