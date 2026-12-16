import { threadLiveHeard } from "../../../../src/contract/threadLive.ts";
import type {
  ThreadLiveBlock,
  ThreadLiveHeld,
  ThreadLiveStreamEvent,
} from "../../../../src/contract/threadLive.ts";
import {
  conversationEntryOpens,
  conversationExchangeContinued,
  conversationTurnStopped,
} from "./conversation.ts";
import type {
  ConversationActivity,
  ConversationBlock,
  ConversationExchange,
  ConversationItem,
  ConversationTurn,
} from "./conversation.ts";

export type ConversationLiveKnown = number | undefined;

export const conversationLiveMessagesMax = 8;

export const conversationLiveLeftMax = 64;

export const conversationLiveStoppedMax = 32;

export const conversationLiveRejoinedMax = conversationLiveMessagesMax + 1;

export interface ConversationLiveBlock extends ThreadLiveBlock {
  readonly stopped?: boolean;
}

export interface ConversationLiveMessage {
  readonly turn: string;
  readonly message: string;
  readonly blocks: readonly ConversationLiveBlock[];
  readonly known?: number;
  readonly kept?: true;
}

export interface ConversationLiveLeft {
  readonly turn: string;
  readonly message: string;
}

export interface ConversationLiveJoined {
  readonly message: string;
  readonly index: number;
}

export interface ConversationLiveHeld {
  readonly writing: ThreadLiveHeld;
  readonly known?: number;
  readonly written: readonly ConversationLiveMessage[];
  readonly left?: readonly ConversationLiveLeft[];
  readonly ended?: string;
  readonly rejoined?: readonly string[];
  readonly taken?: string;
  readonly opened?: true;
  readonly joined?: ConversationLiveJoined;
}

export const conversationLiveNothing: ConversationLiveHeld = {
  writing: { blocks: [] },
  written: [],
};

function conversationLiveMessageOf(
  held: ThreadLiveHeld,
  known: ConversationLiveKnown,
): ConversationLiveMessage | undefined {
  if (held.turn === undefined || held.message === undefined) return undefined;
  return {
    turn: held.turn,
    message: held.message,
    blocks: held.blocks,
    ...(known === undefined ? {} : { known }),
  };
}

function conversationLiveBlocksMerged(
  earlier: readonly ConversationLiveBlock[],
  later: readonly ConversationLiveBlock[],
): readonly ConversationLiveBlock[] {
  const gapped = (index: number): boolean =>
    later.some((heard) => heard.index === index && heard.gapped);
  const kept = earlier
    .filter(
      (block) =>
        !later.some((heard) => heard.index === block.index && !heard.gapped),
    )
    .map((block) =>
      !block.gapped && gapped(block.index)
        ? { ...block, stopped: true }
        : block,
    );
  const added = later.filter(
    (block) =>
      !block.gapped || !earlier.some((heard) => heard.index === block.index),
  );
  return [...kept, ...added].sort((left, right) => left.index - right.index);
}

function conversationLiveMessagesWith(
  messages: readonly ConversationLiveMessage[],
  heard: ConversationLiveMessage,
): readonly ConversationLiveMessage[] {
  const same = (message: ConversationLiveMessage): boolean =>
    message.turn === heard.turn && message.message === heard.message;
  if (!messages.some(same)) return [...messages, heard];
  return messages.map((message) =>
    same(message)
      ? {
          ...message,
          blocks: conversationLiveBlocksMerged(message.blocks, heard.blocks),
        }
      : message,
  );
}

function conversationLiveContinued(
  was: ThreadLiveHeld,
  now: ThreadLiveHeld,
): boolean {
  if (was.turn !== now.turn || was.message !== now.message) return false;
  return !now.blocks.some(
    (block) =>
      block.gapped &&
      was.blocks.some((held) => held.index === block.index && !held.gapped),
  );
}

interface ConversationLiveAside {
  readonly written: readonly ConversationLiveMessage[];
  readonly left: readonly ConversationLiveLeft[];
}

function conversationLiveLeaving(
  all: readonly ConversationLiveMessage[],
): readonly ConversationLiveMessage[] {
  const kept = all.filter((message) => message.kept === true);
  const others = all.filter((message) => message.kept !== true);
  const leaving = new Set([
    ...kept.slice(0, Math.max(0, kept.length - conversationLiveStoppedMax)),
    ...others.slice(
      0,
      Math.max(0, others.length - conversationLiveMessagesMax),
    ),
  ]);
  return all.filter((message) => leaving.has(message));
}

function conversationLiveBounded(
  all: readonly ConversationLiveMessage[],
  left: readonly ConversationLiveLeft[],
): ConversationLiveAside {
  const leaving = conversationLiveLeaving(all);
  if (leaving.length === 0) return { written: all, left };
  const remembered = leaving.map((gone) => ({
    turn: gone.turn,
    message: gone.message,
  }));
  return {
    written: all.filter((message) => !leaving.includes(message)),
    left: [...left, ...remembered].slice(-conversationLiveLeftMax),
  };
}

function conversationLiveSetAside(
  held: ConversationLiveHeld,
): ConversationLiveAside {
  const left = held.left ?? [];
  const message = conversationLiveMessageOf(held.writing, held.known);
  if (message === undefined) return { written: held.written, left };
  return conversationLiveBounded(
    conversationLiveMessagesWith(held.written, message),
    left,
  );
}

function conversationLiveEnded(
  held: ConversationLiveHeld,
  heard: ThreadLiveStreamEvent,
  writing: ThreadLiveHeld,
): string | undefined {
  if (heard.event === "live" && heard.data.event.live === "End")
    return held.ended !== undefined && held.ended === held.taken
      ? held.ended
      : heard.data.turn;
  const was = held.writing.turn;
  if (was !== undefined && writing.turn !== undefined && was !== writing.turn)
    return was;
  return writing.turn !== undefined && writing.turn === held.ended
    ? undefined
    : held.ended;
}

function conversationTurnSettled(
  state: ConversationTurn["state"] | undefined,
): boolean {
  return state !== undefined && state !== "Queued" && state !== "Claimed";
}

export function conversationTurnsSettled(
  turns: readonly ConversationTurn[],
): ReadonlySet<string> {
  return new Set(
    turns.flatMap((turn) =>
      conversationTurnSettled(turn.state) ? [turn.turn] : [],
    ),
  );
}

function conversationTurnsStopped(
  turns: readonly ConversationTurn[],
): ReadonlySet<string> {
  return new Set(
    turns.flatMap((turn) => (conversationTurnStopped(turn) ? [turn.turn] : [])),
  );
}

const conversationTurnsNone: ReadonlySet<string> = new Set();

function conversationLiveRejoined(
  held: ConversationLiveHeld,
  snapshot: ThreadLiveHeld,
): readonly string[] {
  const before = held.rejoined ?? [];
  const turn =
    snapshot.turn ??
    (held.opened === true ? held.taken : undefined) ??
    held.writing.turn;
  if (turn === undefined || before.includes(turn)) return before;
  return [...before, turn].slice(-conversationLiveRejoinedMax);
}

function conversationLiveJoined(
  held: ConversationLiveHeld,
  snapshot: ThreadLiveHeld,
): ConversationLiveJoined | undefined {
  const message = snapshot.message;
  const index = snapshot.blocks.at(-1)?.index;
  if (message === undefined || index === undefined) return held.joined;
  if (held.joined?.message === message && held.joined.index === index)
    return held.joined;
  const heard = conversationLiveMessages(held).some(
    (before) =>
      before.message === message &&
      before.blocks.some((block) => block.index === index),
  );
  return heard ? undefined : { message, index };
}

export function conversationLiveHeard(
  held: ConversationLiveHeld,
  heard: ThreadLiveStreamEvent,
  settled: ReadonlySet<string> = conversationTurnsNone,
): ConversationLiveHeld {
  const named =
    heard.event === "snapshot" ? heard.data.held.turn : heard.data.turn;
  if (named !== undefined && settled.has(named)) return held;
  const writing =
    heard.event === "snapshot"
      ? heard.data.held
      : threadLiveHeard(held.writing, heard.data.turn, heard.data.event);
  const ended = conversationLiveEnded(held, heard, writing);
  const live = heard.event === "live";
  if (live && writing === held.writing && ended === held.ended) return held;
  const continued = live && conversationLiveContinued(held.writing, writing);
  const same =
    held.writing.turn === writing.turn &&
    held.writing.message === writing.message;
  const rejoined = live
    ? (held.rejoined ?? [])
    : conversationLiveRejoined(held, writing);
  const aside = continued
    ? { written: held.written, left: held.left ?? [] }
    : conversationLiveSetAside(held);
  const joined = live ? held.joined : conversationLiveJoined(held, writing);
  return {
    writing,
    ...(same && held.known !== undefined ? { known: held.known } : {}),
    written: aside.written,
    ...(aside.left.length === 0 ? {} : { left: aside.left }),
    ...(ended === undefined ? {} : { ended }),
    ...(rejoined.length === 0 ? {} : { rejoined }),
    ...(held.taken === undefined ? {} : { taken: held.taken }),
    ...(live && held.opened === undefined ? {} : { opened: true as const }),
    ...(joined === undefined ? {} : { joined }),
  };
}

function conversationLiveForgotten(
  held: ConversationLiveHeld,
  gone: (turn: string | undefined) => boolean,
  waiting: (turn: string | undefined) => boolean,
): ConversationLiveHeld {
  const { known, ended, taken, left: remembered = [], ...rest } = held;
  const written = held.written.filter((message) => !gone(message.turn));
  const left = remembered.filter((heard) => !gone(heard.turn));
  const writingGone = gone(held.writing.turn);
  const endedGone = gone(held.ended) || waiting(held.ended);
  const takenGone = waiting(held.taken);
  const whole =
    written.length === held.written.length && left.length === remembered.length;
  if (whole && !writingGone && !endedGone && !takenGone) return held;
  return {
    ...rest,
    writing: writingGone ? { blocks: [] } : held.writing,
    written,
    ...(left.length === 0 ? {} : { left }),
    ...(writingGone || known === undefined ? {} : { known }),
    ...(endedGone || ended === undefined ? {} : { ended }),
    ...(takenGone || taken === undefined ? {} : { taken }),
  };
}

function conversationLiveTaken(
  held: ConversationLiveHeld,
  turns: readonly ConversationTurn[],
): ConversationLiveHeld {
  const taken = turns.findLast((turn) => turn.state === "Claimed")?.turn;
  return taken === undefined || taken === held.taken
    ? held
    : { ...held, taken };
}

function conversationLiveLetGo(
  held: ConversationLiveHeld,
  turns: readonly ConversationTurn[],
): ConversationLiveHeld {
  const { opened, ...rest } = held;
  if (opened === undefined) return held;
  const newest = turns.reduce<ConversationTurn | undefined>(
    (latest, turn) =>
      latest === undefined || turn.ordinal > latest.ordinal ? turn : latest,
    undefined,
  );
  return conversationTurnSettled(newest?.state) ? rest : held;
}

function conversationLiveMarked(
  held: ConversationLiveHeld,
  known: number,
): ConversationLiveHeld {
  const rejoined = held.rejoined ?? [];
  const owed = (turn: string | undefined, mark: number | undefined): boolean =>
    mark === undefined && turn !== undefined && !rejoined.includes(turn);
  const writing =
    held.writing.message !== undefined && owed(held.writing.turn, held.known);
  const written = held.written.some((message) =>
    owed(message.turn, message.known),
  );
  if (!writing && !written) return held;
  return {
    ...held,
    ...(writing ? { known } : {}),
    written: held.written.map((message) =>
      owed(message.turn, message.known) ? { ...message, known } : message,
    ),
  };
}

function conversationLiveStoppedKept(
  held: ConversationLiveHeld,
  stopped: ReadonlySet<string>,
): ConversationLiveHeld {
  const owed = (message: ConversationLiveMessage): boolean =>
    message.kept !== true && stopped.has(message.turn);
  const writing =
    held.writing.turn !== undefined && stopped.has(held.writing.turn);
  if (!writing && !held.written.some(owed)) return held;
  const { known, ...rest } = held;
  const aside = writing
    ? conversationLiveSetAside(held)
    : { written: held.written, left: held.left ?? [] };
  const bounded = conversationLiveBounded(
    aside.written.map((message) =>
      owed(message) ? { ...message, kept: true as const } : message,
    ),
    aside.left,
  );
  return {
    ...rest,
    writing: writing ? { blocks: [] } : held.writing,
    written: bounded.written,
    ...(bounded.left.length === 0 ? {} : { left: bounded.left }),
    ...(writing || known === undefined ? {} : { known }),
  };
}

export function conversationLiveKept(
  held: ConversationLiveHeld,
  turns: readonly ConversationTurn[],
  reached: boolean,
  known?: ConversationLiveKnown,
): ConversationLiveHeld {
  const states = new Map(turns.map((turn) => [turn.turn, turn.state]));
  const waiting = (turn: string | undefined): boolean =>
    turn !== undefined && states.get(turn) === "Queued";
  const again = waiting(held.taken) ? held.taken : undefined;
  const stopped = conversationTurnsStopped(turns);
  const over = (turn: string): boolean =>
    reached && conversationTurnSettled(states.get(turn)) && !stopped.has(turn);
  const gone = (turn: string | undefined): boolean =>
    turn !== undefined && (turn === again || over(turn));
  const kept = conversationLiveTaken(
    conversationLiveLetGo(
      conversationLiveForgotten(
        conversationLiveStoppedKept(held, stopped),
        gone,
        waiting,
      ),
      turns,
    ),
    turns,
  );
  return known === undefined ? kept : conversationLiveMarked(kept, known);
}

export interface ConversationStoredKinds {
  readonly Text: number;
  readonly Thinking: number;
  readonly ToolUse: number;
  readonly all: number;
}

export interface ConversationStored {
  readonly blocks: ReadonlyMap<string, ConversationStoredKinds>;
  readonly messages: readonly string[];
  readonly exchanges: ReadonlyMap<string, string>;
}

const conversationStoredNothing: ConversationStoredKinds = {
  Text: 0,
  Thinking: 0,
  ToolUse: 0,
  all: 0,
};

function conversationStoredWith(
  held: ConversationStoredKinds,
  block: ConversationBlock,
): ConversationStoredKinds {
  switch (block.block) {
    case "Text":
    case "Thinking":
    case "ToolUse":
      return {
        ...held,
        [block.block]: held[block.block] + 1,
        all: held.all + 1,
      };
    case "Capped":
      return { ...held, all: held.all + block.count };
    case "ToolResult":
    case "Other":
      return { ...held, all: held.all + 1 };
  }
}

export function conversationStoredBlocks(
  items: readonly ConversationItem[],
): ConversationStored {
  const blocks = new Map<string, ConversationStoredKinds>();
  const exchanges = new Map<string, string>();
  let open: string | undefined = undefined;
  for (const item of items) {
    if (item.item !== "Entry") continue;
    if (open === undefined || conversationEntryOpens(item.entry))
      open = item.entry.id;
    const message = item.entry.message;
    if (message === undefined) continue;
    exchanges.set(message, open);
    blocks.set(
      message,
      item.entry.blocks.reduce(
        conversationStoredWith,
        blocks.get(message) ?? conversationStoredNothing,
      ),
    );
  }
  return { blocks, messages: [...blocks.keys()], exchanges };
}

export interface ConversationLiveRun {
  readonly blocks: readonly ConversationBlock[];
  readonly stopped: boolean;
  readonly joined: boolean;
  readonly replacedIn: readonly string[];
}

export interface ConversationLiveTurn {
  readonly turn: string;
  readonly runs: readonly ConversationLiveRun[];
  readonly ended: boolean;
}

function conversationLiveBlockOf(block: ThreadLiveBlock): ConversationBlock {
  switch (block.kind) {
    case "Text":
      return { block: "Text", text: block.text };
    case "Thinking":
      return { block: "Thinking", text: "" };
    case "ToolUse":
      return {
        block: "ToolUse",
        id: "",
        name: block.name ?? "",
        input: undefined,
      };
  }
}

function conversationLiveBlockDrawn(block: ThreadLiveBlock): boolean {
  return !block.gapped && (block.kind !== "Text" || block.text.length > 0);
}

function conversationLiveMessages(
  held: ConversationLiveHeld,
): readonly ConversationLiveMessage[] {
  const writing = conversationLiveMessageOf(held.writing, held.known);
  return writing === undefined
    ? held.written
    : conversationLiveMessagesWith(held.written, writing);
}

export function conversationLiveStoppedHeard(
  held: Pick<ConversationLiveHeld, "writing" | "written">,
  stopping: ReadonlySet<string>,
): readonly ConversationLiveMessage[] {
  const writing = conversationLiveMessageOf(held.writing, undefined);
  const all =
    writing === undefined
      ? held.written
      : conversationLiveMessagesWith(held.written, writing);
  return all.filter(
    (message) => message.kept === true || stopping.has(message.turn),
  );
}

function conversationLiveTexts(
  heard: readonly ConversationLiveMessage[],
): ReadonlyMap<string, ReadonlyMap<number, string>> {
  const texts = new Map<string, Map<number, string>>();
  for (const message of heard) {
    const of = texts.get(message.message) ?? new Map<number, string>();
    for (const block of message.blocks)
      if (block.kind === "Text" && !block.gapped)
        of.set(block.index, block.text);
    texts.set(message.message, of);
  }
  return texts;
}

function conversationBlockHeard(
  block: ConversationBlock,
  heard: string | undefined,
): ConversationBlock {
  const longer =
    block.block === "Text" &&
    heard !== undefined &&
    heard.length > block.text.length &&
    heard.startsWith(block.text);
  return longer ? { ...block, text: heard } : block;
}

export function conversationItemsHeard(
  items: readonly ConversationItem[],
  heard: readonly ConversationLiveMessage[],
): readonly ConversationItem[] {
  if (heard.length === 0) return items;
  const texts = conversationLiveTexts(heard);
  const places = new Map<string, number>();
  let longer = false;
  const read = items.map((item) => {
    const message = item.item === "Entry" ? item.entry.message : undefined;
    const of = message === undefined ? undefined : texts.get(message);
    if (item.item !== "Entry" || message === undefined || of === undefined)
      return item;
    let place = places.get(message) ?? 0;
    const blocks = item.entry.blocks.map((block) => {
      const as = conversationBlockHeard(block, of.get(place));
      place += block.block === "Capped" ? block.count : 1;
      return as;
    });
    places.set(message, place);
    if (blocks.every((block, at) => block === item.entry.blocks[at]))
      return item;
    longer = true;
    return { ...item, entry: { ...item.entry, blocks } };
  });
  return longer ? read : items;
}

export function conversationLiveHeardUnder(
  held: ConversationLiveHeld,
): readonly (readonly [message: string, turn: string])[] {
  return [...(held.left ?? []), ...conversationLiveMessages(held)].map(
    (message) => [message.message, message.turn] as const,
  );
}

function conversationLiveHeldTo(
  message: ConversationLiveMessage,
  kinds: ConversationStoredKinds | undefined,
): number {
  if (kinds === undefined) return -1;
  const seen = { Text: 0, Thinking: 0, ToolUse: 0 };
  let heldTo = kinds.all - 1;
  const ordered = [...message.blocks].sort(
    (left, right) => left.index - right.index,
  );
  for (const [place, block] of ordered.entries()) {
    if (block.index !== place) break;
    seen[block.kind] += 1;
    if (seen[block.kind] <= kinds[block.kind])
      heldTo = Math.max(heldTo, block.index);
  }
  return heldTo;
}

function conversationStoredFollowed(
  stored: ConversationStored,
  message: string,
): boolean {
  const exchange = stored.exchanges.get(message);
  return stored.messages
    .slice(stored.messages.indexOf(message) + 1)
    .some((later) => stored.exchanges.get(later) === exchange);
}

function conversationLiveOver(
  heard: readonly ConversationLiveMessage[],
  at: number,
  stored: ConversationStored,
): boolean {
  const message = heard[at];
  if (message === undefined) return false;
  const kept = message.kept === true;
  if (stored.blocks.has(message.message))
    return kept
      ? conversationStoredFollowed(stored, message.message)
      : stored.messages.at(-1) !== message.message;
  return heard
    .slice(at + 1)
    .some(
      (later) =>
        (!kept || later.turn === message.turn) &&
        stored.blocks.has(later.message),
    );
}

function conversationLiveReplacedIn(
  heard: readonly ConversationLiveMessage[],
  at: number,
  stored: ConversationStored,
  left: readonly ConversationLiveLeft[],
): readonly string[] {
  const message = heard[at];
  if (message?.known === undefined || stored.blocks.has(message.message))
    return [];
  const before = new Set(
    [...left, ...heard.slice(0, at)].map((earlier) => earlier.message),
  );
  const exchanges = stored.messages
    .slice(message.known)
    .flatMap((held) => (before.has(held) ? [] : [stored.exchanges.get(held)]));
  return [...new Set(exchanges)].flatMap((exchange) =>
    exchange === undefined ? [] : [exchange],
  );
}

function conversationLiveTurnRuns(
  held: ConversationLiveHeld,
  turn: string,
  stored: ConversationStored,
): readonly ConversationLiveRun[] {
  const heard = conversationLiveMessages(held);
  return heard.flatMap((message, at) => {
    if (message.turn !== turn || conversationLiveOver(heard, at, stored))
      return [];
    const heldTo = conversationLiveHeldTo(
      message,
      stored.blocks.get(message.message),
    );
    const blocks = message.blocks.filter(
      (block) => block.index > heldTo && conversationLiveBlockDrawn(block),
    );
    const last = blocks.at(-1);
    if (last === undefined) return [];
    return [
      {
        blocks: blocks.map(conversationLiveBlockOf),
        stopped: last.stopped === true,
        joined:
          held.joined?.message === message.message &&
          held.joined.index === last.index,
        replacedIn: conversationLiveReplacedIn(
          heard,
          at,
          stored,
          held.left ?? [],
        ),
      },
    ];
  });
}

function conversationLiveTurnNames(
  held: ConversationLiveHeld,
): readonly string[] {
  const named = [
    ...held.written.map((message) => message.turn),
    ...(held.writing.turn === undefined ? [] : [held.writing.turn]),
    ...(held.ended === undefined ? [] : [held.ended]),
  ];
  return [...new Set(named)];
}

export function conversationLiveTurns(
  held: ConversationLiveHeld,
  stored: ConversationStored,
): readonly ConversationLiveTurn[] {
  return conversationLiveTurnNames(held).flatMap((turn) => {
    const runs = conversationLiveTurnRuns(held, turn, stored);
    const ended = held.ended === turn;
    return runs.length === 0 && !ended ? [] : [{ turn, runs, ended }];
  });
}

export function conversationLiveTurnsHeard(
  live: readonly ConversationLiveTurn[],
): readonly string[] {
  return live.flatMap((turn) => (turn.runs.length === 0 ? [] : [turn.turn]));
}

const conversationLiveUnheard = { joined: true } as const;

function conversationLiveBlockActivity(
  block: ConversationBlock | undefined,
  joined: boolean,
): ConversationActivity | undefined {
  const unheard = joined ? conversationLiveUnheard : {};
  if (block?.block === "Text") return { activity: "Writing" };
  if (block?.block === "Thinking") return { activity: "Thinking", ...unheard };
  if (block?.block === "ToolUse")
    return { activity: "ToolUse", name: block.name, ...unheard };
  return undefined;
}

function conversationLiveActivity(
  exchange: ConversationExchange,
  ended: boolean,
  last: ConversationLiveRun | undefined,
): ConversationActivity | undefined {
  const standing = exchange.standing;
  if (standing.standing !== "Running" || standing.state !== "Claimed")
    return undefined;
  if (ended) return { activity: "Whole" };
  const heard =
    last === undefined || last.stopped
      ? undefined
      : conversationLiveBlockActivity(last.blocks.at(-1), last.joined);
  if (heard !== undefined || exchange.answer !== undefined) return heard;
  const step = exchange.work.at(-1);
  return step?.step === "ToolCall" &&
    step.result === undefined &&
    step.name !== undefined
    ? { activity: "ToolUse", name: step.name, ...conversationLiveUnheard }
    : undefined;
}

function conversationLiveRunsDrawn(
  exchange: ConversationExchange,
  live: ConversationLiveTurn | undefined,
): readonly ConversationLiveRun[] {
  return (live?.runs ?? []).filter(
    (run) => !run.replacedIn.includes(exchange.id),
  );
}

function conversationLiveBlockSame(
  left: ConversationBlock,
  right: ConversationBlock | undefined,
): boolean {
  if (left.block === "Text")
    return right?.block === "Text" && left.text === right.text;
  if (left.block === "ToolUse")
    return right?.block === "ToolUse" && left.name === right.name;
  return left.block === right?.block;
}

function conversationLiveRunSame(
  left: ConversationLiveRun,
  right: ConversationLiveRun | undefined,
): boolean {
  return (
    right !== undefined &&
    left.stopped === right.stopped &&
    left.joined === right.joined &&
    left.blocks.length === right.blocks.length &&
    left.blocks.every((block, at) =>
      conversationLiveBlockSame(block, right.blocks[at]),
    )
  );
}

interface ConversationLiveMade {
  readonly runs: readonly ConversationLiveRun[];
  readonly ended: boolean;
  readonly made: ConversationExchange;
}

const conversationLiveMade = new WeakMap<
  ConversationExchange,
  ConversationLiveMade
>();

function conversationExchangeLive(
  exchange: ConversationExchange,
  live: ConversationLiveTurn | undefined,
): ConversationExchange {
  const runs = conversationLiveRunsDrawn(exchange, live);
  const ended = live?.ended === true;
  const before = conversationLiveMade.get(exchange);
  if (
    before?.ended === ended &&
    before.runs.length === runs.length &&
    runs.every((run, at) => conversationLiveRunSame(run, before.runs[at]))
  )
    return before.made;
  const continued = conversationExchangeContinued(
    exchange,
    runs.flatMap((run) => run.blocks),
  );
  const activity = conversationLiveActivity(continued, ended, runs.at(-1));
  const made = activity === undefined ? continued : { ...continued, activity };
  conversationLiveMade.set(exchange, { runs, ended, made });
  return made;
}

export function conversationExchangesLive(
  exchanges: readonly ConversationExchange[],
  live: readonly ConversationLiveTurn[],
): readonly ConversationExchange[] {
  return exchanges.map((exchange) => {
    const heard =
      exchange.turn === undefined
        ? undefined
        : live.find((turn) => turn.turn === exchange.turn);
    if (heard === undefined && exchange.standing.standing !== "Running")
      return exchange;
    return conversationExchangeLive(exchange, heard);
  });
}
