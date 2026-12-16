import {
  stackRefOf,
  type EvaluationStackStore,
  type StackPrepared,
  type UnpreparedStack,
  type UnstackedReason,
} from "./evaluationStack.ts";
import {
  asRepositoryId,
  repositoryTargetObserved,
  type GitPromotionPort,
  type GitRefName,
  type ObservedTarget,
  type RepositoryBinding,
} from "./finalizer.ts";
import type { RecoveryEpoch } from "./projectStore.ts";
import { stackFor } from "./stackChoice.ts";
import { briefQueuesOn, type TicketBriefPort } from "./ticketBrief.ts";

export interface EvaluationStackingPorts {
  readonly store: Pick<EvaluationStackStore, "queue" | "stackFailures">;
  readonly briefs: TicketBriefPort;
  readonly git: Pick<GitPromotionPort, "observeTarget" | "mintStack">;
}

async function queueRead(
  ports: EvaluationStackingPorts,
  due: UnpreparedStack,
  target: ReturnType<typeof briefQueuesOn>,
) {
  return Promise.all([
    ports.store.queue(due.partition, due.repository, target),
    ports.store.stackFailures(due.partition, due.ticket),
  ]).catch((): undefined => undefined);
}

export async function stackTipObserved(
  git: Pick<GitPromotionPort, "observeTarget">,
  binding: RepositoryBinding,
  target: GitRefName | undefined,
): Promise<ObservedTarget | undefined> {
  const observed = await repositoryTargetObserved(git, binding, target).catch(
    (): undefined => undefined,
  );
  return observed?.observed === "Target" ? observed.target : undefined;
}

export async function stackPrepared(
  ports: EvaluationStackingPorts,
  epoch: RecoveryEpoch,
  due: UnpreparedStack,
): Promise<StackPrepared | undefined> {
  const { partition, ticket, cycle, commit } = due;
  const brief = await ports.briefs.brief(partition, ticket);
  if (
    brief?.finalization?.kind !== "GitMerge" ||
    brief.finalization.policy !== "Stacked"
  )
    return undefined;
  const unstacked = (reason: UnstackedReason): StackPrepared => ({
    prepared: "Unstacked",
    ticket,
    cycle,
    reason,
  });
  const binding = {
    partition,
    repository: asRepositoryId(due.repository),
    recoveryEpoch: epoch,
  };
  const target = briefQueuesOn(brief);
  const read = await queueRead(ports, due, target);
  if (read === undefined) return undefined;
  const tip = await stackTipObserved(ports.git, binding, target);
  if (tip === undefined) return undefined;
  const [queue, stackFailures] = read;
  const beneath = stackFor(
    {
      ticket,
      policy: "Stacked",
      stackFailures,
      rank: queue.find((entry) => entry.ticket === ticket)?.rank,
    },
    queue,
  );
  if (beneath === undefined) return unstacked("Unchosen");
  const minted = await ports.git
    .mintStack({
      repository: binding,
      tip,
      beneath: beneath.map((member) => member.commit),
      candidate: commit,
      ref: stackRefOf(ticket, cycle),
    })
    .catch((): undefined => undefined);
  if (minted === undefined || minted.minted === "Failed")
    return unstacked("Unpublished");
  if (minted.minted === "Conflicted") return unstacked("Conflicted");
  return {
    prepared: "Stack",
    stack: {
      ticket,
      cycle,
      repository: due.repository,
      target: tip.ref,
      tip: tip.commit,
      beneath,
      stackCommit: minted.commit,
      stackTree: minted.tree,
    },
  };
}
