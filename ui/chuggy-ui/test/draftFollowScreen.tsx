import { fireEvent, screen } from "@testing-library/react";
import type { ReactNode } from "react";

import type { DraftResponse } from "../../../src/contract/responses.ts";
import { useDraftSavedBeforeSend } from "../app/browser/editor/draftSaveBeforeSend.tsx";
import { copyTextEn } from "../app/copy/catalog.ts";
import { draftFollowBehindSentence } from "../app/core/draftFollow.ts";
import { settled, turned } from "./screenHarness.tsx";
import { frame } from "./streamDouble.ts";
import type { StreamServer } from "./streamDouble.ts";
import { disclosed } from "./creationMore.ts";

export async function followArrives(
  server: StreamServer,
  draft: DraftResponse,
): Promise<void> {
  await turned(() => {
    server.push(
      frame("Draft", String(draft.authoringVersion), {
        version: 1,
        resource: String(draft.ticket),
        representation: draft,
      }),
    );
  });
  await settled();
}

export function followTitle(): HTMLInputElement {
  return disclosed(() =>
    screen.getByPlaceholderText<HTMLInputElement>("what this ticket is called"),
  );
}

export function followRetitled(value: string): void {
  fireEvent.change(followTitle(), { target: { value } });
}

export function followBehind(): HTMLElement | null {
  return screen.queryByText(copyTextEn(draftFollowBehindSentence(12)));
}

export const followSendsAsked: boolean[] = [];

export function FollowSendProbe(): ReactNode {
  const saved = useDraftSavedBeforeSend();
  return (
    <button
      type="button"
      onClick={() => {
        void Promise.resolve(saved()).then((answered) => {
          followSendsAsked.push(answered);
        });
      }}
    >
      probe send
    </button>
  );
}
