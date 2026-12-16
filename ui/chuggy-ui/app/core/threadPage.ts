import type { ThreadResponse } from "../../../../src/contract/responses.ts";
import type { ThreadStanding } from "../../../../src/contract/rosters.ts";
import type { Copy } from "./copy.ts";
import { threadStandingLabel, threadTakesMessages } from "./threads.ts";

export type ThreadPageUnavailable =
  | { readonly unavailable: "Standing"; readonly standing: ThreadStanding }
  | { readonly unavailable: "NotMine" };

export function threadPageUnavailable(
  thread: Pick<ThreadResponse, "state" | "mine">,
): ThreadPageUnavailable | undefined {
  if (!threadTakesMessages(thread))
    return { unavailable: "Standing", standing: thread.state };
  return thread.mine ? undefined : { unavailable: "NotMine" };
}

export function threadPageUnavailableLine(
  unavailable: ThreadPageUnavailable,
): Copy {
  switch (unavailable.unavailable) {
    case "Standing":
      return {
        id: "chat-page-standing",
        args: { standing: threadStandingLabel(unavailable.standing) },
      };
    case "NotMine":
      return { id: "chat-page-not-mine" };
  }
}
