import type { ChangeIdentity } from "./changeIdentity.ts";
import type { EvaluationStack } from "./evaluationStack.ts";
import type {
  GitObjectId,
  ObservedTarget,
  RepositoryId,
  TargetObserved,
} from "./finalizer.ts";
import type { Partition } from "./projectStore.ts";
import type { ResultManifestId } from "./resultManifest.ts";

export interface ExecutionSourceObservation {
  readonly repository: RepositoryId;
  readonly target: Pick<ObservedTarget, "commit"> &
    Partial<Pick<ObservedTarget, "ref">>;
  readonly manifests: readonly ResultManifestId[];
  readonly changeBase?: GitObjectId;
  readonly expectedTree?: GitObjectId;
  readonly changeIdentity?: ChangeIdentity;
  readonly stack?: { readonly record: EvaluationStack };
  readonly stackPending?: true;
}

export interface DispatchSource {
  readonly reference: number;
  readonly repository?: RepositoryId;
  readonly commit?: GitObjectId;
  readonly ref?: ObservedTarget["ref"];
}

export const unsourcedTicketReference = 2 ** 52 + 1;

export interface ExecutionSourceObservationPort {
  observe(input: {
    readonly partition: Partition;
    readonly ticket: number;
    readonly repository?: RepositoryId;
    readonly ref?: ObservedTarget["ref"];
    readonly credentialReference?: string;
  }): Promise<
    | {
        readonly observed: "Source";
        readonly source: DispatchSource;
      }
    | Exclude<TargetObserved, { readonly observed: "Target" }>
  >;
  spawnSource(input: {
    readonly partition: Partition;
    readonly ticket: number;
    readonly source: number;
    readonly kind: "Work" | "Evaluation";
    readonly cycle?: number;
    readonly deferredPasses?: number;
  }): Promise<ExecutionSourceObservation | undefined>;
}
