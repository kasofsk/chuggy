import type { AccessTokenAccess } from "../../contract/accessToken.ts";
import { nativeHttpRoutes, type NativeHttpRoute } from "../../contract/http.ts";
import type { AccessTokenBearerIdentity } from "../../interpreter/accessToken.ts";
import type { SessionBearerMethod } from "./sessionBearerScope.ts";

export type AccessTokenMethodClass = AccessTokenAccess | "Refused";

export type AccessTokenRouteClass =
  | "Public"
  | Readonly<Partial<Record<SessionBearerMethod, AccessTokenMethodClass>>>;

const read = { GET: "Read" } as const;
const readWrite = { GET: "Read", POST: "Write" } as const;
const readRefusedWrite = { GET: "Read", POST: "Refused" } as const;
const readRefusedReplace = { GET: "Read", PUT: "Refused" } as const;
const refusedRead = { GET: "Refused" } as const;
const refusedWrite = { POST: "Refused" } as const;
const refusedReplace = { PUT: "Refused" } as const;
const refusedRemove = { DELETE: "Refused" } as const;
const refusedReadWrite = { GET: "Refused", POST: "Refused" } as const;
const refusedReadRemove = { GET: "Refused", DELETE: "Refused" } as const;
const refusedReplaceRemove = { PUT: "Refused", DELETE: "Refused" } as const;

export const accessTokenRouteClasses = {
  contract: "Public",
  configurationSchema: "Public",
  installation: "Public",
  runnerReleases: "Public",
  personalRunnerRegistrations: "Public",
  actionApprovals: "Public",
  actionReports: "Public",
  projects: refusedReadWrite,
  projectDeletion: refusedReadRemove,
  tenantDeletion: refusedReadRemove,
  forgeApps: refusedRead,
  forgeAuthorizations: refusedWrite,
  forgeInstallations: refusedRead,
  forgeInstallationRepositories: refusedRead,
  forgeInstallationPermissions: refusedRead,
  personalRunnerRegistrationTokens: refusedWrite,
  personalRunnerPermit: refusedRead,
  personalRunner: refusedReadRemove,
  personalRunnerProject: refusedReplaceRemove,
  personalRunnerRunner: refusedRemove,
  personalRunnerMember: refusedRemove,
  agentAccounts: refusedRead,
  agentAccountSettings: refusedReplace,
  agentAccountPresses: refusedWrite,
  agentAccountCredential: refusedRemove,
  agentAccountCredentialOff: refusedReplaceRemove,
  ownThemes: refusedReadWrite,
  ownTheme: { GET: "Refused", PUT: "Refused", DELETE: "Refused" },
  themeChoice: { GET: "Refused", PUT: "Refused", DELETE: "Refused" },
  chatHostRegistrationTokens: refusedWrite,
  chatHost: refusedReadRemove,
  chatAbilities: refusedRead,
  chatProjects: refusedRead,
  chatThreads: refusedReadWrite,
  chatThread: refusedRead,
  chatThreadTranscript: refusedRead,
  chatThreadContext: refusedRead,
  chatThreadMessages: refusedWrite,
  chatThreadClose: refusedWrite,
  chatThreadRename: refusedWrite,
  chatThreadHide: refusedWrite,
  chatThreadLive: refusedRead,
  chatThreadTurnStop: refusedWrite,
  project: read,
  tickets: read,
  ticket: read,
  ticketNativeActions: read,
  ticketNativeActionHistory: read,
  ticketActionReach: read,
  configurationHead: read,
  ticketLandings: read,
  ticketTake: { POST: "Write" },
  ticketReturn: { POST: "Write" },
  ticketProposalMerge: refusedWrite,
  landingQueues: read,
  nativeActions: read,
  inbox: read,
  operationalStatus: read,
  selectorSettings: readRefusedReplace,
  selectorSettingsHistory: read,
  executions: read,
  execution: read,
  outputContent: read,
  projectArtifacts: refusedWrite,
  projectArtifact: read,
  runTurns: read,
  runContext: read,
  runTranscript: read,
  runConfiguration: read,
  runError: read,
  operations: { POST: "Write" },
  operation: { GET: "Read", DELETE: "Refused" },
  notifications: read,
  events: refusedRead,
  configurations: read,
  configurationImports: refusedWrite,
  configuration: read,
  forgeCredentials: refusedWrite,
  projectRepositories: readRefusedWrite,
  projectRepositoryLanding: refusedReplace,
  projectRepositoryRetirement: refusedReplace,
  projectRepositoryConfigurations: refusedReplace,
  connectors: refusedRead,
  connectorHistory: refusedRead,
  connector: refusedReplaceRemove,
  executionPlacement: readRefusedReplace,
  sessionPlacement: readRefusedReplace,
  projectTheme: readRefusedReplace,
  projectThemeOverride: { GET: "Refused", PUT: "Refused", DELETE: "Refused" },
  projectAppearance: refusedRead,
  projectImages: read,
  projectImage: refusedReplaceRemove,
  hostedRuns: read,
  abilities: read,
  accessTokens: refusedReadWrite,
  accessToken: refusedRemove,
  drafts: readWrite,
  draftInitialization: read,
  draft: { GET: "Read", PUT: "Write", DELETE: "Write" },
  dispatchView: read,
  epics: readWrite,
  epic: read,
  epicHistory: read,
  epicGraph: read,
  threads: readRefusedWrite,
  threadLimit: readRefusedReplace,
  thread: read,
  threadTranscript: read,
  threadContext: read,
  threadMessages: refusedWrite,
  threadTurnStop: refusedWrite,
  threadOfferReplies: refusedWrite,
  threadClose: refusedWrite,
  threadRename: refusedWrite,
  threadHide: refusedWrite,
  threadLive: refusedRead,
} as const satisfies Readonly<Record<NativeHttpRoute, AccessTokenRouteClass>>;

export const accessTokenMethodClasses: ReadonlyMap<
  string,
  AccessTokenMethodClass
> = new Map(
  Object.entries(accessTokenRouteClasses).flatMap(([name, classed]) =>
    classed === "Public"
      ? []
      : Object.entries(
          classed as Readonly<Record<string, AccessTokenMethodClass>>,
        ).map(
          ([method, admitted]) =>
            [
              `${method} ${nativeHttpRoutes[name as NativeHttpRoute]}`,
              admitted,
            ] as const,
        ),
  ),
);

export type AccessTokenAdmission =
  "Admitted" | "OtherPartition" | "ReadOnly" | "Refused";

export type AccessTokenConfinement = Pick<
  AccessTokenBearerIdentity,
  "partition" | "access"
>;

export function accessTokenAdmission(
  token: AccessTokenConfinement,
  method: string,
  url: string | undefined,
  params: unknown,
): AccessTokenAdmission {
  if (url === undefined) return "Refused";
  const served = method === "HEAD" ? "GET" : method;
  const admitted = accessTokenMethodClasses.get(`${served} ${url}`);
  if (
    admitted === undefined ||
    admitted === "Refused" ||
    typeof params !== "object" ||
    params === null
  )
    return "Refused";
  const named = params as Readonly<Record<string, unknown>>;
  if (
    typeof named["tenant"] !== "string" ||
    typeof named["project"] !== "string"
  )
    return "Refused";
  if (
    named["tenant"] !== token.partition.tenant ||
    named["project"] !== token.partition.project
  )
    return "OtherPartition";
  return admitted === "Write" && token.access === "Read"
    ? "ReadOnly"
    : "Admitted";
}
