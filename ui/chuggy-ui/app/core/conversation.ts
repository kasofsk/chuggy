import { sessionTranscriptEntriesMax } from "../../../../src/contract/http.ts";
import { agentReportedTurnFailures } from "../../../../src/contract/rosters.ts";
import type {
  SessionTurnFailure,
  SessionTurnInputKind,
  SessionTurnState,
} from "../../../../src/contract/rosters.ts";
import type { ConsolePage } from "../../../../src/contract/consolePage.ts";
import {
  threadImagesRead,
  threadPageRead,
  threadSeedingHeadings,
  threadTurnBoundaryHeading,
  threadTurnRecordedLastLine,
} from "../../../../src/contract/threadSeeding.ts";
import type { ApiFailure } from "./apiRequest.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import { runCountLabel } from "./runTotals.ts";
import { threadWakeDrawn } from "./threads.ts";
import type { ThreadSending } from "./threads.ts";

export const conversationBlocksMax = 256;

export const conversationStepsMax = 200;

export const conversationExchangesMax = sessionTranscriptEntriesMax;

export type ConversationBlock =
  | { readonly block: "Text"; readonly text: string }
  | { readonly block: "Thinking"; readonly text: string }
  | {
      readonly block: "ToolUse";
      readonly id: string;
      readonly name: string;
      readonly input: unknown;
    }
  | {
      readonly block: "ToolResult";
      readonly toolUse: string;
      readonly text: string;
      readonly cut?: number;
      readonly isError: boolean;
    }
  | { readonly block: "Other"; readonly kind?: string }
  | { readonly block: "Capped"; readonly count: number };

function conversationRecord(
  value: unknown,
): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function conversationBlockText(
  block: Record<string, unknown>,
  field: string,
): string {
  const value = block[field];
  return typeof value === "string" ? value : "";
}

function conversationBlockResultText(content: unknown): {
  readonly text: string;
  readonly cut?: number;
} {
  if (typeof content === "string") return { text: content };
  if (!Array.isArray(content)) return { text: "" };
  const read = content.slice(0, conversationBlocksMax);
  const texts = read.flatMap((part) => {
    const text = conversationRecord(part)?.["text"];
    return typeof text === "string" ? [text] : [];
  });
  const cut = content.length - read.length;
  const text = texts.join("\n");
  return cut === 0 ? { text } : { text, cut };
}

function conversationBlockOf(value: unknown): ConversationBlock {
  const block = conversationRecord(value);
  const kind = block?.["type"];
  if (block === undefined || typeof kind !== "string")
    return { block: "Other" };
  switch (kind) {
    case "text":
      return { block: "Text", text: conversationBlockText(block, "text") };
    case "thinking":
      return {
        block: "Thinking",
        text: conversationBlockText(block, "thinking"),
      };
    case "tool_use":
      return {
        block: "ToolUse",
        id: conversationBlockText(block, "id"),
        name: conversationBlockText(block, "name"),
        input: block["input"],
      };
    case "tool_result":
      return {
        block: "ToolResult",
        toolUse: conversationBlockText(block, "tool_use_id"),
        ...conversationBlockResultText(block["content"]),
        isError: block["is_error"] === true,
      };
    default:
      return { block: "Other", kind };
  }
}

export function conversationBlocksOf(
  message: unknown,
): readonly ConversationBlock[] {
  const held = conversationRecord(message);
  if (held === undefined) return [];
  const content = held["content"];
  if (typeof content === "string") return [{ block: "Text", text: content }];
  if (!Array.isArray(content)) return [];
  const read = content.slice(0, conversationBlocksMax).map(conversationBlockOf);
  const cut = content.length - read.length;
  return cut === 0 ? read : [...read, { block: "Capped", count: cut }];
}

const conversationInterruptionSentences: ReadonlySet<unknown> = new Set([
  "[Request interrupted by user]",
  "[Request interrupted by user for tool use]",
]);

const conversationInterruptionResult =
  "The user doesn't want to proceed with this tool use. The tool use was rejected (eg. if it was a file edit, the new_string was NOT written to the file). STOP what you are doing and wait for the user to tell you how to proceed.";

export function conversationMessageInterruption(message: unknown): boolean {
  const content = conversationRecord(message)?.["content"];
  if (!Array.isArray(content) || content.length !== 1) return false;
  const block = conversationRecord(content[0]);
  if (block?.["type"] === "text")
    return conversationInterruptionSentences.has(block["text"]);
  return (
    block?.["type"] === "tool_result" &&
    block["is_error"] === true &&
    block["content"] === conversationInterruptionResult
  );
}

const conversationRuntimeModel = "<synthetic>";

const conversationFillerSentence = "No response requested.";

export function conversationMessageFiller(message: unknown): boolean {
  const held = conversationRecord(message);
  if (held?.["model"] !== conversationRuntimeModel) return false;
  const content = held["content"];
  if (!Array.isArray(content) || content.length !== 1) return false;
  const block = conversationRecord(content[0]);
  return (
    block?.["type"] === "text" && block["text"] === conversationFillerSentence
  );
}

export const conversationRoles = ["User", "Assistant"] as const;

export type ConversationRole = (typeof conversationRoles)[number];

export interface ConversationEntry {
  readonly id: string;
  readonly role: ConversationRole;
  readonly at?: string;
  readonly message?: string;
  readonly blocks: readonly ConversationBlock[];
}

export type ConversationMarker =
  | { readonly marker: "Compaction"; readonly at?: string }
  | { readonly marker: "Elision"; readonly bytes: number }
  | { readonly marker: "Capped"; readonly sentence: CopyOrData }
  | { readonly marker: "Unreadable" }
  | { readonly marker: "Failure"; readonly failure: ApiFailure }
  | { readonly marker: "Truncated" }
  | { readonly marker: "Dropped"; readonly count: number }
  | { readonly marker: "Unreached" }
  | { readonly marker: "Unlisted" }
  | { readonly marker: "NoStore" };

export type ConversationItem =
  | { readonly item: "Entry"; readonly entry: ConversationEntry }
  | { readonly item: "Marker"; readonly marker: ConversationMarker };

export interface ConversationTurn {
  readonly turn: string;
  readonly ordinal: number;
  readonly inputKind: SessionTurnInputKind;
  readonly input?: string;
  readonly state: SessionTurnState;
  readonly failure?: SessionTurnFailure;
  readonly result?: string;
  readonly tokens?: number;
  readonly costMicros?: number;
  readonly durationMs?: number;
}

export type ConversationAsk =
  | {
      readonly ask: "Message";
      readonly text: string;
      readonly context?: string;
      readonly page?: ConsolePage;
      readonly images?: readonly string[];
    }
  | { readonly ask: "Wake"; readonly wake: string; readonly resource: string }
  | { readonly ask: "Document"; readonly kind: SessionTurnInputKind }
  | { readonly ask: "Observation"; readonly text: string };

export type ConversationStep =
  | { readonly step: "Thinking"; readonly text: string }
  | { readonly step: "Text"; readonly text: string }
  | {
      readonly step: "ToolCall";
      readonly id: string;
      readonly name?: string;
      readonly input: unknown;
      readonly result?: ConversationToolResult;
    }
  | { readonly step: "Other"; readonly kind?: string };

export interface ConversationToolResult {
  readonly text: string;
  readonly cut?: number;
  readonly isError: boolean;
}

export function conversationResultCut(count: number): Copy {
  return { id: "conversation-cut-result", args: { count: String(count) } };
}

export function conversationFailureLabel(failure: SessionTurnFailure): Copy {
  switch (failure) {
    case "AgentFailed":
      return { id: "conversation-failure-agent-failed" };
    case "AgentRateLimited":
      return { id: "conversation-failure-agent-rate-limited" };
    case "AgentTurnsExhausted":
      return { id: "conversation-failure-agent-turns-exhausted" };
    case "AgentBudgetExhausted":
      return { id: "conversation-failure-agent-budget-exhausted" };
    case "StoreRefused":
      return { id: "conversation-failure-store-refused" };
    case "AttemptLost":
      return { id: "conversation-failure-attempt-lost" };
    case "SessionClosed":
      return { id: "conversation-failure-session-closed" };
    case "TurnWithdrawn":
      return { id: "conversation-failure-turn-withdrawn" };
    case "TurnStopped":
      return { id: "conversation-failure-turn-stopped" };
    case "TurnStoppedQueued":
      return { id: "conversation-failure-turn-stopped-queued" };
  }
}

export type ConversationRunningState =
  Extract<SessionTurnState, "Queued" | "Claimed"> | "Waiting";

export type ConversationStanding =
  | { readonly standing: "Answered" }
  | {
      readonly standing: "Running";
      readonly state: ConversationRunningState;
    }
  | { readonly standing: "Failed"; readonly failure?: SessionTurnFailure }
  | { readonly standing: "Abandoned" }
  | { readonly standing: "Stopped" }
  | { readonly standing: "Open" }
  | { readonly standing: "Markers" };

export interface ConversationMeasures {
  readonly tokens?: number;
  readonly costMicros?: number;
  readonly durationMs?: number;
}

export type ConversationActivity =
  | { readonly activity: "Thinking"; readonly joined?: true }
  | {
      readonly activity: "ToolUse";
      readonly name: string;
      readonly joined?: true;
    }
  | { readonly activity: "Writing" }
  | { readonly activity: "Whole" };

export interface ConversationExchange {
  readonly id: string;
  readonly turn?: string;
  readonly ask?: ConversationAsk;
  readonly work: readonly ConversationStep[];
  readonly answer?: string;
  readonly standing: ConversationStanding;
  readonly activity?: ConversationActivity;
  readonly measures?: ConversationMeasures;
  readonly before: readonly ConversationMarker[];
  readonly inputless?: true;
}

export type ConversationWorkStep = Exclude<
  ConversationStep,
  { readonly step: "Text" }
>;

export type ConversationPart =
  | { readonly part: "Text"; readonly text: string }
  | { readonly part: "Work"; readonly steps: readonly ConversationWorkStep[] };

export function conversationExchangeParts(
  exchange: ConversationExchange,
): readonly ConversationPart[] {
  const parts: ConversationPart[] = [];
  let steps: ConversationWorkStep[] | undefined;
  for (const step of exchange.work) {
    if (step.step === "Text") {
      parts.push({ part: "Text", text: step.text });
      steps = undefined;
      continue;
    }
    if (steps === undefined) {
      steps = [];
      parts.push({ part: "Work", steps });
    }
    steps.push(step);
  }
  if (exchange.answer !== undefined)
    parts.push({ part: "Text", text: exchange.answer });
  return parts;
}

export function conversationStepIsCall(
  step: ConversationStep,
  call: string,
): boolean {
  return step.step === "ToolCall" && step.id === call;
}

export function conversationExchangesHoldCall(
  exchanges: readonly ConversationExchange[],
  call: string,
): boolean {
  return exchanges.some((exchange) =>
    exchange.work.some((step) => conversationStepIsCall(step, call)),
  );
}

export function conversationExchangeSaid(
  exchange: ConversationExchange,
): string | undefined {
  const texts = conversationExchangeParts(exchange).flatMap((part) =>
    part.part === "Text" ? [part.text] : [],
  );
  return texts.length === 0 ? undefined : texts.join("\n\n");
}

export interface ConversationWorkSummary {
  readonly toolCalls: number;
  readonly thought: boolean;
}

export function conversationWorkSummary(
  steps: readonly ConversationWorkStep[],
): ConversationWorkSummary {
  return {
    toolCalls: steps.filter((step) => step.step === "ToolCall").length,
    thought: steps.some((step) => step.step === "Thinking"),
  };
}

export function conversationWorkLabel(
  steps: readonly ConversationWorkStep[],
): Copy {
  const summary = conversationWorkSummary(steps);
  const count = summary.toolCalls;
  if (count === 0)
    return summary.thought
      ? { id: "conversation-work-thought" }
      : { id: "conversation-work-done" };
  return summary.thought
    ? { id: "conversation-work-thought-tools", args: { count } }
    : { id: "conversation-work-tools", args: { count } };
}

export const conversationArgumentSummaryCharsMax = 80;

export type ConversationArgument =
  | { readonly argument: "Text"; readonly text: string }
  | { readonly argument: "Size"; readonly chars: number }
  | { readonly argument: "None" };

export function conversationArgumentText(input: unknown): string {
  if (input === undefined) return "";
  try {
    return JSON.stringify(input, undefined, 2) ?? "";
  } catch {
    return "";
  }
}

export function conversationArgumentSummary(
  input: unknown,
): ConversationArgument {
  const first =
    typeof input === "string"
      ? input
      : Object.values(conversationRecord(input) ?? {}).find(
          (value) => typeof value === "string" && value.length > 0,
        );
  if (typeof first === "string" && first.length > 0)
    return {
      argument: "Text",
      text: first.slice(0, conversationArgumentSummaryCharsMax),
    };
  const text = conversationArgumentText(input);
  return text.length === 0
    ? { argument: "None" }
    : { argument: "Size", chars: text.length };
}

export function conversationArgumentLine(
  argument: ConversationArgument,
): CopyOrData {
  switch (argument.argument) {
    case "Text":
      return argument.text;
    case "Size":
      return {
        id: "conversation-call-size",
        args: { chars: runCountLabel(argument.chars) },
      };
    case "None":
      return "";
  }
}

function conversationTextIsJsonObject(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed.startsWith("{")) return false;
  try {
    const parsed: unknown = JSON.parse(trimmed);
    return (
      typeof parsed === "object" && parsed !== null && !Array.isArray(parsed)
    );
  } catch {
    return false;
  }
}

function conversationSeedingSplit(
  text: string,
): { readonly ends: number; readonly said: number } | undefined {
  const boundary = `\n\n${threadTurnBoundaryHeading}\n\n`;
  const at = text.lastIndexOf(boundary);
  if (at >= 0) return { ends: at, said: at + boundary.length };
  const older = `${threadTurnRecordedLastLine}\n\n`;
  const was = text.lastIndexOf(older);
  if (was < 0) return undefined;
  return {
    ends: was + threadTurnRecordedLastLine.length,
    said: was + older.length,
  };
}

export function conversationAskMessage(
  text: string,
): Extract<ConversationAsk, { readonly ask: "Message" | "Observation" }> {
  const opens = threadSeedingHeadings.some((heading) =>
    text.startsWith(heading),
  );
  const split = opens ? conversationSeedingSplit(text) : undefined;
  const said = split === undefined ? text : text.slice(split.said);
  if (conversationTextIsJsonObject(said))
    return { ask: "Observation", text: said };
  if (split === undefined) return { ask: "Message", text: said };
  const images = threadImagesRead(text.slice(0, split.ends));
  const block = threadPageRead(images.before);
  return {
    ask: "Message",
    text: said,
    ...(block.before === "" ? {} : { context: block.before }),
    ...(block.page === undefined ? {} : { page: block.page }),
    ...(images.artifacts.length === 0 ? {} : { images: images.artifacts }),
  };
}

function conversationAskOf(
  kind: SessionTurnInputKind,
  text: string | undefined,
): ConversationAsk | undefined {
  switch (kind) {
    case "UserMessage":
      return text === undefined ? undefined : conversationAskMessage(text);
    case "Wake": {
      const wake = text === undefined ? undefined : threadWakeDrawn(text);
      return wake === undefined
        ? { ask: "Document", kind }
        : { ask: "Wake", wake: wake.wake, resource: wake.resource };
    }
    case "OfferReply":
      return { ask: "Document", kind };
  }
}

function conversationTurnStoppedHeld(turn: ConversationTurn): boolean {
  return turn.state === "Abandoned" && turn.failure === "TurnStopped";
}

export function conversationTurnStopped(turn: ConversationTurn): boolean {
  return (
    conversationTurnStoppedHeld(turn) ||
    (turn.state === "Abandoned" && turn.failure === "TurnStoppedQueued")
  );
}

function conversationStandingOf(turn: ConversationTurn): ConversationStanding {
  switch (turn.state) {
    case "Queued":
    case "Claimed":
      return { standing: "Running", state: turn.state };
    case "Answered":
      return { standing: "Answered" };
    case "Failed":
      return turn.failure === undefined
        ? { standing: "Failed" }
        : { standing: "Failed", failure: turn.failure };
    case "Abandoned":
      return conversationTurnStopped(turn)
        ? { standing: "Stopped" }
        : { standing: "Abandoned" };
  }
}

function conversationMeasuresOf(
  turn: ConversationTurn,
): ConversationMeasures | undefined {
  const measures: ConversationMeasures = {
    ...(turn.tokens === undefined ? {} : { tokens: turn.tokens }),
    ...(turn.costMicros === undefined ? {} : { costMicros: turn.costMicros }),
    ...(turn.durationMs === undefined ? {} : { durationMs: turn.durationMs }),
  };
  return Object.keys(measures).length === 0 ? undefined : measures;
}

interface ConversationSaid {
  readonly work: ConversationStep[];
  answer: string | undefined;
  readonly before: ConversationMarker[];
  stepsCut: number;
}

interface ConversationBuilt extends ConversationSaid {
  readonly id: string;
  turn: string | undefined;
  askText: string | undefined;
  ask: ConversationAsk | undefined;
  standing: ConversationStanding;
  measures: ConversationMeasures | undefined;
  matched: boolean;
  said: boolean;
  readonly messages: string[];
  inputless: boolean;
}

interface ConversationBuilder {
  readonly built: ConversationBuilt[];
  open: ConversationBuilt | undefined;
  pending: ConversationMarker[];
  exchangesCut: number;
  partial: boolean;
  behind: boolean;
}

const conversationTrailingId = "trailing";

const conversationHeardNone: ReadonlySet<string> = new Set();

const conversationHeardUnderNone: ReadonlyMap<string, string> = new Map();

export type ConversationSeen = ReadonlyMap<string, number>;

export const conversationSeenNothing: ConversationSeen = new Map();

export interface ConversationRecord {
  readonly seen: ConversationSeen;
  readonly replaced: boolean;
}

export const conversationRecordPlain: ConversationRecord = {
  seen: conversationSeenNothing,
  replaced: false,
};

type ConversationCut = "Blocks" | "Steps" | "Exchanges";

function conversationCappedSentence(cut: ConversationCut, count: number): Copy {
  switch (cut) {
    case "Blocks":
      return { id: "conversation-cut-blocks", args: { count: String(count) } };
    case "Steps":
      return { id: "conversation-cut-steps", args: { count: String(count) } };
    case "Exchanges":
      return {
        id: "conversation-cut-exchanges",
        args: { count: String(count) },
      };
  }
}

function conversationCappedMarker(
  cut: ConversationCut,
  count: number,
): ConversationMarker {
  return {
    marker: "Capped",
    sentence: conversationCappedSentence(cut, count),
  };
}

function conversationOpened(
  builder: ConversationBuilder,
  id: string,
  standing: ConversationStanding = { standing: "Open" },
): ConversationBuilt {
  const built: ConversationBuilt = {
    id,
    turn: undefined,
    askText: undefined,
    ask: undefined,
    work: [],
    answer: undefined,
    standing,
    measures: undefined,
    before: builder.pending,
    matched: false,
    stepsCut: 0,
    said: false,
    messages: [],
    inputless: false,
  };
  builder.pending = [];
  builder.built.push(built);
  while (builder.built.length > conversationExchangesMax) {
    builder.built.shift();
    builder.exchangesCut += 1;
  }
  builder.open = built;
  return built;
}

function conversationStepped(
  built: ConversationSaid,
  step: ConversationStep,
): void {
  if (built.work.length >= conversationStepsMax) {
    built.stepsCut += 1;
    return;
  }
  built.work.push(step);
}

function conversationWorked(
  built: ConversationSaid,
  step: ConversationStep,
): void {
  if (built.answer !== undefined) {
    conversationStepped(built, { step: "Text", text: built.answer });
    built.answer = undefined;
  }
  conversationStepped(built, step);
}

function conversationResulted(
  built: ConversationSaid,
  block: Extract<ConversationBlock, { block: "ToolResult" }>,
): void {
  const result: ConversationToolResult = {
    text: block.text,
    ...(block.cut === undefined ? {} : { cut: block.cut }),
    isError: block.isError,
  };
  const at = built.work.findIndex(
    (step) =>
      step.step === "ToolCall" &&
      step.id === block.toolUse &&
      step.result === undefined,
  );
  const call = at < 0 ? undefined : built.work[at];
  if (call === undefined || call.step !== "ToolCall") {
    conversationWorked(built, {
      step: "ToolCall",
      id: block.toolUse,
      input: undefined,
      result,
    });
    return;
  }
  built.work[at] = { ...call, result };
}

function conversationBlockWorked(
  built: ConversationSaid,
  block: ConversationBlock,
): void {
  switch (block.block) {
    case "Thinking":
      conversationWorked(built, { step: "Thinking", text: block.text });
      return;
    case "ToolUse":
      conversationWorked(built, {
        step: "ToolCall",
        id: block.id,
        name: block.name,
        input: block.input,
      });
      return;
    case "ToolResult":
      conversationResulted(built, block);
      return;
    case "Other":
      conversationWorked(
        built,
        block.kind === undefined
          ? { step: "Other" }
          : { step: "Other", kind: block.kind },
      );
      return;
    case "Capped":
      built.before.push(conversationCappedMarker("Blocks", block.count));
      return;
    case "Text":
      return;
  }
}

function conversationAnswered(built: ConversationSaid, text: string): void {
  if (text.length === 0) return;
  built.answer = built.answer === undefined ? text : `${built.answer}\n${text}`;
}

function conversationAssistantSaid(
  built: ConversationSaid,
  blocks: readonly ConversationBlock[],
): void {
  for (const block of blocks) {
    if (block.block === "Text") conversationAnswered(built, block.text);
    else conversationBlockWorked(built, block);
  }
}

function conversationOpensExchange(
  blocks: readonly ConversationBlock[],
): boolean {
  return blocks.some(
    (block) => block.block !== "ToolResult" && block.block !== "Capped",
  );
}

export function conversationEntryOpens(entry: ConversationEntry): boolean {
  return entry.role === "User" && conversationOpensExchange(entry.blocks);
}

function conversationEntryAskText(
  blocks: readonly ConversationBlock[],
): string {
  return blocks
    .flatMap((block) =>
      block.block === "Text" && block.text.length > 0 ? [block.text] : [],
    )
    .join("\n");
}

function conversationUserEntry(
  builder: ConversationBuilder,
  entry: ConversationEntry,
): void {
  const opens = conversationEntryOpens(entry);
  const built =
    opens || builder.open === undefined
      ? conversationOpened(builder, entry.id)
      : builder.open;
  if (opens) {
    built.askText = conversationEntryAskText(entry.blocks);
    built.ask = conversationAskMessage(built.askText);
  }
  for (const block of entry.blocks) conversationBlockWorked(built, block);
}

function conversationAssistantEntry(
  builder: ConversationBuilder,
  entry: ConversationEntry,
): void {
  const built = builder.open ?? conversationOpened(builder, entry.id);
  built.said = true;
  if (entry.message !== undefined && built.messages.at(-1) !== entry.message)
    built.messages.push(entry.message);
  conversationAssistantSaid(built, entry.blocks);
}

const conversationFailuresRan: ReadonlySet<SessionTurnFailure> =
  new Set<SessionTurnFailure>([
    "AgentRateLimited",
    "AgentTurnsExhausted",
    "AgentBudgetExhausted",
  ]);

const conversationFailuresReported: ReadonlySet<SessionTurnFailure> = new Set(
  agentReportedTurnFailures,
);

function conversationTurnStored(turn: ConversationTurn): boolean {
  if (turn.state === "Answered") return true;
  return (
    turn.state === "Failed" &&
    turn.failure !== undefined &&
    conversationFailuresRan.has(turn.failure)
  );
}

function conversationTurnOut(turn: ConversationTurn): boolean {
  return turn.state === "Queued" || turn.state === "Claimed";
}

function conversationTurnReported(turn: ConversationTurn): boolean {
  if (conversationTurnStoppedHeld(turn)) return true;
  if (turn.state !== "Failed" || conversationTurnStored(turn)) return false;
  return (
    turn.failure === undefined || conversationFailuresReported.has(turn.failure)
  );
}

function conversationTurnLost(turn: ConversationTurn): boolean {
  return (
    !conversationTurnOut(turn) &&
    !conversationTurnStored(turn) &&
    !conversationTurnReported(turn) &&
    !conversationTurnStopped(turn)
  );
}

interface ConversationPairing {
  readonly whole: boolean;
  readonly behind: boolean;
  readonly frontier: ConversationTurn | undefined;
  readonly heardUnder: ReadonlyMap<string, string>;
  readonly seen: ConversationSeen;
}

function conversationReadsAs(
  built: ConversationBuilt,
  turn: ConversationTurn,
): boolean {
  const result = turn.result?.trim() ?? "";
  return result.length > 0 && built.answer?.trim() === result;
}

function conversationEndsShortOf(
  built: ConversationBuilt,
  turn: ConversationTurn,
): boolean {
  return (turn.result?.trim() ?? "").length > 0 && built.answer === undefined;
}

function conversationSeenBefore(
  pairing: ConversationPairing,
  built: ConversationBuilt,
  turn: ConversationTurn,
): boolean {
  const listed = pairing.seen.get(built.id);
  return listed !== undefined && listed < turn.ordinal;
}

function conversationFrontierStored(
  pairing: ConversationPairing,
  frontier: ConversationTurn,
  exchanges: readonly ConversationBuilt[],
  stored: readonly ConversationTurn[],
  unsure: number,
): boolean {
  const newest = exchanges.at(-1);
  if (newest === undefined) return false;
  const heard = newest.messages.some(
    (message) => pairing.heardUnder.get(message) === frontier.turn,
  );
  if (heard) return true;
  if (conversationSeenBefore(pairing, newest, frontier)) return false;
  const waiting = frontier.state === "Queued";
  const extra = exchanges.length - stored.length;
  if (pairing.whole && extra > 0) return !waiting || extra > unsure;
  if (pairing.behind || waiting) return false;
  const prior = stored.at(-1);
  if (prior === undefined) return true;
  if (prior.state !== "Answered") return !pairing.whole && !newest.said;
  return pairing.whole
    ? extra === 0 && conversationEndsShortOf(newest, prior)
    : !conversationReadsAs(newest, prior);
}

interface ConversationAskTakers {
  readonly sure: readonly ConversationTurn[];
  readonly reported: readonly ConversationTurn[];
  readonly mine: boolean;
}

function conversationAskTakers(
  pairing: ConversationPairing,
  asking: readonly ConversationTurn[],
  exchanges: readonly ConversationBuilt[],
): ConversationAskTakers {
  const stored = asking.filter(conversationTurnStored);
  const frontier = asking.find((turn) => turn === pairing.frontier);
  const earlier = asking.filter(
    (turn) => frontier === undefined || turn.ordinal < frontier.ordinal,
  );
  const reported = earlier.filter(conversationTurnReported);
  const lost = earlier.filter(conversationTurnLost);
  const mine =
    frontier !== undefined &&
    conversationFrontierStored(
      pairing,
      frontier,
      exchanges,
      stored,
      reported.length + lost.length,
    );
  const taking = mine ? [...stored, frontier] : stored;
  const spare = exchanges.length - taking.length - reported.length;
  const ran = pairing.whole && spare >= lost.length ? lost : [];
  const sure = asking.filter(
    (turn) => taking.includes(turn) || ran.includes(turn),
  );
  return { sure, reported, mine };
}

function conversationAskBehind(
  pairing: ConversationPairing,
  takers: ConversationAskTakers,
  exchanges: readonly ConversationBuilt[],
): boolean {
  if (!pairing.whole || takers.mine) return false;
  if (exchanges.length >= takers.sure.length) return false;
  const newest = exchanges.at(-1);
  const last = takers.sure.at(-1);
  if (newest === undefined || last === undefined) return true;
  return !conversationReadsAs(newest, last);
}

function conversationReportedTakes(
  pairing: ConversationPairing,
  turn: ConversationTurn,
  built: ConversationBuilt,
  left: number,
  sure: readonly ConversationTurn[],
): boolean {
  const older = sure.filter((held) => held.ordinal < turn.ordinal);
  const before = older.at(-1);
  const answered = before !== undefined && conversationReadsAs(built, before);
  const stopped = conversationTurnStopped(turn);
  if (stopped && conversationSeenBefore(pairing, built, turn)) return false;
  if (!pairing.whole) return !answered;
  if (left <= older.length) return false;
  return !(answered && stopped);
}

function conversationAskNewest(
  pairing: ConversationPairing,
  takers: ConversationAskTakers,
  exchanges: readonly ConversationBuilt[],
): readonly ConversationTurn[] {
  const newestFirst = [...takers.sure, ...takers.reported].sort(
    (left, right) => right.ordinal - left.ordinal,
  );
  const taking: ConversationTurn[] = [];
  let at = exchanges.length - 1;
  for (const turn of newestFirst) {
    const built = exchanges[at];
    if (built === undefined) break;
    const takes =
      takers.sure.includes(turn) ||
      conversationReportedTakes(pairing, turn, built, at + 1, takers.sure);
    if (!takes) continue;
    conversationApplied(built, turn);
    taking.push(turn);
    at -= 1;
  }
  return taking;
}

function conversationAskOldest(
  sure: readonly ConversationTurn[],
  exchanges: readonly ConversationBuilt[],
): readonly ConversationTurn[] {
  const taking = sure.slice(0, exchanges.length);
  taking.forEach((turn, at) => {
    const built = exchanges[at];
    if (built !== undefined) conversationApplied(built, turn);
  });
  return taking;
}

function conversationAskPaired(
  pairing: ConversationPairing,
  asking: readonly ConversationTurn[],
  exchanges: readonly ConversationBuilt[],
): readonly ConversationTurn[] {
  const takers = conversationAskTakers(pairing, asking, exchanges);
  return conversationAskBehind(pairing, takers, exchanges)
    ? conversationAskOldest(takers.sure, exchanges)
    : conversationAskNewest(pairing, takers, exchanges);
}

function conversationTurnsAsking(
  ordered: readonly ConversationTurn[],
): ReadonlyMap<string, readonly ConversationTurn[]> {
  const asking = new Map<string, ConversationTurn[]>();
  for (const turn of ordered) {
    if (turn.input === undefined) continue;
    const same = asking.get(turn.input) ?? [];
    same.push(turn);
    asking.set(turn.input, same);
  }
  return asking;
}

function conversationApplied(
  built: ConversationBuilt,
  turn: ConversationTurn,
): void {
  built.matched = true;
  built.turn = turn.turn;
  built.standing = conversationStandingOf(turn);
  built.measures = conversationMeasuresOf(turn);
  if (built.askText !== undefined)
    built.ask = conversationAskOf(turn.inputKind, built.askText);
}

function conversationAppended(
  builder: ConversationBuilder,
  turn: ConversationTurn,
): ConversationBuilt {
  const built = conversationOpened(builder, turn.turn);
  built.matched = true;
  built.turn = turn.turn;
  built.standing = conversationStandingOf(turn);
  built.measures = conversationMeasuresOf(turn);
  built.askText = turn.input;
  built.ask = conversationAskOf(turn.inputKind, turn.input);
  built.inputless = turn.input === undefined;
  return built;
}

function conversationStoppedPlaced(
  builder: ConversationBuilder,
  appended: ReadonlyMap<ConversationBuilt, ConversationTurn>,
  ordered: readonly ConversationTurn[],
): void {
  const ordinals = new Map(ordered.map((turn) => [turn.turn, turn.ordinal]));
  const sent = (other: ConversationBuilt): number =>
    (other.turn === undefined ? undefined : ordinals.get(other.turn)) ??
    Number.NaN;
  for (const [built, turn] of appended) {
    if (!conversationTurnStopped(turn) || built.before.length > 0) continue;
    const from = builder.built.indexOf(built);
    const under = builder.built.findLastIndex(
      (other) => !appended.has(other) && sent(other) < turn.ordinal,
    );
    const to = builder.built.findIndex(
      (other, at) => at > under && sent(other) > turn.ordinal,
    );
    if (from === -1 || to === -1 || to > from) continue;
    builder.built.splice(from, 1);
    builder.built.splice(to, 0, built);
  }
}

interface ConversationHeard {
  readonly turns: ReadonlySet<string>;
  readonly under: ReadonlyMap<string, string>;
}

function conversationOverlaid(
  builder: ConversationBuilder,
  turns: readonly ConversationTurn[],
  heard: ConversationHeard,
  record: ConversationRecord,
): void {
  const ordered = [...turns].sort(
    (left, right) => left.ordinal - right.ordinal,
  );
  const pairing: ConversationPairing = {
    whole:
      !builder.partial &&
      builder.exchangesCut === 0 &&
      !record.replaced &&
      ordered[0]?.ordinal === 1,
    behind: builder.behind,
    frontier: ordered.find(conversationTurnOut),
    heardUnder: heard.under,
    seen: record.seen,
  };
  const paired = new Set<string>();
  for (const [input, asking] of conversationTurnsAsking(ordered)) {
    const exchanges = builder.built.filter(
      (built) => !built.matched && built.askText === input,
    );
    for (const turn of conversationAskPaired(pairing, asking, exchanges))
      paired.add(turn.turn);
  }
  const appended = new Map<ConversationBuilt, ConversationTurn>();
  for (const turn of ordered) {
    if (paired.has(turn.turn)) continue;
    if (turn.state === "Answered" && !heard.turns.has(turn.turn)) continue;
    appended.set(conversationAppended(builder, turn), turn);
  }
  conversationStoppedPlaced(builder, appended, ordered);
}

function conversationMarkerShort(
  marker: ConversationMarker,
): "Cut" | "Behind" | undefined {
  switch (marker.marker) {
    case "Dropped":
    case "Truncated":
    case "Capped":
    case "Elision":
    case "Unreadable":
      return "Cut";
    case "Failure":
    case "Unreached":
      return "Behind";
    case "Compaction":
    case "Unlisted":
    case "NoStore":
      return undefined;
  }
}

function conversationItemBuilt(
  builder: ConversationBuilder,
  item: ConversationItem,
): void {
  if (item.item === "Entry") {
    if (item.entry.role === "User") conversationUserEntry(builder, item.entry);
    else conversationAssistantEntry(builder, item.entry);
    return;
  }
  builder.pending.push(item.marker);
  const short = conversationMarkerShort(item.marker);
  if (short === "Cut") builder.partial = true;
  if (short === "Behind") builder.behind = true;
}

function conversationDrawn(built: ConversationBuilt): ConversationExchange {
  const before =
    built.stepsCut === 0
      ? built.before
      : [...built.before, conversationCappedMarker("Steps", built.stepsCut)];
  return {
    id: built.id,
    ...(built.turn === undefined ? {} : { turn: built.turn }),
    ...(built.ask === undefined ? {} : { ask: built.ask }),
    work: built.work,
    ...(built.answer === undefined ? {} : { answer: built.answer }),
    standing: built.matched
      ? built.standing
      : built.standing.standing === "Markers"
        ? built.standing
        : built.answer === undefined
          ? { standing: "Open" }
          : { standing: "Answered" },
    ...(built.measures === undefined ? {} : { measures: built.measures }),
    before,
    ...(built.inputless ? { inputless: true as const } : {}),
  };
}

export function conversationExchanges(
  items: readonly ConversationItem[],
  turns?: readonly ConversationTurn[],
  heardTurns: ReadonlySet<string> = conversationHeardNone,
  heardUnder: ReadonlyMap<string, string> = conversationHeardUnderNone,
  record: ConversationRecord = conversationRecordPlain,
): readonly ConversationExchange[] {
  const builder: ConversationBuilder = {
    built: [],
    open: undefined,
    pending: [],
    exchangesCut: 0,
    partial: false,
    behind: false,
  };
  for (const item of items) conversationItemBuilt(builder, item);
  if (turns !== undefined)
    conversationOverlaid(
      builder,
      turns,
      { turns: heardTurns, under: heardUnder },
      record,
    );
  if (builder.pending.length > 0)
    conversationOpened(builder, conversationTrailingId, {
      standing: "Markers",
    });
  const first = builder.built[0];
  if (first !== undefined && builder.exchangesCut > 0)
    first.before.unshift(
      conversationCappedMarker("Exchanges", builder.exchangesCut),
    );
  return builder.built.map(conversationDrawn);
}

export function conversationSeenWith(
  seen: ConversationSeen,
  items: readonly ConversationItem[],
  turns: readonly ConversationTurn[],
  reached: boolean,
): ConversationSeen {
  if (!reached) return seen;
  const opened = items
    .flatMap((item) =>
      item.item === "Entry" && conversationEntryOpens(item.entry)
        ? [item.entry.id]
        : [],
    )
    .slice(-conversationExchangesMax);
  if (opened.length === seen.size && opened.every((id) => seen.has(id)))
    return seen;
  const newest = turns.reduce((most, turn) => Math.max(most, turn.ordinal), 0);
  return new Map(opened.map((id) => [id, seen.get(id) ?? newest]));
}

type ConversationExchangeSaying = {
  -readonly [Field in keyof ConversationExchange]: ConversationExchange[Field];
};

export function conversationExchangeContinued(
  exchange: ConversationExchange,
  blocks: readonly ConversationBlock[],
): ConversationExchange {
  if (blocks.length === 0) return exchange;
  const said: ConversationSaid = {
    work: [...exchange.work],
    answer: exchange.answer,
    before: [...exchange.before],
    stepsCut: 0,
  };
  conversationAssistantSaid(said, blocks);
  const saying: ConversationExchangeSaying = {
    ...exchange,
    work: said.work,
    before: said.before,
  };
  if (said.answer === undefined) delete saying.answer;
  else saying.answer = said.answer;
  return saying;
}

export function conversationExchangeBegun(
  exchange: ConversationExchange,
): boolean {
  return (
    exchange.inputless === true ||
    exchange.work.length > 0 ||
    exchange.answer !== undefined ||
    exchange.activity !== undefined
  );
}

export function conversationExchangeQuiet(
  exchange: ConversationExchange,
): boolean {
  return (
    exchange.standing.standing === "Running" &&
    exchange.activity?.activity === "Whole"
  );
}

export type ConversationWorkActivity = Extract<
  ConversationActivity,
  { readonly activity: "Thinking" | "ToolUse" }
>;

export type ConversationDoing =
  | { readonly doing: "Settled" }
  | { readonly doing: "Whole" }
  | { readonly doing: "Unbegun" }
  | {
      readonly doing: "Work";
      readonly activity: ConversationWorkActivity | undefined;
    }
  | { readonly doing: "Text" }
  | { readonly doing: "Unnamed" };

export function conversationExchangeDoing(
  exchange: ConversationExchange,
): ConversationDoing {
  if (exchange.standing.standing !== "Running") return { doing: "Settled" };
  const activity = exchange.activity;
  if (activity?.activity === "Whole") return { doing: "Whole" };
  if (!conversationExchangeBegun(exchange)) return { doing: "Unbegun" };
  const last = conversationExchangeParts(exchange).at(-1);
  if (last?.part === "Text") return { doing: "Text" };
  if (last?.part === "Work" && activity?.activity !== "Writing")
    return { doing: "Work", activity };
  return { doing: "Unnamed" };
}

export type ConversationIndicator =
  | { readonly indicator: "None" }
  | { readonly indicator: "Engine" }
  | { readonly indicator: "Exchange"; readonly id: string };

function conversationExchangeOut(exchange: ConversationExchange): boolean {
  return (
    exchange.standing.standing === "Running" &&
    !conversationExchangeQuiet(exchange)
  );
}

export function conversationIndicator(
  exchanges: readonly ConversationExchange[],
  engine: { readonly drawn: boolean; readonly sending: boolean },
): ConversationIndicator {
  const out = exchanges.filter(conversationExchangeOut);
  const moving = out.find(conversationExchangeBegun) ?? out[0];
  if (moving !== undefined) return { indicator: "Exchange", id: moving.id };
  const stopped = exchanges.at(-1)?.standing.standing === "Stopped";
  return engine.drawn && engine.sending && !stopped
    ? { indicator: "Engine" }
    : { indicator: "None" };
}

export function conversationExchangeNamed(
  exchange: ConversationExchange,
): string {
  return exchange.turn ?? exchange.id;
}

export function conversationIndicatedNamed(
  exchanges: readonly ConversationExchange[],
  indicator: ConversationIndicator,
): string | undefined {
  if (indicator.indicator !== "Exchange") return undefined;
  const moving = exchanges.find((exchange) => exchange.id === indicator.id);
  return moving === undefined ? undefined : conversationExchangeNamed(moving);
}

export function conversationTurnStoppable(
  exchanges: readonly ConversationExchange[],
  indicator: ConversationIndicator,
): string | undefined {
  if (indicator.indicator !== "Exchange") return undefined;
  return exchanges.find((exchange) => exchange.id === indicator.id)?.turn;
}

export function conversationTextRestored(kept: string, typed: string): string {
  return typed.trim().length === 0 ? kept : `${kept}\n\n${typed}`;
}

export interface ConversationBox {
  readonly text: string;
  readonly back: string | undefined;
}

export function conversationBoxRestored(
  box: ConversationBox,
  kept: string,
): ConversationBox & { readonly back: string } {
  const before =
    box.back !== undefined &&
    (box.text === box.back || box.text.startsWith(`${box.back}\n\n`))
      ? box.back
      : undefined;
  const back = before === undefined ? kept : `${before}\n\n${kept}`;
  const typed = before === undefined ? box.text : box.text.slice(before.length);
  return { text: conversationTextRestored(back, typed.trimStart()), back };
}

export function conversationExchangeSent(
  sent: ThreadSending,
): ConversationExchange {
  return {
    id: sent.turn,
    turn: sent.turn,
    ask: conversationAskMessage(sent.text),
    work: [],
    standing: { standing: "Running", state: "Queued" },
    before: [],
  };
}

export function conversationExchangesWithSent(
  exchanges: readonly ConversationExchange[],
  sent: readonly ConversationExchange[],
): readonly ConversationExchange[] {
  const unlisted = sent.filter(
    (one) => !exchanges.some((exchange) => exchange.turn === one.turn),
  );
  return unlisted.length === 0 ? exchanges : [...exchanges, ...unlisted];
}

const conversationStoppedMade = new WeakMap<
  ConversationExchange,
  ConversationExchange
>();

function conversationExchangeStopped(
  exchange: ConversationExchange,
): ConversationExchange {
  const made = conversationStoppedMade.get(exchange);
  if (made !== undefined) return made;
  const stopped: ConversationExchangeSaying = {
    ...exchange,
    standing: { standing: "Stopped" },
  };
  delete stopped.activity;
  conversationStoppedMade.set(exchange, stopped);
  return stopped;
}

export function conversationExchangesStopped(
  exchanges: readonly ConversationExchange[],
  stopped: ReadonlySet<string>,
): readonly ConversationExchange[] {
  const pressed = (exchange: ConversationExchange): boolean =>
    exchange.standing.standing === "Running" &&
    exchange.turn !== undefined &&
    stopped.has(exchange.turn);
  if (!exchanges.some(pressed)) return exchanges;
  return exchanges.map((exchange) =>
    pressed(exchange) ? conversationExchangeStopped(exchange) : exchange,
  );
}

interface ConversationStood {
  readonly work: readonly ConversationStep[];
  readonly answer: string | undefined;
  readonly whole: boolean;
}

export interface ConversationWatched {
  readonly out: ReadonlySet<string>;
  readonly stood: ReadonlyMap<string, ConversationStood>;
}

export const conversationWatchedNothing: ConversationWatched = {
  out: new Set(),
  stood: new Map(),
};

export function conversationWatchedWith(
  watched: ConversationWatched,
  exchanges: readonly ConversationExchange[],
  shown: boolean,
  joined: readonly string[] = [],
): ConversationWatched {
  const out = new Set<string>();
  const stood = new Map<string, ConversationStood>();
  for (const { turn, standing, work, answer } of exchanges) {
    if (turn === undefined) continue;
    if (standing.standing === "Running") out.add(turn);
    if (standing.standing !== "Stopped") continue;
    const before = watched.stood.get(turn);
    if (before !== undefined) stood.set(turn, before);
    else if (shown && watched.out.has(turn))
      stood.set(turn, { work, answer, whole: !joined.includes(turn) });
  }
  const same =
    out.size === watched.out.size &&
    stood.size === watched.stood.size &&
    [...out].every((turn) => watched.out.has(turn)) &&
    [...stood].every(([turn, held]) => watched.stood.get(turn) === held);
  return same ? watched : { out, stood };
}

const conversationStoodMade = new WeakMap<
  ConversationExchange,
  { readonly stood: ConversationStood; readonly made: ConversationExchange }
>();

function conversationWorkStood(
  stood: ConversationStood,
  work: readonly ConversationStep[],
): readonly ConversationStep[] {
  const calls = work.flatMap((step) =>
    step.step === "ToolCall" ? [step] : [],
  );
  let place = -1;
  let detailed = false;
  const read = stood.work.map((step) => {
    if (step.step !== "ToolCall") return step;
    place += 1;
    const placed = stood.whole ? calls[place] : undefined;
    const own =
      step.id === "" ? placed : calls.find((call) => call.id === step.id);
    if (own === undefined || own === step) return step;
    if (own.id === "" || own.name !== step.name) return step;
    detailed = true;
    return own;
  });
  return detailed ? read : stood.work;
}

function conversationExchangeStood(
  exchange: ConversationExchange,
  stood: ConversationStood,
): ConversationExchange {
  if (exchange.work === stood.work && exchange.answer === stood.answer)
    return exchange;
  const before = conversationStoodMade.get(exchange);
  if (before?.stood === stood) return before.made;
  const made: ConversationExchangeSaying = {
    ...exchange,
    work: conversationWorkStood(stood, exchange.work),
  };
  if (stood.answer === undefined) delete made.answer;
  else made.answer = stood.answer;
  conversationStoodMade.set(exchange, { stood, made });
  return made;
}

export function conversationExchangesStood(
  exchanges: readonly ConversationExchange[],
  watched: ConversationWatched,
): readonly ConversationExchange[] {
  if (watched.stood.size === 0) return exchanges;
  const read = exchanges.map((exchange) => {
    const stood =
      exchange.turn === undefined || exchange.standing.standing !== "Stopped"
        ? undefined
        : watched.stood.get(exchange.turn);
    return stood === undefined
      ? exchange
      : conversationExchangeStood(exchange, stood);
  });
  return read.every((exchange, at) => exchange === exchanges[at])
    ? exchanges
    : read;
}

export function conversationExchangesWaiting(
  exchanges: readonly ConversationExchange[],
): readonly ConversationExchange[] {
  return exchanges.map((exchange) =>
    exchange.standing.standing === "Running" &&
    exchange.standing.state === "Queued"
      ? { ...exchange, standing: { standing: "Running", state: "Waiting" } }
      : exchange,
  );
}
