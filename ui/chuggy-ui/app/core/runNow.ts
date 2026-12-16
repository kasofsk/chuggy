import type {
  ExecutionResponse,
  ExecutionSummary,
} from "../../../../src/contract/responses.ts";
import type {
  ConversationArgument,
  ConversationBlock,
} from "./conversation.ts";
import { conversationArgumentSummary } from "./conversation.ts";
import type { Copy } from "./copy.ts";
import type { RunTranscriptReading } from "./runTranscript.ts";
import { executionStarting } from "./ticketLedger.ts";

export type RunNowAttempt = ExecutionResponse["attempts"][number];

export interface RunNowNote {
  readonly text: string;
  readonly at: string | undefined;
}

export interface RunNowCall {
  readonly name: string;
  readonly argument: ConversationArgument;
  readonly at: string | undefined;
}

export interface RunNow {
  readonly note: RunNowNote | undefined;
  readonly call: RunNowCall | undefined;
}

export function runNowAttemptLive(attempt: RunNowAttempt): boolean {
  return attempt.state === "Placing" || attempt.state === "Running";
}

export function runNowAttempt(
  execution: ExecutionResponse,
): RunNowAttempt | undefined {
  const byNumber = [...execution.attempts].sort(
    (left, right) => left.number - right.number,
  );
  return byNumber.filter(runNowAttemptLive).at(-1) ?? byNumber.at(-1);
}

export function runNowStatus(execution: ExecutionSummary): Copy {
  return executionStarting(execution)
    ? { id: "ticket-verdict-starting" }
    : { id: "ticket-verdict-running" };
}

interface RunNowWalk {
  readonly notes: RunNowNote[];
  readonly calls: Map<string, RunNowCall>;
}

function runNowBlock(
  walk: RunNowWalk,
  block: ConversationBlock,
  assistant: boolean,
  at: string | undefined,
): void {
  switch (block.block) {
    case "Text": {
      const text = block.text.replace(/\s+/gu, " ").trim();
      if (assistant && text.length > 0) walk.notes.push({ text, at });
      return;
    }
    case "ToolUse":
      walk.calls.set(block.id, {
        name: block.name,
        argument: conversationArgumentSummary(block.input),
        at,
      });
      return;
    case "ToolResult":
      walk.calls.delete(block.toolUse);
      return;
    case "Thinking":
    case "Other":
    case "Capped":
      return;
  }
}

export function runNowOf(reading: RunTranscriptReading, live: boolean): RunNow {
  const walk: RunNowWalk = { notes: [], calls: new Map() };
  for (const item of reading.items) {
    if (item.item !== "Entry") continue;
    const entry = item.entry;
    for (const block of entry.blocks)
      runNowBlock(walk, block, entry.role === "Assistant", entry.at);
  }
  return {
    note: walk.notes.at(-1),
    call: live ? [...walk.calls.values()].at(-1) : undefined,
  };
}
