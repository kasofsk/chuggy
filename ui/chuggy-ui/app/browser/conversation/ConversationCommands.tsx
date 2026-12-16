import { ComposerPrimitive } from "@assistant-ui/react";
import { useCallback, useMemo } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  conversationCommandChar,
  conversationCommandFiltered,
  conversationCommandMatch,
  conversationCommandPicked,
} from "../../core/conversationCommand.ts";
import type { ConversationCommandName } from "../../core/conversationCommand.ts";
import {
  ConversationTriggerItems,
  conversationTriggerListClass,
} from "./ConversationTriggerItems.tsx";

import "./conversation.css";

export function ConversationCommandsOffered(props: {
  readonly offered: readonly ConversationCommandName[];
  readonly onCommand: (name: ConversationCommandName) => void;
}): ReactNode {
  const text = useCopyText();
  const { offered, onCommand } = props;
  const adapter = useMemo(
    () => ({
      categories: () => [],
      categoryItems: () => [],
      search: (typed: string) =>
        conversationCommandFiltered(offered, typed, text),
    }),
    [offered, text],
  );
  const matcher = useCallback(
    (text: string, triggerChar: string, cursorPosition: number) =>
      conversationCommandMatch(offered, text, triggerChar, cursorPosition),
    [offered],
  );
  return (
    <ComposerPrimitive.Unstable_TriggerPopover
      char={conversationCommandChar}
      matcher={matcher}
      adapter={adapter}
      className={conversationTriggerListClass}
    >
      <ComposerPrimitive.Unstable_TriggerPopover.Action
        removeOnExecute
        onExecute={(item) => {
          const name = conversationCommandPicked(offered, item);
          if (name !== undefined) onCommand(name);
        }}
      />
      <ConversationTriggerItems />
    </ComposerPrimitive.Unstable_TriggerPopover>
  );
}
