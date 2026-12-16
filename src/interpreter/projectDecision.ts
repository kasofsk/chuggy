import type { ReleaseAuthoringProgram } from "../contract/authoring.ts";
import type { ConfigurationOverrides } from "../contract/configurationOverrides.ts";
import type { ConfigurationSelection } from "../contract/configurationSelection.ts";
import type { Entry } from "../actor/journal.ts";
import type {
  Escalation,
  TaskIdentity,
} from "../domain/generated/modelTypes.ts";
import type { Phase } from "../domain/phase.ts";
import type { TicketId } from "../domain/ids.ts";
import {
  asAuthorityKind,
  type AuthorityKind,
  type OperationId,
} from "./operationInbox.ts";
import type { Lease, Lifecycle } from "./projectStore.ts";
import type { Refusal } from "./refusal.ts";
import type { DispatchCandidate } from "./dispatchView.ts";
import type {
  FinalizationEvidence,
  ProjectArtifactId,
} from "./finalizerPreparation.ts";
import type {
  NativeActionKind,
  NativeActionResolution,
} from "./projectCommand.ts";
import type { GitObjectId } from "./finalizer.ts";
import type { ResultManifestId } from "./resultManifest.ts";
import type { DraftBrief } from "./ticketBrief.ts";
import type { TicketDefinitionMaterial } from "./ticketDefinition.ts";

export interface TicketSourceRecord {
  readonly ticket: TicketId;
  readonly source: number;
  readonly repository?: string;
  readonly commit?: string;
  readonly ref?: string;
}

export interface ConfigurationPin {
  readonly configurationRevision: string;
  readonly configurationDigest: string;
}

export interface DraftReleaseFence extends ConfigurationPin {
  readonly release: "Release" | "Update";
  readonly ticket: number;
  readonly authoringVersion: number;
  readonly configurationCanonical: string;
  readonly brief?: DraftBrief;
  readonly overrides?: ConfigurationOverrides;
  readonly selection?: ConfigurationSelection;
  readonly program: ReleaseAuthoringProgram;
  readonly definition?: TicketDefinitionMaterial;
}

export const projectTicketWriterAuthorityKind: AuthorityKind = asAuthorityKind(
  "ProjectTicketWriter",
);

export interface DecisionCause {
  readonly kind: "Operation";
  readonly id: OperationId;
}

export interface TicketProjection {
  readonly ticket: TicketId;
  readonly revision: number;
  readonly phase: Phase;
  readonly dependable: boolean;
  readonly escalation: ProjectedEscalation;
  readonly escalationEvidence?: string;
}

export type ProjectedEscalation = "NoEscalation" | Escalation["type"];

export interface BriefImageReference {
  readonly artifact: ProjectArtifactId;
  readonly digest: string;
}

export interface ExecutionRequestBundle {
  readonly bundle: string;
  readonly evidence?: FinalizationEvidence;
  readonly source?: {
    readonly repository: string;
    readonly targetRef?: string;
    readonly targetCommit: string;
    readonly targetCommitRef?: string;
    readonly manifests: readonly string[];
    readonly changeBase?: string;
    readonly expectedTree?: string;
    readonly changeIdentity?: string;
    readonly recheck?: string;
  };
  readonly images?: readonly BriefImageReference[];
  readonly dependencies?: DependencyPins;
}

export interface DependencyPins {
  readonly results: readonly ResultManifestId[];
  readonly ancestors: readonly GitObjectId[];
  readonly nonAncestors: readonly GitObjectId[];
}

export const inputBundleIdentityKind = "InputBundle";

export const spawnRequestKinds: readonly ExecutionRequestPlan["kind"][] = [
  "SpawnWork",
  "SpawnEvaluation",
];

export interface ExecutionRequestPlan {
  readonly request: string;
  readonly effectPosition: number;
  readonly ticket: TicketId;
  readonly ticketVersion: number;
  readonly kind: "SpawnWork" | "SpawnEvaluation" | "CancelTicketWork";
  readonly bundle?: ExecutionRequestBundle;
  readonly tasks: readonly {
    readonly task: number;
    readonly identity: TaskIdentity;
  }[];
}

export interface NativeActionPlan {
  readonly action: string;
  readonly ticket: TicketId;
  readonly version: number;
  readonly kind: "TicketEscalation";
  readonly escalation: Escalation["type"];
  readonly capability: "ResolveTicket";
  readonly resolutions: readonly NativeActionResolution[];
}

export interface NativeActionAnswer {
  readonly action: string;
  readonly authorizingSeq: number;
  readonly kind: NativeActionKind;
  readonly resolution: NativeActionResolution;
  readonly open: boolean;
}

export interface TicketOverridesChange {
  readonly ticket: TicketId;
  readonly action: string;
  readonly authorizingSeq: number;
  readonly overrides: ConfigurationOverrides;
}

export interface DecisionMaterialization {
  readonly actions: readonly NativeActionPlan[];
  readonly execution: readonly ExecutionRequestPlan[];
  readonly finalization: readonly {
    readonly request: string;
    readonly effectPosition: number;
    readonly ticket: TicketId;
    readonly ticketVersion: number;
    readonly requestGeneration: number;
    readonly workCycle: number;
    readonly generation: number;
    readonly kind: "RunFinalizer";
  }[];
  readonly fulfillFinalizationFor: readonly TicketId[];
  readonly withdrawActionsFor: readonly TicketId[];
  readonly resolveAction?: NativeActionAnswer;
  readonly ticketSource?: TicketSourceRecord;
}

export type DecisionOutcome =
  | {
      readonly outcome: "Journaled";
      readonly entry: Entry;
      readonly projection: readonly TicketProjection[];
      readonly materialization: DecisionMaterialization;
      readonly dispatchView?: {
        readonly digest: string;
        readonly candidates: readonly DispatchCandidate[];
      };
    }
  | { readonly outcome: "Refused"; readonly refusal: Refusal }
  | { readonly outcome: "Answered"; readonly answer: NativeActionAnswer }
  | {
      readonly outcome: "OverridesChanged";
      readonly change: TicketOverridesChange;
    }
  | { readonly outcome: "Deferred" };

export interface Decision {
  readonly lease: Lease;
  readonly cause: DecisionCause;
  readonly outcome: DecisionOutcome;
  readonly draftRelease?: DraftReleaseFence;
}

export type DecisionInputOutcome =
  | { readonly settled: "Succeeded"; readonly seq: number }
  | { readonly settled: "Refused"; readonly refusal: Refusal }
  | { readonly settled: "Answered" }
  | { readonly settled: "Cancelled" };

export type Decided =
  | { readonly decided: "Committed"; readonly lease: Lease }
  | { readonly decided: "Refused" }
  | { readonly decided: "Answered" }
  | { readonly decided: "Deferred" }
  | {
      readonly decided: "AlreadyTerminal";
      readonly outcome: DecisionInputOutcome;
    }
  | { readonly decided: "StaleHead"; readonly head: number }
  | { readonly decided: "Fenced"; readonly fencingEpoch: number }
  | { readonly decided: "NotActive"; readonly lifecycle: Lifecycle };

export interface ProjectDecision {
  decide(decision: Decision): Promise<Decided>;

  rebuildDispatchView?(
    lease: Lease,
    view: {
      readonly digest: string;
      readonly candidates: readonly DispatchCandidate[];
    },
  ): Promise<void>;
}
