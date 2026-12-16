import type { PriorityClass } from "./operationInbox.ts";

export interface TicketServiceConfig {
  readonly agingIntervalSeconds: number;
  readonly ordinarySoftLimit: number;
  readonly mailboxHardLimit: number;
  readonly writerDecisionQuantum: number;
  readonly writerTimeQuantumMilliseconds: number;
  readonly backpressureRetryAfterSeconds: number;
}

export const ticketServiceDefaults: TicketServiceConfig = {
  agingIntervalSeconds: 300,
  ordinarySoftLimit: 1_000,
  mailboxHardLimit: 1_250,
  writerDecisionQuantum: 32,
  writerTimeQuantumMilliseconds: 250,
  backpressureRetryAfterSeconds: 1,
};

export const sourceDeferralPassesMax = 10;

export const stackDeferralPassesMax = 5;

export function checkedTicketServiceConfig(
  config: TicketServiceConfig,
): TicketServiceConfig {
  const values = Object.values(config);
  if (values.some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new RangeError(
      "ticket-service configuration values must be positive",
    );
  }
  if (
    !Number.isSafeInteger(config.ordinarySoftLimit) ||
    !Number.isSafeInteger(config.mailboxHardLimit) ||
    !Number.isSafeInteger(config.writerDecisionQuantum) ||
    config.ordinarySoftLimit >= config.mailboxHardLimit
  ) {
    throw new RangeError("ticket-service count bounds are invalid");
  }
  return config;
}

export function mailboxCompletionRoom(config: TicketServiceConfig): number {
  return config.mailboxHardLimit - config.ordinarySoftLimit;
}

export type DecisionMetricOutcome =
  | "Journaled"
  | "Refused"
  | "Answered"
  | "Deferred"
  | "Fenced"
  | "NotActive"
  | "StaleHead"
  | "AlreadyTerminal";

export type TicketServiceFailureReason =
  "AcquisitionFailed" | "ActivationFailed" | "ReleaseFailed";

export interface TicketServiceMetrics {
  mailbox(priority: PriorityClass, depth: number, oldestSeconds: number): void;
  backpressure(
    priority: PriorityClass,
    reason: "SoftLimit" | "HardLimit",
  ): void;
  decision(outcome: DecisionMetricOutcome, milliseconds: number): void;
  quantumExhausted(reason: "Count" | "Time"): void;
  contradiction(): void;
  focusedRequest(kind: "Execution" | "Finalization"): void;
  nativeAction(outcome: "Opened" | "Resolved" | "Withdrawn"): void;

  executionSourceDeferred(): void;

  projectFailed(reason: TicketServiceFailureReason): void;
}

export const silentTicketServiceMetrics: TicketServiceMetrics = {
  mailbox: () => undefined,
  backpressure: () => undefined,
  decision: () => undefined,
  quantumExhausted: () => undefined,
  contradiction: () => undefined,
  focusedRequest: () => undefined,
  nativeAction: () => undefined,
  executionSourceDeferred: () => undefined,
  projectFailed: () => undefined,
};

export function observe(observation: () => void): void {
  try {
    observation();
  } catch {
    return;
  }
}
