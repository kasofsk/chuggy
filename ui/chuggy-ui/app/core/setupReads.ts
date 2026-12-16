import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { projectRepositoriesAnsweredMax } from "../../../../src/contract/http.ts";
import type {
  DraftResponse,
  ExecutionPlacementResponse,
  ExecutionSummary,
  ForgeAppsResponse,
  ForgeInstallationResponse,
  ForgeRepositoryResponse,
  ProjectRepositoryListedResponse,
  SelectorProjectSettingsResponse,
  SessionPlacementResponse,
  TicketLandingResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import { classify } from "../../../../src/contract/outcomes.ts";
import {
  agreementRequiredCode,
  forgeApps,
} from "../../../../src/contract/rosters.ts";
import type {
  ForgeAppName,
  SessionRunnerStanding,
} from "../../../../src/contract/rosters.ts";

import type {
  ApiFailure,
  ApiFetchPort,
  ApiPorts,
  ApiResult,
} from "./apiRequest.ts";
import {
  apiDrafts,
  apiExecutionPlacement,
  apiExecutions,
  apiForgeApps,
  apiForgeInstallationPermissions,
  apiForgeInstallationRepositories,
  apiForgeInstallations,
  apiPersonalRunner,
  apiProject,
  apiProjectInventory,
  apiProjectRepositories,
  apiSelectorSettings,
  apiSessionPlacement,
  apiTicketLandings,
  projectInventoryPagesMax,
} from "./apiRoutes.ts";
import type { SetupAnswers } from "./setupArguments.ts";
import { setupRepositoryOwner, setupRepositoryRead } from "./setupRemote.ts";
import type { SetupRemote } from "./setupRemote.ts";
import type {
  SetupAgreement,
  SetupWorkspacesAnswered,
} from "./setupSession.ts";
import { workRunnerPersonal } from "./workRunner.ts";

export type SetupRead<T> =
  | { readonly read: "Got"; readonly value: T; readonly whole: boolean }
  | { readonly read: "Refused" }
  | { readonly read: "Failed"; readonly outcome: ApiFailure["outcome"] }
  | { readonly read: "Unasked" };

const setupUnasked = { read: "Unasked" } as const;

const setupForbiddenStatus = 403;

export function setupGot<T, V>(
  result: ApiResult<T>,
  value: (answered: T) => V,
  whole: (answered: T) => boolean,
): SetupRead<V> {
  switch (result.outcome) {
    case "Ok":
      return {
        read: "Got",
        value: value(result.value),
        whole: whole(result.value),
      };
    case "Absent":
      return { read: "Refused" };
    case "Rejected":
      return result.status === setupForbiddenStatus
        ? { read: "Refused" }
        : { read: "Failed", outcome: result.outcome };
    case "Unauthenticated":
    case "Conflict":
    case "Retryable":
    case "Fault":
    case "Unreachable":
    case "Unreadable":
      return { read: "Failed", outcome: result.outcome };
  }
}

const setupReadMethod = "GET";

async function setupAgreementAsked(response: Response): Promise<boolean> {
  if (response.status !== setupForbiddenStatus) return false;
  let body: unknown;
  try {
    body = JSON.parse(await response.clone().text());
  } catch {
    return false;
  }
  const answer = classify(
    response.status,
    (name) => response.headers.get(name),
    body,
  );
  return answer.outcome === "Rejected" && answer.code === agreementRequiredCode;
}

export function setupAgreementFetch(
  api: ApiPorts,
  agreement: SetupAgreement,
): ApiFetchPort {
  return async (url, init) => {
    if (agreement.asked)
      throw new Error("the site waits on the person's agreement");
    const response = await api.fetch(url, init);
    if (await setupAgreementAsked(response)) agreement.asked = true;
    return response;
  };
}

export function setupReadPorts(
  api: ApiPorts,
  bearer: string,
  agreement: SetupAgreement,
): ApiPorts {
  const sent = setupAgreementFetch(api, agreement);
  return {
    fetch: (url, init) =>
      init.method === setupReadMethod
        ? sent(url, init)
        : Promise.reject(new Error("the checklist sends nothing but reads")),
    bearer: () => Promise.resolve(bearer),
    sleepMs: api.sleepMs,
  };
}

export interface SetupChosen {
  readonly site: string;
  readonly answers: SetupAnswers;
  readonly remote: SetupRemote | undefined;
  readonly workspaces: SetupWorkspacesAnswered;
}

export type SetupChoice =
  | {
      readonly choice: "Made";
      readonly by: "Only" | "Named" | "Remote";
      readonly workspace: string | undefined;
      readonly project: string | undefined;
    }
  | {
      readonly choice: "Open";
      readonly open: "workspace" | "project";
      readonly workspace: string | undefined;
      readonly among: readonly string[];
      readonly whole: boolean;
    };

type SetupRepositories = SetupRead<readonly ProjectRepositoryListedResponse[]>;

export interface SetupCandidate {
  readonly partition: PartitionIdentity;
  readonly repositories: SetupRepositories;
}

interface SetupSoughtIn {
  readonly within: string | undefined;
}

export type SetupProposal =
  | { readonly proposal: "Unsought" }
  | (SetupSoughtIn &
      (
        | { readonly proposal: "Unbound" }
        | { readonly proposal: "One"; readonly partition: PartitionIdentity }
        | {
            readonly proposal: "Several";
            readonly partitions: readonly PartitionIdentity[];
          }
        | { readonly proposal: "Unread" }
      ));

export interface SetupGrant {
  readonly app: ForgeAppName;
  readonly listed: SetupRead<readonly ForgeRepositoryResponse[]>;
  readonly settings: SetupRead<string>;
}

export interface SetupTicketExecutions {
  readonly ticket: number;
  readonly executions: SetupRead<readonly ExecutionSummary[]>;
}

export interface SetupTicketLandings {
  readonly ticket: number;
  readonly landings: SetupRead<readonly TicketLandingResponse[]>;
}

export type SetupPersonal =
  | { readonly registered: false }
  | { readonly registered: true; readonly standing: SessionRunnerStanding };

export interface SetupReads {
  readonly site: string;
  readonly remote: SetupRemote | undefined;
  readonly workspaces: SetupWorkspacesAnswered;
  readonly inventory: SetupRead<readonly PartitionIdentity[]>;
  readonly proposal: SetupProposal;
  readonly choice: SetupChoice;
  readonly installations: SetupRead<readonly ForgeInstallationResponse[]>;
  readonly grants: readonly SetupGrant[];
  readonly apps: SetupRead<ForgeAppsResponse>;
  readonly settings: SetupRead<SelectorProjectSettingsResponse>;
  readonly repositories: SetupRepositories;
  readonly work: SetupRead<ExecutionPlacementResponse>;
  readonly placement: SetupRead<SessionPlacementResponse>;
  readonly personal: SetupRead<SetupPersonal>;
  readonly landed: SetupRead<readonly TicketResponse[]>;
  readonly moving: SetupRead<readonly TicketResponse[]>;
  readonly drafts: SetupRead<readonly DraftResponse[]>;
  readonly landings: readonly SetupTicketLandings[];
  readonly executions: readonly SetupTicketExecutions[];
  readonly doneLandings: SetupTicketLandings | undefined;
}

export const setupMovingPhases = [
  "Pending",
  "Work",
  "Evaluation",
  "Finalization",
  "Escalated",
] as const satisfies readonly TicketResponse["phase"][];

export const setupLandingPhase =
  "Finalization" satisfies TicketResponse["phase"];

const setupRunningPhases = [
  "Work",
  "Evaluation",
] as const satisfies readonly TicketResponse["phase"][];

export const setupCandidatesMax = 8;

export const setupLandingsMax = 3;

function setupNames(names: readonly string[]): readonly string[] {
  return [...new Set(names)].toSorted();
}

interface SetupListing {
  readonly answers: SetupAnswers;
  readonly joined: readonly string[];
  readonly joinedWhole: boolean;
  readonly inventoried: boolean;
  readonly projects: readonly PartitionIdentity[];
  readonly projectsWhole: boolean;
  readonly workspaces: readonly string[];
}

function setupListing(
  chosen: SetupChosen,
  inventory: SetupReads["inventory"],
): SetupListing {
  const joined = setupNames(
    chosen.workspaces.tenants.map((tenant) => tenant.tenant),
  );
  const projects = inventory.read === "Got" ? inventory.value : [];
  return {
    answers: chosen.answers,
    joined,
    joinedWhole: !chosen.workspaces.truncated,
    inventoried: inventory.read === "Got",
    projects,
    projectsWhole: inventory.read === "Got" && inventory.whole,
    workspaces: setupNames([
      ...joined,
      ...projects.map((partition) => partition.tenant),
    ]),
  };
}

function setupMade(
  by: "Only" | "Named" | "Remote",
  workspace: string | undefined,
  project: string | undefined,
): SetupChoice {
  return { choice: "Made", by, workspace, project };
}

function setupOpenWorkspace(
  among: readonly string[],
  whole: boolean,
): SetupChoice {
  return {
    choice: "Open",
    open: "workspace",
    workspace: undefined,
    among,
    whole,
  };
}

function setupChoiceUnnamed(
  listing: SetupListing,
  proposed: PartitionIdentity | undefined,
): SetupChoice {
  const [workspace] = listing.workspaces;
  const lone = listing.workspaces.length <= 1 && listing.joinedWhole;
  if (!listing.inventoried)
    return lone
      ? setupMade("Only", workspace, undefined)
      : setupOpenWorkspace(listing.workspaces, listing.joinedWhole);
  if (lone && listing.projectsWhole && listing.projects.length <= 1)
    return setupMade("Only", workspace, listing.projects[0]?.project);
  if (proposed !== undefined)
    return setupMade("Remote", proposed.tenant, proposed.project);
  if (workspace === undefined) return setupMade("Only", undefined, undefined);
  if (!lone)
    return setupOpenWorkspace(
      listing.workspaces,
      listing.joinedWhole && listing.projectsWhole,
    );
  return setupOpenProject(listing, workspace);
}

function setupOpenProject(
  listing: SetupListing,
  workspace: string,
): SetupChoice {
  return {
    choice: "Open",
    open: "project",
    workspace,
    among: setupNames(
      listing.projects
        .filter((partition) => partition.tenant === workspace)
        .map((partition) => partition.project),
    ),
    whole: listing.projectsWhole,
  };
}

interface SetupWorkspaceFound {
  readonly choice: "Workspace";
  readonly workspace: string | undefined;
}

function setupWorkspaceFound(
  workspace: string | undefined,
): SetupWorkspaceFound {
  return { choice: "Workspace", workspace };
}

function setupWorkspaceOf(
  listing: SetupListing,
  project: string,
): SetupWorkspaceFound | SetupChoice {
  const holders = setupNames(
    listing.projects
      .filter((partition) => partition.project === project)
      .map((partition) => partition.tenant),
  );
  if (holders.length > 1 || (holders.length === 1 && !listing.projectsWhole))
    return setupOpenWorkspace(holders, listing.projectsWhole);
  if (holders.length === 1) return setupWorkspaceFound(holders[0]);
  if (listing.workspaces.length <= 1 && listing.joinedWhole)
    return setupWorkspaceFound(listing.workspaces[0]);
  return setupOpenWorkspace(
    listing.workspaces,
    listing.joinedWhole && listing.projectsWhole,
  );
}

function setupChoiceNamed(
  listing: SetupListing,
  proposed: PartitionIdentity | undefined,
): SetupChoice {
  const { workspace: named, project } = listing.answers;
  const found =
    named !== undefined || project === undefined
      ? setupWorkspaceFound(named)
      : setupWorkspaceOf(listing, project);
  if (found.choice !== "Workspace") return found;
  const workspace = found.workspace;
  if (project !== undefined || workspace === undefined || !listing.inventoried)
    return setupMade("Named", workspace, project);
  const within = listing.projects.filter(
    (partition) => partition.tenant === workspace,
  );
  if (within.length <= 1 && listing.projectsWhole)
    return setupMade("Named", workspace, within[0]?.project);
  if (proposed !== undefined)
    return setupMade("Remote", proposed.tenant, proposed.project);
  return setupOpenProject(listing, workspace);
}

function setupChoiceOf(
  listing: SetupListing,
  proposed: PartitionIdentity | undefined,
): SetupChoice {
  return listing.answers.workspace === undefined &&
    listing.answers.project === undefined
    ? setupChoiceUnnamed(listing, proposed)
    : setupChoiceNamed(listing, proposed);
}

interface SetupSeeking extends SetupSoughtIn {
  readonly partitions: readonly PartitionIdentity[];
}

function setupCandidates(
  listing: SetupListing,
  choice: SetupChoice,
): SetupSeeking {
  const none: SetupSeeking = { within: undefined, partitions: [] };
  if (choice.choice !== "Open" || !listing.projectsWhole) return none;
  if (listing.answers.project !== undefined) return none;
  return choice.open === "workspace"
    ? { within: undefined, partitions: listing.projects }
    : {
        within: choice.workspace,
        partitions: listing.projects.filter(
          (partition) => partition.tenant === choice.workspace,
        ),
      };
}

export function setupBound(
  repositories: readonly ProjectRepositoryListedResponse[],
  remote: SetupRemote,
): boolean {
  return repositories.some(
    (binding) =>
      binding.retiredAt === undefined &&
      setupRepositoryRead(binding.repository)?.key === remote.key,
  );
}

function setupProposalOf(
  remote: SetupRemote,
  candidates: readonly SetupCandidate[],
  within: string | undefined,
): SetupProposal {
  const partitions = candidates
    .filter(
      (candidate) =>
        candidate.repositories.read === "Got" &&
        setupBound(candidate.repositories.value, remote),
    )
    .map((candidate) => candidate.partition);
  const [partition] = partitions;
  if (partitions.length > 1) return { proposal: "Several", within, partitions };
  const unread = candidates.some(
    (candidate) =>
      candidate.repositories.read !== "Got" || !candidate.repositories.whole,
  );
  if (unread) return { proposal: "Unread", within };
  return partition === undefined
    ? { proposal: "Unbound", within }
    : { proposal: "One", within, partition };
}

async function setupRepositoriesRead(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<SetupRepositories> {
  return setupGot(
    await apiProjectRepositories(ports, partition, { reach: false }),
    (answered) => answered.repositories,
    (answered) => answered.repositories.length < projectRepositoriesAnsweredMax,
  );
}

interface SetupSought {
  readonly proposal: SetupProposal;
  readonly candidates: readonly SetupCandidate[];
}

async function setupSought(
  ports: ApiPorts,
  remote: SetupRemote | undefined,
  seeking: SetupSeeking,
): Promise<SetupSought> {
  const { within, partitions } = seeking;
  if (remote === undefined || partitions.length === 0)
    return { proposal: { proposal: "Unsought" }, candidates: [] };
  if (partitions.length > setupCandidatesMax)
    return { proposal: { proposal: "Unread", within }, candidates: [] };
  const candidates = await Promise.all(
    partitions.map(async (partition) => ({
      partition,
      repositories: await setupRepositoriesRead(ports, partition),
    })),
  );
  return { proposal: setupProposalOf(remote, candidates, within), candidates };
}

type SetupProjectReads = Pick<
  SetupReads,
  | "settings"
  | "repositories"
  | "work"
  | "placement"
  | "personal"
  | "landed"
  | "moving"
  | "drafts"
>;

const setupProjectUnasked: SetupProjectReads = {
  settings: setupUnasked,
  repositories: setupUnasked,
  work: setupUnasked,
  placement: setupUnasked,
  personal: setupUnasked,
  landed: setupUnasked,
  moving: setupUnasked,
  drafts: setupUnasked,
};

async function setupProjectRead(
  ports: ApiPorts,
  partition: PartitionIdentity,
  held: SetupRepositories | undefined,
): Promise<SetupProjectReads> {
  const [
    settings,
    repositories,
    work,
    placement,
    personal,
    landed,
    moving,
    drafts,
  ] = await Promise.all([
    apiSelectorSettings(ports, partition),
    held ?? setupRepositoriesRead(ports, partition),
    apiExecutionPlacement(ports, partition),
    apiSessionPlacement(ports, partition),
    apiPersonalRunner(ports, partition.tenant),
    apiProject(ports, partition, { phase: ["Done"], limit: 1 }),
    apiProject(ports, partition, {
      phase: setupMovingPhases,
      order: "RecentActivity",
    }),
    apiDrafts(ports, partition, { limit: 1 }),
  ]);
  const all = (): boolean => true;
  return {
    settings: setupGot(settings, (answered) => answered, all),
    repositories,
    work: setupGot(work, (answered) => answered, all),
    placement: setupGot(placement, (answered) => answered, all),
    personal:
      personal.outcome === "Absent"
        ? { read: "Got", value: { registered: false }, whole: true }
        : setupGot(
            personal,
            (answered) => ({
              registered: true,
              standing: workRunnerPersonal(answered, partition.project),
            }),
            all,
          ),
    landed: setupGot(landed, (answered) => answered.tickets, all),
    moving: setupGot(
      moving,
      (answered) => answered.tickets,
      (answered) =>
        answered.nextCursor === undefined && answered.nextAfter === undefined,
    ),
    drafts: setupGot(drafts, (answered) => answered.drafts, all),
  };
}

export function setupLanding(
  moving: SetupReads["moving"],
): readonly TicketResponse[] {
  return moving.read === "Got"
    ? moving.value.filter((ticket) => ticket.phase === setupLandingPhase)
    : [];
}

async function setupTicketLandingsRead(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
): Promise<SetupTicketLandings> {
  return {
    ticket,
    landings: setupGot(
      await apiTicketLandings(ports, partition, ticket),
      (answered) => answered.landings,
      (answered) => !answered.truncated,
    ),
  };
}

async function setupLandingsRead(
  ports: ApiPorts,
  partition: PartitionIdentity,
  moving: SetupReads["moving"],
): Promise<readonly SetupTicketLandings[]> {
  return Promise.all(
    setupLanding(moving)
      .slice(0, setupLandingsMax)
      .map((ticket) =>
        setupTicketLandingsRead(ports, partition, ticket.ticket),
      ),
  );
}

function setupRunning(moving: SetupReads["moving"]): readonly TicketResponse[] {
  return moving.read === "Got"
    ? moving.value
        .filter((ticket) =>
          setupRunningPhases.some((phase) => phase === ticket.phase),
        )
        .slice(0, setupLandingsMax)
    : [];
}

async function setupExecutionsRead(
  ports: ApiPorts,
  partition: PartitionIdentity,
  moving: SetupReads["moving"],
): Promise<readonly SetupTicketExecutions[]> {
  return Promise.all(
    setupRunning(moving).map(async (ticket) => ({
      ticket: ticket.ticket,
      executions: setupGot(
        await apiExecutions(ports, partition, { ticket: ticket.ticket }),
        (answered) => answered.executions,
        (answered) => answered.nextCursor === undefined,
      ),
    })),
  );
}

async function setupDoneLandingsRead(
  ports: ApiPorts,
  partition: PartitionIdentity,
  project: SetupProjectReads,
): Promise<SetupTicketLandings | undefined> {
  const [done] = project.landed.read === "Got" ? project.landed.value : [];
  if (done === undefined || !setupBootstrapped(project.repositories))
    return undefined;
  return setupTicketLandingsRead(ports, partition, done.ticket);
}

export function setupProjectListed(
  inventory: SetupReads["inventory"],
  named: PartitionIdentity,
): boolean {
  return (
    inventory.read === "Got" &&
    inventory.value.some(
      (partition) =>
        partition.tenant === named.tenant &&
        partition.project === named.project,
    )
  );
}

export function setupPartition(
  choice: SetupChoice,
  inventory: SetupReads["inventory"],
): PartitionIdentity | undefined {
  if (choice.choice !== "Made") return undefined;
  const { workspace: tenant, project } = choice;
  if (tenant === undefined || project === undefined) return undefined;
  const named = { tenant, project };
  const ruledOut =
    inventory.read === "Got" &&
    inventory.whole &&
    !setupProjectListed(inventory, named);
  return ruledOut ? undefined : named;
}

export function setupBindingMeant(
  read: SetupRepositories,
): ProjectRepositoryListedResponse | undefined {
  if (read.read !== "Got") return undefined;
  const added = read.value.filter((held) => held.retiredAt === undefined);
  return (
    added.find((held) => held.configured) ?? (read.whole ? added[0] : undefined)
  );
}

export function setupBootstrapped(read: SetupRepositories): boolean {
  return setupBindingMeant(read)?.configurationsHeld?.result === "Bootstrapped";
}

interface SetupGrantsAccount {
  readonly owner: string | undefined;
  readonly both: boolean;
}

function setupGrantsAccount(
  repositories: SetupRepositories,
  remote: SetupRemote | undefined,
): SetupGrantsAccount | undefined {
  const binding = setupBindingMeant(repositories);
  if (binding !== undefined)
    return { owner: setupRepositoryOwner(binding.repository), both: true };
  if (remote === undefined || repositories.read !== "Got") return undefined;
  if (!repositories.whole) return undefined;
  return { owner: setupRemoteOwner(remote), both: false };
}

export function setupRemoteOwner(remote: SetupRemote): string | undefined {
  return setupRepositoryOwner(`https://${remote.said}`);
}

function setupOwnerClaims(
  installations: readonly ForgeInstallationResponse[],
  owner: string | undefined,
): readonly ForgeInstallationResponse[] {
  return forgeApps.flatMap((app) => {
    const claim = installations.find(
      (held) => held.app === app && held.account === owner,
    );
    return claim === undefined ? [] : [claim];
  });
}

async function setupGrantRead(
  ports: ApiPorts,
  workspace: string,
  claim: ForgeInstallationResponse,
  remote: boolean,
): Promise<SetupGrant> {
  const listed = setupGot(
    await apiForgeInstallationRepositories(
      ports,
      workspace,
      claim.installationId,
    ),
    (answered) => answered.repositories,
    (answered) => !answered.truncated,
  );
  const asked = remote && listed.read === "Got";
  return {
    app: claim.app,
    listed,
    settings: asked
      ? setupGot(
          await apiForgeInstallationPermissions(
            ports,
            workspace,
            claim.installationId,
          ),
          (answered) => answered.settingsUrl,
          () => true,
        )
      : setupUnasked,
  };
}

async function setupGrantsRead(
  ports: ApiPorts,
  workspace: string | undefined,
  installations: SetupReads["installations"],
  account: SetupGrantsAccount | undefined,
  remote: SetupRemote | undefined,
): Promise<readonly SetupGrant[]> {
  if (account === undefined || workspace === undefined) return [];
  if (installations.read !== "Got") return [];
  const claims = setupOwnerClaims(installations.value, account.owner);
  if (account.both && claims.length < forgeApps.length) return [];
  return Promise.all(
    claims.map((claim) =>
      setupGrantRead(
        ports,
        workspace,
        claim,
        !account.both && remote !== undefined,
      ),
    ),
  );
}

async function setupAppsRead(
  ports: ApiPorts,
  installations: SetupReads["installations"],
  account: SetupGrantsAccount | undefined,
): Promise<SetupReads["apps"]> {
  if (account === undefined || account.both) return setupUnasked;
  if (installations.read !== "Got" || account.owner === undefined)
    return setupUnasked;
  const claims = setupOwnerClaims(installations.value, account.owner);
  if (claims.length === forgeApps.length) return setupUnasked;
  return setupGot(
    await apiForgeApps(ports),
    (answered) => answered,
    () => true,
  );
}

async function setupChosenRead(
  ports: ApiPorts,
  choice: SetupChoice,
  inventory: SetupReads["inventory"],
  candidates: readonly SetupCandidate[],
  remote: SetupRemote | undefined,
): Promise<
  SetupProjectReads &
    Pick<
      SetupReads,
      | "installations"
      | "grants"
      | "apps"
      | "landings"
      | "executions"
      | "doneLandings"
    >
> {
  const partition = setupPartition(choice, inventory);
  const held = candidates.find(
    (candidate) =>
      candidate.partition.tenant === partition?.tenant &&
      candidate.partition.project === partition.project,
  )?.repositories;
  const [installations, project] = await Promise.all([
    choice.choice === "Made" && choice.workspace !== undefined
      ? apiForgeInstallations(ports, choice.workspace).then((answered) =>
          setupGot(
            answered,
            (value) => value.installations,
            (value) => !value.truncated,
          ),
        )
      : setupUnasked,
    partition === undefined
      ? setupProjectUnasked
      : setupProjectRead(ports, partition, held),
  ]);
  const account = setupGrantsAccount(project.repositories, remote);
  const [grants, apps, landings, executions, doneLandings] = await Promise.all([
    setupGrantsRead(ports, partition?.tenant, installations, account, remote),
    setupAppsRead(ports, installations, account),
    partition === undefined
      ? []
      : setupLandingsRead(ports, partition, project.moving),
    partition === undefined
      ? []
      : setupExecutionsRead(ports, partition, project.moving),
    partition === undefined
      ? undefined
      : setupDoneLandingsRead(ports, partition, project),
  ]);
  return {
    ...project,
    installations,
    grants,
    apps,
    landings,
    executions,
    doneLandings,
  };
}

async function setupInventoryRead(
  ports: ApiPorts,
): Promise<SetupReads["inventory"]> {
  const projects: PartitionIdentity[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < projectInventoryPagesMax; page += 1) {
    const read = setupGot(
      await apiProjectInventory(ports, { cursor }),
      (answered) => answered,
      () => true,
    );
    if (read.read !== "Got") return read;
    projects.push(...read.value.projects);
    cursor = read.value.nextCursor;
    if (cursor === undefined) break;
  }
  return { read: "Got", value: projects, whole: cursor === undefined };
}

export async function readSetup(
  ports: ApiPorts,
  chosen: SetupChosen,
): Promise<SetupReads> {
  const inventory = await setupInventoryRead(ports);
  const listing = setupListing(chosen, inventory);
  const sought = await setupSought(
    ports,
    chosen.remote,
    setupCandidates(listing, setupChoiceOf(listing, undefined)),
  );
  const choice = setupChoiceOf(
    listing,
    sought.proposal.proposal === "One" ? sought.proposal.partition : undefined,
  );
  return {
    site: chosen.site,
    remote: chosen.remote,
    workspaces: chosen.workspaces,
    inventory,
    proposal: sought.proposal,
    choice,
    ...(await setupChosenRead(
      ports,
      choice,
      inventory,
      sought.candidates,
      chosen.remote,
    )),
  };
}
