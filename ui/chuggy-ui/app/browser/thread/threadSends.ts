import { createSlice } from "@reduxjs/toolkit";
import type {
  PayloadAction,
  ThunkAction,
  UnknownAction,
} from "@reduxjs/toolkit";
import type { QueryClient } from "@tanstack/react-query";

import {
  partitionPath,
  threadBacklogMax,
} from "../../../../../src/contract/http.ts";
import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { ConsolePage } from "../../../../../src/contract/consolePage.ts";
import type { ThreadEntryResponse } from "../../../../../src/contract/responses.ts";
import type { ApiPorts } from "../../core/apiRequest.ts";
import { apiUploadProjectArtifact } from "../../core/apiRoutes.ts";
import type { ConversationAttachment } from "../../core/conversationAttachments.ts";
import type { Copy } from "../../core/copy.ts";
import {
  hostedRunsQuery,
  sessionPlacementQuery,
} from "../../core/projectQueries.ts";
import { sessionRefusedNoRunner } from "../../core/sessionRunners.ts";
import { memberChatReread } from "../../core/tenantQueries.ts";
import {
  apiOpenThreadAt,
  apiStopThreadTurnAt,
  threadHomeOf,
} from "../../core/threadHome.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import { threadMessageSent } from "../../core/threadSendRun.ts";
import {
  threadKeptClosed,
  threadLimitWord,
  threadOpenAtLimit,
  threadOpenKeyBytesCount,
  threadOpenKeyMinted,
  threadRefusalCause,
  threadSendBegan,
  threadSendClosed,
  threadSendEnded,
  threadSendFirstLeft,
  threadSendIdled,
  threadSendListed,
  threadSendOpened,
  threadSendRecordName,
  threadSendRecordOf,
  threadSendRecordWith,
  threadSendRefused,
  threadSendTaken,
  threadSendTurnsNamed,
  threadStopFrom,
  threadStopPressedOn,
  threadStopTakenBack,
  threadTakesMessages,
  threadTurnIdBytesCount,
  threadTurnMinted,
  threadTurnRetained,
  threadUnhosted,
  threadUploadRefused,
} from "../../core/threads.ts";
import type {
  ThreadSend,
  ThreadSending,
  ThreadSendRecord,
  ThreadSendRecords,
  ThreadStop,
} from "../../core/threads.ts";
import { drawBytes } from "../ports.ts";
import {
  chatPaneOpenedAt,
  chatPaneOpeningAt,
  chatPanePickedAt,
  chatPaneReadAt,
  chatPaneRecordAt,
  chatPaneStartingAt,
  chatPaneStayedAt,
} from "../shell/chatPanes.ts";
import type { ChatPanesHeld } from "../shell/chatPanes.ts";
import type {
  ConsoleExtra,
  ThreadSendFlight,
  ThreadSendsCarried,
} from "../storeExtra.ts";

interface ThreadSendAt {
  readonly name: string;
}

const threadSendRecordsEmpty: ThreadSendRecords = {};

function threadSendStartEnded(
  records: ThreadSendRecords,
  partition: PartitionIdentity,
): ThreadSendRecords {
  const name = threadSendRecordName(threadHomeOf(partition), undefined);
  return threadSendRecordWith(records, name, threadSendFirstLeft);
}

function threadSendMove<P extends ThreadSendAt>(
  move: (record: ThreadSendRecord, payload: P) => ThreadSendRecord,
) {
  return (records: ThreadSendRecords, action: PayloadAction<P>) =>
    threadSendRecordWith(records, action.payload.name, (record) =>
      move(record, action.payload),
    );
}

export const threadSends = createSlice({
  name: "threadSends",
  initialState: threadSendRecordsEmpty,
  reducers: {
    threadSendBeganAt: threadSendMove(
      (record, payload: ThreadSendAt & { readonly sent: ThreadSending }) =>
        threadSendBegan(record, payload.sent),
    ),
    threadSendOpenKeyHeldAt: threadSendMove(
      (record, payload: ThreadSendAt & { readonly key: string }) => ({
        ...record,
        openKey: payload.key,
      }),
    ),
    threadSendOpenedAt: threadSendMove(
      (record, payload: ThreadSendAt & { readonly session: string }) =>
        threadSendOpened(record, payload.session),
    ),
    threadSendEndedAt: threadSendMove(
      (record, payload: ThreadSendAt & Parameters<typeof threadSendEnded>[1]) =>
        threadSendEnded(record, payload),
    ),
    threadSendIdledAt: threadSendMove(threadSendIdled),
    threadSendListedAt: threadSendMove(
      (
        record,
        payload: ThreadSendAt & { readonly listed: readonly string[] },
      ) => threadSendListed(record, payload.listed),
    ),
    threadSendTakenAt: threadSendMove(threadSendTaken),
    threadSendClosedAt: threadSendMove(threadSendClosed),
    threadSendFirstLeftAt: threadSendMove(threadSendFirstLeft),
    threadStoppingAt: threadSendMove(
      (record, payload: ThreadSendAt & { readonly turn: string }) =>
        threadStopPressedOn(record, payload.turn),
    ),
    threadStopBackAt: threadSendMove(
      (
        record,
        payload: ThreadSendAt & {
          readonly turn: string;
          readonly stop: ThreadStop | undefined;
        },
      ) => threadStopTakenBack(record, payload.turn, payload.stop),
    ),
  },
  extraReducers: (builder) => {
    builder
      .addCase(chatPaneReadAt, (records, action) =>
        threadSendStartEnded(records, action.payload),
      )
      .addCase(chatPaneStayedAt, (records, action) =>
        threadSendStartEnded(records, action.payload),
      )
      .addCase(chatPanePickedAt, (records, action) =>
        threadSendStartEnded(records, action.payload.partition),
      )
      .addCase(chatPaneOpenedAt, (records, action) =>
        threadSendStartEnded(records, action.payload.partition),
      );
  },
  selectors: {
    threadSendAt: (records, name: string) => threadSendRecordOf(records, name),
  },
});

export const { threadSendIdledAt, threadSendListedAt } = threadSends.actions;

const {
  threadSendBeganAt,
  threadSendOpenKeyHeldAt,
  threadSendOpenedAt,
  threadSendEndedAt,
  threadSendTakenAt,
  threadSendClosedAt,
  threadSendFirstLeftAt,
  threadStoppingAt,
  threadStopBackAt,
} = threadSends.actions;

export const { threadSendAt } = threadSends.selectors;

type ThreadSendsThunk<T> = ThunkAction<
  T,
  {
    readonly threadSends: ThreadSendRecords;
    readonly chatPanes: ChatPanesHeld;
  },
  ConsoleExtra,
  UnknownAction
>;

export function threadDoorGranted(
  client: QueryClient,
  partition: PartitionIdentity,
  granted: boolean,
): void {
  client.setQueryData(hostedRunsQuery(partition).queryKey, { granted });
}

export function threadDoorOpened(
  client: QueryClient,
  partition: PartitionIdentity,
): void {
  const placement = sessionPlacementQuery(partition).queryKey;
  if (client.getQueryData(placement)?.thread.route === "InCluster")
    threadDoorGranted(client, partition, true);
}

async function threadDoorUnhosted(
  client: QueryClient,
  home: ThreadHome,
): Promise<ThreadSend & { readonly send: "Unhosted" }> {
  if (home.scope === "Member")
    throw new Error("a member's own chat was refused a grant it never asks");
  threadDoorGranted(client, home.partition, false);
  const placement = sessionPlacementQuery(home.partition).queryKey;
  const readsAt = client.getQueryState(placement)?.dataUpdateCount ?? 0;
  await client.invalidateQueries({ queryKey: placement });
  return { send: "Unhosted", readsAt };
}

const threadImagesUnhomed: Copy = { id: "chat-images-unhomed" };

async function threadSendUploaded(
  ports: ApiPorts,
  home: ThreadHome,
  attached: readonly ConversationAttachment[],
  uploaded: ThreadSendsCarried["uploaded"],
): Promise<readonly string[] | ThreadSend> {
  if (attached.length === 0) return [];
  if (home.scope === "Member") return threadSendRefused(threadImagesUnhomed);
  const { partition } = home;
  const project = partitionPath(partition);
  const images: string[] = [];
  for (const attachment of attached) {
    const known = uploaded.get(attachment);
    if (known?.project === project) {
      images.push(known.artifact);
      continue;
    }
    const answered = await apiUploadProjectArtifact(ports, partition, {
      mediaType: attachment.mediaType,
      content: attachment.content,
    });
    if (answered.outcome !== "Ok") return threadUploadRefused(answered);
    uploaded.set(attachment, { project, artifact: answered.value.artifact });
    images.push(answered.value.artifact);
  }
  return images;
}

async function threadSendOpenedAs(
  extra: ConsoleExtra,
  home: ThreadHome,
  key: string,
): Promise<{ readonly session: string } | ThreadSend> {
  const open = await apiOpenThreadAt(extra.ports, home, key);
  if (threadUnhosted(open)) return threadDoorUnhosted(extra.client, home);
  if (sessionRefusedNoRunner(open)) return { send: "NoRunner" };
  if (threadOpenAtLimit(open)) return threadSendRefused(threadLimitWord);
  if (open.outcome !== "Ok") return threadSendRefused(threadRefusalCause(open));
  return { session: open.value.session };
}

async function threadSendAnswered(
  extra: ConsoleExtra,
  home: ThreadHome,
  sent: {
    readonly session: string;
    readonly images: readonly string[];
    readonly page: ConsolePage | undefined;
  } & ThreadSending,
): Promise<ThreadSend> {
  const answered = await threadMessageSent(extra.ports, home, sent.session, {
    turn: sent.turn,
    message: sent.text,
    ...(sent.images.length === 0 ? {} : { images: [...sent.images] }),
    ...(sent.page === undefined ? {} : { page: sent.page }),
  });
  if (answered.send !== "Unhosted") return answered;
  return threadDoorUnhosted(extra.client, home);
}

async function threadStopFlown(
  flights: Map<string, ThreadSendFlight>,
  turn: string,
  flight: ThreadSendFlight,
): ThreadSendFlight {
  if (flights.size >= threadBacklogMax) return flight;
  flights.set(turn, flight);
  try {
    return await flight;
  } finally {
    flights.delete(turn);
  }
}

function threadSendImagesPruned(
  records: ThreadSendRecords,
  carried: ThreadSendsCarried,
): void {
  const named = threadSendTurnsNamed(records);
  for (const turn of carried.images.keys())
    if (!named.has(turn)) carried.images.delete(turn);
}

function threadSendImagesHeld(
  carried: ThreadSendsCarried,
  turn: string,
  away: boolean,
): boolean {
  return (
    away || carried.images.has(turn) || carried.images.size < threadBacklogMax
  );
}

export interface ThreadSendPress {
  readonly home: ThreadHome;
  readonly session: string | undefined;
  readonly text: string;
  readonly attached: readonly ConversationAttachment[];
  readonly page?: ConsolePage | undefined;
  readonly drawn?: () => boolean;
}

export interface ThreadSendPressEnded {
  readonly back: boolean;
  readonly started: string | undefined;
}

function threadSendStandingTo(
  state: {
    readonly threadSends: ThreadSendRecords;
    readonly chatPanes: ChatPanesHeld;
  },
  home: ThreadHome,
  session: string | undefined,
): string | undefined {
  const name = threadSendRecordName(home, session);
  const standing = session ?? threadSendAt(state, name).opened;
  if (standing !== undefined || home.scope === "Member") return standing;
  return chatPaneRecordAt(state, home.partition).opening;
}

function threadSendSession(
  press: ThreadSendPress,
  name: string,
): ThreadSendsThunk<Promise<string | ThreadSend>> {
  return async (dispatch, getState, extra) => {
    const standing = threadSendStandingTo(
      getState(),
      press.home,
      press.session,
    );
    if (standing !== undefined) return standing;
    const key =
      threadSendAt(getState(), name).openKey ??
      threadOpenKeyMinted(drawBytes(threadOpenKeyBytesCount));
    dispatch(threadSendOpenKeyHeldAt({ name, key }));
    const open = await threadSendOpenedAs(extra, press.home, key);
    if ("send" in open) return open;
    dispatch(threadSendOpenedAt({ name, session: open.session }));
    return open.session;
  };
}

function threadSendLanded(
  press: ThreadSendPress,
  session: string,
): ThreadSendsThunk<void> {
  return (dispatch, _getState, extra) => {
    const { home } = press;
    if (home.scope === "Member") {
      void memberChatReread(extra.client, home.tenant, session);
      if (press.session === undefined)
        dispatch(
          threadSendFirstLeftAt({
            name: threadSendRecordName(home, undefined),
          }),
        );
      return;
    }
    if (press.session !== undefined) return;
    dispatch(chatPaneOpeningAt({ partition: home.partition, session }));
    threadDoorOpened(extra.client, home.partition);
  };
}

function threadSendRun(
  press: ThreadSendPress,
  name: string,
  sent: ThreadSending,
  said: (send: ThreadSend) => void,
): ThreadSendsThunk<ThreadSendFlight> {
  return async (dispatch, _getState, extra) => {
    const { home, attached } = press;
    const carried = extra.threadSends;
    const images = await threadSendUploaded(
      extra.ports,
      home,
      attached,
      carried.uploaded,
    );
    if ("send" in images) {
      said(images);
      return undefined;
    }
    const session = await dispatch(threadSendSession(press, name));
    if (typeof session !== "string") {
      said(session);
      return undefined;
    }
    const to = { session, images, page: press.page, ...sent };
    const answered = await threadSendAnswered(extra, home, to);
    if (answered.send === "Refused")
      for (const attachment of attached) carried.uploaded.delete(attachment);
    said(answered);
    if (answered.send !== "Sent") return undefined;
    dispatch(threadSendLanded(press, session));
    return session;
  };
}

export function threadSendPressed(
  press: ThreadSendPress,
): ThreadSendsThunk<Promise<ThreadSendPressEnded>> {
  return async (dispatch, getState, extra) => {
    const { home, text, attached } = press;
    const carried = extra.threadSends;
    const name = threadSendRecordName(home, press.session);
    const { held } = threadSendAt(getState(), name);
    const turn =
      threadTurnRetained(
        held === undefined
          ? undefined
          : { ...held, attached: carried.images.get(held.turn) ?? [] },
        { text, attached },
      ) ?? threadTurnMinted(drawBytes(threadTurnIdBytesCount));
    const sent = { turn, text };
    dispatch(threadSendBeganAt({ name, sent }));
    if (press.session === undefined && home.scope === "Project")
      dispatch(chatPaneStartingAt(home.partition));
    let back = false;
    const said = (send: ThreadSend): void => {
      const away = press.drawn?.() !== true;
      if (
        send.send !== "Sent" &&
        attached.length > 0 &&
        threadSendImagesHeld(carried, turn, away)
      )
        carried.images.set(turn, attached);
      dispatch(threadSendEndedAt({ name, sent, send, away }));
      threadSendImagesPruned(getState().threadSends, carried);
      back = send.send !== "Sent" && !away;
    };
    const flight = dispatch(threadSendRun(press, name, sent, said));
    const started = await threadStopFlown(carried.flights, turn, flight);
    return {
      back,
      started: press.session === undefined ? started : undefined,
    };
  };
}

export function threadStopPressed(stop: {
  readonly home: ThreadHome;
  readonly session: string | undefined;
  readonly turn: string;
}): ThreadSendsThunk<Promise<void>> {
  return async (dispatch, getState, extra) => {
    const { home, turn } = stop;
    const name = threadSendRecordName(home, stop.session);
    const to = threadSendStandingTo(getState(), home, stop.session);
    dispatch(threadStoppingAt({ name, turn }));
    const reached = await (extra.threadSends.flights.get(turn) ??
      Promise.resolve(to));
    if (reached === undefined) {
      dispatch(threadStopBackAt({ name, turn, stop: undefined }));
      return;
    }
    const answered = threadStopFrom(
      await apiStopThreadTurnAt(extra.ports, home, reached, turn),
    );
    if (answered.stop === "Ended") return;
    dispatch(threadStopBackAt({ name, turn, stop: answered }));
  };
}

function threadSendLetGo(written: UnknownAction): ThreadSendsThunk<void> {
  return (dispatch, getState, extra) => {
    dispatch(written);
    threadSendImagesPruned(getState().threadSends, extra.threadSends);
  };
}

export function threadSendKeptTaken(name: string): ThreadSendsThunk<void> {
  return threadSendLetGo(threadSendTakenAt({ name }));
}

export function threadSendKeptClosed(name: string): ThreadSendsThunk<void> {
  return threadSendLetGo(threadSendClosedAt({ name }));
}

export function threadSendKeptListed(
  home: ThreadHome,
  threads: readonly Pick<ThreadEntryResponse, "session" | "state">[],
): ThreadSendsThunk<void> {
  return (dispatch, getState) => {
    for (const thread of threads) {
      const name = threadSendRecordName(home, thread.session);
      const record = threadSendAt(getState(), name);
      if (threadKeptClosed(record, threadTakesMessages(thread)))
        dispatch(threadSendKeptClosed(name));
    }
  };
}

export function threadSendKeptAttached(
  turns: readonly string[],
): ThreadSendsThunk<readonly ConversationAttachment[]> {
  return (_dispatch, _getState, extra) =>
    turns.flatMap((turn) => extra.threadSends.images.get(turn) ?? []);
}
