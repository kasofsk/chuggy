import { z } from "zod";

import type { ConsolePage } from "../../../../src/contract/consolePage.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { ThreadEntryResponse } from "../../../../src/contract/responses.ts";
import type { KeyValuePort } from "./sessionHolder.ts";
import type { SessionRunnerShort } from "./sessionRunners.ts";
import {
  threadDoorRunnerShort,
  threadDoorUnhosted,
  threadSendStanding,
  threadsByStanding,
  threadTakesMessages,
} from "./threads.ts";
import type { ThreadDoor, ThreadSend } from "./threads.ts";

export const chatPanePlacements = ["Right", "Left", "Bottom"] as const;

export type ChatPanePlacement = (typeof chatPanePlacements)[number];

export const chatPanePresentations = ["Docked", "Collapsed", "Full"] as const;

export type ChatPanePresentation = (typeof chatPanePresentations)[number];

export interface ChatPaneState {
  readonly placement: ChatPanePlacement;
  readonly presentation: ChatPanePresentation;
}

export const chatPaneDefault: ChatPaneState = {
  placement: "Right",
  presentation: "Docked",
};

export const chatPaneStoreKey = "chuggy.chatPane";

const chatPaneSchema = z.object({
  placement: z.enum(chatPanePlacements),
  presentation: z.enum(chatPanePresentations),
});

const chatPaneDefaultNarrow: ChatPaneState = {
  placement: "Bottom",
  presentation: "Collapsed",
};

export function chatPaneDefaultAt(twoColumn: boolean): ChatPaneState {
  return twoColumn ? chatPaneDefault : chatPaneDefaultNarrow;
}

export function chatPaneRead(store: KeyValuePort): ChatPaneState | undefined {
  const stored = store.read(chatPaneStoreKey);
  if (stored === null) return undefined;
  const held = chatPaneSchema.safeParse(chatPaneParsed(stored));
  return held.success ? held.data : undefined;
}

function chatPaneParsed(stored: string): unknown {
  try {
    return JSON.parse(stored);
  } catch {
    return undefined;
  }
}

export function chatPaneWrite(store: KeyValuePort, state: ChatPaneState): void {
  store.write(chatPaneStoreKey, JSON.stringify(state));
}

export function chatPaneContentDrawn(state: ChatPaneState): boolean {
  return state.presentation !== "Full";
}

export function chatPaneOnPage(
  state: ChatPaneState,
  route: { readonly session?: string | undefined },
): ChatPaneState | undefined {
  return route.session === undefined ? state : undefined;
}

export function chatPanePageBeside(
  state: ChatPaneState,
  twoColumn: boolean,
  page: ConsolePage | undefined,
): ConsolePage | undefined {
  return twoColumn && !chatPaneContentDrawn(state) ? undefined : page;
}

export function chatPaneStripped(state: ChatPaneState): boolean {
  return state.presentation === "Collapsed";
}

export function chatPaneNarrowed(
  state: ChatPaneState,
  twoColumn: boolean,
): ChatPaneState {
  if (twoColumn) return state;
  return chatPaneStripped(state)
    ? { placement: "Bottom", presentation: "Collapsed" }
    : chatPaneFilled(state);
}

export function chatPaneBarCovered(
  laid: ChatPaneState | undefined,
  twoColumn: boolean,
): boolean {
  return !twoColumn && laid !== undefined && !chatPaneContentDrawn(laid);
}

export type ChatPaneSlide = "Opening" | "Closing";

export interface ChatPaneRest {
  readonly presentation: ChatPanePresentation | undefined;
  readonly twoColumn: boolean;
}

export function chatPaneRestOf(
  state: ChatPaneState | undefined,
  twoColumn: boolean,
): ChatPaneRest {
  return { presentation: state?.presentation, twoColumn };
}

export function chatPaneSlid(
  rest: ChatPaneRest,
  held: ChatPaneRest,
): ChatPaneSlide | undefined {
  if (rest.twoColumn || held.twoColumn) return undefined;
  if (rest.presentation === "Collapsed" && held.presentation === "Full")
    return "Opening";
  if (rest.presentation === "Full" && held.presentation === "Collapsed")
    return "Closing";
  return undefined;
}

export function chatPaneSlideLaid(
  state: ChatPaneState,
  slide: ChatPaneSlide | undefined,
): ChatPaneState {
  if (slide === undefined) return state;
  return chatPaneNarrowed({ ...state, presentation: "Collapsed" }, false);
}

export function chatPaneSlideDrawn(
  state: ChatPaneState,
  slide: ChatPaneSlide | undefined,
): ChatPaneState {
  return slide === undefined ? state : chatPaneFilled(state);
}

export interface ChatPaneHold {
  readonly stored: ChatPaneState | undefined;
  readonly paged: ChatPaneState;
}

export function chatPaneHoldRead(store: KeyValuePort): ChatPaneHold {
  return chatPaneHoldLoaded(chatPaneRead(store));
}

export function chatPaneHoldLoaded(
  stored: ChatPaneState | undefined,
): ChatPaneHold {
  return { stored, paged: chatPaneDefaultAt(false) };
}

export function chatPaneHoldState(
  hold: ChatPaneHold,
  twoColumn: boolean,
): ChatPaneState {
  return twoColumn ? (hold.stored ?? chatPaneDefaultAt(true)) : hold.paged;
}

export function chatPaneHoldMoved(
  hold: ChatPaneHold,
  next: ChatPaneState,
  twoColumn: boolean,
): ChatPaneHold {
  if (twoColumn) return { stored: next, paged: hold.paged };
  return { stored: hold.stored, paged: chatPaneNarrowHeld(next) };
}

function chatPaneNarrowHeld(state: ChatPaneState): ChatPaneState {
  return chatPaneStripped(state) ? state : chatPaneFilled(state);
}

export function chatPaneHoldWritten(
  store: KeyValuePort,
  hold: ChatPaneHold,
  next: ChatPaneState,
  twoColumn: boolean,
): ChatPaneHold {
  const moved = chatPaneHoldMoved(hold, next, twoColumn);
  if (moved.stored !== hold.stored && moved.stored !== undefined)
    chatPaneWrite(store, moved.stored);
  return moved;
}

export function chatPaneYielded(
  state: ChatPaneState,
  twoColumn: boolean,
): ChatPaneState {
  if (state.presentation !== "Full") return state;
  return twoColumn ? chatPaneRestored(state) : chatPaneToggled(state);
}

export function chatPanePlaceable(twoColumn: boolean): boolean {
  return twoColumn;
}

export function chatPaneRepositioned(
  state: ChatPaneState,
  placement: ChatPanePlacement,
): ChatPaneState {
  return { placement, presentation: state.presentation };
}

export function chatPaneToggled(state: ChatPaneState): ChatPaneState {
  return {
    placement: state.placement,
    presentation: state.presentation === "Collapsed" ? "Docked" : "Collapsed",
  };
}

export function chatPaneFilled(state: ChatPaneState): ChatPaneState {
  return { placement: state.placement, presentation: "Full" };
}

export function chatPaneRestored(state: ChatPaneState): ChatPaneState {
  return { placement: state.placement, presentation: "Docked" };
}

export type ChatPaneOrientation = "horizontal" | "vertical";

export function chatPaneOrientation(
  state: ChatPaneState | undefined,
): ChatPaneOrientation {
  return state?.placement === "Bottom" ? "vertical" : "horizontal";
}

export interface ChatPaneSizes {
  readonly chatDefault: string;
  readonly chatMin: string;
  readonly pagesMin: string;
}

export const chatPaneSizes: Readonly<
  Record<ChatPaneOrientation, ChatPaneSizes>
> = {
  horizontal: {
    chatDefault: "25%",
    chatMin: "20rem",
    pagesMin: "24rem",
  },
  vertical: {
    chatDefault: "26rem",
    chatMin: "33%",
    pagesMin: "20%",
  },
};

export function chatPaneKept(
  sizes: ChatPaneSizes,
  stripped: boolean,
): "preserve-pixel-size" | "preserve-relative-size" {
  const held = stripped ? chatPaneSizeStrip : sizes.chatMin;
  return held.endsWith("%") ? "preserve-relative-size" : "preserve-pixel-size";
}

export const chatPaneSizeStrip = "2.5rem";

export const chatPanePanels = {
  pages: "pages",
  chat: { Right: "chat-right", Left: "chat-left", Bottom: "chat-bottom" },
} as const satisfies {
  readonly pages: string;
  readonly chat: Readonly<Record<ChatPanePlacement, string>>;
};

const chatPaneLayoutPagesAlone = [chatPanePanels.pages] as const;

const chatPaneLayoutChatAlone: Readonly<
  Record<ChatPanePlacement, readonly string[]>
> = {
  Right: [chatPanePanels.chat.Right],
  Left: [chatPanePanels.chat.Left],
  Bottom: [chatPanePanels.chat.Bottom],
};

const chatPaneLayoutBeside: Readonly<
  Record<ChatPanePlacement, readonly string[]>
> = {
  Right: [chatPanePanels.pages, chatPanePanels.chat.Right],
  Left: [chatPanePanels.chat.Left, chatPanePanels.pages],
  Bottom: [chatPanePanels.pages, chatPanePanels.chat.Bottom],
};

export function chatPaneLayoutPanels(
  state: ChatPaneState | undefined,
): readonly string[] {
  if (state === undefined) return chatPaneLayoutPagesAlone;
  return chatPaneContentDrawn(state)
    ? chatPaneLayoutBeside[state.placement]
    : chatPaneLayoutChatAlone[state.placement];
}

export function chatPaneDragged(
  state: ChatPaneState,
  collapsed: boolean,
): ChatPaneState {
  if (!chatPaneContentDrawn(state) || chatPaneStripped(state) === collapsed)
    return state;
  return collapsed ? chatPaneToggled(state) : chatPaneRestored(state);
}

export const chatPaneLayoutId = `${chatPaneStoreKey}.layout`;

export type ChatPaneLayout = Readonly<Record<string, number>>;

export function chatPaneLayoutKept(
  stored: ChatPaneLayout | undefined,
  panels: readonly string[],
): ChatPaneLayout | undefined {
  if (stored === undefined) return undefined;
  const named = Object.keys(stored);
  const same =
    named.length === panels.length &&
    panels.every((panel) => named.includes(panel));
  return same ? stored : undefined;
}

export function chatPaneLayoutShare(
  layout: ChatPaneLayout,
): number | undefined {
  for (const panel of Object.values(chatPanePanels.chat)) {
    const share = layout[panel];
    if (share !== undefined) return share;
  }
  return undefined;
}

export function chatPaneShareText(
  share: number | undefined,
): string | undefined {
  return share === undefined ? undefined : `${String(Math.round(share))}%`;
}

const chatPaneLayoutSchema = z.record(z.string(), z.number().finite());

export function chatPaneLayoutStore(store: KeyValuePort): {
  readonly getItem: (key: string) => string | null;
  readonly setItem: (key: string, value: string) => void;
} {
  const handed = new Map<string, string>();
  return {
    getItem: (key) => {
      const stored = store.read(key) ?? handed.get(key);
      if (stored === undefined) return null;
      return chatPaneLayoutSchema.safeParse(chatPaneParsed(stored)).success
        ? stored
        : null;
    },
    setItem: (key, value) => {
      handed.set(key, value);
      store.write(key, value);
    },
  };
}

export interface ChatPaneTrail {
  readonly frame: ChatPaneTrailFrame;
  readonly twoColumn: boolean;
  readonly heightEm: number;
  readonly hold: ChatPaneHold;
  readonly stored: Readonly<Record<string, number>>;
  readonly laid: Readonly<Record<string, number>>;
}

export interface ChatPaneTrailFrame {
  readonly wideEm: number;
  readonly narrowEm: number;
  readonly heightEm: number;
}

export type ChatPaneMove =
  | { readonly move: "Placed"; readonly placement: ChatPanePlacement }
  | { readonly move: "Dragged"; readonly share: number }
  | { readonly move: "Resized"; readonly heightEm: number }
  | {
      readonly move:
        | "Collapsed"
        | "Expanded"
        | "Filled"
        | "Restored"
        | "Narrowed"
        | "Widened"
        | "Visited"
        | "Reloaded";
    };

export interface ChatPaneTrailDrawn {
  readonly state: ChatPaneState;
  readonly orientation: ChatPaneOrientation;
  readonly panels: readonly string[];
  readonly share: number | undefined;
}

export function chatPaneTrailStarted(frame: ChatPaneTrailFrame): ChatPaneTrail {
  return {
    frame,
    twoColumn: true,
    heightEm: frame.heightEm,
    hold: chatPaneHoldLoaded(undefined),
    stored: {},
    laid: {},
  };
}

export function chatPaneTrailHeld(trail: ChatPaneTrail): ChatPaneState {
  return chatPaneHoldState(trail.hold, trail.twoColumn);
}

function chatPaneTrailShareOf(size: string, axisEm: number): number {
  const amount = Number.parseFloat(size);
  if (size.endsWith("%")) return amount;
  if (size.endsWith("rem")) return (amount / axisEm) * 100;
  throw new Error(`a pane size in a unit the trail does not read: ${size}`);
}

export function chatPaneTrailAxisEm(
  trail: ChatPaneTrail,
  orientation: ChatPaneOrientation,
): number {
  if (orientation === "vertical") return trail.heightEm;
  return trail.twoColumn ? trail.frame.wideEm : trail.frame.narrowEm;
}

function chatPaneTrailBounds(
  trail: ChatPaneTrail,
  orientation: ChatPaneOrientation,
): {
  readonly chatDefault: number;
  readonly chatMin: number;
  readonly chatMax: number;
  readonly strip: number;
} {
  const axisEm = chatPaneTrailAxisEm(trail, orientation);
  const sizes = chatPaneSizes[orientation];
  const chatMin = chatPaneTrailShareOf(sizes.chatMin, axisEm);
  const chatMax = 100 - chatPaneTrailShareOf(sizes.pagesMin, axisEm);
  const chatDefault = chatPaneTrailShareOf(sizes.chatDefault, axisEm);
  return {
    chatDefault: Math.min(Math.max(chatDefault, chatMin), chatMax),
    chatMin,
    chatMax,
    strip: chatPaneTrailShareOf(chatPaneSizeStrip, axisEm),
  };
}

export function chatPaneTrailDrawn(trail: ChatPaneTrail): ChatPaneTrailDrawn {
  const state = chatPaneNarrowed(chatPaneTrailHeld(trail), trail.twoColumn);
  const orientation = chatPaneOrientation(state);
  const panels = chatPaneLayoutPanels(state);
  const bounds = chatPaneTrailBounds(trail, orientation);
  const key = panels.join();
  const opened = trail.laid[key] ?? trail.stored[key] ?? bounds.chatDefault;
  const share = chatPaneStripped(state) ? bounds.strip : opened;
  return {
    state,
    orientation,
    panels,
    share: panels.length < 2 ? undefined : share,
  };
}

function chatPaneTrailDragged(
  trail: ChatPaneTrail,
  share: number,
): ChatPaneTrail {
  const drawn = chatPaneTrailDrawn(trail);
  if (drawn.share === undefined)
    throw new Error("a drag where no edge is drawn");
  const bounds = chatPaneTrailBounds(trail, drawn.orientation);
  const collapsed = share < bounds.chatMin;
  const held = chatPaneTrailHeld(trail);
  const moved = chatPaneDragged(held, collapsed);
  const stored = { [drawn.panels.join()]: Math.min(share, bounds.chatMax) };
  return {
    ...trail,
    hold:
      moved === held
        ? trail.hold
        : chatPaneHoldMoved(trail.hold, moved, trail.twoColumn),
    stored: collapsed ? trail.stored : { ...trail.stored, ...stored },
    laid: collapsed ? trail.laid : { ...trail.laid, ...stored },
  };
}

function chatPaneTrailLaid(trail: ChatPaneTrail): ChatPaneTrail {
  const drawn = chatPaneTrailDrawn(trail);
  if (drawn.share === undefined) return trail;
  const key = drawn.panels.join();
  const others = Object.entries(trail.laid).filter(
    ([panels]) => panels !== key,
  );
  const laid = chatPaneStripped(drawn.state)
    ? others
    : [...others, [key, drawn.share] as const];
  return { ...trail, laid: Object.fromEntries(laid) };
}

export function chatPaneTrailMoved(
  trail: ChatPaneTrail,
  move: ChatPaneMove,
): ChatPaneTrail {
  return chatPaneTrailLaid(chatPaneTrailChanged(trail, move));
}

function chatPaneTrailChanged(
  trail: ChatPaneTrail,
  move: ChatPaneMove,
): ChatPaneTrail {
  const held = chatPaneTrailHeld(trail);
  const chose = (chosen: ChatPaneState): ChatPaneTrail => ({
    ...trail,
    hold: chatPaneHoldMoved(trail.hold, chosen, trail.twoColumn),
  });
  switch (move.move) {
    case "Placed":
      if (move.placement === held.placement)
        throw new Error(
          `the pane placed where it already is: ${held.placement}`,
        );
      return chose(chatPaneRepositioned(held, move.placement));
    case "Collapsed":
    case "Expanded":
      return chose(chatPaneToggled(held));
    case "Filled":
      return chose(chatPaneFilled(held));
    case "Restored":
      return chose(chatPaneRestored(held));
    case "Narrowed":
      return { ...trail, twoColumn: false };
    case "Widened":
      return { ...trail, twoColumn: true };
    case "Resized":
      return { ...trail, heightEm: move.heightEm };
    case "Visited":
      return trail;
    case "Reloaded":
      return {
        ...trail,
        hold: chatPaneHoldLoaded(trail.hold.stored),
        laid: {},
      };
    case "Dragged":
      return chatPaneTrailDragged(trail, move.share);
  }
}

export function chatPaneTrailOffered(
  trail: ChatPaneTrail,
): readonly ChatPaneMove["move"][] {
  const always = [
    ...(chatPanePlaceable(trail.twoColumn) ? (["Placed"] as const) : []),
    trail.twoColumn ? "Narrowed" : "Widened",
    "Resized",
    "Visited",
    "Reloaded",
  ] as const;
  switch (chatPaneTrailDrawn(trail).state.presentation) {
    case "Docked":
      return [...always, "Collapsed", "Filled", "Dragged"];
    case "Collapsed":
      return [...always, "Expanded", "Dragged"];
    case "Full":
      return trail.twoColumn
        ? [...always, "Collapsed", "Restored"]
        : [...always, "Collapsed"];
  }
}

export interface ChatPaneRecord {
  readonly picked: string | undefined;
  readonly defaulted: string | undefined;
  readonly openKey: string | undefined;
  readonly starting: boolean;
  readonly opening: string | undefined;
}

export type ChatPaneRecords = Readonly<Record<string, ChatPaneRecord>>;

const chatPaneRecordEmpty: ChatPaneRecord = {
  picked: undefined,
  defaulted: undefined,
  openKey: undefined,
  starting: false,
  opening: undefined,
};

function chatPaneRecordName(partition: PartitionIdentity): string {
  return JSON.stringify([partition.tenant, partition.project]);
}

export function chatPaneRecordOf(
  records: ChatPaneRecords,
  partition: PartitionIdentity,
): ChatPaneRecord {
  return records[chatPaneRecordName(partition)] ?? chatPaneRecordEmpty;
}

export function chatPaneRecordWith(
  records: ChatPaneRecords,
  partition: PartitionIdentity,
  next: (record: ChatPaneRecord) => ChatPaneRecord,
): ChatPaneRecords {
  const record = next(chatPaneRecordOf(records, partition));
  return { ...records, [chatPaneRecordName(partition)]: record };
}

export function chatPanePicked(
  record: ChatPaneRecord,
  session: string,
): ChatPaneRecord {
  return { ...chatPaneOpeningRead(record), picked: session };
}

export function chatPaneStarting(record: ChatPaneRecord): ChatPaneRecord {
  return { ...record, starting: true };
}

export function chatPaneStayed(record: ChatPaneRecord): ChatPaneRecord {
  return { ...record, starting: false };
}

export function chatPaneOpening(
  record: ChatPaneRecord,
  session: string,
): ChatPaneRecord {
  return { ...record, picked: session, opening: session };
}

export function chatPaneOpeningRead(record: ChatPaneRecord): ChatPaneRecord {
  return { ...record, starting: false, opening: undefined };
}

export function chatPaneDefaultHeld(
  record: ChatPaneRecord,
  session: string | undefined,
): ChatPaneRecord {
  return { ...record, defaulted: session };
}

export function chatPaneOpenKeyHeld(
  record: ChatPaneRecord,
  key: string,
): ChatPaneRecord {
  return { ...record, openKey: key };
}

export function chatPaneOpened(
  record: ChatPaneRecord,
  session: string,
): ChatPaneRecord {
  return { ...chatPanePicked(record, session), openKey: undefined };
}

export function chatPaneDefaulted(
  threads: readonly ThreadEntryResponse[] | undefined,
  held: string | undefined,
): string | undefined {
  if (threads === undefined) return held;
  const open = threads.filter((thread) => thread.state !== "Closed");
  if (open.some((thread) => thread.session === held)) return held;
  const mine = open.filter((thread) => thread.mine);
  return threadsByStanding(mine)[0]?.session;
}

export function chatPaneHolding(
  threads: readonly ThreadEntryResponse[] | undefined,
  chosen: string | undefined,
  held: string | undefined,
): string | undefined {
  return chosen ?? chatPaneDefaulted(threads, held);
}

export interface ChatPaneHeaderDoor {
  readonly unhosted: boolean;
  readonly runner: SessionRunnerShort | undefined;
}

export function chatPaneUnhosted(
  door: ThreadDoor,
  refusal: ThreadSend,
): boolean {
  return threadSendStanding(refusal, true, door).send === "Unhosted";
}

export function chatPaneHeaderDoor(
  door: ThreadDoor,
  threadDrawn: boolean,
  held: ThreadEntryResponse | undefined,
  refusal: ThreadSend = { send: "Idle" },
): ChatPaneHeaderDoor {
  const takes = held !== undefined && threadTakesMessages(held);
  const says = threadDrawn && !takes;
  return {
    unhosted:
      threadDrawn &&
      chatPaneUnhosted(door, refusal) &&
      !(takes && threadDoorUnhosted(door)),
    runner: says ? threadDoorRunnerShort(door) : undefined,
  };
}
