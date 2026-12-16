import type { Copy, CopyText } from "./copy.ts";

export const conversationCommandNames = ["status", "usage", "clear"] as const;

export type ConversationCommandName = (typeof conversationCommandNames)[number];

export const conversationCommandChar = "/";

export interface ConversationCommandItem {
  readonly id: ConversationCommandName;
  readonly type: "command";
  readonly label: string;
  readonly description: string;
}

function conversationCommandDescription(name: ConversationCommandName): Copy {
  switch (name) {
    case "status":
      return { id: "chat-command-status" };
    case "usage":
      return { id: "chat-command-usage" };
    case "clear":
      return { id: "chat-command-clear" };
  }
}

export function conversationCommandLabel(
  name: ConversationCommandName,
): string {
  return `${conversationCommandChar}${name}`;
}

export function conversationCommandItem(
  name: ConversationCommandName,
  text: CopyText,
): ConversationCommandItem {
  return {
    id: name,
    type: "command",
    label: conversationCommandLabel(name),
    description: text(conversationCommandDescription(name)),
  };
}

function conversationCommandNamesFiltered(
  offered: readonly ConversationCommandName[],
  query: string,
): readonly ConversationCommandName[] {
  const lowered = query.toLowerCase();
  return offered.filter((name) => name.startsWith(lowered));
}

export function conversationCommandFiltered(
  offered: readonly ConversationCommandName[],
  query: string,
  text: CopyText,
): readonly ConversationCommandItem[] {
  return conversationCommandNamesFiltered(offered, query).map((name) =>
    conversationCommandItem(name, text),
  );
}

export interface ConversationCommandMatch {
  readonly query: string;
  readonly offset: number;
  readonly endOffset: number;
}

export function conversationCommandMatch(
  offered: readonly ConversationCommandName[],
  text: string,
  triggerChar: string,
  cursorPosition: number,
): ConversationCommandMatch | null {
  if (!text.startsWith(triggerChar)) return null;
  if (cursorPosition < triggerChar.length) return null;
  const query = text.slice(triggerChar.length);
  if (/\s/u.test(query)) return null;
  if (conversationCommandNamesFiltered(offered, query).length === 0)
    return null;
  return { query, offset: 0, endOffset: text.length };
}

export function conversationCommandTyped(
  offered: readonly ConversationCommandName[],
  text: string,
): ConversationCommandName | undefined {
  const trimmed = text.trim().toLowerCase();
  return offered.find((name) => trimmed === conversationCommandLabel(name));
}

export function conversationCommandPicked(
  offered: readonly ConversationCommandName[],
  item: { readonly id: string },
): ConversationCommandName | undefined {
  return offered.find((name) => name === item.id);
}
