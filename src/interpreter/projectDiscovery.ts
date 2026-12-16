import type { TicketCommand } from "../actor/command.ts";
import type { BlockedReason } from "../contract/rosters.ts";
import type {
  OperationId,
  PriorityClass,
  StoredProjectCommand,
} from "./operationInbox.ts";
import type { FinalizationEvidence } from "./finalizerPreparation.ts";
import type {
  DraftReleaseFence,
  NativeActionAnswer,
} from "./projectDecision.ts";
import type { Partition } from "./projectStore.ts";

export interface Readiness {
  readonly partition: Partition;
  readonly generation: number;
}

export interface DecisionInput {
  readonly partition: Partition;
  readonly ordinal: number;
  readonly priority: PriorityClass;
  readonly deferredPasses: number;
  readonly source: {
    readonly kind: "Operation";
    readonly operation: OperationId;
    readonly command: StoredProjectCommand;
    readonly ticketCommand?: TicketCommand;
    readonly executionBlockedBy?: BlockedReason;
    readonly draftRelease?: DraftReleaseFence;
    readonly nativeAction?: NativeActionAnswer;
    readonly finalizationRequest?: {
      readonly request: string;
      readonly requestGeneration: number;
      readonly open: boolean;
      readonly evidence?: FinalizationEvidence;
    };
  };
}

export type ReadinessCleared =
  | { readonly cleared: "Cleared" }
  | { readonly cleared: "Superseded"; readonly generation: number }
  | { readonly cleared: "WorkRemains" };

export interface ProjectDiscovery {
  ready(
    partitionsMax: number,
    after?: Partition,
  ): Promise<readonly Readiness[]>;

  next(
    partition: Partition,
    agingIntervalSeconds?: number,
  ): Promise<DecisionInput | undefined>;

  clearReadiness(readiness: Readiness): Promise<ReadinessCleared>;
}
