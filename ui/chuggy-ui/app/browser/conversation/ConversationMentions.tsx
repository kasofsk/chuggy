import { ComposerPrimitive } from "@assistant-ui/react";
import { useMemo } from "react";
import type { ReactNode } from "react";

import {
  conversationMentionFiltered,
  conversationMentionFormatter,
  conversationMentionMatch,
  conversationMentionQuery,
} from "../../core/conversationMention.ts";
import type { ConversationMentionItem } from "../../core/conversationMention.ts";
import {
  ConversationTriggerItems,
  conversationTriggerListClass,
} from "./ConversationTriggerItems.tsx";

import "./conversation.css";

const conversationMentionChar = "@";

export function ConversationMentions(props: {
  readonly items: readonly ConversationMentionItem[];
}): ReactNode {
  const items = props.items;
  const adapter = useMemo(
    () => ({
      categories: () => [],
      categoryItems: () => [],
      search: (typed: string) =>
        conversationMentionFiltered(items, conversationMentionQuery(typed)),
    }),
    [items],
  );
  return (
    <ComposerPrimitive.Unstable_TriggerPopover
      char={conversationMentionChar}
      matcher={conversationMentionMatch}
      adapter={adapter}
      className={conversationTriggerListClass}
    >
      <ComposerPrimitive.Unstable_TriggerPopover.Directive
        formatter={conversationMentionFormatter}
      />
      <ConversationTriggerItems />
    </ComposerPrimitive.Unstable_TriggerPopover>
  );
}
