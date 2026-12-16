import { QueryClient } from "@tanstack/react-query";
import { act } from "@testing-library/react";
import { vi } from "vitest";

import { App } from "../app/browser/App.tsx";
import { apiFetch, sleepMs } from "../app/browser/ports.ts";
import { SessionProvider, sessionBegin } from "../app/browser/session.tsx";
import type { ConsoleStore } from "../app/browser/store.ts";
import {
  ConsoleStoreJoinedProvider,
  consoleStoreJoined,
} from "../app/browser/storeJoined.tsx";
import { apiPortsOver } from "../app/core/apiPorts.ts";
import {
  createSessionHolder,
  sessionRefreshTokenKey,
} from "../app/core/sessionHolder.ts";
import type { SessionHolder } from "../app/core/sessionHolder.ts";
import { renderCopied } from "./copied.tsx";
import { scriptedFetch, settled } from "./screenHarness.tsx";
import type { SentRequest } from "./screenHarness.tsx";
import {
  sessionHarness,
  sessionHarnessConfiguration,
} from "./sessionHolderHarness.ts";
import type { SessionHarness } from "./sessionHolderHarness.ts";

export const agreementStandingPath = "/agreements/v1/standing";
export const agreementSendPath = "/agreements/v1/agreements";

export interface AgreementMounted {
  readonly holder: SessionHolder;
  readonly harness: SessionHarness;
  readonly store: ConsoleStore;
  readonly sent: readonly SentRequest[];
}

export async function agreementMounted(
  answered: (request: SentRequest) => Response | Promise<Response>,
  configuration: Readonly<Record<string, unknown>> = { agreements: true },
): Promise<AgreementMounted> {
  const harness = sessionHarness();
  const sessionAnswer = harness.answer;
  harness.answer = (request) =>
    request === "/config.json"
      ? { ...sessionHarnessConfiguration, ...configuration }
      : sessionAnswer(request);
  harness.persistent.held.set(sessionRefreshTokenKey, "renew");
  const holder = createSessionHolder(harness.ports);
  const scripted = scriptedFetch(answered);
  vi.stubGlobal("fetch", scripted.fetch);
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const joined = consoleStoreJoined({
    ports: apiPortsOver(holder, apiFetch, sleepMs),
    client,
  });
  renderCopied(
    <SessionProvider holder={holder}>
      <ConsoleStoreJoinedProvider joined={joined}>
        <App queryClient={client} />
      </ConsoleStoreJoinedProvider>
    </SessionProvider>,
  );
  await act(() => sessionBegin(holder));
  await settled();
  return { holder, harness, store: joined.store, sent: scripted.sent };
}

export function agreementRequests(
  sent: readonly SentRequest[],
): readonly string[] {
  return sent
    .filter((request) => request.url.startsWith("/agreements/v1"))
    .map((request) => `${request.method} ${request.url}`);
}
