/**
 * Which deletes and replaces were approved for one commit of the repository
 * that declares an action, asked by the system that applies that commit. It is
 * derived each time it is asked and stored nowhere.
 *
 * THE CALLER IS THE ACTION'S REPORTER, proved as a report proves it
 * (`./actionReport.ts`), and nothing is said to a read that did not verify: an
 * action no reporter is named for, a read that does not verify, and an action
 * no live binding of the project declares are each `NotFound`. The
 * declaration is asked only after the read verified, and so is the commit's
 * form.
 *
 * THE TICKETS WEIGHED are those of the project landed in the repository that
 * declares the action, newest landing first and to a stated count. A ticket
 * counts where the action has not reached it, which is where the action's
 * newest success is not at a commit holding the ticket's (`./actionReach.ts`'s
 * `Reached`), and the asked commit brought it in, which is where that commit
 * is the ticket's or holds it. A ticket landed nowhere, which one whose
 * landing only opened a pull request is however it was merged after, is not
 * weighed.
 *
 * WHAT A TICKET APPROVES is read from the work cycle it landed through alone:
 * at each approval position of that cycle, its newest execution, its rule
 * derived as the approval's own read derives it. Under the destructive rule
 * because its summary is destructive, an approval answered `Approve` approves
 * that summary's deletes and replaces. Under the workload's own rule it
 * approves nothing.
 *
 * EVERY UNCERTAINTY EXCLUDES THE WHOLE TICKET, and the answer says why: whether
 * it is reached or brought in could not be found out, a rule is unknown, a
 * summary under the destructive rule is absent or unreadable, or an approval
 * under that rule was not answered `Approve`. A ticket whose landed cycle
 * holds no `Approve` under a destructive rule is neither asked about nor has
 * its summary read, and is not listed.
 *
 * ONE READ IS BOUNDED in the tickets it weighs, the questions it puts to the
 * ancestry its process keeps and how long it waits on them, both as a
 * ticket's reach is (`./ticketActionReach.ts`), and the items it lists. A ticket undecided inside the questions or
 * the wait is `AncestryUnknown`. A ticket past the count of tickets, or one
 * whose items would take the list past its count, is left out and the answer
 * is not `complete`.
 *
 * WHAT IT CANNOT SEE: an approved address deleted again outside chuggy, after
 * the approving ticket landed and before the action reaches it, is still
 * answered approved, since nothing reports such a change.
 */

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

/** One read: its address, its headers, and the commit it asks about as written. */
export interface ActionApprovalsRequest extends ActionReadRequest {
  readonly commit: string;
}

/** The live binding declaring an action, and the commit of the action's newest success where it has one. */
export interface ActionApprovalsDeclared {
  readonly repository: RepositoryBinding;
  readonly success?: GitObjectId;
}

/** One landed ticket: the commit it landed at and the work cycle it landed through. */
export interface ActionApprovalsLanded {
  readonly ticket: TicketId;
  readonly commit: GitObjectId;
  readonly workCycle: number;
}

/** One approval position of a landed cycle, as its newest execution there stands. */
export interface ActionApprovalsPosition {
  /** Whether that execution was answered `Approve`. */
  readonly approve: boolean;
  readonly approvers: ApprovalApprovers;
  readonly destructive?: EvaluationApprovalDestructive;
  readonly changesAt?: EvaluationApprovalChangesAt;
}

/** The reads the derivation is gathered from. */
export interface ActionApprovalsStore {
  /** The live binding that declares the action, and nothing where none does. */
  declared(
    partition: Partition,
    action: RepositoryActionId,
  ): Promise<ActionApprovalsDeclared | undefined>;
  /** The repository's landed tickets, newest landing first, at most `count`. */
  landed(
    partition: Partition,
    repository: RepositoryId,
    count: number,
  ): Promise<readonly ActionApprovalsLanded[]>;
  /** Each approval position of each ticket's landed cycle, by ticket; a ticket holding none may be left out. */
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

/** One approved delete or replace and the ticket that approved it. */
export interface ActionApprovedItem {
  readonly ticket: TicketId;
  readonly subject: string;
  readonly effect: Extract<ChangeSummaryEffect, "Delete" | "Replace">;
}

/** One ticket weighed that approves nothing, and why. */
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

/** What one read came to. `CommitInvalid` and `Unavailable` are said only to a verified reader. */
export type ActionApprovalsRead =
  | { readonly result: "Answered"; readonly answer: ActionApprovalsAnswer }
  | { readonly result: "NotFound" }
  | { readonly result: "CommitInvalid" }
  | { readonly result: "Unavailable" };

export interface ActionApprovals {
  read(request: ActionApprovalsRequest): Promise<ActionApprovalsRead>;
}

/** What a ticket's approvals came to: nothing approved, the whole ticket excluded, or the items approved. */
export type ActionApprovalsWeighed =
  | { readonly weighed: "Nothing" }
  | { readonly weighed: "Excluded"; readonly why: ActionApprovalExclusion }
  | {
      readonly weighed: "Approved";
      readonly items: readonly Omit<ActionApprovedItem, "ticket">[];
    };

/** Whether a landed cycle holds an `Approve` under a destructive rule, which is what makes its ticket worth asking about. */
export function actionApprovalsAsked(
  positions: readonly ActionApprovalsPosition[],
): boolean {
  return positions.some(
    (position) => position.destructive !== undefined && position.approve,
  );
}

/** What one position under a destructive rule contributes, its summary read. */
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

/**
 * What a ticket's positions contribute, each beside its summary as read: the
 * first exclusion any position under a destructive rule comes to, else the
 * items of each approved destructive summary, each subject and effect once.
 */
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

/** What one read holds while it asks: the questions it may still put, and its time, `bound` resolving as it passes. */
interface ActionApprovalsReading extends ActionReachAncestryReading {
  readonly repository: RepositoryBinding;
}

/** One question's answer for this read. */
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

/** Whether a landed ticket is weighed: not reached and brought in, passed over, or `Unknown`. */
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

/** A ticket's positions each beside its summary, read only for a position under a destructive rule. */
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

/** What is gathered of the answer as tickets are weighed in turn. */
interface ActionApprovalsGathered {
  readonly approved: ActionApprovedItem[];
  readonly excluded: ActionApprovalExcluded[];
  complete: boolean;
}

/** Weighs one landed ticket into what is gathered. */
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

/** Weighs each landed ticket in turn under one bound, which is let go once the last is weighed. */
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

/** The reads made before anything is weighed, `Unavailable` where the store could not answer. */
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
