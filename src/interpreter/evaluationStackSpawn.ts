import type { TicketId } from "../domain/ids.ts";
import type {
  EvaluationStack,
  EvaluationStackStore,
} from "./evaluationStack.ts";
import type { Partition } from "./projectStore.ts";
import type { TicketBriefPort } from "./ticketBrief.ts";
import { stackDeferralPassesMax } from "./ticketService.ts";

export type StackSpawned =
  | { readonly stack: "Stack"; readonly record: EvaluationStack }
  | { readonly stack: "Unstacked" }
  | { readonly stack: "Pending" };

export interface EvaluationStackSpawn {
  spawned(input: {
    readonly partition: Partition;
    readonly ticket: TicketId;
    readonly cycle: number;
    readonly deferredPasses: number;
  }): Promise<StackSpawned>;
}

export interface EvaluationStackSpawnPorts {
  readonly store: Pick<EvaluationStackStore, "decision" | "evaluated">;
  readonly briefs: TicketBriefPort;
}

export function evaluationStackSpawn(
  ports: EvaluationStackSpawnPorts,
): EvaluationStackSpawn {
  return {
    spawned: async ({ partition, ticket, cycle, deferredPasses }) => {
      const decision = await ports.store.decision(partition, ticket, cycle);
      if (decision?.decided === "Stack")
        return { stack: "Stack", record: decision.record };
      if (decision !== undefined) return { stack: "Unstacked" };
      if (await ports.store.evaluated(partition, ticket, cycle))
        return { stack: "Unstacked" };
      const brief = await ports.briefs.brief(partition, ticket);
      const stacked =
        brief?.finalization?.kind === "GitMerge" &&
        brief.finalization.policy === "Stacked";
      return stacked && deferredPasses < stackDeferralPassesMax
        ? { stack: "Pending" }
        : { stack: "Unstacked" };
    },
  };
}
