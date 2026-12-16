import type { SessionId } from "./agentSession.ts";
import { asBoundedText } from "./boundedText.ts";
import { principalCharsMax } from "./principal.ts";
import type { Lifecycle, Partition } from "./projectStore.ts";
import { safetyResolution, type ProjectCommand } from "./projectCommand.ts";
export {
  asOperationTicketCommand,
  type FinalizationSubmission,
  type NativeActionKind,
  type NativeActionResolution,
  type OperationTicketCommand,
  type ProjectCommand,
  type StoredProjectCommand,
} from "./projectCommand.ts";

declare const operationIdBrand: unique symbol;
declare const authorityKindBrand: unique symbol;
declare const authoritySubjectBrand: unique symbol;
declare const idempotencyKeyBrand: unique symbol;
declare const operationCommandBrand: unique symbol;

export type OperationId = string & { readonly [operationIdBrand]: true };

export type AuthorityKind = string & { readonly [authorityKindBrand]: true };

export type AuthoritySubject = string & {
  readonly [authoritySubjectBrand]: true;
};

export type IdempotencyKey = string & { readonly [idempotencyKeyBrand]: true };

export type OperationCommand = string & {
  readonly [operationCommandBrand]: true;
};

export const operationIdentityCharsMax = 256;

export const idempotencyKeyCharsMax = 256;

export const authorityCharsMax = principalCharsMax;

export const operationCommandCharsMax = 65_536;

export function asOperationId(value: string): OperationId {
  return asBoundedText(
    value,
    "operation id",
    operationIdentityCharsMax,
  ) as OperationId;
}

export function asAuthorityKind(value: string): AuthorityKind {
  return asBoundedText(
    value,
    "authority kind",
    authorityCharsMax,
  ) as AuthorityKind;
}

export function asAuthoritySubject(value: string): AuthoritySubject {
  return asBoundedText(
    value,
    "authority subject",
    authorityCharsMax,
  ) as AuthoritySubject;
}

export function asIdempotencyKey(value: string): IdempotencyKey {
  return asBoundedText(
    value.normalize("NFC"),
    "idempotency key",
    idempotencyKeyCharsMax,
  ) as IdempotencyKey;
}

export function asOperationCommand(value: string): OperationCommand {
  return asBoundedText(
    value,
    "operation command",
    operationCommandCharsMax,
  ) as OperationCommand;
}

export interface Authority {
  readonly kind: AuthorityKind;
  readonly subject: AuthoritySubject;
}

export type AdmissionClass = "Ordinary" | "CorrectnessReducing";

export const allAdmissionClasses: readonly AdmissionClass[] = [
  "Ordinary",
  "CorrectnessReducing",
];

export const admissionLifecycles: Readonly<
  Record<AdmissionClass, readonly Lifecycle[]>
> = {
  Ordinary: ["Active"],
  CorrectnessReducing: ["Active", "Suspended", "IntegrityBlocked", "Deleting"],
};

export type OperationState =
  "Pending" | "Succeeded" | "Answered" | "Refused" | "Cancelled";

export const allOperationStates: readonly OperationState[] = [
  "Pending",
  "Succeeded",
  "Answered",
  "Refused",
  "Cancelled",
];

export interface AccessTokenVia {
  readonly token: string;
  readonly name: string;
}

export interface Submission {
  readonly partition: Partition;
  readonly operation: OperationId;
  readonly authority: Authority;
  readonly key: IdempotencyKey;
  readonly command: ProjectCommand;
  readonly viaSession?: SessionId;
  readonly viaToken?: AccessTokenVia;
}

export type PriorityClass = "Safety" | "Completion" | "Ordinary";

export const allPriorityClasses: readonly PriorityClass[] = [
  "Safety",
  "Completion",
  "Ordinary",
];

export function classifyCommand(command: ProjectCommand): {
  readonly admission: AdmissionClass;
  readonly priority: Exclude<PriorityClass, "Completion">;
} {
  if (
    command.command === "ReleaseDraft" ||
    command.command === "UpdateTicket" ||
    command.command === "ChangeTicketOverrides" ||
    command.command === "ManualDispatch" ||
    command.command === "ProposeDispatch"
  )
    return { admission: "Ordinary", priority: "Ordinary" };
  if (command.command === "ResolveNativeAction") {
    const reducing = command.resolution === safetyResolution;
    return {
      admission: reducing ? "CorrectnessReducing" : "Ordinary",
      priority: reducing ? "Safety" : "Ordinary",
    };
  }
  switch (command.ticketCommand.type) {
    case "RevokeTicket":
      return { admission: "CorrectnessReducing", priority: "Safety" };
    case "ResumeTicket":
      return { admission: "Ordinary", priority: "Ordinary" };
  }
}

export interface Cancellation {
  readonly partition: Partition;
  readonly operation: OperationId;
  readonly authority: Authority;
}

export interface OperationStanding {
  readonly partition: Partition;
  readonly operation: OperationId;
  readonly ordinal: number;
  readonly state: OperationState;
  readonly authorityKind: AuthorityKind;
  readonly admission: AdmissionClass;
  readonly lifecycleGeneration: number;
}

export type Accepted =
  | { readonly accepted: "Accepted"; readonly operation: OperationStanding }
  | { readonly accepted: "Original"; readonly operation: OperationStanding }
  | { readonly accepted: "IdempotencyConflict" }
  | { readonly accepted: "InvalidCommand" }
  | { readonly accepted: "Backpressure"; readonly retryAfterSeconds: number }
  | { readonly accepted: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly accepted: "NotAdmitted"; readonly lifecycle: Lifecycle };

export type Cancelled =
  | { readonly cancelled: "Cancelled"; readonly operation: OperationStanding }
  | {
      readonly cancelled: "AlreadyCancelled";
      readonly operation: OperationStanding;
    }
  | { readonly cancelled: "NotPending"; readonly state: OperationState }
  | { readonly cancelled: "Unknown" };

export interface OperationInbox {
  accept(submission: Submission): Promise<Accepted>;

  cancel(cancellation: Cancellation): Promise<Cancelled>;

  operation(
    partition: Partition,
    operation: OperationId,
  ): Promise<OperationStanding | undefined>;
}
