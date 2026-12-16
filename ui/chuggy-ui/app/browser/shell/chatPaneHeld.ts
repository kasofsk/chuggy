import { chatPaneHoldState, chatPaneYielded } from "../../core/chatPane.ts";
import type { ChatPaneState } from "../../core/chatPane.ts";
import { useConsoleDispatch, useConsoleSelector } from "../store.ts";
import { chatPaneHoldOf, chatPaneMoved } from "./chatPanes.ts";
import { useViewportAtLeastEm, viewportTwoColumnEm } from "./viewport.ts";

interface ChatPaneHeld {
  readonly state: ChatPaneState;
  readonly twoColumn: boolean;
  readonly moveTo: (next: ChatPaneState) => void;
}

export function useChatPane(): ChatPaneHeld {
  const twoColumn = useViewportAtLeastEm(viewportTwoColumnEm);
  const hold = useConsoleSelector(chatPaneHoldOf);
  const dispatch = useConsoleDispatch();
  return {
    state: chatPaneHoldState(hold, twoColumn),
    twoColumn,
    moveTo: (next) => {
      dispatch(chatPaneMoved(next, twoColumn));
    },
  };
}

export function useChatPaneYields(): () => void {
  const held = useChatPane();
  return () => {
    const yielded = chatPaneYielded(held.state, held.twoColumn);
    if (yielded !== held.state) held.moveTo(yielded);
  };
}
