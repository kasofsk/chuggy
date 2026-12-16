import type { SessionCapability } from "./agentSession.ts";
import { oidcPrincipal, type Principal } from "./principal.ts";
import type { TenantId } from "./projectStore.ts";
import type {
  WorkerPoolClients,
  WorkerPoolClientSecret,
} from "./workerPool.ts";
import {
  workerRunnerListed,
  type WorkerRunnerListed,
  type WorkerRunnerReleases,
} from "./workerRunnerRelease.ts";

export interface WorkerPoolSite {
  readonly issuer: string;
  readonly tokenUrl: string;
  readonly audience: string;
  readonly planeUrl: string;
  readonly registryHost?: string;
}

export interface ChatHostKey {
  readonly tenant: TenantId;
  readonly owner: Principal;
}

export interface ChatHostRegistration extends ChatHostKey {
  readonly clientId: string;
  readonly principal: Principal;
}

export interface ChatHostView {
  readonly id: string;
  readonly registeredAt: string;
  readonly polledAt?: string;
  readonly live: boolean;
  readonly runner?: WorkerRunnerListed;
  readonly sessionCapabilities?: readonly SessionCapability[];
}

export type ChatHostWritten =
  | { readonly written: "Registered"; readonly replaced?: string }
  | { readonly written: "NotFound" };

export interface ChatHostRegistry {
  clientOf(key: ChatHostKey): Promise<string | undefined>;
  register(registration: ChatHostRegistration): Promise<ChatHostWritten>;
  deregister(key: ChatHostKey, clientId: string): Promise<boolean>;
  host(key: ChatHostKey): Promise<ChatHostView | undefined>;
}

export interface ChatHostPorts {
  readonly registry: ChatHostRegistry;
  readonly clients: WorkerPoolClients;
  readonly clientId: () => string;
}

export interface ChatHostCredentials
  extends Omit<WorkerPoolSite, "issuer">, WorkerPoolClientSecret {
  readonly tenant: TenantId;
  readonly owner: Principal;
}

export type ChatHostRegisteredAt =
  | { readonly result: "NotFound" }
  | { readonly result: "Registered"; readonly value: WorkerPoolClientSecret };

export async function chatHostRegisteredAt(
  key: ChatHostKey,
  issuer: string,
  ports: ChatHostPorts,
): Promise<ChatHostRegisteredAt> {
  const minted = await ports.clients.create(ports.clientId());
  let written: ChatHostWritten;
  try {
    written = await ports.registry.register({
      ...key,
      clientId: minted.clientId,
      principal: oidcPrincipal(issuer, minted.clientId),
    });
  } catch (failure) {
    await ports.clients.remove(minted.clientId).catch(() => undefined);
    throw failure;
  }
  if (written.written === "NotFound") {
    await ports.clients.remove(minted.clientId);
    return { result: "NotFound" };
  }
  if (written.replaced !== undefined)
    await ports.clients.remove(written.replaced).catch(() => undefined);
  return { result: "Registered", value: minted };
}

export type ChatHostDeregistered = "Deregistered" | "NotFound";

export async function chatHostDeregisteredAt(
  key: ChatHostKey,
  ports: ChatHostPorts,
): Promise<ChatHostDeregistered> {
  const clientId = await ports.registry.clientOf(key);
  if (clientId === undefined) return "NotFound";
  await ports.clients.remove(clientId);
  return (await ports.registry.deregister(key, clientId))
    ? "Deregistered"
    : "NotFound";
}

export function chatHostCredentialsOf(
  key: ChatHostKey,
  site: WorkerPoolSite,
  minted: WorkerPoolClientSecret,
): ChatHostCredentials {
  return {
    tenant: key.tenant,
    owner: key.owner,
    tokenUrl: site.tokenUrl,
    audience: site.audience,
    planeUrl: site.planeUrl,
    ...(site.registryHost === undefined
      ? {}
      : { registryHost: site.registryHost }),
    clientId: minted.clientId,
    clientSecret: minted.clientSecret,
  };
}

export type ChatHostRead =
  | { readonly result: "NotFound" }
  | { readonly result: "Found"; readonly value: ChatHostView };

export async function chatHostRead(
  registry: ChatHostRegistry,
  releases: WorkerRunnerReleases,
  key: ChatHostKey,
): Promise<ChatHostRead> {
  const found = await registry.host(key);
  if (found === undefined) return { result: "NotFound" };
  const { runner, ...view } = found;
  const listed = workerRunnerListed(releases, runner);
  return {
    result: "Found",
    value: listed === undefined ? view : { ...view, runner: listed },
  };
}
