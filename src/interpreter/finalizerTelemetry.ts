import type {
  CandidateIntegrated,
  CandidatePromoted,
  CommitPermitState,
  FinalizationAttemptOutcome,
  FinalizationFailureKind,
  FinalizationHoldKind,
  FinalizationSubmitted,
  ReconciliationVerdict,
} from "./finalizer.ts";
import type { FinalizationUnavailableKind } from "../contract/rosters.ts";
import type {
  ChangeProposalForgeReply,
  ChangeProposalPort,
} from "./changeProposal.ts";
import type { FinalizationOutcome } from "./projectCommand.ts";
import { observe } from "./ticketService.ts";

export type FinalizerReopenScope = "Epoch" | "Lapsed";

export const allFinalizerReopenScopes: readonly FinalizerReopenScope[] = [
  "Epoch",
  "Lapsed",
];

export type FinalizerHoldReason =
  | FinalizationHoldKind
  | "NoPassedWork"
  | "HandoffUnavailable"
  | "ManifestUnavailable"
  | "TargetUnobserved"
  | "CandidateUnbuilt"
  | "IntegrationUnanswered"
  | "AttemptFenced"
  | "PermitRefused"
  | "PassCeilingReached"
  | "ReconciliationUnrecorded"
  | "ProposalUnattempted"
  | "ProposalUnrecorded"
  | "ProposalUnbranched";

export type FinalizerForgeAct = keyof ChangeProposalPort;

export interface FinalizerForgeAnswered {
  readonly ticket: number;
  readonly request: string;
  readonly act: FinalizerForgeAct;
  readonly outcome: string;
  readonly reply?: ChangeProposalForgeReply;
}

export interface FinalizerHoldRecorded {
  readonly ticket: number;
  readonly request: string;
  readonly kind: FinalizationUnavailableKind;
  readonly passes: number;
  readonly escalated: boolean;
}

export interface FinalizerMetrics {
  claiming(claims: number, ceiling: number): void;
  reopening(scope: FinalizerReopenScope, requests: number): void;
  preparation(restartsSpent: number): void;
  integration(outcome: CandidateIntegrated["integrated"]): void;
  attempt(
    outcome: FinalizationAttemptOutcome,
    failure?: FinalizationFailureKind,
  ): void;
  permit(state: CommitPermitState): void;
  promotion(arm: CandidatePromoted["promoted"]): void;
  reconciliation(verdict: ReconciliationVerdict): void;
  conclusion(
    outcome: FinalizationOutcome,
    submitted: FinalizationSubmitted["submitted"],
  ): void;
  holding(reason: FinalizerHoldReason): void;
  advanced(request: string, held: FinalizerHoldReason | undefined): void;
  forgeAnswered(answered: FinalizerForgeAnswered): void;
  holdRecorded(recorded: FinalizerHoldRecorded): void;
}

export const silentFinalizerMetrics: FinalizerMetrics = {
  claiming: () => undefined,
  reopening: () => undefined,
  preparation: () => undefined,
  integration: () => undefined,
  attempt: () => undefined,
  permit: () => undefined,
  promotion: () => undefined,
  reconciliation: () => undefined,
  conclusion: () => undefined,
  holding: () => undefined,
  advanced: () => undefined,
  forgeAnswered: () => undefined,
  holdRecorded: () => undefined,
};

const finalizerSink: unique symbol = Symbol("chuggy:finalizer-telemetry");

export interface FinalizerTelemetry {
  readonly [finalizerSink]: FinalizerMetrics;
}

export function finalizerTelemetry(
  metrics: FinalizerMetrics,
): FinalizerTelemetry {
  return { [finalizerSink]: metrics };
}

export function recordFinalizer(
  telemetry: FinalizerTelemetry,
  observation: (metrics: FinalizerMetrics) => void,
): void {
  observe(() => {
    observation(telemetry[finalizerSink]);
  });
}

export const silentFinalizerTelemetry: FinalizerTelemetry = finalizerTelemetry(
  silentFinalizerMetrics,
);

export const finalizerHoldLogRequestsMax = 1_024;

interface FinalizerHoldLogged {
  readonly reason: FinalizerHoldReason;
  readonly advances: number;
  readonly writesAt: number;
}

export function finalizerHoldLog(
  write: (line: string) => void,
  requestsMax: number = finalizerHoldLogRequestsMax,
): FinalizerTelemetry {
  return finalizerTelemetry(finalizerHoldLogMetrics(write, requestsMax));
}

function finalizerHoldLogMetrics(
  write: (line: string) => void,
  requestsMax: number,
): FinalizerMetrics {
  if (!Number.isSafeInteger(requestsMax) || requestsMax < 1) {
    throw new RangeError("finalizer hold log: requestsMax must be positive");
  }
  const logged = new Map<string, FinalizerHoldLogged>();
  return {
    ...silentFinalizerMetrics,
    advanced: (request, held) => {
      const prior = logged.get(request);
      logged.delete(request);
      if (held === undefined) return;
      const run = prior?.reason === held ? prior : { advances: 0, writesAt: 1 };
      const advances = run.advances + 1;
      const writes = advances === run.writesAt;
      if (logged.size >= requestsMax) {
        const first = logged.keys().next();
        if (first.done !== true) logged.delete(first.value);
      }
      logged.set(request, {
        reason: held,
        advances,
        writesAt: writes ? run.writesAt * 2 : run.writesAt,
      });
      if (writes) {
        write(
          `finalizer: request ${JSON.stringify(request)} held at ${held}, ${String(advances)} advances in a row\n`,
        );
      }
    },
  };
}

function finalizerProcessLogReplyFields(
  reply: ChangeProposalForgeReply | undefined,
): Record<string, string | number | boolean> {
  if (reply === undefined) return {};
  return reply.reached === "Unreached"
    ? { failure: reply.failure }
    : {
        status: reply.status,
        ...(reply.message === undefined ? {} : { message: reply.message }),
        ...(reply.messageCut === true ? { messageCut: true } : {}),
      };
}

export function finalizerProcessLog(
  write: (line: string) => void,
  requestsMax: number = finalizerHoldLogRequestsMax,
): FinalizerTelemetry {
  const line = (fields: Record<string, unknown>): void => {
    write(`${JSON.stringify(fields)}\n`);
  };
  return finalizerTelemetry({
    ...finalizerHoldLogMetrics(write, requestsMax),
    forgeAnswered: (answered) => {
      line({
        finalizer: "forgeAct",
        ticket: answered.ticket,
        request: answered.request,
        act: answered.act,
        outcome: answered.outcome,
        ...finalizerProcessLogReplyFields(answered.reply),
      });
    },
    holdRecorded: (recorded) => {
      line({
        finalizer: "hold",
        ticket: recorded.ticket,
        request: recorded.request,
        hold: recorded.kind,
        passes: recorded.passes,
        escalated: recorded.escalated,
      });
    },
  });
}
