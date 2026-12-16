import type { AccessCallerTenant } from "../../../src/contract/accessPlane.ts";
import { projectRepositoriesAnsweredMax } from "../../../src/contract/http.ts";
import { repositoryConfigurationRoot } from "../../../src/contract/configurationDocument.ts";
import { projectDisplayNameSchema } from "../../../src/contract/requests.ts";
import {
  repositoryConfigurationFilesReadiness,
  repositoryConfigurationImportReferences,
} from "../../../src/contract/repositoryConfigurationReadiness.ts";
import type { RepositoryConfigurationReferenced } from "../../../src/contract/repositoryConfigurationReference.ts";
import type {
  AgentAccount,
  AgentPause,
  DraftResponse,
  ExecutionPlacementResponse,
  ExecutionSummary,
  ForgeInstallationResponse,
  ForgeRepositoryResponse,
  ProjectRepositoryConfigurationsHeldResponse,
  ProjectRepositoryListedResponse,
  RepositoryConfigurationImportAttemptResponse,
  SelectorProjectSettingsResponse,
  SessionPlacementResponse,
  TicketLandingResponse,
  TicketResponse,
} from "../../../src/contract/responses.ts";
import { bootstrapConfigurationRevisionPrefix } from "../../../src/contract/responses.ts";
import type {
  AccountAgent,
  ForgeAppName,
  PersonalRunnerWait,
  PlacementRoute,
  ProposalMergeRefusal,
  SessionRunnerStanding,
} from "../../../src/contract/rosters.ts";
import {
  accountAgents,
  proposalMergeForbiddenCode,
  proposalMergeRefusedCode,
} from "../../../src/contract/rosters.ts";
import { ledgerExecution, workIdentity } from "./ticketLedgerFixture.ts";

export interface SetupSiteRepository {
  readonly repository: string;
  readonly configured: boolean;
  readonly retired?: boolean;
  readonly bootstrapped?: boolean;
  readonly lastImport?: RepositoryConfigurationImportAttemptResponse;
  readonly mode?: "Push" | "PullRequestMerge" | "PullRequest";
}

export interface SetupSiteFiled {
  readonly configurationRevision: string;
  readonly brief: {
    readonly title?: string;
    readonly intent: string;
    readonly branch?: string;
  };
}

export interface SetupSiteTicket {
  readonly ticket: number;
  readonly phase: TicketResponse["phase"];
}

export interface SetupSiteProject {
  readonly tenant: string;
  readonly project: string;
  page: number;
  settled: boolean;
  overrides: SelectorProjectSettingsResponse["overrides"];
  repositories: SetupSiteRepository[];
  work: PlacementRoute;
  threads: PlacementRoute;
  tickets: SetupSiteTicket[];
  drafts: number[];
  landings: Map<number, readonly TicketLandingResponse[]>;
  executions: Map<number, readonly ExecutionSummary[]>;
  administer: boolean;
  declared: string[];
  readonly filed: Map<number, SetupSiteFiled>;
  readonly operations: Map<string, unknown>;
  name?: string;
  made?: true;
}

export type SetupSiteRead =
  | "workspaces"
  | "inventory"
  | "settings"
  | "installations"
  | "portalGrant"
  | "workerGrant"
  | "repositories"
  | "work"
  | "placement"
  | "personal"
  | "landed"
  | "moving"
  | "drafts"
  | "landings"
  | "executions";

export const setupSiteMember =
  "20:https://auth.example0b9c6f1e-4c55-4f3a-9a40-6a1b2c3d4e5f";

export type SetupSiteRunnerAsk =
  | "abilities"
  | "serve"
  | "mint"
  | "permit"
  | "chat"
  | "chatMint"
  | "bind"
  | "configurations"
  | "file"
  | "usage"
  | "raise";

export interface SetupSiteChatHost {
  readonly id: string;
  live: boolean;
}

export interface SetupSitePersonalRunners {
  live: boolean[];
  projects: string[];
}

export type SetupSiteFate =
  "Refused" | "Failed" | "Cut" | "Garbled" | "Unauthenticated";

export interface SetupSite {
  tenants: AccessCallerTenant[];
  login?: string | undefined;
  projects: SetupSiteProject[];
  inventoryPages: number;
  installations: Map<string, ForgeInstallationResponse[]>;
  grants: Map<string, string[]>;
  fates: Map<SetupSiteRead | SetupSiteRunnerAsk, SetupSiteFate>;
  authorizing: boolean;
  readonly secrets: string[];
  readonly member: string;
  readonly withheld: Set<string>;
  readonly chat: Map<string, SetupSiteChatHost>;
  readonly chatTokens: Map<string, string>;
  chatMade: number;
  readonly personalTokens: Map<string, string>;
  readonly personal: Map<string, SetupSitePersonalRunners>;
  readonly mints: SetupSiteMint[];
  readonly pushed: Map<string, ReadonlyMap<string, string>>;
  letters: string;
  merging?: SetupSiteMerging;
  importing?: SetupSiteImporting | undefined;
  readonly accounts: AgentAccount[];
  readonly settingsWritten: (Pick<AgentAccount, "agent" | "settings"> & {
    readonly body: unknown;
  })[];
}

export type SetupSiteMerging =
  | {
      readonly merging: "Merged";
      readonly reads: number;
      readonly outcome: RepositoryConfigurationImportAttemptResponse["outcome"];
    }
  | { readonly merging: "Refused"; readonly refused: ProposalMergeRefusal }
  | { readonly merging: "Forbidden" };

export interface SetupSiteImporting {
  readonly project: SetupSiteProject;
  reads: number;
  readonly outcome: RepositoryConfigurationImportAttemptResponse["outcome"];
}

export const setupSiteMergeCommit = "c".repeat(40);

export interface SetupSiteMint {
  readonly lifetimeSecs: number;
}

export interface SetupSiteSent {
  readonly method: string;
  readonly body?: string | undefined;
}

export interface SetupSiteAnswer {
  readonly status: number;
  readonly body: unknown;
}

export function setupSiteProject(
  tenant: string,
  project: string,
): SetupSiteProject {
  return {
    tenant,
    project,
    page: 0,
    settled: true,
    overrides: {},
    repositories: [],
    work: "Pool",
    threads: "Pool",
    tickets: [],
    drafts: [],
    landings: new Map(),
    executions: new Map(),
    administer: true,
    declared: ["development"],
    filed: new Map(),
    operations: new Map(),
  };
}

export function setupSiteEmpty(): SetupSite {
  return {
    tenants: [],
    projects: [],
    inventoryPages: 1,
    installations: new Map(),
    grants: new Map(),
    fates: new Map(),
    authorizing: true,
    secrets: [],
    member: setupSiteMember,
    withheld: new Set(),
    chat: new Map(),
    chatTokens: new Map(),
    chatMade: 0,
    personalTokens: new Map(),
    personal: new Map(),
    mints: [],
    pushed: new Map(),
    letters: "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_",
    accounts: accountAgents.map((agent) => setupSiteAccountOf(agent)),
    settingsWritten: [],
  };
}

export function setupSiteAccountOf(
  agent: AccountAgent,
  held: Partial<Omit<AgentAccount, "agent">> = {},
): AgentAccount {
  return {
    agent,
    settings: { fiveHourPercent: 80, sevenDayPercent: 90, pausesThreads: true },
    readings: [],
    ...held,
  };
}

export function setupSiteClaude(
  site: SetupSite,
  held: Partial<Omit<AgentAccount, "agent">>,
): SetupSite {
  const at = site.accounts.findIndex((account) => account.agent === "Claude");
  site.accounts[at] = setupSiteAccountOf("Claude", held);
  return site;
}

export function setupSiteClaim(
  account: string,
  app: ForgeAppName,
): ForgeInstallationResponse {
  return {
    forge: "github",
    app,
    account,
    accountKind: "Organization",
    installationId: `${account}-${app}`,
    claimedAt: "2026-09-11T00:00:00Z",
  };
}

export function setupSiteProposed(url: string): TicketLandingResponse {
  return {
    cycle: 1,
    generation: 1,
    attempts: 1,
    state: "Running",
    proposal: {
      url,
      headRef: "chug/ticket",
      headCommit: "b".repeat(40),
      baseRef: "main",
    },
  };
}

export function setupSiteOpened(url: string): TicketLandingResponse {
  return { ...setupSiteProposed(url), state: "Proposed" };
}

export const setupSiteLanded: TicketLandingResponse = {
  cycle: 1,
  generation: 1,
  attempts: 1,
  state: "Landed",
  landedCommit: "0123456789abcdef0123456789abcdef01234567",
};

export const setupSiteHeld: TicketLandingResponse = {
  cycle: 1,
  generation: 1,
  attempts: 1,
  state: "Held",
  hold: {
    kind: "TargetUnreadable",
    passes: 1,
    since: "2026-10-07T14:02:11.000000Z",
  },
};

export const setupSiteWorkspace = "acme";
export const setupSiteProjectName = "widgets";
export const setupSiteAccount = "acme-org";
export const setupSiteRepositoryAddress = "https://github.com/acme-org/widgets";

export const setupSiteStages = [
  "Nothing",
  "Workspace",
  "Project",
  "Portal",
  "Apps",
  "Added",
  "Configured",
  "Offline",
  "Live",
  "Draft",
  "Moving",
  "Landed",
] as const;

export type SetupSiteStage = (typeof setupSiteStages)[number];

export function setupSiteAt(stage: SetupSiteStage): SetupSite {
  const site = setupSiteEmpty();
  const reached = (at: SetupSiteStage): boolean =>
    setupSiteStages.indexOf(stage) >= setupSiteStages.indexOf(at);
  if (!reached("Workspace")) return site;
  site.tenants.push({
    tenant: setupSiteWorkspace,
    displayName: setupSiteWorkspace,
    roles: ["Admin"],
    administer: true,
  });
  if (!reached("Project")) return site;
  const project = setupSiteProject(setupSiteWorkspace, setupSiteProjectName);
  site.projects.push(project);
  const claims: ForgeInstallationResponse[] = [];
  if (reached("Portal"))
    claims.push(setupSiteClaim(setupSiteAccount, "portal"));
  if (reached("Apps")) claims.push(setupSiteClaim(setupSiteAccount, "worker"));
  site.installations.set(setupSiteWorkspace, claims);
  if (reached("Added"))
    project.repositories.push({
      repository: setupSiteRepositoryAddress,
      configured: reached("Configured"),
    });
  if (reached("Offline"))
    site.personal.set(setupSiteWorkspace, {
      live: [reached("Live")],
      projects: [setupSiteProjectName],
    });
  if (reached("Live")) setupSiteChatAdded(site, setupSiteWorkspace, true);
  if (stage === "Draft") project.drafts.push(1);
  if (stage === "Moving") project.tickets.push({ ticket: 1, phase: "Work" });
  if (stage === "Landed") project.tickets.push({ ticket: 1, phase: "Done" });
  return site;
}

export function setupSiteBootstrap(site: SetupSite): SetupSite {
  for (const project of site.projects)
    project.repositories = project.repositories.map((held) => ({
      ...held,
      bootstrapped: true,
    }));
  return site;
}

export function setupSiteTwo(): SetupSite {
  const site = setupSiteAt("Landed");
  const second = setupSiteProject(setupSiteWorkspace, "gadgets");
  site.projects.push(second);
  site.projects[0]?.repositories.splice(0);
  second.repositories.push({
    repository: setupSiteRepositoryAddress,
    configured: true,
  });
  return site;
}

function refused(): SetupSiteAnswer {
  return {
    status: 404,
    body: { error: { code: "NotFound", message: "Not found." } },
  };
}

function answered(body: unknown): SetupSiteAnswer {
  return { status: 200, body };
}

function fated(
  site: SetupSite,
  read: SetupSiteRead | SetupSiteRunnerAsk,
): SetupSiteAnswer | undefined {
  switch (site.fates.get(read)) {
    case undefined:
    case "Cut":
      return undefined;
    case "Refused":
      return refused();
    case "Failed":
      return {
        status: 500,
        body: { error: { code: "Internal", message: "It broke." } },
      };
    case "Garbled":
      return answered({ unexpected: true });
    case "Unauthenticated":
      return { status: 401, body: {} };
  }
}

function cut(
  site: SetupSite,
  read: SetupSiteRead | SetupSiteRunnerAsk,
): boolean {
  return site.fates.get(read) === "Cut";
}

function settings(project: SetupSiteProject): SelectorProjectSettingsResponse {
  return {
    partition: { tenant: project.tenant, project: project.project },
    revision: 1,
    overrides: project.overrides,
    effective: {
      ...project.overrides,
      threadStandingRules: project.overrides.threadStandingRules ?? "Be brief.",
    },
  };
}

export function setupSiteBootstrapRevision(repository: string): string {
  return `${bootstrapConfigurationRevisionPrefix}${repository}`;
}

function configurations(
  repository: SetupSiteRepository,
): ProjectRepositoryConfigurationsHeldResponse {
  return repository.bootstrapped === true
    ? {
        result: "Bootstrapped",
        revision: setupSiteBootstrapRevision(repository.repository),
      }
    : { result: "Imported", count: 1 };
}

function binding(
  repository: SetupSiteRepository,
): ProjectRepositoryListedResponse {
  return {
    repository: repository.repository,
    boundAt: "2026-08-26T00:00:00Z",
    landing: { mode: repository.mode ?? "Push" },
    finalization:
      repository.mode === "PullRequest"
        ? { kind: "PullRequest" }
        : {
            kind: "GitMerge",
            mode: repository.mode ?? "Push",
            policy: "Direct",
          },
    pipelinesWritable: false,
    pipelinesRunnable: false,
    ...(repository.retired === true
      ? { retiredAt: "2026-08-27T00:00:00Z" }
      : {}),
    configured: repository.configured,
    ...(repository.configured
      ? { configurationsHeld: configurations(repository) }
      : {}),
    ...(repository.lastImport === undefined
      ? {}
      : { lastImport: repository.lastImport }),
  };
}

function bindings(
  site: SetupSite,
  project: SetupSiteProject,
): readonly ProjectRepositoryListedResponse[] {
  const held = project.repositories.map(binding);
  if (!cut(site, "repositories")) return held;
  const padding = Array.from(
    { length: Math.max(0, projectRepositoriesAnsweredMax - held.length) },
    (_, at) =>
      binding({
        repository: `https://github.com/elsewhere/retired-${String(at)}`,
        configured: false,
        retired: true,
      }),
  );
  return [...held, ...padding];
}

function mine(
  site: SetupSite,
  project: SetupSiteProject,
): SessionRunnerStanding {
  const host = site.chat.get(project.tenant);
  if (host === undefined) return "Unregistered";
  return host.live ? "Live" : "Offline";
}

function placement(
  site: SetupSite,
  project: SetupSiteProject,
): SessionPlacementResponse {
  return {
    thread: { route: project.threads, source: "Default" },
    lead: { route: "Pool", source: "Default" },
    leadOffering: "Own",
    leadOfferings: ["Own"],
    choices: ["InCluster", "Pool"],
    runners: { mine: mine(site, project), project: "Unregistered" },
  };
}

function work(project: SetupSiteProject): ExecutionPlacementResponse {
  return {
    work: { route: project.work, source: "Default" },
    evaluation: { route: project.work, source: "Default" },
    choices: ["InCluster", "Pool"],
  };
}

function ticket(held: SetupSiteTicket): TicketResponse {
  return {
    ticket: held.ticket,
    revision: 1,
    phase: held.phase,
    sequence: held.ticket,
    changedAt: "2026-08-27T00:00:00Z",
    releasedAt: "2026-08-26T00:00:00Z",
    revokedDependencies: [],
    openDependencies: [],
  };
}

function draft(project: SetupSiteProject, number: number): DraftResponse {
  return {
    partition: { tenant: project.tenant, project: project.project },
    ticket: number,
    authoringVersion: 1,
    state: "Draft",
    configurationRevision: "r1",
    authoring: {
      dependencies: [],
      program: [{ key: 1, evaluators: [{ key: 1 }] }],
    },
  };
}

export const setupSiteTokensMax = 3;

function drawn(site: SetupSite, kind: string): string {
  const secret = `${kind}${String(site.secrets.length + 1)}_`.padEnd(
    43,
    site.letters,
  );
  site.secrets.push(secret);
  return secret;
}

export function setupSiteChatAdded(
  site: SetupSite,
  tenant: string,
  live: boolean,
): string {
  site.chatMade += 1;
  const id = `chuggy-chat-${String(site.chatMade)}`;
  site.chat.set(tenant, { id, live });
  return id;
}

export function setupSiteChatRedeemed(
  site: SetupSite,
  token: string,
): SetupSiteAnswer {
  const tenant = site.chatTokens.get(token);
  if (tenant === undefined) return refused();
  site.chatTokens.delete(token);
  const clientId = setupSiteChatAdded(site, tenant, false);
  return {
    status: 201,
    body: {
      kind: "ChatHost",
      tenant,
      owner: site.member,
      tokenUrl: "https://auth.example/oauth2/token",
      audience: "https://chuggy.example/pool",
      planeUrl: "https://pool.chuggy.example/",
      clientId,
      clientSecret: drawn(site, "credential"),
    },
  };
}

export function setupSitePersonalId(at: number): string {
  return `chuggy-runner-${String(at + 1)}`;
}

export function setupSitePersonalRedeemed(
  site: SetupSite,
  token: string,
): SetupSiteAnswer {
  const tenant = site.personalTokens.get(token);
  if (tenant === undefined) return refused();
  site.personalTokens.delete(token);
  const held = site.personal.get(tenant) ?? { live: [], projects: [] };
  site.personal.set(tenant, held);
  held.live.push(false);
  return {
    status: 201,
    body: {
      kind: "Personal",
      tenant,
      owner: site.member,
      capabilities: ["Platform:Linux:Amd64"],
      tokenUrl: "https://auth.example/oauth2/token",
      audience: "https://chuggy.example/pool",
      planeUrl: "https://pool.chuggy.example/",
      clientId: setupSitePersonalId(held.live.length - 1),
      clientSecret: drawn(site, "credential"),
    },
  };
}

function personalMinted(
  site: SetupSite,
  tenant: string,
  body: string | undefined,
): SetupSiteAnswer {
  const fate = fated(site, "mint");
  if (fate !== undefined) return fate;
  if (site.withheld.has(tenant)) return refused();
  const held = [...site.personalTokens.values()].filter((of) => of === tenant);
  if (held.length >= setupSiteTokensMax)
    return {
      status: 409,
      body: { error: { code: "TokenLimitReached", message: "At its bound." } },
    };
  site.mints.push(JSON.parse(body ?? "{}") as SetupSiteMint);
  const token = drawn(site, "personalregistration");
  site.personalTokens.set(token, tenant);
  return { status: 201, body: { token, expiresAtMs: 4_102_444_800_000 } };
}

function chatMinted(
  site: SetupSite,
  tenant: string,
  body: string | undefined,
): SetupSiteAnswer {
  const fate = fated(site, "chatMint");
  if (fate !== undefined) return fate;
  if (site.withheld.has(tenant)) return refused();
  const held = [...site.chatTokens.values()].filter((of) => of === tenant);
  if (held.length >= setupSiteTokensMax)
    return {
      status: 409,
      body: { error: { code: "TokenLimitReached", message: "At its bound." } },
    };
  site.mints.push(JSON.parse(body ?? "{}") as SetupSiteMint);
  const token = drawn(site, "chatregistration");
  site.chatTokens.set(token, tenant);
  return { status: 201, body: { token, expiresAtMs: 4_102_444_800_000 } };
}

function chatAnswered(site: SetupSite, tenant: string): SetupSiteAnswer {
  const host = site.chat.get(tenant);
  return (
    fated(site, "chat") ??
    (host === undefined
      ? refused()
      : answered({
          id: host.id,
          registeredAt: "2026-10-09T00:00:00Z",
          ...(host.live ? { polledAt: "2026-10-09T00:01:00Z" } : {}),
          live: host.live,
        }))
  );
}

function personalAnswered(site: SetupSite, tenant: string): SetupSiteAnswer {
  const held = site.personal.get(tenant);
  return (
    fated(site, "personal") ??
    (held === undefined || held.live.length === 0
      ? refused()
      : answered({
          runners: held.live.map((live, at) => ({
            id: setupSitePersonalId(at),
            capabilities: ["Platform:Linux:Amd64"],
            registeredAt: "2026-10-09T00:00:00Z",
            ...(live ? { polledAt: "2026-10-09T00:01:00Z" } : {}),
            live,
            executionsLive: live,
            held: [],
            heldTruncated: false,
          })),
          projects: held.projects.map((project) => ({
            project,
            priority: "Normal",
            waiting: 0,
            waitingTruncated: false,
          })),
        }))
  );
}

function abilities(
  site: SetupSite,
  project: SetupSiteProject,
): SetupSiteAnswer {
  const { administer } = project;
  return (
    fated(site, "abilities") ??
    answered({
      principal: setupSiteMember,
      mutate: true,
      dispatch: true,
      manageSelector: administer,
      overrideTicketConfig: administer,
      skipPlannedEvaluations: administer,
      mergeProposals: administer,
      makeAccessTokens: administer,
      administer,
      writeEpic: true,
    })
  );
}

const filedAt = "2026-08-28T00:00:00Z";
const filedDigest = "c".repeat(64);
const filedCommit = "cfaca0a0f14ec03845a4e01458ac6c3a56d52a23";

export function setupSiteDeclaredRevision(name: string): string {
  return `declared-${name}`;
}

function configurationsListed(
  site: SetupSite,
  project: SetupSiteProject,
): SetupSiteAnswer {
  const declaring = project.repositories.filter(
    (held) =>
      held.configured && held.bootstrapped !== true && held.retired !== true,
  );
  return (
    fated(site, "configurations") ??
    answered({
      configurations: declaring.flatMap((held) =>
        project.declared.map((name) => ({
          revision: setupSiteDeclaredRevision(name),
          digest: filedDigest,
          createdAt: filedAt,
          provenance: {
            source: "Repository",
            repository: held.repository,
            commit: filedCommit,
            path: `configurations/${name}.json`,
            name,
          },
          readiness: "Ready",
          image: "an-image",
          practices: [],
          workInstructionsCount: 1,
          reviewInstructionsCount: 1,
          evaluationStagesCount: 1,
        })),
      ),
    })
  );
}

function headOf(project: SetupSiteProject): number {
  return Math.max(1, ...project.tickets.map((held) => held.ticket));
}

function initialization(
  project: SetupSiteProject,
  revision: string,
): SetupSiteAnswer {
  return answered({
    configuration: {
      partition: { tenant: project.tenant, project: project.project },
      revision,
      canonical: "{}",
      digest: filedDigest,
    },
    fence: {
      projectSequence: headOf(project),
      configurationDigest: filedDigest,
    },
    defaults: {
      dependencies: [],
      program: [{ key: 1, evaluators: [{ key: 1 }] }],
    },
    choices: { programStagesMax: 2, evaluatorsMax: 3 },
    dependencyCandidates: [],
    dependencyCandidatesTruncated: false,
  });
}

function filed(
  site: SetupSite,
  project: SetupSiteProject,
  body: string | undefined,
): SetupSiteAnswer {
  const fate = fated(site, "file");
  if (fate !== undefined) return fate;
  const asked = JSON.parse(body ?? "{}") as SetupSiteFiled & {
    readonly expectedProjectSequence: number;
  };
  if (asked.expectedProjectSequence !== headOf(project))
    return conflict("ProjectSequenceStale");
  const number =
    Math.max(
      0,
      ...project.tickets.map((held) => held.ticket),
      ...project.drafts,
      ...project.filed.keys(),
    ) + 1;
  project.drafts.push(number);
  project.filed.set(number, {
    configurationRevision: asked.configurationRevision,
    brief: asked.brief,
  });
  return {
    status: 201,
    body: {
      ...draft(project, number),
      configurationRevision: asked.configurationRevision,
    },
  };
}

function submitted(
  project: SetupSiteProject,
  body: string | undefined,
): SetupSiteAnswer {
  const asked = JSON.parse(body ?? "{}") as {
    readonly operation: string;
    readonly mutation: { readonly mutation: string; readonly ticket: number };
  };
  const { mutation } = asked;
  project.operations.set(asked.operation, mutation);
  if (mutation.mutation === "ReleaseDraft") {
    project.drafts = project.drafts.filter((held) => held !== mutation.ticket);
    project.tickets.unshift({ ticket: mutation.ticket, phase: "Pending" });
  }
  if (mutation.mutation === "ManualDispatch")
    project.tickets = project.tickets.map((held) =>
      held.ticket === mutation.ticket ? { ...held, phase: "Work" } : held,
    );
  return {
    status: 202,
    body: { operation: asked.operation, state: "Pending" },
  };
}

function operationAnswered(
  project: SetupSiteProject,
  operation: string,
): SetupSiteAnswer {
  return project.operations.has(operation)
    ? answered({
        operation,
        acceptedAt: filedAt,
        state: "Succeeded",
        decidedSequence: headOf(project),
      })
    : refused();
}

function dispatchView(
  project: SetupSiteProject,
  query: URLSearchParams,
): SetupSiteAnswer {
  const after = Number(query.get("after") ?? "0");
  return answered({
    result: "Page",
    token: {
      tenant: project.tenant,
      project: project.project,
      recoveryEpoch: "epoch-1",
      schemaVersion: 1,
      watermark: headOf(project),
      digest: filedDigest,
    },
    candidates: project.tickets
      .filter((held) => held.phase === "Pending" && held.ticket > after)
      .map((held) => ({
        ticket: held.ticket,
        ticketVersion: 1,
        dependencies: [],
        program: [{ key: 1, evaluators: [{ key: 1 }] }],
        configurationRevision:
          project.filed.get(held.ticket)?.configurationRevision ?? "r1",
        configurationDigest: filedDigest,
        configurationCanonical: "{}",
      })),
    notificationCursor: 1,
  });
}

function tickets(
  site: SetupSite,
  project: SetupSiteProject,
  query: URLSearchParams,
): SetupSiteAnswer {
  const phases = query.getAll("phase");
  const read: SetupSiteRead = phases.includes("Done") ? "landed" : "moving";
  const limit = Number(query.get("limit") ?? "50");
  return (
    fated(site, read) ??
    answered({
      partition: { tenant: project.tenant, project: project.project },
      sequence: 1,
      tickets: project.tickets
        .filter((held) => phases.length === 0 || phases.includes(held.phase))
        .slice(0, limit)
        .map(ticket),
      ...(cut(site, read) ? { nextCursor: "more" } : {}),
    })
  );
}

function landings(
  site: SetupSite,
  project: SetupSiteProject,
  number: string,
): SetupSiteAnswer {
  return (
    fated(site, "landings") ??
    answered({
      landings: project.landings.get(Number(number)) ?? [],
      truncated: cut(site, "landings"),
    })
  );
}

export function setupSiteWaiting(
  ticket: number,
  wait: PersonalRunnerWait,
  room?: ExecutionSummary["personalRunnerRoom"],
  paused?: AgentPause,
): ExecutionSummary {
  return {
    ...ledgerExecution({
      execution: `execution-${String(ticket)}`,
      task: 1,
      identity: workIdentity(1),
      status: "Admitted",
    }),
    ticket,
    mine: true,
    personalRunnerWait: wait,
    ...(room === undefined ? {} : { personalRunnerRoom: room }),
    ...(paused === undefined ? {} : { paused }),
  };
}

function executions(
  site: SetupSite,
  project: SetupSiteProject,
  query: URLSearchParams,
): SetupSiteAnswer {
  return (
    fated(site, "executions") ??
    answered({
      executions: project.executions.get(Number(query.get("ticket"))) ?? [],
      ...(cut(site, "executions") ? { nextCursor: "more" } : {}),
    })
  );
}

const chatMintPath = "/chat-host-registration-tokens";
const personalMintPath = "/personal-runner-registration-tokens";
const chatRedeemPath = "/api/v1/personal-runner-registrations";

function projectAnswered(
  site: SetupSite,
  project: SetupSiteProject,
  rest: string,
  query: URLSearchParams,
): SetupSiteAnswer | undefined {
  const landed = /^\/tickets\/(\d+)\/landings$/u.exec(rest);
  if (landed !== null) return landings(site, project, landed[1] ?? "");
  const initialized = /^\/draft-initializations\/([^/]+)$/u.exec(rest);
  if (initialized !== null)
    return initialization(project, decodeURIComponent(initialized[1] ?? ""));
  const operation = /^\/operations\/([^/]+)$/u.exec(rest);
  if (operation !== null)
    return operationAnswered(project, decodeURIComponent(operation[1] ?? ""));
  switch (rest) {
    case "":
      return tickets(site, project, query);
    case "/selector-settings":
      return (
        fated(site, "settings") ??
        (project.settled ? answered(settings(project)) : refused())
      );
    case "/repositories":
      importedAfterMerge(site, project);
      return (
        fated(site, "repositories") ??
        answered({ repositories: bindings(site, project) })
      );
    case "/execution-placement":
      return fated(site, "work") ?? answered(work(project));
    case "/executions":
      return executions(site, project, query);
    case "/session-placement":
      return fated(site, "placement") ?? answered(placement(site, project));
    case "/abilities":
      return abilities(site, project);
    case "/configurations":
      return configurationsListed(site, project);
    case "/dispatch-view":
      return dispatchView(project, query);
    case "/drafts":
      return (
        fated(site, "drafts") ??
        answered({
          drafts: project.drafts
            .slice(0, Number(query.get("limit") ?? "50"))
            .map((number) => draft(project, number)),
          more: false,
        })
      );
    default:
      return undefined;
  }
}

function granted(address: string): ForgeRepositoryResponse {
  const [owner = "", name = ""] = address.split("/").slice(-2);
  return {
    id: "1296269",
    name,
    fullName: `${owner}/${name}`,
    url: address,
    defaultBranch: "main",
    private: false,
  };
}

function grant(
  site: SetupSite,
  tenant: string,
  installation: string,
): SetupSiteAnswer {
  const claim = site.installations
    .get(tenant)
    ?.find((held) => held.installationId === installation);
  if (claim === undefined) return refused();
  const read = claim.app === "portal" ? "portalGrant" : "workerGrant";
  const held = grantedBy(site, tenant, claim);
  return (
    fated(site, read) ??
    answered({
      repositories: held.map(granted),
      truncated: cut(site, read),
      selection: "Selected",
    })
  );
}

function grantedBy(
  site: SetupSite,
  tenant: string,
  claim: ForgeInstallationResponse,
): readonly string[] {
  return (
    site.grants.get(claim.installationId) ??
    site.projects
      .filter((project) => project.tenant === tenant)
      .flatMap((project) => project.repositories)
      .map((repository) => repository.repository)
      .filter((address) => address.split("/").at(-2) === claim.account)
  );
}

function settingsAnswered(
  site: SetupSite,
  tenant: string,
  installation: string,
): SetupSiteAnswer {
  const claim = site.installations
    .get(tenant)
    ?.find((held) => held.installationId === installation);
  return claim === undefined
    ? refused()
    : answered({
        permissions: "Current",
        settingsUrl: setupSiteSettingsUrl(claim),
      });
}

export function setupSiteSettingsUrl(claim: ForgeInstallationResponse): string {
  return `https://github.com/organizations/${claim.account}/settings/installations/${claim.installationId}`;
}

export function setupSiteInstallUrl(app: ForgeAppName): string {
  return `https://github.com/apps/chuggy-${app}/installations/new`;
}

function appsAnswered(site: SetupSite): SetupSiteAnswer {
  return answered({
    apps: (["portal", "worker"] as const).map((app) => ({
      app,
      id: `${app}-id`,
      slug: `chuggy-${app}`,
      installUrl: setupSiteInstallUrl(app),
    })),
    ...(site.authorizing
      ? {
          authorization: {
            clientId: "portal-client",
            authorizeUrl: "https://github.com/login/oauth/authorize",
          },
        }
      : {}),
  });
}

function bound(
  site: SetupSite,
  project: SetupSiteProject,
  body: string | undefined,
): SetupSiteAnswer {
  const fate = fated(site, "bind");
  if (fate !== undefined) return fate;
  const asked =
    (JSON.parse(body ?? "{}") as { readonly repository?: string }).repository ??
    "";
  const listed = (site.installations.get(project.tenant) ?? []).some(
    (claim) =>
      claim.app === "portal" &&
      grantedBy(site, project.tenant, claim).includes(asked),
  );
  if (!listed)
    return {
      status: 422,
      body: {
        error: { code: "RepositoryNotInstalled", message: "Not installed." },
      },
    };
  if (
    project.repositories.some(
      (held) => held.repository === asked && held.retired !== true,
    )
  )
    return answered({ repository: asked });
  project.repositories.push({
    repository: asked,
    configured: true,
    bootstrapped: true,
  });
  return {
    status: 201,
    body: {
      repository: asked,
      landing: { mode: "Push" },
      finalization: { kind: "GitMerge", mode: "Push", policy: "Direct" },
      configurations: {
        result: "Bootstrapped",
        revision: setupSiteBootstrapRevision(asked),
      },
    },
  };
}

const importsPath = "/configurations/imports";

function importedAt(
  site: SetupSite,
  repository: SetupSiteRepository,
): RepositoryConfigurationImportAttemptResponse["outcome"] {
  const tree =
    site.pushed.get(repository.repository) ?? new Map<string, string>();
  const files = [...tree.keys()]
    .filter(
      (path) =>
        path.startsWith(repositoryConfigurationRoot) && path.endsWith(".json"),
    )
    .map((path) => ({
      path,
      kind: "File" as const,
      content: tree.get(path) ?? "",
    }));
  if (files.length === 0)
    return { result: "SnapshotAbsent", absent: "ConfigurationDirectory" };
  const referenced = new Map<string, RepositoryConfigurationReferenced>();
  const unread = () =>
    repositoryConfigurationImportReferences(files, referenced).filter(
      (path) => !referenced.has(path),
    );
  for (let paths = unread(); paths.length > 0; paths = unread())
    for (const path of paths) {
      const content = tree.get(path);
      referenced.set(
        path,
        content === undefined
          ? { path, found: "Absent" }
          : { path, found: "File", content },
      );
    }
  const readiness = repositoryConfigurationFilesReadiness({
    files,
    referenced,
  });
  return readiness.readiness === "Ready"
    ? { result: "Imported" }
    : {
        result: "DeclarationsRefused",
        refusals: readiness.faults.map((fault) => fault.refusal),
        refusalCount: readiness.faults.length,
      };
}

function imported(
  site: SetupSite,
  project: SetupSiteProject,
  body: string | undefined,
): SetupSiteAnswer {
  const asked = (JSON.parse(body ?? "{}") as { readonly repository?: string })
    .repository;
  const at = project.repositories.findIndex(
    (held) => held.repository.toLowerCase() === asked?.toLowerCase(),
  );
  const repository = project.repositories[at];
  if (repository === undefined) return refused();
  const outcome = importedAt(site, repository);
  project.repositories[at] = {
    ...repository,
    configured: repository.configured || outcome.result === "Imported",
    lastImport: { attemptedAt: "2026-11-15T00:00:00Z", outcome },
  };
  if (outcome.result === "Imported") return answered({ imported: true });
  return outcome.result === "DeclarationsRefused"
    ? {
        status: 422,
        body: {
          error: {
            code: "RepositoryConfigurationsRefused",
            message: "The repository configurations were refused.",
          },
          faults: outcome.refusals,
        },
      }
    : {
        status: 422,
        body: {
          error: {
            code: "RepositoryConfigurationsAbsent",
            message: "The commit declares no configurations.",
          },
        },
      };
}

function merged(
  site: SetupSite,
  project: SetupSiteProject,
  ticket: number,
): SetupSiteAnswer {
  const held = project.landings.get(ticket) ?? [];
  const url = held.find((landing) => landing.proposal !== undefined)?.proposal
    ?.url;
  if (url === undefined) return refused();
  const merging = site.merging ?? {
    merging: "Merged",
    reads: 0,
    outcome: { result: "Imported" },
  };
  if (merging.merging === "Forbidden")
    return {
      status: 403,
      body: {
        error: { code: proposalMergeForbiddenCode, message: "Forbidden." },
      },
    };
  if (merging.merging === "Refused")
    return {
      status: 409,
      body: {
        error: { code: proposalMergeRefusedCode, message: "Refused." },
        refused: merging.refused,
        url,
      },
    };
  const already = held.some((landing) => landing.proposal?.merge === "Merged");
  project.landings.set(
    ticket,
    held.map((landing) =>
      landing.proposal === undefined
        ? landing
        : {
            ...landing,
            proposal: {
              ...landing.proposal,
              merge: "Merged",
              mergeCommit: setupSiteMergeCommit,
            },
          },
    ),
  );
  if (!already)
    site.importing = {
      project,
      reads: merging.reads,
      outcome: merging.outcome,
    };
  return answered({
    outcome: "Merged",
    mergeCommit: setupSiteMergeCommit,
    url,
  });
}

function importedAfterMerge(site: SetupSite, project: SetupSiteProject): void {
  const importing = site.importing;
  if (importing?.project !== project) return;
  if (importing.reads > 0) {
    importing.reads -= 1;
    return;
  }
  site.importing = undefined;
  const done = importing.outcome.result === "Imported";
  project.repositories = project.repositories.map((held) => ({
    ...held,
    bootstrapped: !done && held.bootstrapped === true,
    lastImport: {
      attemptedAt: "2026-11-16T00:00:00Z",
      commit: setupSiteMergeCommit,
      outcome: importing.outcome,
    },
  }));
}

function projectOf(
  site: SetupSite,
  tenant: string,
  named: string | undefined,
): SetupSiteProject | undefined {
  return site.projects.find(
    (held) =>
      held.tenant === tenant &&
      held.project === decodeURIComponent(named ?? ""),
  );
}

function personalServed(
  site: SetupSite,
  tenant: string,
  project: SetupSiteProject,
): SetupSiteAnswer {
  const held = site.personal.get(tenant);
  if (held === undefined) return refused();
  const fate = fated(site, "serve");
  if (fate !== undefined) return fate;
  if (!held.projects.includes(project.project))
    held.projects.push(project.project);
  return answered({});
}

function tenantWritten(
  site: SetupSite,
  tenant: string,
  rest: string,
  sent: SetupSiteSent,
): SetupSiteAnswer | undefined {
  if (sent.method === "POST" && rest === chatMintPath)
    return chatMinted(site, tenant, sent.body);
  if (sent.method === "POST" && rest === personalMintPath)
    return personalMinted(site, tenant, sent.body);
  const served = /^\/personal-runner\/projects\/([^/]+)$/u.exec(rest);
  if (sent.method === "PUT" && served !== null) {
    const project = projectOf(site, tenant, served[1]);
    return project === undefined
      ? refused()
      : personalServed(site, tenant, project);
  }
  const within = /^\/projects\/([^/]+)(\/.*)$/u.exec(rest);
  if (sent.method === "POST" && within?.[2] === "/repositories") {
    const project = projectOf(site, tenant, within[1]);
    return project === undefined ? refused() : bound(site, project, sent.body);
  }
  if (sent.method === "POST" && within?.[2] === "/drafts") {
    const project = projectOf(site, tenant, within[1]);
    return project === undefined ? refused() : filed(site, project, sent.body);
  }
  if (sent.method === "POST" && within?.[2] === "/operations") {
    const project = projectOf(site, tenant, within[1]);
    return project === undefined ? refused() : submitted(project, sent.body);
  }
  const merging = /^\/tickets\/(\d+)\/proposal-merge$/u.exec(within?.[2] ?? "");
  if (sent.method === "POST" && merging !== null) {
    const project = projectOf(site, tenant, within?.[1]);
    return project === undefined
      ? refused()
      : merged(site, project, Number(merging[1]));
  }
  if (sent.method === "POST" && within?.[2] === importsPath) {
    const project = projectOf(site, tenant, within[1]);
    return project === undefined
      ? refused()
      : imported(site, project, sent.body);
  }
  return undefined;
}

function tenantAnswered(
  site: SetupSite,
  tenant: string,
  rest: string,
  query: URLSearchParams,
): SetupSiteAnswer | undefined {
  const administers = site.tenants.some(
    (held) => held.tenant === tenant && held.administer,
  );
  if (rest === "/personal-runner-permit")
    return (
      fated(site, "permit") ?? answered({ granted: !site.withheld.has(tenant) })
    );
  if (rest === "/chat-host") return chatAnswered(site, tenant);
  if (rest === "/personal-runner") return personalAnswered(site, tenant);
  const settings = /^\/forge-installations\/([^/]+)\/permissions$/u.exec(rest);
  if (settings !== null)
    return administers
      ? settingsAnswered(site, tenant, decodeURIComponent(settings[1] ?? ""))
      : refused();
  const listing = /^\/forge-installations\/([^/]+)\/repositories$/u.exec(rest);
  if (listing !== null)
    return administers
      ? grant(site, tenant, decodeURIComponent(listing[1] ?? ""))
      : refused();
  if (rest === "/forge-installations") {
    return (
      fated(site, "installations") ??
      (administers
        ? answered({
            installations: site.installations.get(tenant) ?? [],
            truncated: cut(site, "installations"),
          })
        : refused())
    );
  }
  const within = /^\/projects\/([^/]+)(\/.*)?$/u.exec(rest);
  if (within === null) return undefined;
  const project = projectOf(site, tenant, within[1]);
  return project === undefined
    ? refused()
    : projectAnswered(site, project, within[2] ?? "", query);
}

function inventory(site: SetupSite, cursor: string | null): SetupSiteAnswer {
  const at = cursor === null ? 0 : Number(cursor);
  const last = Math.max(
    site.inventoryPages - 1,
    ...site.projects.map((held) => held.page),
  );
  return (
    fated(site, "inventory") ??
    answered({
      projects: site.projects
        .filter((held) => held.page === at)
        .map((held) => ({
          tenant: held.tenant,
          project: held.project,
          name: held.name ?? held.project,
        })),
      ...(at < last || cut(site, "inventory")
        ? { nextCursor: String(at + 1) }
        : {}),
    })
  );
}

function conflict(code: string): SetupSiteAnswer {
  return { status: 409, body: { error: { code, message: "Conflict." } } };
}

const calledWhole = (name: string): boolean =>
  projectDisplayNameSchema.safeParse(name).success;

function projectCreated(
  site: SetupSite,
  body: string | undefined,
): SetupSiteAnswer {
  const asked = JSON.parse(body ?? "{}") as {
    readonly tenant: string;
    readonly project: string;
    readonly name: string;
  };
  const { tenant, project, name } = asked;
  if (!calledWhole(name))
    return {
      status: 400,
      body: { error: { code: "ProjectDisplayNameInvalid", message: "No." } },
    };
  if (!site.tenants.some((held) => held.tenant === tenant && held.administer))
    return conflict("TenantTaken");
  const held = site.projects.find(
    (one) => one.tenant === tenant && one.project === project,
  );
  if (held !== undefined)
    return held.made === true
      ? answered({ tenant, project, name: held.name ?? project })
      : conflict("ProjectExists");
  site.projects.push({
    ...setupSiteProject(tenant, project),
    name: name.trim(),
    made: true,
  });
  return answered({ tenant, project, name: name.trim() });
}

function accountsAnswered(
  site: SetupSite,
  path: string,
  sent: SetupSiteSent,
): SetupSiteAnswer | undefined {
  if (sent.method === "GET" && path === "/api/v1/agent-accounts")
    return fated(site, "usage") ?? answered({ accounts: site.accounts });
  const written = /^\/api\/v1\/agent-accounts\/([^/]+)\/settings$/u.exec(path);
  const at = site.accounts.findIndex(
    (account) => account.agent === decodeURIComponent(written?.[1] ?? ""),
  );
  if (sent.method !== "PUT" || at < 0) return undefined;
  const fate = fated(site, "raise");
  if (fate !== undefined) return fate;
  const body: unknown = JSON.parse(sent.body ?? "{}");
  const account = site.accounts[at] as AgentAccount;
  const settings = body as AgentAccount["settings"];
  site.settingsWritten.push({ agent: account.agent, settings, body });
  site.accounts[at] = { ...account, settings };
  return { status: 204, body: undefined };
}

export function setupSiteAnswered(
  site: SetupSite,
  target: string,
  sent: SetupSiteSent = { method: "GET" },
): SetupSiteAnswer | undefined {
  const url = new URL(target, "http://site.invalid");
  if (sent.method === "POST" && url.pathname === "/api/v1/projects")
    return projectCreated(site, sent.body);
  if (sent.method === "POST" && url.pathname === chatRedeemPath) {
    const token =
      (JSON.parse(sent.body ?? "{}") as { readonly token?: string }).token ??
      "";
    return site.personalTokens.has(token)
      ? setupSitePersonalRedeemed(site, token)
      : setupSiteChatRedeemed(site, token);
  }
  const accounts = accountsAnswered(site, url.pathname, sent);
  if (accounts !== undefined) return accounts;
  const tenant = /^\/api\/v1\/tenants\/([^/]+)(\/.*)$/u.exec(url.pathname);
  const named = decodeURIComponent(tenant?.[1] ?? "");
  const rest = tenant?.[2] ?? "";
  if (sent.method !== "GET")
    return tenant === null ? undefined : tenantWritten(site, named, rest, sent);
  if (tenant !== null)
    return tenantAnswered(site, named, rest, url.searchParams);
  if (url.pathname === "/access/v1/workspaces")
    return (
      fated(site, "workspaces") ??
      answered({ tenants: site.tenants, truncated: cut(site, "workspaces") })
    );
  if (url.pathname === "/access/v1/account")
    return answered({
      subject: "0b9c6f1e-4c55-4f3a-9a40-6a1b2c3d4e5f",
      principal: setupSiteMember,
      ...(site.login === undefined ? {} : { githubLogin: site.login }),
    });
  if (url.pathname === "/api/v1/forge/github") return appsAnswered(site);
  return url.pathname === "/api/v1/projects"
    ? inventory(site, url.searchParams.get("cursor"))
    : undefined;
}
