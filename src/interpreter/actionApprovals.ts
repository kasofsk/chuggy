import {
  actionApprovalsCommitSchema,
  actionApprovalsItemsMax,
  actionApprovalsTicketsMax,
} from "../contract/actionApprovals.ts";
import {
  changeSummaryDestructiveChanges,
  changeSummaryVersion,
} from "../contract/changeSummary.ts";
import type {
  ActionApprovalExclusion,
  ChangeSummaryEffect,
} from "../contract/rosters.ts";
import type { ApprovalApprovers } from "../contract/workloadConfiguration.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { TicketId } from "../domain/ids.ts";
import {
  actionReachAncestryAnswer,
  type ActionReachAncestry,
  type ActionReachAncestryReading,
} from "./actionReachAncestry.ts";
import {
  actionReportClaimed,
  type ActionReaderPort,
  type ActionReadRequest,
} from "./actionReport.ts";
import type { CommitAncestry } from "./commitAncestry.ts";
import {
  evaluationApprovalChanges,
  type EvaluationApprovalChanges,
  type EvaluationApprovalChangesAt,
} from "./evaluationApprovalChanges.ts";
import {
  evaluationApprovalRule,
  type EvaluationApprovalDestructive,
} from "./evaluationApprovalRule.ts";
import {
  asGitObjectId,
  type GitObjectId,
  type RepositoryBinding,
  type RepositoryId,
} from "./finalizer.ts";
import type { HandoffContentPort } from "./finalizerPreparation.ts";
import type { Partition } from "./projectStore.ts";
import type { RepositoryActionId } from "./repositoryAction.ts";
import type { RuntimePacing } from "./serviceRuntime.ts";
import {
  ticketActionReachAnswerSecsMax,
  ticketActionReachAsksMax,
} from "./ticketActionReach.ts";

export interface ActionApprovalsRequest extends ActionReadRequest {
  readonly commit: string;
}

export interface ActionApprovalsDeclared {
  readonly repository: RepositoryBinding;
  readonly success?: GitObjectId;
}

export interface ActionApprovalsLanded {
  readonly ticket: TicketId;
  readonly commit: GitObjectId;
  readonly workCycle: number;
}

export interface ActionApprovalsPosition {
  readonly approve: boolean;
  readonly approvers: ApprovalApprovers;
  readonly destructive?: EvaluationApprovalDestructive;
  readonly changesAt?: EvaluationApprovalChangesAt;
}

export interface ActionApprovalsStore {
  declared(
    partition: Partition,
    action: RepositoryActionId,
  ): Promise<ActionApprovalsDeclared | undefined>;
  landed(
    partition: Partition,
    repository: RepositoryId,
    count: number,
  ): Promise<readonly ActionApprovalsLanded[]>;
  positions(
    partition: Partition,
    landed: readonly ActionApprovalsLanded[],
  ): Promise<ReadonlyMap<TicketId, readonly ActionApprovalsPosition[]>>;
}

export interface ActionApprovalsPorts {
  readonly readers: ActionReaderPort;
  readonly store: ActionApprovalsStore;
  readonly ancestry: ActionReachAncestry;
  readonly handoffs: HandoffContentPort;
  readonly pacing: RuntimePacing;
}

export interface ActionApprovedItem {
  readonly ticket: TicketId;
  readonly subject: string;
  readonly effect: Extract<ChangeSummaryEffect, "Delete" | "Replace">;
}

export interface ActionApprovalExcluded {
  readonly ticket: TicketId;
  readonly why: ActionApprovalExclusion;
}

export interface ActionApprovalsAnswer {
  readonly commit: GitObjectId;
  readonly approved: readonly ActionApprovedItem[];
  readonly excluded: readonly ActionApprovalExcluded[];
  readonly complete: boolean;
}

export type ActionApprovalsRead =
  | { readonly result: "Answered"; readonly answer: ActionApprovalsAnswer }
  | { readonly result: "NotFound" }
  | { readonly result: "CommitInvalid" }
  | { readonly result: "Unavailable" };

export interface ActionApprovals {
  read(request: ActionApprovalsRequest): Promise<ActionApprovalsRead>;
}

export type ActionApprovalsWeighed =
  | { readonly weighed: "Nothing" }
  | { readonly weighed: "Excluded"; readonly why: ActionApprovalExclusion }
  | {
      readonly weighed: "Approved";
      readonly items: readonly Omit<ActionApprovedItem, "ticket">[];
    };

export function actionApprovalsAsked(
  positions: readonly ActionApprovalsPosition[],
): boolean {
  return positions.some(
    (position) => position.destructive !== undefined && position.approve,
  );
}

function actionApprovalsPositionWeighed(
  position: ActionApprovalsPosition,
  changes: EvaluationApprovalChanges | undefined,
): ActionApprovalsWeighed {
  const rule = evaluationApprovalRule({
    approvers: position.approvers,
    destructive: position.destructive,
    changes,
  });
  switch (rule.inForce) {
    case "Unknown":
      return { weighed: "Excluded", why: "SummaryUnavailable" };
    case "Workload":
      return { weighed: "Nothing" };
    case "Destructive":
      break;
    default:
      return assertNever(rule);
  }
  if (rule.because !== "SummaryDestructive")
    return { weighed: "Excluded", why: "SummaryUnreadable" };
  if (!position.approve) return { weighed: "Excluded", why: "ApprovalUntied" };
  if (changes?.read !== "Read")
    throw new Error("action approvals: a destructive summary was not read");
  return {
    weighed: "Approved",
    items: changeSummaryDestructiveChanges({
      version: changeSummaryVersion,
      changes: changes.changes,
    }).map(({ subject, effect }) => {
      if (effect !== "Delete" && effect !== "Replace")
        throw new Error("action approvals: a destructive change is neither");
      return { subject, effect };
    }),
  };
}

export function actionApprovalsWeighed(
  positions: readonly {
    readonly position: ActionApprovalsPosition;
    readonly changes: EvaluationApprovalChanges | undefined;
  }[],
): ActionApprovalsWeighed {
  const items = new Map<string, Omit<ActionApprovedItem, "ticket">>();
  for (const { position, changes } of positions) {
    const weighed = actionApprovalsPositionWeighed(position, changes);
    switch (weighed.weighed) {
      case "Excluded":
        return weighed;
      case "Nothing":
        break;
      case "Approved":
        for (const item of weighed.items)
          items.set(JSON.stringify([item.subject, item.effect]), item);
        break;
      default:
        return assertNever(weighed);
    }
  }
  return items.size === 0
    ? { weighed: "Nothing" }
    : { weighed: "Approved", items: [...items.values()] };
}

interface ActionApprovalsReading extends ActionReachAncestryReading {
  readonly repository: RepositoryBinding;
}

function actionApprovalsAncestry(
  ports: ActionApprovalsPorts,
  reading: ActionApprovalsReading,
  candidate: GitObjectId,
  tip: GitObjectId,
): Promise<CommitAncestry> {
  return actionReachAncestryAnswer(ports.ancestry, reading, {
    repository: reading.repository,
    candidate,
    tip,
  });
}

async function actionApprovalsStanding(
  ports: ActionApprovalsPorts,
  reading: ActionApprovalsReading,
  declared: ActionApprovalsDeclared,
  landed: ActionApprovalsLanded,
  commit: GitObjectId,
): Promise<"Weighed" | "Passed" | "Unknown"> {
  if (declared.success !== undefined) {
    const reached = await actionApprovalsAncestry(
      ports,
      reading,
      landed.commit,
      declared.success,
    );
    if (reached === "Unknown") return "Unknown";
    if (reached === "Ancestor") return "Passed";
  }
  const brought = await actionApprovalsAncestry(
    ports,
    reading,
    landed.commit,
    commit,
  );
  if (brought === "Unknown") return "Unknown";
  return brought === "Ancestor" ? "Weighed" : "Passed";
}

async function actionApprovalsSummaries(
  ports: ActionApprovalsPorts,
  partition: Partition,
  positions: readonly ActionApprovalsPosition[],
): Promise<Parameters<typeof actionApprovalsWeighed>[0]> {
  const read = [];
  for (const position of positions)
    read.push({
      position,
      changes:
        position.destructive === undefined || position.changesAt === undefined
          ? undefined
          : await evaluationApprovalChanges(
              ports.handoffs,
              partition,
              position.changesAt,
            ),
    });
  return read;
}

interface ActionApprovalsGathered {
  readonly approved: ActionApprovedItem[];
  readonly excluded: ActionApprovalExcluded[];
  complete: boolean;
}

async function actionApprovalsTicket(
  ports: ActionApprovalsPorts,
  reading: ActionApprovalsReading,
  asked: {
    readonly partition: Partition;
    readonly declared: ActionApprovalsDeclared;
    readonly commit: GitObjectId;
  },
  landed: ActionApprovalsLanded,
  positions: readonly ActionApprovalsPosition[],
  gathered: ActionApprovalsGathered,
): Promise<void> {
  if (!actionApprovalsAsked(positions)) return;
  const standing = await actionApprovalsStanding(
    ports,
    reading,
    asked.declared,
    landed,
    asked.commit,
  );
  const { ticket } = landed;
  if (standing === "Unknown") {
    gathered.excluded.push({ ticket, why: "AncestryUnknown" });
    return;
  }
  if (standing === "Passed") return;
  const weighed = actionApprovalsWeighed(
    await actionApprovalsSummaries(ports, asked.partition, positions),
  );
  switch (weighed.weighed) {
    case "Nothing":
      return;
    case "Excluded":
      gathered.excluded.push({ ticket, why: weighed.why });
      return;
    case "Approved":
      if (
        gathered.approved.length + weighed.items.length >
        actionApprovalsItemsMax
      ) {
        gathered.complete = false;
        return;
      }
      gathered.approved.push(
        ...weighed.items.map((item) => ({ ticket, ...item })),
      );
      return;
    default:
      assertNever(weighed);
  }
}

async function actionApprovalsGather(
  ports: ActionApprovalsPorts,
  asked: {
    readonly partition: Partition;
    readonly declared: ActionApprovalsDeclared;
    readonly commit: GitObjectId;
  },
  landed: readonly ActionApprovalsLanded[],
  positions: ReadonlyMap<TicketId, readonly ActionApprovalsPosition[]>,
): Promise<ActionApprovalsGathered> {
  const gathered: ActionApprovalsGathered = {
    approved: [],
    excluded: [],
    complete: landed.length <= actionApprovalsTicketsMax,
  };
  const ended = new AbortController();
  const reading: ActionApprovalsReading = {
    repository: asked.declared.repository,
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
    for (const each of landed.slice(0, actionApprovalsTicketsMax))
      await actionApprovalsTicket(
        ports,
        reading,
        asked,
        each,
        positions.get(each.ticket) ?? [],
        gathered,
      );
  } finally {
    ended.abort();
  }
  return gathered;
}

async function actionApprovalsStored(
  store: ActionApprovalsStore,
  partition: Partition,
  action: RepositoryActionId,
): Promise<
  | {
      readonly declared: ActionApprovalsDeclared;
      readonly landed: readonly ActionApprovalsLanded[];
      readonly positions: ReadonlyMap<
        TicketId,
        readonly ActionApprovalsPosition[]
      >;
    }
  | "Undeclared"
  | "Unavailable"
> {
  try {
    const declared = await store.declared(partition, action);
    if (declared === undefined) return "Undeclared";
    const landed = await store.landed(
      partition,
      declared.repository.repository,
      actionApprovalsTicketsMax + 1,
    );
    if (landed.length > actionApprovalsTicketsMax + 1)
      throw new RangeError("action approvals: more tickets than were asked");
    const positions = await store.positions(
      partition,
      landed.slice(0, actionApprovalsTicketsMax),
    );
    return { declared, landed, positions };
  } catch (failure) {
    if (failure instanceof RangeError) throw failure;
    return "Unavailable";
  }
}

async function actionApprovalsRead(
  ports: ActionApprovalsPorts,
  request: ActionApprovalsRequest,
): Promise<ActionApprovalsRead> {
  const claims = await ports.readers.verified(request);
  if (claims === undefined) return { result: "NotFound" };
  const action = actionReportClaimed(claims, request);
  if (action === undefined) return { result: "NotFound" };
  if (!actionApprovalsCommitSchema.safeParse(request.commit).success)
    return { result: "CommitInvalid" };
  const commit = asGitObjectId(request.commit);
  const { partition } = claims;
  const stored = await actionApprovalsStored(ports.store, partition, action);
  if (stored === "Undeclared") return { result: "NotFound" };
  if (stored === "Unavailable") return { result: "Unavailable" };
  const gathered = await actionApprovalsGather(
    ports,
    { partition, declared: stored.declared, commit },
    stored.landed,
    stored.positions,
  );
  return {
    result: "Answered",
    answer: {
      commit,
      approved: gathered.approved,
      excluded: gathered.excluded,
      complete: gathered.complete,
    },
  };
}

export function actionApprovals(ports: ActionApprovalsPorts): ActionApprovals {
  return { read: (request) => actionApprovalsRead(ports, request) };
}
