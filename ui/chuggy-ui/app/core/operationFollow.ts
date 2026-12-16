import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { OperationState } from "../../../../src/contract/rosters.ts";
import type { submissionSchema } from "../../../../src/contract/requests.ts";
import type {
  OperationResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import type { z } from "zod";

import { apiOperation, apiProject, apiSubmitOperation } from "./apiRoutes.ts";
import type { ProjectPage } from "./apiRoutes.ts";
import type { ApiFailure, ApiPorts, ApiResult } from "./apiRequest.ts";
import type { OperationRefusal } from "./codeSentences.ts";
import type { CopyOrData } from "./copy.ts";

export const operationIdBytesCount = 16;

export const operationAttemptsMax = 40;
export const operationPollIntervalMs = 1_000;

export const operationStepsMax = operationAttemptsMax * 2 + 4;

export type OperationSubmission = z.infer<typeof submissionSchema>;

export type OperationAbandonCause =
  | {
      readonly type:
        | "Deferred"
        | "Pending"
        | "Unaccepted"
        | "Behind"
        | "OutOfOrder"
        | "Overstepped";
    }
  | { readonly type: "Failed"; readonly failure: ApiFailure }
  | { readonly type: "Thrown"; readonly reason: CopyOrData };

export type OperationStep =
  | { readonly step: "Submitting"; readonly attempts: number }
  | {
      readonly step: "Backlogged";
      readonly code: string;
      readonly retryAfterSeconds: number;
      readonly attempts: number;
    }
  | {
      readonly step: "Following";
      readonly operation: string;
      readonly attempts: number;
    }
  | {
      readonly step: "Confirming";
      readonly operation: string;
      readonly minimumSequence: number;
      readonly attempts: number;
    }
  | {
      readonly step: "Settled";
      readonly operation: string;
      readonly state: OperationState;
      readonly refusal: OperationRefusal | undefined;
    }
  | {
      readonly step: "Abandoned";
      readonly cause: OperationAbandonCause;
      readonly refused: boolean;
    };

export type OperationEvent =
  | { readonly event: "Accepted"; readonly operation: string }
  | {
      readonly event: "Deferred";
      readonly code: string;
      readonly retryAfterSeconds: number;
    }
  | { readonly event: "Polled"; readonly operation: OperationResponse }
  | { readonly event: "Unaccepted" }
  | { readonly event: "Confirmed" }
  | { readonly event: "Behind" }
  | { readonly event: "Faulted"; readonly cause: OperationAbandonCause }
  | { readonly event: "Refused"; readonly failure: ApiFailure };

export type OperationRequest = "Submit" | "Poll" | "Confirm";

export function operationSubmitting(): OperationStep {
  return { step: "Submitting", attempts: 0 };
}

export function operationFollowing(operation: string): OperationStep {
  return { step: "Following", operation, attempts: 0 };
}

export function operationRequest(
  step: OperationStep,
): OperationRequest | undefined {
  switch (step.step) {
    case "Submitting":
    case "Backlogged":
      return "Submit";
    case "Following":
      return "Poll";
    case "Confirming":
      return "Confirm";
    case "Settled":
    case "Abandoned":
      return undefined;
  }
}

export function operationFinished(
  step: OperationStep,
): step is Extract<OperationStep, { readonly step: "Settled" | "Abandoned" }> {
  return step.step === "Settled" || step.step === "Abandoned";
}

function operationAttempts(step: OperationStep): number {
  return operationFinished(step) ? 0 : step.attempts;
}

export function operationAbandoned(
  cause: OperationAbandonCause,
): OperationStep {
  return { step: "Abandoned", cause, refused: false };
}

function operationOutOfOrder(): OperationStep {
  return operationAbandoned({ type: "OutOfOrder" });
}

function operationRefused(failure: ApiFailure): OperationStep {
  return {
    step: "Abandoned",
    cause: { type: "Failed", failure },
    refused: true,
  };
}

function failureAnswered(failure: ApiFailure): boolean {
  switch (failure.outcome) {
    case "Unauthenticated":
    case "Absent":
    case "Conflict":
    case "Rejected":
      return true;
    case "Fault":
    case "Retryable":
    case "Unreachable":
    case "Unreadable":
      return false;
  }
}

export function operationAbandonFailure(
  step: OperationStep,
): ApiFailure | undefined {
  return step.step === "Abandoned" && step.cause.type === "Failed"
    ? step.cause.failure
    : undefined;
}

export function operationAnswered(step: OperationStep): boolean {
  if (step.step === "Settled") return true;
  return step.step === "Abandoned" && step.refused;
}

function operationSettledRefusal(
  answered: Extract<OperationResponse, { readonly state: "Refused" }>,
): OperationRefusal {
  return "refusal" in answered ? answered.refusal : { type: answered.code };
}

function operationSettled(
  operation: string,
  answered: OperationResponse,
): OperationStep {
  return {
    step: "Settled",
    operation,
    state: answered.state,
    refusal:
      answered.state === "Refused"
        ? operationSettledRefusal(answered)
        : undefined,
  };
}

function operationSpent(
  step: OperationStep,
  exhausted: OperationAbandonCause,
  next: (attempts: number) => OperationStep,
): OperationStep {
  const attempts = operationAttempts(step) + 1;
  return attempts >= operationAttemptsMax
    ? operationAbandoned(exhausted)
    : next(attempts);
}

function operationDeferred(
  step: OperationStep,
  event: Extract<OperationEvent, { event: "Deferred" }>,
): OperationStep {
  return operationSpent(step, { type: "Deferred" }, (attempts) => ({
    step: "Backlogged",
    code: event.code,
    retryAfterSeconds: event.retryAfterSeconds,
    attempts,
  }));
}

function operationPolled(
  step: OperationStep,
  answered: OperationResponse,
): OperationStep {
  if (step.step !== "Following") return operationOutOfOrder();
  const operation = step.operation;
  if (answered.state === "Succeeded")
    return {
      step: "Confirming",
      operation,
      minimumSequence: answered.decidedSequence,
      attempts: step.attempts,
    };
  if (answered.state !== "Pending")
    return operationSettled(operation, answered);
  return operationSpent(step, { type: "Pending" }, (attempts) => ({
    step: "Following",
    operation,
    attempts,
  }));
}

function operationUnaccepted(step: OperationStep): OperationStep {
  if (step.step !== "Following") return operationOutOfOrder();
  return operationSpent(step, { type: "Unaccepted" }, (attempts) => ({
    step: "Submitting",
    attempts,
  }));
}

function operationBehind(step: OperationStep): OperationStep {
  if (step.step !== "Confirming") return operationOutOfOrder();
  const { operation, minimumSequence } = step;
  return operationSpent(step, { type: "Behind" }, (attempts) => ({
    step: "Confirming",
    operation,
    minimumSequence,
    attempts,
  }));
}

function operationConfirmed(step: OperationStep): OperationStep {
  if (step.step !== "Confirming") return operationOutOfOrder();
  return {
    step: "Settled",
    operation: step.operation,
    state: "Succeeded",
    refusal: undefined,
  };
}

export function operationAdvanced(
  step: OperationStep,
  event: OperationEvent,
): OperationStep {
  switch (event.event) {
    case "Accepted":
      return {
        step: "Following",
        operation: event.operation,
        attempts: operationAttempts(step),
      };
    case "Deferred":
      return operationDeferred(step, event);
    case "Polled":
      return operationPolled(step, event.operation);
    case "Unaccepted":
      return operationUnaccepted(step);
    case "Confirmed":
      return operationConfirmed(step);
    case "Behind":
      return operationBehind(step);
    case "Faulted":
      return operationAbandoned(event.cause);
    case "Refused":
      return operationRefused(event.failure);
  }
}

export interface OperationFollowed {
  readonly step: OperationStep;
  readonly ticket: TicketResponse | undefined;
}

function operationEventOf<T>(
  result: ApiResult<T>,
  accepted: (value: T) => OperationEvent,
): OperationEvent {
  if (result.outcome === "Ok") return accepted(result.value);
  if (result.outcome === "Retryable")
    return {
      event: "Deferred",
      code: result.code,
      retryAfterSeconds: result.retryAfterSeconds,
    };
  return failureAnswered(result)
    ? { event: "Refused", failure: result }
    : { event: "Faulted", cause: { type: "Failed", failure: result } };
}

export function operationConfirmationPage(
  ticket: number,
  minimumSequence: number,
): ProjectPage {
  return {
    ...(ticket > 1 ? { after: ticket - 1 } : {}),
    limit: 1,
    minimumSequence,
  };
}

async function operationConfirmation(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
  minimumSequence: number,
  signal: AbortSignal | undefined,
): Promise<{
  readonly event: OperationEvent;
  readonly ticket?: TicketResponse;
}> {
  const answered = await apiProject(
    ports,
    partition,
    operationConfirmationPage(ticket, minimumSequence),
    signal,
  );
  if (answered.outcome === "Conflict") return { event: { event: "Behind" } };
  const event = operationEventOf(answered, () => ({ event: "Confirmed" }));
  if (answered.outcome !== "Ok") return { event };
  const found = answered.value.tickets.find((row) => row.ticket === ticket);
  return found === undefined
    ? {
        event: {
          event: "Faulted",
          cause: { type: "Failed", failure: { outcome: "Absent" } },
        },
      }
    : { event, ticket: found };
}

interface OperationTurn {
  readonly event: OperationEvent;
  readonly ticket?: TicketResponse;
}

async function operationTurn(
  ports: ApiPorts,
  partition: PartitionIdentity,
  submission: OperationSubmission,
  ticket: number,
  step: OperationStep,
  signal: AbortSignal | undefined,
): Promise<OperationTurn> {
  const request = operationRequest(step);
  if (request === "Submit") {
    const answered = await apiSubmitOperation(
      ports,
      partition,
      submission,
      signal,
    );
    return {
      event: operationEventOf(answered, (value) => ({
        event: "Accepted",
        operation: value.operation,
      })),
    };
  }
  if (request === "Poll" && step.step === "Following") {
    const answered = await apiOperation(
      ports,
      partition,
      step.operation,
      signal,
    );
    if (answered.outcome === "Absent")
      return { event: { event: "Unaccepted" } };
    return {
      event: operationEventOf(answered, (value) => ({
        event: "Polled",
        operation: value,
      })),
    };
  }
  if (request === "Confirm" && step.step === "Confirming")
    return operationConfirmation(
      ports,
      partition,
      ticket,
      step.minimumSequence,
      signal,
    );
  return {
    event: {
      event: "Faulted",
      cause: { type: "OutOfOrder" },
    },
  };
}

function operationWaitMs(step: OperationStep): number {
  return step.step === "Backlogged"
    ? step.retryAfterSeconds * 1_000
    : operationPollIntervalMs;
}

export async function followOperation(
  ports: ApiPorts,
  partition: PartitionIdentity,
  submission: OperationSubmission,
  ticket: number,
  onStep: (step: OperationStep) => void,
  signal?: AbortSignal,
  startedFrom: OperationStep = operationSubmitting(),
): Promise<OperationFollowed> {
  let step = startedFrom;
  let confirmed: TicketResponse | undefined;
  onStep(step);
  for (let taken = 0; taken < operationStepsMax; taken += 1) {
    if (operationRequest(step) === undefined)
      return { step, ticket: confirmed };
    const turn = await operationTurn(
      ports,
      partition,
      submission,
      ticket,
      step,
      signal,
    );
    if (turn.ticket !== undefined) confirmed = turn.ticket;
    step = operationAdvanced(step, turn.event);
    onStep(step);
    if (operationRequest(step) === undefined)
      return { step, ticket: confirmed };
    try {
      await ports.sleepMs(operationWaitMs(step), signal);
    } catch (failure: unknown) {
      const abandoned = operationAbandoned({
        type: "Thrown",
        reason:
          failure instanceof Error
            ? failure.message
            : { id: "operation-wait-unfinished" },
      });
      onStep(abandoned);
      return { step: abandoned, ticket: confirmed };
    }
  }
  const exhausted = operationAbandoned({ type: "Overstepped" });
  onStep(exhausted);
  return { step: exhausted, ticket: confirmed };
}
