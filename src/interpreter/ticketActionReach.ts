import { assertNever } from "../domain/assertNever.ts";
import type { TicketId } from "../domain/ids.ts";
import {
  actionReachEarlierSuccessesMax,
  actionReachNext,
  type ActionReachEarlierSuccess,
  type ActionReachMark,
  type ActionReachNewest,
} from "./actionReach.ts";
import {
  actionReachAncestryAnswer,
  type ActionReachAncestry,
  type ActionReachAncestryReading,
} from "./actionReachAncestry.ts";
import { authorizedProjectRead } from "./authorizedProject.ts";
import type { CommitAncestry } from "./commitAncestry.ts";
import type {
  GitObjectId,
  RepositoryBinding,
  RepositoryId,
} from "./finalizer.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";
import type {
  RepositoryActionId,
  RepositoryActionName,
} from "./repositoryAction.ts";
import { repositoryDeclarationsMax } from "../contract/repositoryDeclaration.ts";
import type { RuntimePacing } from "./serviceRuntime.ts";

export const ticketActionReachAsksMax = 16;

export const ticketActionReachAnswerSecsMax = 12;

declare const ticketLandedStampBrand: unique symbol;

export type TicketLandedStamp = string & {
  readonly [ticketLandedStampBrand]: true;
};

export function asTicketLandedStamp(value: string): TicketLandedStamp {
  if (value.length === 0)
    throw new RangeError("ticket landed stamp: a value is empty");
  return value as TicketLandedStamp;
}

export interface TicketLandedAt {
  readonly repository: RepositoryBinding;
  readonly retired: boolean;
  readonly commit: GitObjectId;
  readonly since: TicketLandedStamp;
}

export type TicketLanded =
  { readonly landed: "Nowhere" } | ({ readonly landed: "At" } & TicketLandedAt);

export interface ActionReachDeclared {
  readonly action: RepositoryActionId;
  readonly name: RepositoryActionName;
  readonly newest: ActionReachNewest;
}

export interface ActionReachEarlierQuery {
  readonly partition: Partition;
  readonly action: RepositoryActionId;
  readonly beneath: number;
  readonly count: number;
  readonly since: TicketLandedStamp;
}

export interface TicketActionReachStore {
  landed(
    partition: Partition,
    ticket: TicketId,
  ): Promise<TicketLanded | undefined>;
  declared(
    partition: Partition,
    repository: RepositoryId,
  ): Promise<readonly ActionReachDeclared[]>;
  earlier(
    query: ActionReachEarlierQuery,
  ): Promise<readonly ActionReachEarlierSuccess[]>;
}

export interface ActionReachRead {
  readonly action: RepositoryActionId;
  readonly name: RepositoryActionName;
  readonly mark: ActionReachMark;
}

export type TicketActionReach =
  | { readonly landed: "Nowhere" }
  | {
      readonly landed: "At";
      readonly repository: RepositoryId;
      readonly commit: GitObjectId;
      readonly actions: readonly ActionReachRead[];
    };

export interface TicketActionReaches {
  read(
    principal: Principal,
    partition: Partition,
    ticket: TicketId,
  ): Promise<TicketActionReach | undefined>;
}

export interface TicketActionReachPorts {
  readonly access: ProjectAccess;
  readonly store: TicketActionReachStore;
  readonly ancestry: ActionReachAncestry;
  readonly pacing: RuntimePacing;
}

interface TicketActionReachReading extends ActionReachAncestryReading {
  readonly partition: Partition;
  readonly landed: TicketLandedAt;
}

const ticketActionReachTurnsMax = actionReachEarlierSuccessesMax + 4;

function ticketActionReachAnswer(
  ports: TicketActionReachPorts,
  reading: TicketActionReachReading,
  tip: GitObjectId,
): Promise<CommitAncestry> {
  return actionReachAncestryAnswer(ports.ancestry, reading, {
    repository: reading.landed.repository,
    candidate: reading.landed.commit,
    tip,
  });
}

async function ticketActionReachMark(
  ports: TicketActionReachPorts,
  reading: TicketActionReachReading,
  declared: ActionReachDeclared,
): Promise<ActionReachMark> {
  const answers = new Map<GitObjectId, CommitAncestry>();
  let earlier: readonly ActionReachEarlierSuccess[] | undefined;
  for (let turn = 0; turn < ticketActionReachTurnsMax; turn += 1) {
    const next = actionReachNext({ newest: declared.newest, earlier, answers });
    switch (next.next) {
      case "Marked":
        return next.mark;
      case "Ask":
        answers.set(
          next.tip,
          await ticketActionReachAnswer(ports, reading, next.tip),
        );
        break;
      case "ReadEarlier":
        if (reading.timePassed) return { reach: "Unknown" };
        earlier = await ports.store.earlier({
          partition: reading.partition,
          action: declared.action,
          beneath: next.beneath,
          count: next.count,
          since: reading.landed.since,
        });
        break;
      default:
        return assertNever(next);
    }
  }
  throw new Error("ticket action reach: a reading did not end");
}

async function ticketActionReachMarks(
  ports: TicketActionReachPorts,
  partition: Partition,
  landed: TicketLandedAt,
  declared: readonly ActionReachDeclared[],
): Promise<readonly ActionReachRead[]> {
  const ended = new AbortController();
  const reading: TicketActionReachReading = {
    partition,
    landed,
    asksLeft: ticketActionReachAsksMax,
    timePassed: false,
    bound: ports.pacing
      .wait(ticketActionReachAnswerSecsMax * 1000, ended.signal)
      .then((): "Unknown" => {
        reading.timePassed = true;
        return "Unknown";
      }),
  };
  try {
    const actions: ActionReachRead[] = [];
    for (const each of declared)
      actions.push({
        action: each.action,
        name: each.name,
        mark: await ticketActionReachMark(ports, reading, each),
      });
    return actions;
  } finally {
    ended.abort();
  }
}

async function ticketActionReachRead(
  ports: TicketActionReachPorts,
  partition: Partition,
  ticket: TicketId,
): Promise<TicketActionReach | undefined> {
  const landed = await ports.store.landed(partition, ticket);
  if (landed === undefined || landed.landed === "Nowhere") return landed;
  const repository = landed.repository.repository;
  const declared = landed.retired
    ? []
    : await ports.store.declared(partition, repository);
  if (declared.length > repositoryDeclarationsMax)
    throw new RangeError("ticket action reach: more actions than one declares");
  return {
    landed: "At",
    repository,
    commit: landed.commit,
    actions: await ticketActionReachMarks(ports, partition, landed, declared),
  };
}

export function ticketActionReaches(
  ports: TicketActionReachPorts,
): TicketActionReaches {
  return {
    read: authorizedProjectRead(ports.access, (partition, ticket: TicketId) =>
      ticketActionReachRead(ports, partition, ticket),
    ),
  };
}
