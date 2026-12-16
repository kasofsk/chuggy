import type { AccessCallerTenant } from "../../../../src/contract/accessPlane.ts";

import { apiCallerAccount, apiCallerTenants } from "./accessRoutes.ts";
import { apiPortsOver } from "./apiPorts.ts";
import type { ApiFailure, ApiPorts } from "./apiRequest.ts";
import {
  consoleConfigurationPath,
  parseConsoleConfiguration,
} from "./configuration.ts";
import {
  createSessionHolder,
  FetchJsonError,
  fetchJsonThrough,
} from "./sessionHolder.ts";
import type { SessionHolder, SessionHolderPorts } from "./sessionHolder.ts";
import type { SetupPorts } from "./setupPorts.ts";
import {
  setupClientId,
  setupRedirectUri,
  setupScopes,
} from "./setupProgram.ts";
import { setupTokenStore } from "./setupStore.ts";
import type { SetupTokenStore } from "./setupStore.ts";

export const setupFetchTimeoutMs = 15_000;

export const setupRetryDelayMsMax = 5_000;

const setupRefusalStatusMin = 400;
const setupRefusalStatusMax = 500;

export interface SetupAgreement {
  asked: boolean;
}

export type SetupTokenAsked = "Unasked" | "Answered" | "Refused" | "Unanswered";

export interface SetupSessionOpened {
  readonly site: string;
  readonly holder: SessionHolder;
  readonly api: ApiPorts;
  readonly store: SetupTokenStore;
  readonly configured: () => boolean;
  readonly tokenAsked: () => SetupTokenAsked;
  readonly authorize: () => string | undefined;
  readonly agreement: SetupAgreement;
}

interface SetupSessionNotes {
  configured: boolean;
  tokenAsked: SetupTokenAsked;
  authorize: string | undefined;
}

function setupTokenFault(failure: unknown): SetupTokenAsked {
  if (!(failure instanceof FetchJsonError)) return "Unanswered";
  const fault = failure.fault;
  if (fault.fault !== "Status") return "Unanswered";
  return fault.status >= setupRefusalStatusMin &&
    fault.status < setupRefusalStatusMax
    ? "Refused"
    : "Unanswered";
}

function setupMemory(): SessionHolderPorts["transient"] {
  const held = new Map<string, string>();
  return {
    read: (key) => held.get(key) ?? null,
    write: (key, value) => {
      held.set(key, value);
    },
    remove: (key) => {
      held.delete(key);
    },
  };
}

const setupGrantField = "grant_type";

function setupFetchJson(
  ports: SetupPorts,
  site: string,
  port: number | undefined,
  held: { readonly notes: SetupSessionNotes; readonly store: SetupTokenStore },
): SessionHolderPorts["fetchJson"] {
  const notes = held.notes;
  return async (request) => {
    if (typeof request !== "string") {
      if (new URLSearchParams(request.body).has(setupGrantField))
        held.store.roomed();
      try {
        const answered = await fetchJsonThrough(ports.fetchJson, request);
        notes.tokenAsked = "Answered";
        return answered;
      } catch (failure: unknown) {
        notes.tokenAsked = setupTokenFault(failure);
        throw failure;
      }
    }
    if (request !== consoleConfigurationPath)
      return fetchJsonThrough(ports.fetchJson, request);
    const configuration = parseConsoleConfiguration(
      await fetchJsonThrough(ports.fetchJson, `${site}${request}`),
    );
    notes.configured = true;
    return {
      issuer: configuration.issuer,
      audience: configuration.audience,
      clientId: setupClientId,
      redirectUri: setupRedirectUri(port),
      scopes: [...setupScopes],
    };
  };
}

export function setupSessionOpened(
  ports: SetupPorts,
  site: string,
  held: string | undefined,
  port: number | undefined,
): SetupSessionOpened {
  const notes: SetupSessionNotes = {
    configured: false,
    tokenAsked: "Unasked",
    authorize: undefined,
  };
  const store = setupTokenStore(ports.store, site, held);
  const holder = createSessionHolder({
    nowMs: ports.nowMs,
    sleepMs: (ms) => ports.sleepMs(ms),
    fetchJson: setupFetchJson(ports, site, port, { notes, store }),
    persistent: store,
    transient: setupMemory(),
    digest: ports.digest,
    drawBytes: ports.drawBytes,
    redirect: (url) => {
      notes.authorize = url;
    },
  });
  const api = apiPortsOver(
    holder,
    (path, init) => ports.apiFetch(`${site}${path}`, init),
    (ms, signal) => ports.sleepMs(Math.min(ms, setupRetryDelayMsMax), signal),
  );
  return {
    site,
    holder,
    api,
    store,
    configured: () => notes.configured,
    tokenAsked: () => notes.tokenAsked,
    authorize: () => notes.authorize,
    agreement: { asked: false },
  };
}

export interface SetupWorkspacesAnswered {
  readonly tenants: readonly AccessCallerTenant[];
  readonly truncated: boolean;
}

export type SetupWorkspaces =
  | ({ readonly read: "Answered" } & SetupWorkspacesAnswered)
  | { readonly read: "Unread"; readonly outcome: ApiFailure["outcome"] };

export async function setupWorkspacesRead(
  opened: SetupSessionOpened,
): Promise<SetupWorkspaces> {
  const read = await apiCallerTenants(opened.api);
  if (read.outcome !== "Ok") return { read: "Unread", outcome: read.outcome };
  return {
    read: "Answered",
    tenants: read.value.tenants,
    truncated: read.value.truncated,
  };
}

export async function setupLoginRead(
  opened: SetupSessionOpened,
): Promise<string | undefined> {
  const read = await apiCallerAccount(opened.api);
  return read.outcome === "Ok" ? read.value.githubLogin : undefined;
}
