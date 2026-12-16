import type { ConversationExchange } from "../app/core/conversation.ts";

export function running(
  exchange: Partial<ConversationExchange>,
): ConversationExchange {
  return {
    id: "turn-1",
    turn: "turn-1",
    ask: { ask: "Message", text: "where does 41 stand" },
    work: [],
    standing: { standing: "Running", state: "Claimed" },
    before: [],
    ...exchange,
  };
}

export function moving(container: HTMLElement): readonly string[] {
  const named = (selector: string, name: string): readonly string[] =>
    Array.from(container.querySelectorAll(selector), () => name);
  return [
    ...named(".conversation-waiting-engine", "engine"),
    ...named(".conversation-writing .run-report-mark", "mark"),
    ...named(".conversation-meta .conversation-glyph-live", "glyph"),
    ...named(".conversation-work-line .conversation-glyph-live", "card"),
  ];
}
