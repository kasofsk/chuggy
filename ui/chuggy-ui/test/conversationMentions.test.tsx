import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { afterEach, beforeEach, expect, test, vi } from "vitest";

import { copyTextEn } from "../app/copy/catalog.ts";
import { Conversation } from "../app/browser/conversation/Conversation.tsx";
import type {
  ConversationComposerProps,
  ConversationSent,
} from "../app/browser/conversation/Conversation.tsx";
import { conversationMentionItem } from "../app/core/conversationMention.ts";
import type { ConversationExchange } from "../app/core/conversation.ts";
import type { TicketResponse } from "../../../src/contract/responses.ts";
import { resizeObserverStubbed } from "./resizeObserver.ts";
import { elementScrollToStubbed } from "./scrolling.ts";
import { composerTyped } from "./composerTyped.ts";

function ticketOf(ticket: number, title: string): TicketResponse {
  return {
    ticket,
    title,
    revision: 1,
    phase: "Work",
    sequence: 1,
    changedAt: "2026-09-11T00:00:00.000Z",
    revokedDependencies: [],
    openDependencies: [],
  };
}

const offered = [
  ticketOf(15, "Fix the thing"),
  ticketOf(16, "Ship the console"),
].map((ticket) => conversationMentionItem(ticket, copyTextEn));

const answered: ConversationExchange = {
  id: "x1",
  ask: { ask: "Message", text: "what did it say" },
  work: [],
  standing: { standing: "Answered" },
  before: [],
  answer: "done",
};

function composerBare(): ConversationComposerProps {
  return {
    takes: true,
    charsMax: 200,
    onSend: vi.fn(() => Promise.resolve<ConversationSent>("Sent")),
  };
}

function composerOf(): ConversationComposerProps {
  return { ...composerBare(), mentions: offered };
}

beforeEach(() => {
  resizeObserverStubbed();
  elementScrollToStubbed();
});
afterEach(cleanup);

function mentioned(): readonly string[] {
  return screen.queryAllByRole("option").map((item) => item.textContent ?? "");
}

test("an address with no list offered opens nothing at all", async () => {
  renderCopied(
    <Conversation
      exchanges={[answered]}
      composer={composerBare()}
      empty="No conversation"
    />,
  );
  await composerTyped("@");
  expect(mentioned()).toHaveLength(0);
});

test("an address offers every ticket, and typing the kind still offers them", async () => {
  renderCopied(
    <Conversation
      exchanges={[answered]}
      composer={composerOf()}
      empty="No conversation"
    />,
  );
  await composerTyped("@");
  await waitFor(() => {
    expect(mentioned().length).toBe(2);
  });
  await composerTyped("@ticket");
  await waitFor(() => {
    expect(mentioned().length).toBe(2);
  });
});

test("a query runs over the space after the kind, by number and by title", async () => {
  renderCopied(
    <Conversation
      exchanges={[answered]}
      composer={composerOf()}
      empty="No conversation"
    />,
  );
  await composerTyped("@ticket 15");
  await waitFor(() => {
    expect(mentioned().join(" ")).toContain("#15");
  });
  expect(mentioned().join(" ")).not.toContain("#16");

  await composerTyped("@ticket ship the console");
  await waitFor(() => {
    expect(mentioned().join(" ")).toContain("#16");
  });
  expect(mentioned().join(" ")).not.toContain("#15");
});

test("picking a ticket writes the form the agent is asked for", async () => {
  renderCopied(
    <Conversation
      exchanges={[answered]}
      composer={composerOf()}
      empty="No conversation"
    />,
  );
  const box = await composerTyped("see @ticket 15");
  await waitFor(() => {
    expect(mentioned().join(" ")).toContain("#15");
  });
  const pick = screen
    .queryAllByRole("option")
    .find((item) => (item.textContent ?? "").startsWith("#15"));
  if (pick === undefined) throw new Error("expected ticket 15 to be offered");
  fireEvent.click(pick);

  await waitFor(() => {
    expect(box.value).toContain("[[ticket:15]]");
  });
  expect(box.value.startsWith("see ")).toBe(true);
});
