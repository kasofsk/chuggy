import { z } from "zod";

import {
  identitySchema,
  threadBacklogMax,
} from "../../../../src/contract/http.ts";
import type {
  ThreadEntryResponse,
  ThreadMessageAccepted,
  ThreadResponse,
  ThreadTurnResponse,
  ThreadTurnStopResponse,
} from "../../../../src/contract/responses.ts";
import {
  artifactUnavailableCode,
  hostedRunsNotGrantedCode,
  projectArtifactUploadRefusalCodes,
  threadLimitReachedCode,
  threadMessageRefusalCodes,
} from "../../../../src/contract/rosters.ts";
import type {
  PlacementRoute,
  ProjectArtifactUploadRefusalCode,
  SessionRunnerStanding,
  SessionTurnInputKind,
  ThreadMessageRefusalCode,
  ThreadStanding,
} from "../../../../src/contract/rosters.ts";
import { allThreadWakeReasons } from "../../../../src/contract/threadWake.ts";
import type { ThreadWakeReason } from "../../../../src/contract/threadWake.ts";
import type { ApiFailure, ApiResult } from "./apiRequest.ts";
import { base64urlFromBytes } from "./base64url.ts";
import { conversationAttachmentsSame } from "./conversationAttachments.ts";
import type { ConversationAttachment } from "./conversationAttachments.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import { threadHomeNamed } from "./threadHome.ts";
import type { ThreadHome } from "./threadHome.ts";
import {
  sessionRefusedNoRunner,
  sessionRunnerShort,
} from "./sessionRunners.ts";
import type { SessionRunnerShort } from "./sessionRunners.ts";

export function threadTakesMessages(
  thread: Pick<ThreadEntryResponse, "state">,
): boolean {
  return thread.state === "Open";
}

export function threadUnhosted(result: ApiResult<unknown>): boolean {
  return (
    result.outcome === "Rejected" && result.code === hostedRunsNotGrantedCode
  );
}

export interface ThreadDoor {
  readonly route: PlacementRoute | undefined;
  readonly granted: boolean | undefined;
  readonly runner: SessionRunnerStanding | undefined;
  readonly reads: number;
}

export function threadDoorUnhosted(door: ThreadDoor): boolean {
  return door.route !== "Pool" && door.granted === false;
}

export function threadDoorRunnerShort(
  door: ThreadDoor,
): SessionRunnerShort | undefined {
  return door.route === undefined || door.runner === undefined
    ? undefined
    : sessionRunnerShort(door.route, door.runner);
}

export function threadClosable(
  thread: Pick<ThreadEntryResponse, "state">,
): boolean {
  return thread.state !== "Closed";
}

export function threadLabel(
  thread: Pick<ThreadEntryResponse, "title">,
): CopyOrData {
  return thread.title ?? { id: "chat-untitled" };
}

export function threadStandingLabel(standing: ThreadStanding): Copy {
  switch (standing) {
    case "Open":
      return { id: "chat-standing-open" };
    case "Closed":
      return { id: "chat-standing-closed" };
    case "Orphaned":
      return { id: "chat-standing-orphaned" };
  }
}

export const threadActionNames = ["Rename", "Close"] as const;
export type ThreadAction = (typeof threadActionNames)[number];

export function threadActions(
  thread: Pick<ThreadEntryResponse, "mine" | "state">,
): readonly ThreadAction[] {
  return [
    ...(thread.mine ? (["Rename"] as const) : []),
    ...(threadClosable(thread) ? (["Close"] as const) : []),
  ];
}

export function threadTurnKindWord(kind: SessionTurnInputKind): Copy {
  switch (kind) {
    case "UserMessage":
      return { id: "chat-turn-message" };
    case "Wake":
      return { id: "chat-turn-wake" };
    case "OfferReply":
      return { id: "chat-turn-offer-reply" };
  }
}

const threadStandingRanks: Readonly<Record<ThreadStanding, number>> = {
  Open: 0,
  Orphaned: 1,
  Closed: 2,
};

function threadMovedMs(thread: Pick<ThreadEntryResponse, "lastActivityAt">) {
  const at = Date.parse(thread.lastActivityAt);
  return Number.isFinite(at) ? at : Number.NEGATIVE_INFINITY;
}

export function threadsByStanding(
  threads: readonly ThreadEntryResponse[],
): readonly ThreadEntryResponse[] {
  return threads.toSorted(
    (a, b) =>
      threadStandingRanks[a.state] - threadStandingRanks[b.state] ||
      threadMovedMs(b) - threadMovedMs(a),
  );
}

export function threadWriting(thread: Pick<ThreadResponse, "turns">): boolean {
  const newest = thread.turns.reduce<ThreadTurnResponse | undefined>(
    (latest, turn) =>
      latest === undefined || turn.ordinal > latest.ordinal ? turn : latest,
    undefined,
  );
  return newest?.state === "Queued" || newest?.state === "Claimed";
}

export function threadStoreDue(thread: Pick<ThreadResponse, "turns">): boolean {
  return thread.turns.some(
    (turn) =>
      turn.state !== "Queued" &&
      turn.state !== "Claimed" &&
      turn.failure !== "TurnStopped" &&
      turn.failure !== "TurnStoppedQueued",
  );
}

const threadWakeDrawnSchema = z.object({
  wake: identitySchema,
  resource: identitySchema,
});

export interface ThreadWakeDrawn {
  readonly wake: string;
  readonly resource: string;
}

export function threadWakeDrawn(input: string): ThreadWakeDrawn | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(input);
  } catch {
    return undefined;
  }
  const read = threadWakeDrawnSchema.safeParse(parsed);
  return read.success ? read.data : undefined;
}

function threadWakeReason(code: string): ThreadWakeReason | undefined {
  return allThreadWakeReasons.find((known) => known === code);
}

function threadWakeRosterWord(reason: ThreadWakeReason): Copy {
  switch (reason) {
    case "TicketRefused":
      return { id: "chat-wake-refused" };
    case "RefusalLifted":
      return { id: "chat-wake-refusal-lifted" };
    case "DraftDeleted":
      return { id: "chat-wake-draft-deleted" };
    case "TicketEscalated":
      return { id: "chat-wake-escalated" };
    case "TicketCompleted":
      return { id: "chat-wake-done" };
    case "TicketAbandoned":
      return { id: "chat-wake-revoked" };
    case "JobExited":
      return { id: "chat-wake-job-exited" };
    case "WatchMatched":
      return { id: "chat-wake-watch-matched" };
    case "TimerDue":
      return { id: "chat-wake-timer-due" };
    case "AttemptEnded":
      return { id: "chat-wake-attempt-ended" };
  }
}

export function threadWakeLabel(code: string): CopyOrData {
  const known = threadWakeReason(code);
  return known === undefined ? code : threadWakeRosterWord(known);
}

export function threadWakeLine(wake: ThreadWakeDrawn): Copy {
  return {
    id: "chat-wake",
    args: { reason: threadWakeLabel(wake.wake), resource: wake.resource },
  };
}

export const threadTurnIdBytesCount = 16;

export function threadTurnMinted(bytes: Uint8Array): string {
  return `thread-turn-${base64urlFromBytes(bytes)}`;
}

export const threadOpenKeyBytesCount = 16;

export function threadOpenKeyMinted(bytes: Uint8Array): string {
  return `thread-open-${base64urlFromBytes(bytes)}`;
}

export function threadOpenAtLimit(result: ApiResult<unknown>): boolean {
  return (
    result.outcome === "Conflict" && result.code === threadLimitReachedCode
  );
}

export const threadLimitWord: Copy = { id: "chat-limit" };

export interface ThreadPressed {
  readonly text: string;
  readonly attached: readonly ConversationAttachment[];
}

export function threadTurnRetained(
  held: (ThreadPressed & { readonly turn: string }) | undefined,
  pressed: ThreadPressed,
): string | undefined {
  return held !== undefined &&
    held.text === pressed.text &&
    conversationAttachmentsSame(held.attached, pressed.attached)
    ? held.turn
    : undefined;
}

export interface ThreadSending {
  readonly turn: string;
  readonly text: string;
}

export interface ThreadKept {
  readonly text: string;
  readonly turns: readonly string[];
}

export function threadKeptWith(
  before: ThreadKept | undefined,
  kept: ThreadKept,
): ThreadKept {
  return before === undefined
    ? kept
    : {
        text: `${before.text}\n\n${kept.text}`,
        turns: [...before.turns, ...kept.turns],
      };
}

export function threadKeptClosed(
  record: Pick<ThreadSendRecord, "kept">,
  takes: boolean,
): boolean {
  return !takes && record.kept !== undefined;
}

export interface ThreadSendRecord {
  readonly send: ThreadSend;
  readonly held: ThreadSending | undefined;
  readonly sending: readonly ThreadSending[];
  readonly stopping: readonly string[];
  readonly takenBack: number;
  readonly kept: ThreadKept | undefined;
  readonly pressesOut: number;
  readonly openKey: string | undefined;
  readonly opened: string | undefined;
}

export type ThreadSendRecords = Readonly<Record<string, ThreadSendRecord>>;

export const threadSendRecordEmpty: ThreadSendRecord = {
  send: { send: "Idle" },
  held: undefined,
  sending: [],
  stopping: [],
  takenBack: 0,
  kept: undefined,
  pressesOut: 0,
  openKey: undefined,
  opened: undefined,
};

export function threadSendRecordName(
  home: ThreadHome,
  session: string | undefined,
): string {
  return JSON.stringify([threadHomeNamed(home), session ?? null]);
}

export function threadSendRecordOf(
  records: ThreadSendRecords,
  name: string,
): ThreadSendRecord {
  return records[name] ?? threadSendRecordEmpty;
}

export function threadSendRecordWith(
  records: ThreadSendRecords,
  name: string,
  next: (record: ThreadSendRecord) => ThreadSendRecord,
): ThreadSendRecords {
  const record = threadSendRecordOf(records, name);
  const written = next(record);
  return written === record ? records : { ...records, [name]: written };
}

export function threadSendBegan(
  record: ThreadSendRecord,
  sent: ThreadSending,
): ThreadSendRecord {
  return {
    ...record,
    send: { send: "Sending" },
    sending: threadSendingWith(record.sending, sent),
    pressesOut: record.pressesOut + 1,
  };
}

export function threadSendOpened(
  record: ThreadSendRecord,
  session: string,
): ThreadSendRecord {
  return { ...record, opened: session };
}

export function threadSendEnded(
  record: ThreadSendRecord,
  ended: {
    readonly sent: ThreadSending;
    readonly send: ThreadSend;
    readonly away: boolean;
  },
): ThreadSendRecord {
  const { sent, send } = ended;
  const out = { ...record, send, pressesOut: record.pressesOut - 1 };
  if (send.send === "Sent")
    return { ...out, held: undefined, openKey: undefined, opened: undefined };
  const unsent = {
    ...out,
    held: sent,
    sending: threadSendingWithout(record.sending, [sent.turn]),
  };
  if (!ended.away) return unsent;
  const kept = threadKeptWith(record.kept, {
    text: sent.text,
    turns: [sent.turn],
  });
  return {
    ...unsent,
    kept,
    held: record.kept === undefined ? sent : undefined,
  };
}

export function threadSendFirstLeft(
  record: ThreadSendRecord,
): ThreadSendRecord {
  return record.pressesOut > 0 || record.kept !== undefined
    ? record
    : threadSendRecordEmpty;
}

export function threadSendIdled(record: ThreadSendRecord): ThreadSendRecord {
  return { ...record, send: { send: "Idle" } };
}

export function threadSendListed(
  record: ThreadSendRecord,
  listed: readonly string[],
): ThreadSendRecord {
  return { ...record, sending: threadSendingWithout(record.sending, listed) };
}

export function threadSendTaken(record: ThreadSendRecord): ThreadSendRecord {
  return { ...record, kept: undefined };
}

export function threadSendClosed(record: ThreadSendRecord): ThreadSendRecord {
  return { ...record, kept: undefined, send: { send: "Idle" } };
}

export function threadStopPressedOn(
  record: ThreadSendRecord,
  turn: string,
): ThreadSendRecord {
  return { ...record, stopping: threadStoppingWith(record.stopping, turn) };
}

export function threadStopTakenBack(
  record: ThreadSendRecord,
  turn: string,
  stop: ThreadStop | undefined,
): ThreadSendRecord {
  if (!record.stopping.includes(turn)) return record;
  const stopping = threadStoppingWithout(record.stopping, turn);
  if (stop === undefined) return { ...record, stopping };
  const counted = { ...record, stopping, takenBack: record.takenBack + 1 };
  if (stop.stop !== "Refused") return counted;
  const cause = stop.cause === undefined ? {} : { cause: stop.cause };
  return {
    ...counted,
    send: { send: "Refused", what: "Stop", turn, ...cause },
  };
}

export function threadSendTurnsNamed(
  records: ThreadSendRecords,
): ReadonlySet<string> {
  return new Set(
    Object.values(records).flatMap((record) => [
      ...(record.held === undefined ? [] : [record.held.turn]),
      ...(record.kept?.turns ?? []),
    ]),
  );
}

export function threadSendShown(
  send: ThreadSend,
  ended: readonly string[],
): ThreadSend {
  return send.send === "Refused" &&
    send.what === "Stop" &&
    ended.includes(send.turn)
    ? { send: "Idle" }
    : send;
}

export function threadSendingWith(
  sending: readonly ThreadSending[],
  sent: ThreadSending,
): readonly ThreadSending[] {
  const others = sending.filter((held) => held.turn !== sent.turn);
  return others.length >= threadBacklogMax ? sending : [...others, sent];
}

export function threadSendingWithout(
  sending: readonly ThreadSending[],
  turns: readonly string[],
): readonly ThreadSending[] {
  const left = sending.filter((held) => !turns.includes(held.turn));
  return left.length === sending.length ? sending : left;
}

export function threadStoppingWith(
  stopping: readonly string[],
  turn: string,
): readonly string[] {
  if (stopping.includes(turn)) return stopping;
  return [...stopping, turn].slice(-threadBacklogMax);
}

export function threadStoppingWithout(
  stopping: readonly string[],
  turn: string,
): readonly string[] {
  return stopping.includes(turn)
    ? stopping.filter((held) => held !== turn)
    : stopping;
}

export function threadTurnsEnded(
  thread: Pick<ThreadResponse, "turns">,
): readonly string[] {
  return thread.turns.flatMap((turn) =>
    turn.state === "Queued" || turn.state === "Claimed" ? [] : [turn.turn],
  );
}

export function threadRefusalCause(failure: ApiFailure): Copy | undefined {
  if (failure.outcome === "Unauthenticated")
    return { id: "chat-cause-signed-out" };
  return failure.outcome === "Unreachable"
    ? { id: "chat-cause-unreachable" }
    : undefined;
}

export type ThreadRefused =
  | { readonly what: "Send"; readonly cause?: CopyOrData }
  | {
      readonly what: "Stop";
      readonly turn: string;
      readonly cause?: CopyOrData;
    };

export function threadRefusalLine(refused: ThreadRefused): Copy {
  const { cause } = refused;
  if (refused.what === "Send")
    return cause === undefined
      ? { id: "chat-refused-send" }
      : { id: "chat-refused-send-cause", args: { cause } };
  return cause === undefined
    ? { id: "chat-refused-stop" }
    : { id: "chat-refused-stop-cause", args: { cause } };
}

export type ThreadStop =
  | { readonly stop: "Ended" }
  | { readonly stop: "AlreadyEnded" }
  | { readonly stop: "Refused"; readonly cause?: CopyOrData };

export function threadStopFrom(
  result: ApiResult<ThreadTurnStopResponse>,
): ThreadStop {
  if (result.outcome === "Ok")
    return {
      stop: result.value.stopped === "Stopped" ? "Ended" : "AlreadyEnded",
    };
  const closed =
    result.outcome === "Conflict" &&
    threadRefusalCode(result.code) === "ThreadClosed";
  if (closed) return { stop: "Ended" };
  const cause = threadRefusalCause(result);
  return { stop: "Refused", ...(cause === undefined ? {} : { cause }) };
}

export type ThreadSend =
  | { readonly send: "Idle" }
  | { readonly send: "Sending" }
  | { readonly send: "Sent"; readonly ordinal: number }
  | { readonly send: "Waiting"; readonly why: CopyOrData }
  | { readonly send: "Ended"; readonly why: CopyOrData }
  | { readonly send: "Unhosted"; readonly readsAt?: number }
  | { readonly send: "NoRunner" }
  | { readonly send: "RunnerOffline" }
  | ({ readonly send: "Refused" } & ThreadRefused);

export function threadSendStanding(
  send: ThreadSend,
  takes: boolean,
  door: ThreadDoor,
): ThreadSend {
  if (!takes) return send;
  const pressed: ThreadSend =
    send.send === "Unhosted" &&
    door.route === "Pool" &&
    (send.readsAt === undefined || door.reads > send.readsAt)
      ? { send: "Idle" }
      : send;
  if (pressed.send === "Idle" && threadDoorUnhosted(door))
    return { send: "Unhosted" };
  const short = threadDoorRunnerShort(door);
  return short !== undefined &&
    (pressed.send === "Idle" || pressed.send === "Sent")
    ? { send: short }
    : pressed;
}

export function threadTurnsWait(door: ThreadDoor): boolean {
  return threadDoorRunnerShort(door) !== undefined;
}

export function threadRefusalCode(
  code: string,
): ThreadMessageRefusalCode | undefined {
  return threadMessageRefusalCodes.find((known) => known === code);
}

function threadRosterWord(code: ThreadMessageRefusalCode): Copy {
  switch (code) {
    case "NotYourThread":
      return { id: "chat-refusal-elsewhere" };
    case "ThreadClosed":
      return { id: "chat-refusal-closed" };
    case "ThreadBacklogged":
      return { id: "chat-refusal-backlogged" };
    case "ThreadTurnTooLarge":
      return { id: "chat-refusal-oversize" };
    case "ThreadImageUnknown":
      return { id: "chat-refusal-image-missing" };
  }
}

export function threadRefusalWord(code: string): CopyOrData {
  const known = threadRefusalCode(code);
  return known === undefined ? code : threadRosterWord(known);
}

function threadRefusalSaid(code: string): boolean {
  const known = threadRefusalCode(code);
  return known === "NotYourThread" || known === "ThreadImageUnknown";
}

export function threadSendRefused(
  cause?: CopyOrData,
): ThreadSend & { readonly send: "Refused" } {
  return {
    send: "Refused",
    what: "Send",
    ...(cause === undefined ? {} : { cause }),
  };
}

const threadImagesUnavailable: Copy = { id: "chat-images-unavailable" };

function threadUploadRosterWord(code: ProjectArtifactUploadRefusalCode): Copy {
  switch (code) {
    case "ArtifactTooLarge":
      return { id: "chat-image-too-large" };
    case "UnsupportedMediaType":
      return { id: "chat-image-type-refused" };
  }
}

export function threadUploadRefused(
  failure: ApiFailure,
): ThreadSend & { readonly send: "Refused" } {
  const known =
    failure.outcome === "Rejected"
      ? projectArtifactUploadRefusalCodes.find((code) => code === failure.code)
      : undefined;
  if (known !== undefined)
    return threadSendRefused(threadUploadRosterWord(known));
  if (
    failure.outcome === "Retryable" &&
    failure.code === artifactUnavailableCode
  )
    return threadSendRefused(threadImagesUnavailable);
  return threadSendRefused(
    threadRefusalCause(failure) ?? { id: "chat-image-not-uploaded" },
  );
}

export function threadSendFrom(
  result: ApiResult<ThreadMessageAccepted>,
): ThreadSend {
  switch (result.outcome) {
    case "Ok":
      return { send: "Sent", ordinal: result.value.ordinal };
    case "Retryable":
      return {
        send: "Waiting",
        why:
          result.code === artifactUnavailableCode
            ? threadImagesUnavailable
            : threadRefusalWord(result.code),
      };
    case "Conflict":
      return { send: "Ended", why: threadRefusalWord(result.code) };
    case "Rejected":
      if (threadUnhosted(result)) return { send: "Unhosted" };
      if (sessionRefusedNoRunner(result)) return { send: "NoRunner" };
      return threadRefusalSaid(result.code)
        ? threadSendRefused(threadRefusalWord(result.code))
        : threadSendRefused(threadRefusalCause(result));
    case "Absent":
    case "Unauthenticated":
    case "Fault":
    case "Unreachable":
    case "Unreadable":
      return threadSendRefused(threadRefusalCause(result));
  }
}
