import type {
  AccountAgent,
  PersonalRunnerPriority,
} from "../contract/rosters.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { TaskIdentity } from "../domain/generated/modelTypes.ts";
import {
  chatHostCredentialsOf,
  chatHostDeregisteredAt,
  chatHostRead,
  chatHostRegisteredAt,
  type ChatHostCredentials,
  type ChatHostDeregistered,
  type ChatHostPorts,
  type ChatHostRead,
  type ChatHostRegistry,
  type WorkerPoolSite,
} from "./chatHostRegistration.ts";
import type { AgentAccountPause } from "./agentAccount.ts";
import { oidcPrincipal, type Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { ProjectId, TenantId } from "./projectStore.ts";
import type {
  WorkerPoolClients,
  WorkerPoolClientSecret,
} from "./workerPool.ts";
import {
  workerRunnerListed,
  type WorkerRunnerListed,
  type WorkerRunnerReleases,
} from "./workerRunnerRelease.ts";

export type WorkerPoolTokenWritten = "Minted" | "NotFound" | "LimitReached";

export type WorkerPoolTokenMinted =
  | { readonly result: "NotFound" }
  | { readonly result: "LimitReached" }
  | {
      readonly result: "Minted";
      readonly value: { readonly token: string; readonly expiresAtMs: number };
    };

export interface WorkerPoolTokenRequest {
  readonly lifetimeSecs: number;
}

export const workerPoolTokenLifetimeSecsMax = 3_600;

export interface PersonalRunnerKey {
  readonly tenant: TenantId;
  readonly owner: Principal;
}

export interface PersonalRunnerRegistration extends PersonalRunnerKey {
  readonly capabilities: readonly string[];
  readonly clientId: string;
  readonly principal: Principal;
}

export interface PersonalRunnerHeldView {
  readonly project: ProjectId;
  readonly ticket: number;
  readonly identity: TaskIdentity;
}

export interface PersonalRunnerView {
  readonly id: string;
  readonly capabilities: readonly string[];
  readonly registeredAt: string;
  readonly polledAt?: string;
  readonly live: boolean;
  readonly executionsLive: boolean;
  readonly runner?: WorkerRunnerListed;
  readonly held: readonly PersonalRunnerHeldView[];
  readonly heldTruncated: boolean;
}

export interface PersonalRunnerProjectView {
  readonly project: ProjectId;
  readonly priority: PersonalRunnerPriority;
  readonly waiting: number;
  readonly waitingTruncated: boolean;
}

export interface PersonalRunnerPauseView {
  readonly agent: AccountAgent;
  readonly pause: AgentAccountPause;
}

export interface PersonalRunnerOwnerView {
  readonly runners: readonly PersonalRunnerView[];
  readonly projects: readonly PersonalRunnerProjectView[];
  readonly pauses: readonly PersonalRunnerPauseView[];
}

export type PersonalRunnerWritten = "Registered" | "NotFound" | "LimitReached";

export type PersonalRunnerAllowed = "Allowed" | "NotFound" | "LimitReached";

export interface PersonalRunnerRegistry {
  clientsOf(key: PersonalRunnerKey): Promise<readonly string[]>;
  register(
    registration: PersonalRunnerRegistration,
  ): Promise<PersonalRunnerWritten>;
  deregister(key: PersonalRunnerKey, clientId: string): Promise<boolean>;
  runners(
    key: PersonalRunnerKey,
    readable: (project: ProjectId) => Promise<boolean>,
  ): Promise<PersonalRunnerOwnerView | undefined>;
  allow(
    key: PersonalRunnerKey,
    project: ProjectId,
    priority?: PersonalRunnerPriority,
  ): Promise<PersonalRunnerAllowed>;
  disallow(key: PersonalRunnerKey, project: ProjectId): Promise<boolean>;
}

export const allRegistrationTokenKinds = ["Runner", "ChatHost"] as const;
export type RegistrationTokenKind = (typeof allRegistrationTokenKinds)[number];

export interface PersonalRunnerTokenTerms {
  readonly tenant: TenantId;
  readonly mintedBy: Principal;
  readonly kind: RegistrationTokenKind;
}

export const personalRunnerTokensLiveMax = 4;

export interface PersonalRunnerRegistrationTokens {
  mint(
    tenant: TenantId,
    digest: string,
    expiresAtMs: number,
    mintedBy: Principal,
    kind: RegistrationTokenKind,
  ): Promise<WorkerPoolTokenWritten>;
  permitted(digest: string): Promise<PersonalRunnerTokenTerms | undefined>;
  consume(digest: string): Promise<PersonalRunnerTokenTerms | undefined>;
  restore(digest: string): Promise<boolean>;
}

export interface PersonalRunnerTokenMinting {
  readonly tokens: PersonalRunnerRegistrationTokens;
  readonly draw: () => string;
  readonly digest: (token: string) => string;
  readonly nowMs: () => number;
}

export interface PersonalRunnerPorts {
  readonly registry: PersonalRunnerRegistry;
  readonly chatHosts: ChatHostRegistry;
  readonly clients: WorkerPoolClients;
  readonly clientId: () => string;
}

function chatHostPortsOf(ports: PersonalRunnerPorts): ChatHostPorts {
  return {
    registry: ports.chatHosts,
    clients: ports.clients,
    clientId: ports.clientId,
  };
}

export interface PersonalRunnerCredentials
  extends Omit<WorkerPoolSite, "issuer">, WorkerPoolClientSecret {
  readonly tenant: TenantId;
  readonly owner: Principal;
  readonly capabilities: readonly string[];
}

export type PersonalRunnerRegisteredAt =
  | { readonly result: "NotFound" }
  | { readonly result: "LimitReached" }
  | { readonly result: "Registered"; readonly value: WorkerPoolClientSecret };

export async function personalRunnerRegisteredAt(
  key: PersonalRunnerKey,
  capabilities: readonly string[],
  issuer: string,
  ports: PersonalRunnerPorts,
): Promise<PersonalRunnerRegisteredAt> {
  const minted = await ports.clients.create(ports.clientId());
  let written: PersonalRunnerWritten;
  try {
    written = await ports.registry.register({
      ...key,
      capabilities,
      clientId: minted.clientId,
      principal: oidcPrincipal(issuer, minted.clientId),
    });
  } catch (failure) {
    await ports.clients.remove(minted.clientId).catch(() => undefined);
    throw failure;
  }
  if (written === "Registered") return { result: "Registered", value: minted };
  await ports.clients.remove(minted.clientId);
  return { result: written };
}

export type PersonalRunnerDeregistered = "Deregistered" | "NotFound";

export async function personalRunnerDeregisteredAt(
  key: PersonalRunnerKey,
  clientId: string,
  ports: PersonalRunnerPorts,
): Promise<PersonalRunnerDeregistered> {
  if (!(await ports.registry.clientsOf(key)).includes(clientId))
    return "NotFound";
  await ports.clients.remove(clientId);
  return (await ports.registry.deregister(key, clientId))
    ? "Deregistered"
    : "NotFound";
}

export async function personalRunnersDeregisteredAt(
  key: PersonalRunnerKey,
  ports: PersonalRunnerPorts,
): Promise<PersonalRunnerDeregistered> {
  const held = await ports.registry.clientsOf(key);
  if (held.length === 0) return "NotFound";
  for (const clientId of held) {
    await ports.clients.remove(clientId);
    await ports.registry.deregister(key, clientId);
  }
  return "Deregistered";
}

const millisecondsPerSecond = 1_000;

export async function personalRunnerTokenMint(
  access: ProjectAccess,
  minting: PersonalRunnerTokenMinting,
  principal: Principal,
  tenant: TenantId,
  request: WorkerPoolTokenRequest,
  kind: RegistrationTokenKind,
): Promise<WorkerPoolTokenMinted> {
  if (
    !Number.isSafeInteger(request.lifetimeSecs) ||
    request.lifetimeSecs < 1 ||
    request.lifetimeSecs > workerPoolTokenLifetimeSecsMax
  )
    throw new RangeError(
      "personal runner registration token lifetime is past its bound",
    );
  if (
    (await access.authorizeTenant(
      principal,
      tenant,
      "RegisterPersonalRunner",
    )) === undefined
  )
    return { result: "NotFound" };
  const token = minting.draw();
  const expiresAtMs =
    minting.nowMs() + request.lifetimeSecs * millisecondsPerSecond;
  const written = await minting.tokens.mint(
    tenant,
    minting.digest(token),
    expiresAtMs,
    principal,
    kind,
  );
  switch (written) {
    case "Minted":
      return { result: "Minted", value: { token, expiresAtMs } };
    case "NotFound":
      return { result: "NotFound" };
    case "LimitReached":
      return { result: "LimitReached" };
    default:
      return assertNever(written);
  }
}

export interface PersonalRunnerRedemption {
  readonly token: string;
  readonly capabilities: readonly string[];
}

export type PersonalRunnerTokenRedeemed =
  | { readonly result: "NotFound" }
  | { readonly result: "LimitReached" }
  | {
      readonly result: "Registered";
      readonly value: PersonalRunnerCredentials;
    }
  | {
      readonly result: "HostRegistered";
      readonly value: ChatHostCredentials;
    };

async function personalRunnerMinterPermitted(
  access: ProjectAccess,
  terms: PersonalRunnerTokenTerms,
): Promise<boolean> {
  return (
    (await access.authorizeTenant(
      terms.mintedBy,
      terms.tenant,
      "RegisterPersonalRunner",
    )) !== undefined
  );
}

function personalRunnerCredentialsOf(
  terms: PersonalRunnerTokenTerms,
  offered: PersonalRunnerRedemption,
  site: WorkerPoolSite,
  minted: WorkerPoolClientSecret,
): PersonalRunnerCredentials {
  return {
    tenant: terms.tenant,
    owner: terms.mintedBy,
    capabilities: offered.capabilities,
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

export async function personalRunnerTokenRedeem(
  access: ProjectAccess,
  minting: PersonalRunnerTokenMinting,
  ports: PersonalRunnerPorts,
  site: WorkerPoolSite,
  offered: PersonalRunnerRedemption,
): Promise<PersonalRunnerTokenRedeemed> {
  const digest = minting.digest(offered.token);
  const terms = await minting.tokens.permitted(digest);
  if (terms === undefined) return { result: "NotFound" };
  if (!(await personalRunnerMinterPermitted(access, terms)))
    return { result: "NotFound" };
  const spent = await minting.tokens.consume(digest);
  if (spent === undefined) return { result: "NotFound" };
  if (spent.kind === "ChatHost")
    return chatHostTokenRedeemed(minting, ports, site, digest, spent);
  let registered: PersonalRunnerRegisteredAt;
  try {
    registered = await personalRunnerRegisteredAt(
      { tenant: spent.tenant, owner: spent.mintedBy },
      offered.capabilities,
      site.issuer,
      ports,
    );
  } catch (failure) {
    await minting.tokens.restore(digest);
    throw failure;
  }
  switch (registered.result) {
    case "NotFound":
      return { result: "NotFound" };
    case "LimitReached":
      await minting.tokens.restore(digest);
      return { result: "LimitReached" };
    case "Registered":
      return {
        result: "Registered",
        value: personalRunnerCredentialsOf(
          spent,
          offered,
          site,
          registered.value,
        ),
      };
    default:
      return assertNever(registered);
  }
}

async function chatHostTokenRedeemed(
  minting: PersonalRunnerTokenMinting,
  ports: PersonalRunnerPorts,
  site: WorkerPoolSite,
  digest: string,
  spent: PersonalRunnerTokenTerms,
): Promise<PersonalRunnerTokenRedeemed> {
  const key = { tenant: spent.tenant, owner: spent.mintedBy };
  let registered;
  try {
    registered = await chatHostRegisteredAt(
      key,
      site.issuer,
      chatHostPortsOf(ports),
    );
  } catch (failure) {
    await minting.tokens.restore(digest);
    throw failure;
  }
  switch (registered.result) {
    case "NotFound":
      return { result: "NotFound" };
    case "Registered":
      return {
        result: "HostRegistered",
        value: chatHostCredentialsOf(key, site, registered.value),
      };
    default:
      return assertNever(registered);
  }
}

export type PersonalRunnerRead =
  | { readonly result: "NotFound" }
  | { readonly result: "Found"; readonly value: PersonalRunnerOwnerView };

export type PersonalRunnerDisallowed = "Removed" | "NotFound";

async function personalRunnerProjectAllowed(
  access: ProjectAccess,
  registry: PersonalRunnerRegistry,
  key: PersonalRunnerKey,
  project: ProjectId,
  priority: PersonalRunnerPriority | undefined,
): Promise<PersonalRunnerAllowed> {
  if (
    (await access.authorize(
      key.owner,
      { tenant: key.tenant, project },
      "Read",
    )) === undefined
  )
    return "NotFound";
  return registry.allow(key, project, priority);
}

async function personalRunnerMemberDeregistered(
  access: ProjectAccess,
  ports: PersonalRunnerPorts,
  issuer: string,
  caller: Principal,
  tenant: TenantId,
  subject: string,
): Promise<PersonalRunnerDeregistered> {
  const owner = oidcPrincipal(issuer, subject);
  if (
    owner !== caller &&
    (await access.authorizeTenant(caller, tenant, "AdministerTenant")) ===
      undefined
  )
    return "NotFound";
  return personalRunnersDeregisteredAt({ tenant, owner }, ports);
}

export interface PersonalRunnerService {
  mint(
    principal: Principal,
    tenant: TenantId,
    request: WorkerPoolTokenRequest,
  ): Promise<WorkerPoolTokenMinted>;
  mintChatHost(
    principal: Principal,
    tenant: TenantId,
    request: WorkerPoolTokenRequest,
  ): Promise<WorkerPoolTokenMinted>;
  chatHost(principal: Principal, tenant: TenantId): Promise<ChatHostRead>;
  deregisterChatHost(
    principal: Principal,
    tenant: TenantId,
  ): Promise<ChatHostDeregistered>;
  redeem(
    offered: PersonalRunnerRedemption,
  ): Promise<PersonalRunnerTokenRedeemed>;
  runners(principal: Principal, tenant: TenantId): Promise<PersonalRunnerRead>;
  permitted(principal: Principal, tenant: TenantId): Promise<boolean>;
  allow(
    principal: Principal,
    tenant: TenantId,
    project: ProjectId,
    priority?: PersonalRunnerPriority,
  ): Promise<PersonalRunnerAllowed>;
  disallow(
    principal: Principal,
    tenant: TenantId,
    project: ProjectId,
  ): Promise<PersonalRunnerDisallowed>;
  deregister(
    principal: Principal,
    tenant: TenantId,
  ): Promise<PersonalRunnerDeregistered>;
  deregisterRunner(
    principal: Principal,
    tenant: TenantId,
    runner: string,
  ): Promise<PersonalRunnerDeregistered>;
  deregisterMember(
    principal: Principal,
    tenant: TenantId,
    subject: string,
  ): Promise<PersonalRunnerDeregistered>;
}

async function personalRunnersListed(
  access: ProjectAccess,
  ports: PersonalRunnerPorts,
  releases: WorkerRunnerReleases,
  key: PersonalRunnerKey,
): Promise<PersonalRunnerRead> {
  const found = await ports.registry.runners(
    key,
    async (project) =>
      (await access.authorize(
        key.owner,
        { tenant: key.tenant, project },
        "Read",
      )) !== undefined,
  );
  if (found === undefined) return { result: "NotFound" };
  return {
    result: "Found",
    value: {
      ...found,
      runners: found.runners.map(({ runner, ...view }) => {
        const listed = workerRunnerListed(releases, runner);
        return listed === undefined ? view : { ...view, runner: listed };
      }),
    },
  };
}

export function personalRunnerService(input: {
  readonly access: ProjectAccess;
  readonly minting: PersonalRunnerTokenMinting;
  readonly ports: PersonalRunnerPorts;
  readonly site: WorkerPoolSite;
  readonly releases: WorkerRunnerReleases;
}): PersonalRunnerService {
  const { access, minting, ports, site, releases } = input;
  return {
    mint: (principal, tenant, request) =>
      personalRunnerTokenMint(
        access,
        minting,
        principal,
        tenant,
        request,
        "Runner",
      ),
    mintChatHost: (principal, tenant, request) =>
      personalRunnerTokenMint(
        access,
        minting,
        principal,
        tenant,
        request,
        "ChatHost",
      ),
    chatHost: (owner, tenant) =>
      chatHostRead(ports.chatHosts, releases, { tenant, owner }),
    deregisterChatHost: (owner, tenant) =>
      chatHostDeregisteredAt({ tenant, owner }, chatHostPortsOf(ports)),
    redeem: (offered) =>
      personalRunnerTokenRedeem(access, minting, ports, site, offered),
    runners: (owner, tenant) =>
      personalRunnersListed(access, ports, releases, { tenant, owner }),
    permitted: async (principal, tenant) =>
      (await access.authorizeTenant(
        principal,
        tenant,
        "RegisterPersonalRunner",
      )) !== undefined,
    allow: (owner, tenant, project, priority) =>
      personalRunnerProjectAllowed(
        access,
        ports.registry,
        { tenant, owner },
        project,
        priority,
      ),
    disallow: async (owner, tenant, project) =>
      (await ports.registry.disallow({ tenant, owner }, project))
        ? "Removed"
        : "NotFound",
    deregister: (owner, tenant) =>
      personalRunnersDeregisteredAt({ tenant, owner }, ports),
    deregisterRunner: (owner, tenant, runner) =>
      personalRunnerDeregisteredAt({ tenant, owner }, runner, ports),
    deregisterMember: (caller, tenant, subject) =>
      personalRunnerMemberDeregistered(
        access,
        ports,
        site.issuer,
        caller,
        tenant,
        subject,
      ),
  };
}
