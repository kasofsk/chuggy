import type {
  EpicHistoryQuery,
  EpicListQuery,
  EpicRevisionField,
} from "../contract/epics.ts";
import type {
  EpicCommand,
  EpicOutcome,
  EpicProgress,
  EpicStatus,
  EpicVisibility,
} from "../domain/epics.ts";
import type { Phase } from "../domain/phase.ts";
import type { Partition } from "./projectStore.ts";

export interface EpicActor {
  readonly kind: string;
  readonly subject: string;
}

export interface EpicReference {
  readonly number: number;
  readonly title: string;
  readonly visibility: EpicVisibility;
}

export interface EpicSummary extends EpicReference {
  readonly revision: number;
  readonly summary?: string;
  readonly progress: EpicProgress;
  readonly status: EpicStatus;
  readonly waitingOnOutside: readonly number[];
}

export interface EpicView extends EpicSummary {
  readonly description: string;
  readonly tickets: readonly number[];
}

export interface EpicListPage {
  readonly epics: readonly EpicSummary[];
  readonly nextAfter?: number;
}

export type EpicRevisionChanges =
  | { readonly kind: "Created" }
  | {
      readonly kind: "Revised";
      readonly fields: readonly EpicRevisionField[];
      readonly added: readonly number[];
      readonly removed: readonly number[];
    };

export interface EpicRevision {
  readonly revision: number;
  readonly changedAt: string;
  readonly actor: EpicActor;
  readonly title: string;
  readonly visibility: EpicVisibility;
  readonly changes: EpicRevisionChanges;
}

export interface EpicHistoryPage {
  readonly revisions: readonly EpicRevision[];
  readonly nextAfter?: number;
}

export interface EpicGraphNode {
  readonly ticket: number;
  readonly title?: string;
  readonly phase?: Phase;
  readonly member: boolean;
}

export interface EpicGraph {
  readonly nodes: readonly EpicGraphNode[];
  readonly edges: readonly { readonly from: number; readonly to: number }[];
}

export interface EpicStore {
  readonly save: (
    partition: Partition,
    command: EpicCommand,
    actor: EpicActor,
  ) => Promise<EpicOutcome>;
  readonly list: (
    partition: Partition,
    query: EpicListQuery,
  ) => Promise<EpicListPage>;
  readonly view: (
    partition: Partition,
    epic: number,
  ) => Promise<EpicView | undefined>;
  readonly history: (
    partition: Partition,
    epic: number,
    query: EpicHistoryQuery,
  ) => Promise<EpicHistoryPage | undefined>;
  readonly graph: (
    partition: Partition,
    epic: number,
  ) => Promise<EpicGraph | undefined>;
}
