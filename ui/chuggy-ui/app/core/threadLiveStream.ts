import { endpointPath } from "../../../../src/contract/endpoints.ts";
import {
  nativeHttpRoutes,
  partitionPath,
} from "../../../../src/contract/http.ts";
import { parseThreadLiveEvent } from "../../../../src/contract/threadLive.ts";
import type { ThreadLiveStreamEvent } from "../../../../src/contract/threadLive.ts";

import { openStream, streamHeaders } from "./streamConnection.ts";
import type {
  StreamEnd,
  StreamHandle,
  StreamPorts,
} from "./streamConnection.ts";
import type { ThreadHome } from "./threadHome.ts";

export function threadLiveUrl(home: ThreadHome, session: string): string {
  return home.scope === "Project"
    ? `${partitionPath(home.partition)}/threads/${encodeURIComponent(session)}/live`
    : endpointPath(nativeHttpRoutes.chatThreadLive, {
        tenant: home.tenant,
        session,
      });
}

function threadLiveRefused(status: number): StreamEnd | undefined {
  return status === 401 || status === 403 || status === 404
    ? { stop: "Refused" }
    : undefined;
}

const threadLiveLadderSilent = {
  opening: (): void => undefined,
  waiting: (): void => undefined,
  stopped: (): void => undefined,
};

export function openThreadLiveStream(
  ports: StreamPorts,
  home: ThreadHome,
  session: string,
  onEvent: (event: ThreadLiveStreamEvent) => void,
): StreamHandle {
  return openStream(
    ports,
    {
      url: threadLiveUrl(home, session),
      headers: streamHeaders,
      refused: threadLiveRefused,
      cut: true,
      opened: () => undefined,
      frame: (frame) => {
        onEvent(
          parseThreadLiveEvent({
            event: frame.event,
            data: JSON.parse(frame.data) as unknown,
          }),
        );
      },
    },
    threadLiveLadderSilent,
  );
}
