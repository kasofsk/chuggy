import { createHash } from "node:crypto";

import { threadWakesPerPassMax } from "../contract/http.ts";
import {
  threadTicketWakesEffective,
  type ThreadTicketWakes,
} from "../contract/threadWake.ts";
import type {
  SessionBearerSecret,
  SessionId,
  SessionTurnId,
} from "./agentSession.ts";
import { asSessionTurnId, memberScopeReserved } from "./agentSession.ts";
import { memberChatAccess } from "./memberChat.ts";
import type { Principal } from "./principal.ts";
import type {
  PlacementRoute,
  SessionRunnerStanding,
} from "../contract/rosters.ts";
import { placementRouteGranted } from "./placementRoute.ts";
import {
  ProjectAccessUnavailable,
  type ProjectAccess,
} from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";
import { sessionRunnerServes } from "./sessionPlacement.ts";
import {
  threadWakeDocument,
  threadWakeText,
  type ThreadJobWakeReason,
  type ThreadTicketWakeReason,
} from "./thread.ts";

export interface ThreadWakeCandidate {
  readonly sequence: number;
  readonly partition: Partition;
  readonly reason: ThreadTicketWakeReason;
  readonly resource: string;
  readonly principal: Principal;
  readonly session: SessionId;
  readonly route: PlacementRoute;
  readonly runner: SessionRunnerStanding;
  readonly ticketWakes: ThreadTicketWakes;
  readonly standingRules?: string;
}

export type ThreadWakeOffered =
  | { readonly woken: "Woken" | "AlreadyWoken"; readonly ordinal: number }
  | { readonly woken: "NoThread" | "Closed" | "Backlogged" };

export interface ThreadWakeRead {
  readonly page: readonly ThreadWakeCandidate[];
  readonly through: number;
}

export interface ThreadWakeStore {
  cursor(): Promise<number>;
  candidates(after: number, limit: number): Promise<ThreadWakeRead>;
  wake(input: {
    readonly partition: Partition;
    readonly session: SessionId;
    readonly turn: SessionTurnId;
    readonly input: string;
    readonly route: PlacementRoute;
  }): Promise<ThreadWakeOffered>;
  advance(sequence: number): Promise<number>;
}

export interface ThreadWakeService {
  readonly store: ThreadWakeStore;
  readonly access: ProjectAccess;
  readonly clock: { nowIso(): string };
  readonly wakesPerPassMax: number;
}

export interface ThreadWakeReport {
  readonly read: number;
  readonly woken: number;
  readonly skipped: number;
  readonly cursor: number;
  readonly truncatedAt?: number;
}

export const threadWakeTurnPrefix = "thread-wake";

export function threadWakeTurn(candidate: ThreadWakeCandidate): SessionTurnId {
  const session = createHash("sha256").update(candidate.session).digest("hex");
  return asSessionTurnId(
    `${threadWakeTurnPrefix}-${String(candidate.sequence)}-${session}`,
  );
}

export function threadWakeAdvanced(
  page: readonly ThreadWakeCandidate[],
  limit: number,
): { readonly sequence: number; readonly truncatedAt?: number } | undefined {
  const sequences = page.map((candidate) => candidate.sequence);
  const highest = sequences.reduce(
    (left: number | undefined, right) =>
      left === undefined || right > left ? right : left,
    undefined,
  );
  if (highest === undefined) return undefined;
  if (page.length < limit) return { sequence: highest };
  const below = sequences
    .filter((sequence) => sequence < highest)
    .reduce((left: number | undefined, right) => {
      return left === undefined || right > left ? right : left;
    }, undefined);
  return below === undefined
    ? { sequence: highest, truncatedAt: highest }
    : { sequence: below };
}

function orderedPage(
  read: ThreadWakeRead,
  limit: number,
): readonly ThreadWakeCandidate[] {
  const { page, through } = read;
  if (page.length > limit)
    throw new RangeError(
      `thread wake: a page of ${String(page.length)} answers a bound of ${String(limit)}`,
    );
  if (page.some((candidate) => candidate.sequence > through))
    throw new RangeError(
      `thread wake: a page past the ${String(through)} its read ended at`,
    );
  for (let index = 1; index < page.length; index += 1) {
    const previous = page[index - 1];
    const current = page[index];
    if (
      previous !== undefined &&
      current !== undefined &&
      current.sequence < previous.sequence
    )
      throw new RangeError("thread wake: a page out of sequence order");
  }
  return page;
}

type ThreadWakeAdmission = Pick<
  ThreadWakeCandidate,
  "partition" | "principal" | "route" | "runner"
>;

async function threadWakeAdmitted(
  access: ProjectAccess,
  candidate: ThreadWakeAdmission,
): Promise<boolean | undefined> {
  try {
    return (
      (await access.authorize(
        candidate.principal,
        candidate.partition,
        "Mutate",
      )) !== undefined &&
      (await placementRouteGranted(
        access,
        candidate.principal,
        candidate.partition,
        candidate.route,
      )) &&
      sessionRunnerServes(candidate.route, candidate.runner)
    );
  } catch (failure) {
    if (failure instanceof ProjectAccessUnavailable) return undefined;
    throw failure;
  }
}

async function threadWakesOffered(
  service: ThreadWakeService,
  page: readonly ThreadWakeCandidate[],
): Promise<{ readonly woken: number; readonly undecidedAt?: number }> {
  let woken = 0;
  let undecidedAt: number | undefined;
  for (const candidate of page) {
    if (threadTicketWakesEffective(candidate.ticketWakes) === "Off") continue;
    const admitted = await threadWakeAdmitted(service.access, candidate);
    if (admitted === undefined) {
      undecidedAt ??= candidate.sequence;
      continue;
    }
    if (!admitted) continue;
    const offered = await service.store.wake({
      partition: candidate.partition,
      session: candidate.session,
      turn: threadWakeTurn(candidate),
      route: candidate.route,
      input: threadWakeText(
        threadWakeDocument({
          wake: candidate.reason,
          resource: candidate.resource,
          at: service.clock.nowIso(),
          ...(candidate.standingRules === undefined
            ? {}
            : { standingRules: candidate.standingRules }),
        }),
      ),
    });
    if (offered.woken === "Woken" || offered.woken === "AlreadyWoken")
      woken += 1;
  }
  return { woken, ...(undecidedAt === undefined ? {} : { undecidedAt }) };
}

async function threadWakeCursorMoved(
  service: ThreadWakeService,
  sequence: number,
): Promise<number> {
  const cursor = await service.store.advance(sequence);
  if (cursor < sequence)
    throw new Error(
      `thread wake: the cursor holds ${String(cursor)} after being moved to ${String(sequence)}`,
    );
  return cursor;
}

export async function threadWakePass(
  service: ThreadWakeService,
): Promise<ThreadWakeReport> {
  const limit = service.wakesPerPassMax;
  if (!Number.isSafeInteger(limit) || limit < 1)
    throw new RangeError(
      `thread wake: ${String(limit)} is not a bound a pass can hold`,
    );
  if (limit > threadWakesPerPassMax)
    throw new RangeError(
      `thread wake: a bound of ${String(limit)} is above the ${String(threadWakesPerPassMax)} the candidate read caps itself at`,
    );
  const started = await service.store.cursor();
  const read = await service.store.candidates(started, limit);
  const page = orderedPage(read, limit);
  if (page.length === 0)
    return {
      read: 0,
      woken: 0,
      skipped: 0,
      cursor:
        read.through > started
          ? await threadWakeCursorMoved(service, read.through)
          : started,
    };
  const { woken, undecidedAt } = await threadWakesOffered(service, page);
  const decided =
    undecidedAt === undefined
      ? page
      : page.filter((candidate) => candidate.sequence < undecidedAt);
  const advanced = threadWakeAdvanced(decided, limit);
  const cursor =
    advanced === undefined
      ? started
      : await threadWakeCursorMoved(service, advanced.sequence);
  return {
    read: page.length,
    woken,
    skipped: page.length - woken,
    cursor,
    ...(advanced?.truncatedAt === undefined
      ? {}
      : { truncatedAt: advanced.truncatedAt }),
  };
}

export type ThreadJobWakeView = ThreadWakeAdmission &
  Pick<ThreadWakeCandidate, "session" | "standingRules"> & {
    readonly inquiryRunner: SessionRunnerStanding;
  };

export type ThreadJobWakeUnbound = "Fenced" | "NotChatHostThread";

export interface ThreadJobWakeBearer {
  readonly secret: SessionBearerSecret;
  readonly generation: number;
}

export interface ThreadJobWakeStore {
  wakeView(
    bearer: ThreadJobWakeBearer,
  ): Promise<ThreadJobWakeView | ThreadJobWakeUnbound>;
  wakeThread(
    bearer: ThreadJobWakeBearer & {
      readonly turn: SessionTurnId;
      readonly input: string;
      readonly route: PlacementRoute;
    },
  ): Promise<ThreadWakeOffered | ThreadJobWakeUnbound>;
}

export interface ThreadJobWakeService {
  readonly store: ThreadJobWakeStore;
  readonly access: ProjectAccess;
  readonly clock: { nowIso(): string };
}

export interface ThreadJobWakeOffer {
  readonly wake: ThreadJobWakeReason;
  readonly resource: string;
  readonly event: string;
}

export type ThreadJobWoken =
  | ThreadWakeOffered
  | { readonly refused: ThreadJobWakeUnbound | "NotAdmitted" }
  | { readonly refused: "AccessUnavailable" };

export const threadJobWakeTurnPrefix = `${threadWakeTurnPrefix}-job`;

export function threadJobWakeTurn(
  session: SessionId,
  event: string,
): SessionTurnId {
  if (event.length === 0)
    throw new RangeError("thread job wake: the event identity is empty");
  const digest = createHash("sha256")
    .update(JSON.stringify([session, event]))
    .digest("hex");
  return asSessionTurnId(`${threadJobWakeTurnPrefix}-${digest}`);
}

function threadJobWakeAdmission(
  access: ProjectAccess,
  view: ThreadJobWakeView,
): { readonly access: ProjectAccess; readonly admission: ThreadWakeAdmission } {
  return memberScopeReserved(view.partition)
    ? {
        access: memberChatAccess(access),
        admission: { ...view, route: "Pool", runner: view.inquiryRunner },
      }
    : { access, admission: view };
}

export async function threadJobWake(
  service: ThreadJobWakeService,
  bearer: ThreadJobWakeBearer,
  offer: ThreadJobWakeOffer,
): Promise<ThreadJobWoken> {
  const view = await service.store.wakeView(bearer);
  if (view === "Fenced" || view === "NotChatHostThread")
    return { refused: view };
  const { access, admission } = threadJobWakeAdmission(service.access, view);
  const admitted = await threadWakeAdmitted(access, admission);
  if (admitted === undefined) return { refused: "AccessUnavailable" };
  if (!admitted) return { refused: "NotAdmitted" };
  const woken = await service.store.wakeThread({
    ...bearer,
    turn: threadJobWakeTurn(view.session, offer.event),
    route: admission.route,
    input: threadWakeText(
      threadWakeDocument({
        wake: offer.wake,
        resource: offer.resource,
        at: service.clock.nowIso(),
        ...(view.standingRules === undefined
          ? {}
          : { standingRules: view.standingRules }),
      }),
    ),
  });
  return woken === "Fenced" || woken === "NotChatHostThread"
    ? { refused: woken }
    : woken;
}
