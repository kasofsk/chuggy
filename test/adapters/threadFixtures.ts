import { createNativeHttpApp } from "../../src/adapters/http/server.ts";
import { asInstallationId } from "../../src/domain/ids.ts";
import type { RepositoryOnboarding } from "../../src/interpreter/repositoryOnboarding.ts";
import type { ProjectCreation } from "../../src/interpreter/projectCreation.ts";
import type { SessionPlacementAdministration } from "../../src/interpreter/sessionPlacement.ts";
import type { ProjectInbox } from "../../src/interpreter/projectInbox.ts";
import {
  asPrincipal,
  type NativeWeb,
} from "../../src/interpreter/nativeWeb.ts";

function unserved(name: string): () => never {
  return () => {
    throw new Error(`${name}: this suite does not serve it`);
  };
}

export const unservedThreads: Pick<
  NativeWeb,
  | "threads"
  | "thread"
  | "threadTranscript"
  | "threadContext"
  | "openThread"
  | "sendThreadMessage"
  | "replyThreadOffer"
  | "stopThreadTurn"
  | "closeThread"
  | "renameThread"
  | "hideThread"
> = {
  threads: unserved("threads"),
  thread: unserved("thread"),
  threadTranscript: unserved("thread transcript"),
  threadContext: unserved("thread context"),
  openThread: unserved("open thread"),
  sendThreadMessage: unserved("thread message"),
  replyThreadOffer: unserved("thread offer reply"),
  stopThreadTurn: unserved("stop thread turn"),
  closeThread: unserved("close thread"),
  renameThread: unserved("rename thread"),
  hideThread: unserved("hide thread"),
};

export const unservedEpics: Pick<
  NativeWeb,
  "epics" | "epic" | "epicHistory" | "epicGraph" | "writeEpic"
> = {
  epics: unserved("epics"),
  epic: unserved("epic"),
  epicHistory: unserved("epic history"),
  epicGraph: unserved("epic graph"),
  writeEpic: unserved("write epic"),
};

export const unservedNativeWeb: Parameters<typeof createNativeHttpApp>[0] = {
  ...unservedThreads,
  ...unservedEpics,
  cancel: unserved("cancel"),
  configuration: unserved("configuration"),
  configurations: unserved("configurations"),
  importRepositoryConfigurations: unserved("import configurations"),
  repositoryConfigurationHead: unserved("read a repository head"),
  createDraft: unserved("create draft"),
  initializeDraft: unserved("initialize draft"),
  deleteDraft: unserved("delete draft"),
  dispatchView: unserved("dispatch view"),
  draft: unserved("draft"),
  drafts: unserved("drafts"),
  notifications: unserved("notifications"),
  operation: unserved("operation"),
  project: unserved("project"),
  projectInventory: unserved("project inventory"),
  reviseDraft: unserved("revise draft"),
  submit: unserved("submit"),
  ticket: unserved("ticket"),
  ticketNativeActions: unserved("ticket native actions"),
  nativeActions: unserved("native actions"),
  ticketNativeActionHistory: unserved("ticket native action history"),
  execution: unserved("execution"),
  executions: unserved("executions"),
  latestExecutions: unserved("latest executions"),
  operationalStatus: unserved("operational status"),
  hostedRuns: unserved("hosted runs"),
  abilities: unserved("abilities"),
  outputContent: unserved("output content"),
  mayUploadProjectArtifact: unserved("may upload project artifact"),
  uploadProjectArtifact: unserved("upload project artifact"),
  projectArtifact: unserved("project artifact"),
  runTurns: unserved("run turns"),
  runContext: unserved("run context"),
  runTranscript: unserved("run transcript"),
  runConfiguration: unserved("run configuration"),
  runError: unserved("run error"),
};

export function servedNativeHttpApp(
  web: Parameters<typeof createNativeHttpApp>[0],
  onboarding?: RepositoryOnboarding,
  creation?: ProjectCreation,
  sessionPlacement?: SessionPlacementAdministration,
  inbox?: ProjectInbox,
) {
  return createNativeHttpApp(
    web,
    {
      authenticateBearer: (token) =>
        Promise.resolve(
          token === "valid"
            ? {
                authenticated: "Bearer" as const,
                bearer: { principal: asPrincipal("issuer geoff") },
              }
            : { authenticated: "InvalidToken" as const },
        ),
    },
    { ready: () => Promise.resolve(true) },
    {
      installationAuthority: () =>
        Promise.resolve(
          asInstallationId("018f84a1-4c2b-7def-8abc-0123456789ab"),
        ),
    },
    undefined,
    undefined,
    undefined,
    undefined,
    onboarding,
    creation,
    undefined,
    sessionPlacement,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    inbox,
  );
}
