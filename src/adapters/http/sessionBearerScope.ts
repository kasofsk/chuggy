import { nativeHttpRoutes, type NativeHttpRoute } from "../../contract/http.ts";
import type { SessionCapability } from "../../contract/rosters.ts";
import {
  memberScopePartition,
  type SessionBearerIdentity,
} from "../../interpreter/agentSession.ts";

export type SessionBearerRouteScope = "Partition" | "Member" | "Refused";

export type SessionBearerMethod = "GET" | "POST" | "PUT" | "DELETE";

export type SessionBearerRequirement = readonly [
  SessionCapability,
  ...SessionCapability[],
];

export type SessionBearerMethodClass =
  | "Refused"
  | {
      readonly scope: "Partition" | "Member";
      readonly requires: SessionBearerRequirement;
    };

export type SessionBearerRouteClass =
  | "Public"
  | Readonly<Partial<Record<SessionBearerMethod, SessionBearerMethodClass>>>;

function sessionBearerPartition(
  ...requires: SessionBearerRequirement
): SessionBearerMethodClass {
  return { scope: "Partition", requires };
}

const partitionRead = { GET: sessionBearerPartition("ProjectRead") } as const;
const memberRead = {
  GET: { scope: "Member", requires: ["MemberRead"] },
} as const satisfies SessionBearerRouteClass;
const refusedWrite = { POST: "Refused" } as const;
const refusedReplace = { PUT: "Refused" } as const;
const readRefusedWrite = { GET: partitionRead.GET, POST: "Refused" } as const;
const readRefusedReplace = { GET: partitionRead.GET, PUT: "Refused" } as const;

export const sessionBearerRouteClasses = {
  contract: "Public",
  configurationSchema: "Public",
  installation: "Public",
  runnerReleases: "Public",
  personalRunnerRegistrations: "Public",
  actionApprovals: "Public",
  actionReports: "Public",
  projects: { GET: "Refused", POST: "Refused" },
  projectDeletion: { GET: "Refused", DELETE: "Refused" },
  tenantDeletion: { GET: "Refused", DELETE: "Refused" },
  forgeApps: { GET: "Refused" },
  forgeAuthorizations: { POST: "Refused" },
  forgeInstallations: { GET: "Refused" },
  forgeInstallationRepositories: { GET: "Refused" },
  forgeInstallationPermissions: { GET: "Refused" },
  personalRunnerRegistrationTokens: { POST: "Refused" },
  personalRunnerPermit: { GET: "Refused" },
  personalRunner: { GET: memberRead.GET, DELETE: "Refused" },
  personalRunnerProject: { PUT: "Refused", DELETE: "Refused" },
  personalRunnerRunner: { DELETE: "Refused" },
  personalRunnerMember: { DELETE: "Refused" },
  agentAccounts: { GET: "Refused" },
  agentAccountSettings: { PUT: "Refused" },
  agentAccountPresses: { POST: "Refused" },
  agentAccountCredential: { DELETE: "Refused" },
  agentAccountCredentialOff: { PUT: "Refused", DELETE: "Refused" },
  ownThemes: { GET: "Refused", POST: "Refused" },
  ownTheme: { GET: "Refused", PUT: "Refused", DELETE: "Refused" },
  themeChoice: { GET: "Refused", PUT: "Refused", DELETE: "Refused" },
  chatHostRegistrationTokens: { POST: "Refused" },
  chatHost: { GET: memberRead.GET, DELETE: "Refused" },
  chatAbilities: memberRead,
  chatProjects: memberRead,
  chatThreads: { GET: memberRead.GET, POST: "Refused" },
  chatThread: memberRead,
  chatThreadTranscript: memberRead,
  chatThreadContext: memberRead,
  chatThreadMessages: refusedWrite,
  chatThreadClose: refusedWrite,
  chatThreadRename: refusedWrite,
  chatThreadHide: refusedWrite,
  chatThreadLive: memberRead,
  chatThreadTurnStop: refusedWrite,
  project: partitionRead,
  tickets: partitionRead,
  ticket: partitionRead,
  ticketNativeActions: partitionRead,
  ticketNativeActionHistory: partitionRead,
  ticketActionReach: partitionRead,
  configurationHead: partitionRead,
  ticketLandings: partitionRead,
  ticketTake: { POST: sessionBearerPartition("DraftOriginate") },
  ticketReturn: { POST: sessionBearerPartition("DraftOriginate") },
  ticketProposalMerge: refusedWrite,
  landingQueues: partitionRead,
  nativeActions: partitionRead,
  inbox: partitionRead,
  operationalStatus: partitionRead,
  selectorSettings: readRefusedReplace,
  selectorSettingsHistory: partitionRead,
  executions: partitionRead,
  execution: partitionRead,
  outputContent: partitionRead,
  projectArtifacts: refusedWrite,
  projectArtifact: partitionRead,
  runTurns: partitionRead,
  runContext: partitionRead,
  runTranscript: partitionRead,
  runConfiguration: partitionRead,
  runError: partitionRead,
  operations: {
    POST: sessionBearerPartition(
      "DraftAuthor",
      "DraftOriginate",
      "TicketDispatch",
    ),
  },
  operation: { GET: partitionRead.GET, DELETE: "Refused" },
  notifications: partitionRead,
  events: partitionRead,
  configurations: partitionRead,
  configurationImports: refusedWrite,
  configuration: partitionRead,
  forgeCredentials: refusedWrite,
  projectRepositories: readRefusedWrite,
  projectRepositoryLanding: refusedReplace,
  projectRepositoryRetirement: refusedReplace,
  projectRepositoryConfigurations: refusedReplace,
  connectors: { GET: "Refused" },
  connectorHistory: { GET: "Refused" },
  connector: { PUT: "Refused", DELETE: "Refused" },
  executionPlacement: readRefusedReplace,
  sessionPlacement: readRefusedReplace,
  projectTheme: readRefusedReplace,
  projectThemeOverride: { GET: "Refused", PUT: "Refused", DELETE: "Refused" },
  projectAppearance: { GET: "Refused" },
  projectImages: partitionRead,
  projectImage: { PUT: "Refused", DELETE: "Refused" },
  hostedRuns: partitionRead,
  abilities: partitionRead,
  accessTokens: { GET: "Refused", POST: "Refused" },
  accessToken: { DELETE: "Refused" },
  drafts: {
    GET: partitionRead.GET,
    POST: sessionBearerPartition("DraftAuthor", "DraftOriginate"),
  },
  draftInitialization: {
    GET: sessionBearerPartition("ProjectRead", "DraftAuthor"),
  },
  draft: {
    GET: partitionRead.GET,
    PUT: sessionBearerPartition("DraftAuthor"),
    DELETE: sessionBearerPartition("DraftAuthor"),
  },
  dispatchView: {
    GET: sessionBearerPartition("ProjectRead", "TicketDispatch"),
  },
  epics: {
    GET: partitionRead.GET,
    POST: sessionBearerPartition("DraftOriginate"),
  },
  epic: { GET: sessionBearerPartition("ProjectRead", "DraftOriginate") },
  epicHistory: partitionRead,
  epicGraph: partitionRead,
  threads: readRefusedWrite,
  threadLimit: readRefusedReplace,
  thread: partitionRead,
  threadTranscript: partitionRead,
  threadContext: partitionRead,
  threadMessages: refusedWrite,
  threadTurnStop: refusedWrite,
  threadOfferReplies: refusedWrite,
  threadClose: refusedWrite,
  threadRename: refusedWrite,
  threadHide: refusedWrite,
  threadLive: partitionRead,
} as const satisfies Readonly<Record<NativeHttpRoute, SessionBearerRouteClass>>;

export const sessionBearerMethodClasses: ReadonlyMap<
  string,
  SessionBearerMethodClass
> = new Map(
  Object.entries(sessionBearerRouteClasses).flatMap(([name, classed]) =>
    classed === "Public"
      ? []
      : Object.entries(
          classed as Readonly<Record<string, SessionBearerMethodClass>>,
        ).map(
          ([method, admitted]) =>
            [
              `${method} ${nativeHttpRoutes[name as NativeHttpRoute]}`,
              admitted,
            ] as const,
        ),
  ),
);

export const sessionBearerRouteScopes: ReadonlyMap<
  string,
  SessionBearerRouteScope
> = new Map(
  [...sessionBearerMethodClasses].map(
    ([route, admitted]) =>
      [route, admitted === "Refused" ? admitted : admitted.scope] as const,
  ),
);

export type SessionBearerAdmission =
  "Admitted" | "OtherPartition" | "Unheld" | "Refused";

export type SessionBearerConfinement = Pick<
  SessionBearerIdentity,
  "partition" | "scope" | "principal" | "capabilities"
>;

export function sessionBearerAdmission(
  session: SessionBearerConfinement,
  method: string,
  url: string | undefined,
  params: unknown,
): SessionBearerAdmission {
  if (url === undefined) return "Refused";
  const served = method === "HEAD" ? "GET" : method;
  const admitted = sessionBearerMethodClasses.get(`${served} ${url}`);
  if (
    admitted === undefined ||
    admitted === "Refused" ||
    admitted.scope !== sessionBearerAdmissionScope[session.scope] ||
    typeof params !== "object" ||
    params === null
  )
    return "Refused";
  const named = params as Readonly<Record<string, unknown>>;
  if (typeof named["tenant"] !== "string") return "Refused";
  if (admitted.scope === "Partition" && typeof named["project"] !== "string")
    return "Refused";
  const own =
    admitted.scope === "Member"
      ? named["tenant"] === session.partition.tenant &&
        sessionBearerAdmissionOwn(session)
      : named["tenant"] === session.partition.tenant &&
        named["project"] === session.partition.project;
  if (!own) return "OtherPartition";
  return admitted.requires.some((capability) =>
    session.capabilities.includes(capability),
  )
    ? "Admitted"
    : "Unheld";
}

const sessionBearerAdmissionScope = {
  Project: "Partition",
  Member: "Member",
} as const satisfies Readonly<
  Record<SessionBearerConfinement["scope"], SessionBearerRouteScope>
>;

function sessionBearerAdmissionOwn(session: SessionBearerConfinement): boolean {
  return (
    memberScopePartition(session.partition.tenant, session.principal)
      .project === session.partition.project
  );
}
