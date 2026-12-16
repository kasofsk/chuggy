import { useEffect, useMemo, useRef, useState } from "react";

import type { ConversationTurn } from "../../core/conversation.ts";
import {
  conversationLiveHeard,
  conversationLiveKept,
  conversationLiveNothing,
  conversationTurnsSettled,
} from "../../core/conversationLive.ts";
import type {
  ConversationLiveHeld,
  ConversationLiveKnown,
} from "../../core/conversationLive.ts";
import { threadHomeFromNamed, threadHomeNamed } from "../../core/threadHome.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import { openThreadLiveStream } from "../../core/threadLiveStream.ts";
import { useSessionGeneration } from "../session.tsx";
import { useStreamPorts } from "../stream.tsx";

export function useThreadLive(read: {
  readonly home: ThreadHome;
  readonly session: string;
  readonly open: boolean;
  readonly turns: readonly ConversationTurn[];
  readonly reached: boolean;
  readonly known: ConversationLiveKnown;
  readonly stopping: ReadonlySet<string>;
  readonly takenBack: number;
}): ConversationLiveHeld {
  const ports = useStreamPorts();
  const generation = useSessionGeneration();
  const heard = useRef(conversationLiveNothing);
  const settled = useRef<ReadonlySet<string>>(new Set());
  const frame = useRef<number | undefined>(undefined);
  const [held, setHeld] = useState(conversationLiveNothing);
  const named = threadHomeNamed(read.home);
  const { session, open, turns, reached, stopping, takenBack } = read;
  const kept = conversationLiveKept(held, turns, reached, read.known);
  if (kept !== held) setHeld(kept);
  const over = useMemo(
    () => new Set([...conversationTurnsSettled(turns), ...stopping]),
    [turns, stopping],
  );
  useEffect(() => {
    settled.current = over;
    heard.current = conversationLiveKept(
      heard.current,
      turns,
      reached,
      read.known,
    );
  });
  useEffect(
    () => () => {
      if (frame.current !== undefined) cancelAnimationFrame(frame.current);
      frame.current = undefined;
    },
    [],
  );
  useEffect(() => {
    if (!open) return;
    const opened = openThreadLiveStream(
      ports,
      threadHomeFromNamed(named),
      session,
      (event) => {
        const next = conversationLiveHeard(
          heard.current,
          event,
          settled.current,
        );
        if (next === heard.current) return;
        heard.current = next;
        frame.current ??= requestAnimationFrame(() => {
          frame.current = undefined;
          setHeld(heard.current);
        });
      },
    );
    return () => {
      opened.stop();
    };
  }, [ports, generation, named, session, open, takenBack]);
  return kept;
}
