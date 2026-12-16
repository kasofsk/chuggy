import type {
  ForgeAppsResponse,
  ForgeInstallationResponse,
  ForgeInstallationsResponse,
  ForgeRepositoryResponse,
  ProjectRepositoryConfigurationsResponse,
  ProjectRepositoryConfiguredResponse,
  ProjectRepositoryResponse,
  ProjectRepositoryWorkerReachResponse,
  RepositoryConfigurationIgnoredResponse,
} from "../../../../src/contract/responses.ts";
import type { ProjectRepositoryConfigurationDeferralName } from "../../../../src/contract/rosters.ts";
import { repositoryConfigurationRoot } from "../../../../src/contract/configurationDocument.ts";

import type { ApiFailure, ApiResult } from "./apiRequest.ts";
import type { ProjectRepositoryBindAnswer } from "./apiRoutes.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import {
  forgePortalInstallations,
  forgeWorkerlessAccounts,
} from "./forgeInstallation.ts";
import type { ForgeReturnWord } from "./forgeReturn.ts";
import type { PanelState } from "./freshness.ts";
import { httpsUrl } from "./httpsUrl.ts";
import type { WorkRunner } from "./workRunner.ts";

export function repositoryLabel(repository: string): string {
  const segments = repository.split("/").filter((segment) => segment !== "");
  const last = segments.slice(-2);
  return last.length === 2 ? last.join("/").replace(/\.git$/u, "") : repository;
}

export function repositoryPage(repository: string): string | undefined {
  const parsed = httpsUrl(repository);
  return parsed === undefined
    ? undefined
    : parsed.href.replace(/\/$/u, "").replace(/\.git$/u, "");
}

export function repositoryHost(repository: string): string | undefined {
  let parsed: URL;
  try {
    parsed = new URL(repository);
  } catch {
    return undefined;
  }
  return parsed.host === "" ? undefined : parsed.host;
}

export interface InstallationGrant {
  readonly account: string;
  readonly repositories: readonly ForgeRepositoryResponse[];
  readonly truncated: boolean;
}

export function repositoriesWorkerless(
  portal: readonly InstallationGrant[],
  worker: readonly InstallationGrant[],
): readonly string[] {
  return portal.flatMap((listed) => {
    const granted = worker.find((grant) => grant.account === listed.account);
    if (granted === undefined || granted.truncated) return [];
    return listed.repositories
      .map((repository) => repository.url)
      .filter((url) => !granted.repositories.some((held) => held.url === url));
  });
}

export interface RepositoryDrawn {
  readonly repository: ForgeRepositoryResponse;
  readonly listed: boolean;
}

export function repositoriesDrawn(
  drawn: readonly RepositoryDrawn[],
  read: readonly ForgeRepositoryResponse[],
): readonly RepositoryDrawn[] {
  const listed = new Map(
    read.map((repository) => [repository.url, repository]),
  );
  const kept = drawn.map((row) => {
    const relisted = listed.get(row.repository.url);
    return relisted === undefined
      ? { repository: row.repository, listed: false }
      : { repository: relisted, listed: true };
  });
  const held = new Set(drawn.map((row) => row.repository.url));
  const brought = read
    .filter((repository) => !held.has(repository.url))
    .map((repository) => ({ repository, listed: true }));
  return [...kept, ...brought];
}

export interface RepositoryChoice {
  readonly repository: ForgeRepositoryResponse;
  readonly listed: boolean;
  readonly bound: boolean;
  readonly workerless: boolean;
}

export function repositoryChoices(
  drawn: readonly RepositoryDrawn[],
  bound: readonly ProjectRepositoryResponse[],
  workerless: readonly string[],
): readonly RepositoryChoice[] {
  return drawn.map(({ repository, listed }) => ({
    repository,
    listed,
    bound: bound.some(
      (held) =>
        held.repository === repository.url && held.retiredAt === undefined,
    ),
    workerless: workerless.includes(repository.url),
  }));
}

export const repositoryUnlisted: Copy = { id: "repositories-unlisted" };

export const repositoryUnbound: Copy = { id: "repositories-unbound" };

export const repositoriesTruncated: Copy = { id: "repositories-truncated" };

export const repositoryWorkerMissing: Copy = {
  id: "repositories-worker-missing",
};

export interface RepositoryWorkerReachLine {
  readonly status: Copy;
  readonly detail: Copy;
  readonly settingsUrl?: string;
}

export function repositoryWorkerReachLine(
  reach: ProjectRepositoryWorkerReachResponse,
): RepositoryWorkerReachLine {
  switch (reach.reach) {
    case "Unselected":
      return {
        status: repositoryWorkerMissing,
        detail: {
          id: "repositories-reach-unselected",
          args: { installation: reach.installationId },
        },
        settingsUrl: reach.settingsUrl,
      };
    case "Unclaimed":
      return {
        status: repositoryWorkerMissing,
        detail: {
          id: "repositories-reach-unclaimed",
          args: { account: reach.account },
        },
      };
    case "Unknown":
      return {
        status: { id: "repositories-reach-unread" },
        detail: { id: "repositories-reach-unknown" },
      };
  }
}

export interface ForgeReachable {
  readonly repositories: readonly ForgeRepositoryResponse[];
  readonly truncated: boolean;
  readonly workerless: readonly string[] | undefined;
}

export const repositoryRosterPolledMs = 15_000;

export const repositoryRosterRereadsMax = 40;

export function repositoryRosterRereadMs(rereads: number): number | undefined {
  return rereads < repositoryRosterRereadsMax
    ? repositoryRosterPolledMs
    : undefined;
}

export const repositoryListingsInFlightMax = 4;

export async function repositoryListingsRead<Answer>(
  installations: readonly ForgeInstallationResponse[],
  read: (installation: ForgeInstallationResponse) => Promise<Answer>,
): Promise<readonly Answer[]> {
  const answers: Answer[] = [];
  let next = 0;
  const reading = async (): Promise<void> => {
    while (next < installations.length) {
      const index = next;
      next += 1;
      const installation = installations[index];
      if (installation === undefined) return;
      answers[index] = await read(installation);
    }
  };
  await Promise.all(
    Array.from(
      {
        length: Math.min(repositoryListingsInFlightMax, installations.length),
      },
      reading,
    ),
  );
  return answers;
}

export const repositoryAddAnchor = "add";

export function repositoryAddReturnPath(path: string): string {
  return `${path}#${repositoryAddAnchor}`;
}

export function repositoryAddClosedPath(
  path: string,
  anchor: string,
): string | undefined {
  return anchor === repositoryAddAnchor ? path : undefined;
}

export function repositoryAddable(
  accounts: PanelState<ForgeInstallationsResponse>,
  apps: PanelState<ForgeAppsResponse>,
): boolean {
  if (accounts.state !== "Ready") return false;
  return (
    forgePortalInstallations(accounts.value.installations).length > 0 ||
    (apps.state === "Ready" && apps.value.authorization !== undefined)
  );
}

export function repositoryAddOpened(
  anchor: string,
  returned: ForgeReturnWord | undefined,
  carried: boolean,
): boolean {
  return anchor === repositoryAddAnchor && (returned === undefined || carried);
}

export const forgeAccountsWithheld: Copy = {
  id: "repositories-accounts-withheld",
};

const repositoryOffersNotConfigured: Copy = {
  id: "repositories-offers-not-configured",
};

export const repositoryAddHow: Copy = { id: "repositories-add-how" };

export const repositoryOffersSteps = ["Connect", "InstallWorker"] as const;

export type RepositoryOffersStep = (typeof repositoryOffersSteps)[number];

export const repositorySteps = [...repositoryOffersSteps, "Add"] as const;

export type RepositoryStep = (typeof repositorySteps)[number];

export const repositoryStepLabels: Readonly<Record<RepositoryStep, Copy>> = {
  Connect: { id: "repositories-step-connect" },
  InstallWorker: { id: "repositories-step-install-worker" },
  Add: { id: "repositories-step-add" },
};

export function repositoryStepCurrent(
  line: RepositoryOffersLine | undefined,
  addLeads: boolean,
): RepositoryStep | undefined {
  if (line?.step !== undefined) return line.step;
  return addLeads ? "Add" : undefined;
}

export interface RepositoryOffersLine {
  readonly status: Copy;
  readonly step: RepositoryOffersStep | undefined;
}

function repositoryOffersSaid(status: Copy): RepositoryOffersLine {
  return { status, step: undefined };
}

export function repositoryOffersLine(
  accounts: PanelState<ForgeInstallationsResponse>,
  apps: PanelState<ForgeAppsResponse>,
): RepositoryOffersLine | undefined {
  switch (accounts.state) {
    case "Pending":
      return undefined;
    case "Absent":
      return repositoryOffersSaid({ id: "repositories-offers-withheld" });
    case "Failed":
      return repositoryOffersSaid({ id: "repositories-offers-failed" });
    case "Ready": {
      const installations = accounts.value.installations;
      return installations.length === 0
        ? repositoryOffersLineUnconnected(apps)
        : repositoryOffersLineClaimed(installations);
    }
  }
}

function repositoryOffersLineUnconnected(
  apps: PanelState<ForgeAppsResponse>,
): RepositoryOffersLine | undefined {
  switch (apps.state) {
    case "Pending":
      return undefined;
    case "Absent":
      return repositoryOffersSaid(repositoryOffersNotConfigured);
    case "Failed":
      return repositoryOffersSaid({ id: "repositories-github-unavailable" });
    case "Ready":
      return apps.value.authorization === undefined
        ? repositoryOffersSaid(repositoryOffersNotConfigured)
        : { status: { id: "repositories-offers-connect" }, step: "Connect" };
  }
}

function repositoryOffersLineClaimed(
  installations: readonly ForgeInstallationResponse[],
): RepositoryOffersLine | undefined {
  if (forgePortalInstallations(installations).length === 0)
    return repositoryOffersSaid({ id: "repositories-offers-portal-missing" });
  const [workerless] = forgeWorkerlessAccounts(installations);
  return workerless === undefined
    ? undefined
    : {
        status: {
          id: "repositories-offers-worker-missing",
          args: { account: workerless },
        },
        step: "InstallWorker",
      };
}

export function repositoryRefusalStatus(
  refusal: Exclude<
    ApiFailure,
    { readonly outcome: "Rejected" } | { readonly outcome: "Conflict" }
  >,
): Copy {
  switch (refusal.outcome) {
    case "Retryable":
      return { id: "repositories-deferring" };
    case "Absent":
      return { id: "repositories-not-found" };
    case "Unauthenticated":
      return { id: "repositories-signed-out" };
    case "Fault":
      return { id: "repositories-failed" };
    case "Unreachable":
      return { id: "repositories-unreachable" };
    case "Unreadable":
      return { id: "repositories-unreadable" };
  }
}

export interface RepositoryStepStatus {
  readonly status: CopyOrData;
  readonly retry: boolean;
}

export const repositoryDeferrals: Readonly<
  Record<
    ProjectRepositoryConfigurationDeferralName,
    Omit<RepositoryStepStatus, "status"> & { readonly status: Copy }
  >
> = {
  NotConfigured: {
    status: { id: "repositories-deferral-not-configured" },
    retry: false,
  },
  NoBootstrapImage: {
    status: { id: "repositories-deferral-no-bootstrap-image" },
    retry: false,
  },
  DefaultBranchAbsent: {
    status: { id: "repositories-deferral-default-branch-absent" },
    retry: false,
  },
  DefaultBranchUnavailable: {
    status: { id: "repositories-github-unavailable" },
    retry: true,
  },
  RepositoryAbsent: {
    status: { id: "repositories-deferral-repository-absent" },
    retry: false,
  },
  SnapshotAbsent: {
    status: { id: "repositories-deferral-snapshot-absent" },
    retry: true,
  },
  SnapshotUnavailable: {
    status: { id: "repositories-github-unavailable" },
    retry: true,
  },
  SnapshotRefused: {
    status: { id: "repositories-deferral-snapshot-refused" },
    retry: false,
  },
  DeclarationsRefused: {
    status: { id: "repositories-deferral-declarations-refused" },
    retry: false,
  },
  IdentityConflict: {
    status: { id: "repositories-deferral-identity-conflict" },
    retry: false,
  },
  BootstrapDiffers: {
    status: { id: "repositories-deferral-bootstrap-differs" },
    retry: false,
  },
  StaleBinding: {
    status: { id: "repositories-deferral-stale-binding" },
    retry: true,
  },
  NotFound: {
    status: { id: "repositories-deferral-project-not-found" },
    retry: false,
  },
  ParentNotFound: {
    status: { id: "repositories-deferral-project-not-found" },
    retry: false,
  },
  StepFailed: {
    status: { id: "repositories-deferral-step-failed" },
    retry: true,
  },
};

export interface RepositoryNote {
  readonly status: CopyOrData;
  readonly ticketOffered: boolean;
  readonly ignored?: Copy;
}

const repositoryDeclarationDirectory = repositoryConfigurationRoot.replace(
  /[^/]+\/$/u,
  "",
);

export function repositoryIgnoredLine(
  ignored: RepositoryConfigurationIgnoredResponse,
): Copy {
  const directory = repositoryDeclarationDirectory;
  const count = ignored.paths.length;
  if (count === 0)
    return { id: "repositories-ignored-some", args: { directory } };
  return ignored.truncated
    ? { id: "repositories-ignored-more", args: { count, directory } }
    : { id: "repositories-ignored", args: { count, directory } };
}

function repositoryConfigurationsNoteIgnored(
  ignored: RepositoryConfigurationIgnoredResponse | undefined,
): { readonly ignored?: Copy } {
  return ignored === undefined
    ? {}
    : { ignored: repositoryIgnoredLine(ignored) };
}

function repositoryConfigurationsNote(
  configurations: ProjectRepositoryConfigurationsResponse,
): Omit<RepositoryNote, "status"> & { readonly status: Copy } {
  switch (configurations.result) {
    case "Imported":
      return {
        status: { id: "repositories-configurations-imported" },
        ticketOffered: true,
      };
    case "Bootstrapped":
      return {
        status: { id: "repositories-configuration-added" },
        ticketOffered: true,
        ...repositoryConfigurationsNoteIgnored(configurations.ignored),
      };
    case "Deferred":
      return {
        status: repositoryDeferrals[configurations.reason].status,
        ticketOffered: false,
      };
  }
}

export function repositoryConfigureStatus(
  result: ApiResult<ProjectRepositoryConfiguredResponse>,
): RepositoryStepStatus {
  if (result.outcome === "Ok") {
    const configurations = result.value.configurations;
    switch (configurations.result) {
      case "Imported":
        return { status: { id: "repositories-step-imported" }, retry: false };
      case "Bootstrapped":
        return { status: { id: "repositories-step-added" }, retry: false };
      case "Deferred":
        return repositoryDeferrals[configurations.reason];
    }
  }
  if (result.outcome === "Conflict")
    return result.code === "RepositoryRetired"
      ? { status: repositoryUnbound, retry: false }
      : { status: { id: "repositories-conflict" }, retry: true };
  if (result.outcome === "Rejected")
    return { status: { id: "repositories-refused" }, retry: true };
  return { status: repositoryRefusalStatus(result), retry: true };
}

export interface RepositoryUnbindQuestion {
  readonly question: Copy;
  readonly line: Copy;
}

export function repositoryUnbindQuestion(
  repository: string,
): RepositoryUnbindQuestion {
  const label = repositoryLabel(repository);
  return {
    question: {
      id: "repositories-unbind-question",
      args: { repository: label },
    },
    line: { id: "repositories-unbind-line", args: { repository: label } },
  };
}

export function repositoryUnbindNote(failure: ApiFailure): Copy {
  if (failure.outcome === "Rejected") return { id: "repositories-refused" };
  if (failure.outcome === "Conflict") return { id: "repositories-conflict" };
  return repositoryRefusalStatus(failure);
}

export type RepositoryBindOutcome =
  | {
      readonly outcome: "Bound";
      readonly repository: string;
      readonly configurations: ProjectRepositoryConfigurationsResponse;
    }
  | { readonly outcome: "AlreadyBound"; readonly repository: string }
  | { readonly outcome: "Refused"; readonly status: Copy };

export function repositoryBindOutcome(
  result: ApiResult<ProjectRepositoryBindAnswer>,
): RepositoryBindOutcome {
  if (result.outcome === "Ok")
    return "configurations" in result.value
      ? {
          outcome: "Bound",
          repository: result.value.repository,
          configurations: result.value.configurations,
        }
      : { outcome: "AlreadyBound", repository: result.value.repository };
  if (result.outcome === "Rejected")
    return {
      outcome: "Refused",
      status:
        result.code === "RepositoryNotInstalled"
          ? { id: "repositories-not-installed" }
          : { id: "repositories-refused" },
    };
  if (result.outcome === "Conflict")
    return {
      outcome: "Refused",
      status:
        result.code === "RepositoryBound"
          ? { id: "repositories-bound-elsewhere" }
          : { id: "repositories-conflict" },
    };
  return { outcome: "Refused", status: repositoryRefusalStatus(result) };
}

export function repositoryBindNote(
  outcome: RepositoryBindOutcome,
): Omit<RepositoryNote, "status"> & { readonly status: Copy } {
  switch (outcome.outcome) {
    case "Bound": {
      const note = repositoryConfigurationsNote(outcome.configurations);
      return {
        ...note,
        status: {
          id: "repositories-bound-named",
          args: {
            repository: repositoryLabel(outcome.repository),
            status: note.status,
          },
        },
      };
    }
    case "AlreadyBound":
      return {
        status: {
          id: "repositories-bound-already",
          args: { repository: repositoryLabel(outcome.repository) },
        },
        ticketOffered: false,
      };
    case "Refused":
      return { status: outcome.status, ticketOffered: false };
  }
}

export type RepositoryNextStep = "AddRunner" | "NewTicket";

export function repositoryNextStep(
  ticketOffered: boolean,
  runner: WorkRunner,
): RepositoryNextStep | undefined {
  if (!ticketOffered) return undefined;
  switch (runner) {
    case "Held":
      return undefined;
    case "NoRunner":
      return "AddRunner";
    case "Clear":
      return "NewTicket";
  }
}

export function repositoryAddLeads(view: {
  readonly bindings: readonly ProjectRepositoryResponse[] | undefined;
  readonly installations: readonly ForgeInstallationResponse[];
  readonly line: RepositoryOffersLine | undefined;
}): boolean {
  return (
    view.bindings?.length === 0 &&
    forgePortalInstallations(view.installations).length > 0 &&
    view.line?.step === undefined
  );
}
