/** The shell mounted over an inbox screen's doubles, so a case reads the bar's badge and the list as one value. */

import { QueryClient } from "@tanstack/react-query";
import { beforeEach, vi } from "vitest";

import type { ReactNode } from "react";

import type { InboxEntryResponse } from "../../../src/contract/responses.ts";
import { InboxScreen } from "../app/browser/Inbox.tsx";
import { Shell } from "../app/browser/Shell.tsx";
import { renderCopied } from "./copied.tsx";
import {
  answer,
  apiDouble,
  openedStream,
  operationAt,
  ScreenHarness,
  screenCleanedEach,
} from "./screenHarness.tsx";
import { inboxAsked, inboxBody } from "./inboxFixture.ts";
import { projectPartition } from "./projectFixture.ts";
import { resizeObserverStubbed } from "./resizeObserver.ts";
import { viewportAtEm, viewportDeskEm } from "./viewport.ts";

/** Each case over stubbed observers, with nothing it drew or stubbed left
 * after it. */
export function inboxShellEachCase(): void {
  beforeEach(resizeObserverStubbed);
  screenCleanedEach();
}

/** The inbox of the suites' project, which the shell's outlet draws. */
export function inboxOutlet(): ReactNode {
  return <InboxScreen partition={projectPartition} />;
}

/** The routes a mounted shell reads, the inbox answering what `inbox` holds or failing where it is `undefined`. */
export function inboxShellServed(
  inbox: () => readonly InboxEntryResponse[] | undefined,
) {
  return (url: string): Response => {
    if (inboxAsked(url)) {
      const entries = inbox();
      return entries === undefined
        ? answer({ error: { code: "InternalError", message: "fault" } }, 500)
        : answer(inboxBody(entries));
    }
    if (url.includes("/executions")) return answer({ executions: [] });
    if (url.includes("/tenants/"))
      return answer({ partition: projectPartition, sequence: 9, tickets: [] });
    return answer({
      projects: [{ ...projectPartition, name: projectPartition.project }],
    });
  };
}

/** The shell at the suites' project, over an API answering as `route` does. */
export function inboxShellMounted(route: (url: string) => Response): {
  readonly api: ReturnType<typeof apiDouble>;
  readonly server: ReturnType<typeof openedStream>;
} {
  const api = apiDouble({ operation: operationAt("Pending"), route });
  viewportAtEm(viewportDeskEm);
  vi.stubGlobal("fetch", api.fetch);
  const server = openedStream();
  renderCopied(
    <ScreenHarness
      partition={projectPartition}
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
      transport={server.ports.fetch}
    >
      <Shell partition={projectPartition} />
    </ScreenHarness>,
  );
  return { api, server };
}
