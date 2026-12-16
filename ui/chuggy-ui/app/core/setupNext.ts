import { repositoryConfigurationRoot } from "../../../../src/contract/configurationDocument.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { RepositoryConfigurationImportAttemptResponse } from "../../../../src/contract/responses.ts";
import { forgeApps } from "../../../../src/contract/rosters.ts";
import type { Copy, CopyArgument } from "./copy.ts";
import { instantText, memoryMibFigure, quantityFigureCopy } from "./figures.ts";
import { claudeCodeLine, claudeCodeRunnerLine } from "./claudeCodeLine.ts";
import { inviteRoutePath } from "./inviteLinks.ts";
import { repositoryAddAnchor, repositoryLabel } from "./projectRepositories.ts";
import { repositoryConnectSetupAddress } from "./repositoryConnect.ts";
import { runnerPackages } from "./runners.ts";
import { settingsRoutes } from "./settingsNav.ts";
import {
  repositoryImportRefusedFile,
  repositoryImportWord,
  repositoryImportWordLabel,
} from "./repositoryImport.ts";
import type { SetupMcpPackaged } from "./setupAgent.ts";
import {
  setupAnswersCarried,
  setupNameFlag,
  setupUsageKeep,
} from "./setupArguments.ts";
import { setupConfigurationPath } from "./setupConfiguration.ts";
import type { SetupAnswers, SetupMoreAnswer } from "./setupArguments.ts";
import { setupMergeImportFailed } from "./setupMerge.ts";
import type { SetupHistory, SetupMergeSince } from "./setupMerge.ts";
import type { SetupPlatform } from "./setupPorts.ts";
import type { SetupChoice } from "./setupReads.ts";
import { setupUsageWindowSaid } from "./setupReport.ts";
import type { SetupNext, SetupThing } from "./setupReport.ts";
import type { SetupFit } from "./setupFit.ts";
import type { SetupRunnerHere } from "./setupRunnerMachine.ts";
import { setupTicketAgentsPath } from "./setupTicket.ts";
import type { SetupTicketOffers } from "./setupTicket.ts";
import type { SetupClaudeKind } from "./setupRunnerSaid.ts";
import type { SetupUsage, SetupUsageOver } from "./setupUsage.ts";
import {
  setupClaudeSaved,
  setupClaudeWords,
  setupDockerBarredTold,
  setupEnginesNone,
  setupFitStopOf,
  setupFitToldSaid,
} from "./setupRunnerSaid.ts";
import { setupAppNames, setupPhaseSaid } from "./setupStanding.ts";
import type {
  SetupAppReached,
  SetupLack,
  SetupRunnerPausedBy,
  SetupRunnerWait,
  SetupStanding,
  SetupStep,
  SetupUnmerged,
} from "./setupStanding.ts";
import { setupCommandLine, setupFlat } from "./setupText.ts";
import { navRoutes } from "./shellNav.ts";
import { workspaceNamesListed } from "./workspaceNames.ts";
import type { WorkspaceNamed } from "./workspaceNames.ts";

export const setupPressed = {
  runner: { id: "runners-register" },
  ticket: { id: "ticket-authoring-create-ticket" },
  dispatch: { id: "setup-pressed-dispatch" },
} as const satisfies Readonly<Record<string, Copy>>;

export const setupAskNamesMax = 12;

interface SetupAt {
  readonly site: string;
  readonly workspace: string;
  readonly project: string;
  readonly named: WorkspaceNamed;
}

function setupPage(at: SetupAt, route: string): string {
  return `${at.site}${route
    .replace("$tenant", encodeURIComponent(at.workspace))
    .replace("$project", encodeURIComponent(at.project))}`;
}

function setupTicketPage(at: SetupAt, ticket: number): string {
  return `${setupPage(at, navRoutes.overview)}/tickets/${String(ticket)}`;
}

function setupNamed(at: SetupAt): string {
  return `${at.named(at.workspace)}/${at.project}`;
}

function setupHand(tell: Copy, when: Copy): SetupThing {
  return { thing: "Hand", tell, when };
}

function setupBindRun(at: SetupAt, tell: Copy): SetupThing {
  return {
    thing: "Run",
    command: "Bind",
    tell,
    workspace: at.workspace,
    project: at.project,
  };
}

const setupLookAgain: Copy = { id: "setup-runner-when-look-again" };

function setupWorkspaceMend(
  lack: Extract<SetupLack, { readonly lacks: "Workspace" | "Administration" }>,
  at: SetupAt,
): SetupThing {
  if (lack.lacks === "Administration") {
    const workspace = at.named(lack.workspace);
    return setupHand(
      {
        id: "setup-mend-admin-tell",
        args: {
          workspace,
          people: setupPage(at, settingsRoutes.workspace.people),
        },
      },
      { id: "setup-mend-admin-when", args: { workspace } },
    );
  }
  const none: Copy =
    lack.workspace === undefined
      ? { id: "setup-mend-workspace-none" }
      : {
          id: "setup-mend-workspace-unnamed",
          args: { workspace: lack.workspace },
        };
  return setupHand(
    {
      id: "setup-mend-workspace-tell",
      args: {
        none,
        invites: `${at.site}${inviteRoutePath}`,
      },
    },
    { id: "setup-mend-workspace-when" },
  );
}

function setupProjectMend(at: SetupAt): SetupThing {
  const { workspace, project } = at;
  const address = project === "" ? undefined : project;
  return {
    thing: "Name",
    ask: {
      id: "setup-ask-project-name",
      args: {
        workspace: at.named(workspace),
        flag: setupNameFlag,
      },
    },
    workspace,
    project: address,
  };
}

function setupConnectPage(at: SetupAt, mine: string | undefined): string {
  return repositoryConnectSetupAddress(
    setupPage(at, settingsRoutes.project.repositories),
    mine,
    repositoryAddAnchor,
  );
}

function setupGrantMend(
  lack: Extract<SetupLack, { readonly lacks: "Grant" }>,
  at: SetupAt,
): SetupThing {
  const app = setupAppNames[lack.app];
  const { account, repository } = lack;
  return setupBindRun(at, {
    id: "setup-mend-grant-tell",
    args: {
      app,
      account,
      repository,
      page: setupConnectPage(at, repository),
    },
  });
}

function setupGithubMend(
  lack: Extract<SetupLack, { readonly lacks: "Account" | "App" | "Grant" }>,
  at: SetupAt,
  mine: string | undefined,
): SetupThing {
  if (lack.lacks === "Grant") return setupGrantMend(lack, at);
  const bound = lack.lacks === "App" ? lack.repository : undefined;
  if (bound !== undefined)
    return setupBindRun(at, {
      id: "setup-mend-connect-tell-bound",
      args: {
        explained: {
          id: "setup-mend-apps-explained",
          args: { repository: bound },
        },
        page: setupConnectPage(at, bound),
        repository: bound,
      },
    });
  const page = setupConnectPage(at, mine);
  if (mine === undefined)
    return setupBindRun(at, {
      id: "setup-mend-connect-tell-named",
      args: {
        explained: {
          id: "setup-mend-apps-explained",
          args: { repository: { id: "setup-mend-binding-yours" } },
        },
        page,
      },
    });
  return setupBindRun(at, {
    id: "setup-mend-connect-tell",
    args: {
      explained: {
        id: "setup-mend-apps-explained",
        args: {
          repository: {
            id: "setup-mend-binding-mine",
            args: { repository: mine },
          },
        },
      },
      page,
      repository: mine,
    },
  });
}

function setupAppReachedSaid(
  reached: SetupAppReached,
  repository: string,
): Copy {
  if (reached.reached === "Granted")
    return reached.settings === undefined
      ? {
          id: "setup-mend-reach-granted-unread",
          args: { app: reached.app, repository },
        }
      : {
          id: "setup-mend-reach-granted",
          args: { app: reached.app, page: reached.settings, repository },
        };
  const { page } = reached;
  return page.page === "Settings"
    ? {
        id: "setup-mend-reach-ungranted",
        args: { app: page.app, repository },
      }
    : {
        id: "setup-mend-reach-uninstalled",
        args: { app: page.app, account: page.account },
      };
}

function setupReachInstalledSaid(installed: readonly string[]): Copy {
  return installed.length === 0
    ? { id: "setup-mend-reach-installed-none" }
    : {
        id: "setup-mend-reach-installed",
        args: { accounts: installed.join(", "), count: installed.length },
      };
}

function setupBindingMend(
  lack: Extract<SetupLack, { readonly lacks: "Binding" }>,
  at: SetupAt,
  mine: string | undefined,
): SetupThing {
  const reach = lack.reach;
  if (reach !== undefined) {
    if (reach.apps.length !== forgeApps.length)
      throw new Error("a tell of the apps names each app once");
    const { repository } = reach;
    const [portal, worker] = reach.apps.map((reached) =>
      setupAppReachedSaid(reached, repository),
    );
    return setupBindRun(at, {
      id: "setup-mend-reach-tell",
      args: {
        installed: setupReachInstalledSaid(reach.installed),
        repository,
        explained: { id: "setup-mend-apps-explained", args: { repository } },
        portal: portal ?? "",
        worker: worker ?? "",
        granted: reach.reach === "Granted" ? "both" : "lacking",
        page: setupConnectPage(at, repository),
      },
    });
  }
  const page = setupConnectPage(at, mine);
  return setupHand(
    mine === undefined
      ? { id: "setup-mend-binding-tell-named", args: { page } }
      : {
          id: "setup-mend-binding-tell",
          args: {
            page,
            repository: {
              id: "setup-mend-binding-mine",
              args: { repository: mine },
            },
          },
        },
    { id: "setup-mend-binding-when" },
  );
}

function setupRepositoryMend(
  lack: Extract<SetupLack, { readonly lacks: "Binding" | "Configuration" }>,
  at: SetupAt,
  mine: string | undefined,
): SetupThing {
  return lack.lacks === "Binding"
    ? setupBindingMend(lack, at, mine)
    : setupConfigurationMend(lack, at);
}

function setupLastImport(
  lastImport: RepositoryConfigurationImportAttemptResponse | undefined,
): Copy {
  if (lastImport === undefined) return { id: "setup-mend-configuration-never" };
  const word = repositoryImportWordLabel(repositoryImportWord(lastImport));
  const file = repositoryImportRefusedFile(lastImport);
  return file === undefined
    ? { id: "setup-mend-configuration-last", args: { word } }
    : { id: "setup-mend-configuration-last-file", args: { word, file } };
}

function setupConfigurationMend(
  lack: Extract<SetupLack, { readonly lacks: "Configuration" }>,
  at: SetupAt,
): SetupThing {
  return {
    thing: "Configure",
    tell: {
      id: "setup-mend-configuration-tell",
      args: {
        repository: lack.repository,
        last: setupLastImport(lack.lastImport),
        path: setupConfigurationPath,
      },
    },
    workspace: at.workspace,
    project: at.project,
  };
}

function setupOffer(
  tell: Copy,
  at: SetupAt,
  chat: boolean,
  credential = false,
): SetupThing {
  const { workspace, project } = at;
  return {
    thing: "Offer",
    command: "Runner",
    tell,
    when: {
      id: credential ? "setup-offer-credential-when" : "setup-offer-when",
    },
    workspace,
    project,
    chatHost: chat && !credential,
    ...(credential ? { credential } : {}),
    elsewhere: claudeCodeRunnerLine(at.site, workspace, project, chat),
  };
}

const setupMcpOffers = {
  Current: "setup-mend-mcp-offer",
  Behind: "setup-mend-mcp-offer-behind",
  Absent: "setup-mend-mcp-offer-absent",
} as const satisfies Record<SetupMcpPackaged["packaged"], string>;

function setupMcpMend(at: SetupAt, packaged: SetupMcpPackaged): SetupThing {
  const { workspace, project } = at;
  return {
    thing: "Offer",
    command: "Mcp",
    tell: { id: setupMcpOffers[packaged.packaged] },
    when: { id: "setup-offer-mcp-when" },
    workspace,
    project,
  };
}

function setupPluginMend(off: boolean): SetupThing {
  return {
    thing: "Offer",
    command: "Plugin",
    tell: {
      id: off ? "setup-mend-plugin-offer-off" : "setup-mend-plugin-offer",
    },
    when: { id: "setup-offer-plugin-when" },
  };
}

const setupClaudeOn: Readonly<Record<SetupClaudeKind, Copy>> = {
  Subscription: { id: "setup-claude-on-subscription" },
  ApiKey: { id: "setup-claude-on-api-key" },
  Bedrock: { id: "setup-claude-on-bedrock" },
  Vertex: { id: "setup-claude-on-vertex" },
  Foundry: { id: "setup-claude-on-foundry" },
};

const setupRunnerRunning: Copy = { id: "setup-mend-runner-running-when" };

function setupWith(said: boolean): string {
  return said ? "with" : "without";
}

function setupRunsOn(claude: SetupClaudeKind | undefined): Copy {
  return claude === undefined
    ? { id: "setup-runs-in-containers" }
    : { id: "setup-runs-on", args: { claude: setupClaudeOn[claude] } };
}

function setupRunnerThings(chat: boolean): Copy {
  return { id: "setup-mend-runner-things", args: { chat: setupWith(chat) } };
}

function setupChatHostSaid(chat: boolean): CopyArgument {
  return chat ? { id: "setup-mend-chat-host-too" } : "";
}

function setupRunnerFoundSaid(here: SetupRunnerHere): CopyArgument {
  const { settings } = here;
  if (settings === undefined) return "";
  return {
    id: "setup-mend-runner-found-settings",
    args: {
      path: settings.path,
      credential: setupClaudeWords[settings.credential.kind].credential,
      login: settings.credential.path,
    },
  };
}

function setupRunnerLoginMend(
  at: SetupAt,
  here: SetupRunnerHere,
  chat: boolean,
): SetupThing | undefined {
  const credential = here.loginMissing;
  if (credential === undefined) return undefined;
  const things = setupRunnerThings(chat);
  if (here.settings === undefined)
    return setupOffer(
      {
        id: "setup-mend-runner-opening",
        args: { things, chat: setupWith(chat) },
      },
      at,
      chat,
      true,
    );
  const words = setupClaudeWords[credential.kind].credential;
  return setupHand(
    {
      id: "setup-mend-runner-login-named",
      args: {
        things,
        credential: words,
        path: credential.path,
        saved: setupClaudeSaved(credential),
      },
    },
    { id: "setup-runner-login-missing-when", args: { credential: words } },
  );
}

function setupColimaGives(
  fit: Extract<SetupFit, { readonly fit: "Colima" }>,
): string {
  if (fit.vm === "None") return fit.rosetta ? "both" : "memory";
  const memory = fit.targetMib !== undefined;
  if (memory && fit.rosetta) return "both";
  if (memory) return "memory";
  return fit.rosetta ? "rosetta" : "none";
}

function setupFitSaid(here: SetupRunnerHere): CopyArgument {
  const { fit } = here;
  switch (fit.fit) {
    case "Small":
      return { id: "setup-mend-fit-small" };
    case "Colima":
      return {
        id: "setup-mend-fit-colima",
        args: {
          vm: fit.vm.toLowerCase(),
          gives: setupColimaGives(fit),
          target:
            fit.targetMib === undefined
              ? ""
              : quantityFigureCopy(memoryMibFigure(fit.targetMib)),
          commands: {
            id: "setup-mend-fit-commands",
            args: {
              first: setupCommandLine(fit.commands[0] ?? []),
              then: fit.commands.length > 1 ? "then" : "alone",
              second: setupCommandLine(fit.commands[1] ?? []),
            },
          },
        },
      };
    case "Room":
    case "Rosettaless":
    case "Rebuild":
      return "";
  }
}

function setupFitToldMend(
  fit: SetupFit,
  instead: Copy,
): SetupThing | undefined {
  const stop = setupFitStopOf(fit);
  if (stop === undefined) return undefined;
  const { told, when } = setupFitToldSaid(stop, false);
  return setupHand(
    { id: "setup-mend-runner-fit", args: { told, instead } },
    { id: "setup-mend-runner-or-running", args: { when } },
  );
}

function setupRunnerLiveMend(
  at: SetupAt,
  here: SetupRunnerHere,
  chat: boolean,
  instead: Copy,
): SetupThing {
  return (
    setupRunnerLoginMend(at, here, chat) ??
    setupFitToldMend(here.fit, instead) ??
    setupOffer(
      {
        id: "setup-mend-runner-live-offer",
        args: {
          project: setupNamed(at),
          runs: setupRunsOn(here.claude),
          fit: setupFitSaid(here),
          found: setupRunnerFoundSaid(here),
          chat: setupChatHostSaid(chat),
        },
      },
      at,
      chat,
    )
  );
}

function setupServingMend(at: SetupAt): SetupThing {
  return {
    thing: "Offer",
    command: "Serve",
    tell: {
      id: "setup-mend-serving-offer",
      args: { project: setupNamed(at) },
    },
    when: { id: "setup-offer-serve-when" },
    workspace: at.workspace,
    project: at.project,
  };
}

function setupRunnerMend(
  lack: Extract<SetupLack, { readonly lacks: "Runner" | "RunnerLive" }>,
  at: SetupAt,
  here: SetupRunnerHere | undefined,
  platform: SetupPlatform,
): SetupThing {
  const page = setupPage(at, settingsRoutes.project.myRunner);
  const add = setupPressed.runner;
  const elsewhere: Copy = {
    id: "setup-mend-runner-elsewhere",
    args: { page, add },
  };
  const instead: Copy = {
    id: "setup-mend-runner-instead",
    args: { page, add },
  };
  const live = lack.lacks === "RunnerLive";
  if (live && here?.held !== undefined)
    return setupRunnerLiveMend(at, here, lack.chat, instead);
  if (here === undefined)
    return live
      ? setupHand({ id: "setup-mend-runner-live-tell" }, setupRunnerRunning)
      : setupHand(elsewhere, setupRunnerRunning);
  const { room } = here;
  switch (room.room) {
    case "Open":
      return setupRunnerPutMend(lack.chat, at, here, platform, instead);
    case "Serviceless":
      return setupHand(
        { id: "setup-mend-runner-serviceless", args: { elsewhere } },
        setupRunnerRunning,
      );
    case "Engineless":
      return setupColimaMends(here.fit)
        ? setupRunnerPutMend(lack.chat, at, here, platform, instead)
        : setupRunnerBarredMend(room, instead);
    case "DockerBarred":
      return setupRunnerBarredMend(room, instead);
  }
}

function setupColimaMends(fit: SetupFit): boolean {
  return (
    fit.fit === "Colima" || fit.fit === "Rosettaless" || fit.fit === "Rebuild"
  );
}

function setupRunnerPutMend(
  chat: boolean,
  at: SetupAt,
  here: SetupRunnerHere,
  platform: SetupPlatform,
  instead: Copy,
): SetupThing {
  const told =
    setupRunnerLoginMend(at, here, chat) ?? setupFitToldMend(here.fit, instead);
  if (told !== undefined) return told;
  return setupOffer(
    {
      id: "setup-mend-runner-offer",
      args: {
        chat: setupWith(chat),
        found: setupRunnerFoundSaid(here),
        put: {
          id: "setup-mend-runner-put",
          args: {
            program: runnerPackages[platform].program,
            runs: setupRunsOn(here.claude),
          },
        },
        fit: setupFitSaid(here),
        project: setupNamed(at),
      },
    },
    at,
    chat,
  );
}

function setupRunnerBarredMend(
  room: Extract<
    NonNullable<SetupRunnerHere["room"]>,
    { readonly room: "Engineless" | "DockerBarred" }
  >,
  instead: Copy,
): SetupThing {
  if (room.room === "Engineless") {
    const none = setupEnginesNone(room.asked);
    return setupHand(
      room.start === undefined
        ? { id: "setup-mend-runner-engineless", args: { none, instead } }
        : {
            id: "setup-mend-runner-engineless-colima",
            args: { start: room.start, instead },
          },
      {
        id: "setup-mend-runner-or-running",
        args: { when: { id: "setup-runner-engineless-when" } },
      },
    );
  }
  const { why, state, mend, when } = setupDockerBarredTold(room.user, room.how);
  return setupHand(
    { id: "setup-mend-runner-docker", args: { why, state, mend, instead } },
    { id: "setup-mend-runner-or-running", args: { when } },
  );
}

function setupBriefAsked(
  at: SetupAt,
  offers: SetupTicketOffers,
  create: Copy,
  pullRequest: boolean,
): SetupThing {
  if (offers.bootstrap)
    return {
      thing: "First",
      named: setupNamed(at),
      tell: {
        id: "setup-tell-first-ticket",
        args: {
          agents: setupTicketAgentsPath,
          ends: pullRequest ? "pull" : "merged",
        },
      },
      workspace: at.workspace,
      project: at.project,
    };
  return {
    thing: "Brief",
    ask: {
      id: "setup-ask-ticket",
      args: {
        project: setupNamed(at),
        choose: offers.choose ? "choose" : "given",
        names: setupListed(offers.names),
        create,
      },
    },
    named: setupNamed(at),
    workspace: at.workspace,
    project: at.project,
    choose: offers.choose,
    bootstrapOffered: offers.bootstrapOffered,
  };
}

const setupWaitPausedSaid = {
  Threshold: "paused",
  Limit: "limited",
  Both: "limited-paused",
} as const satisfies Record<SetupRunnerPausedBy, string>;

function setupWaitSaid(wait: SetupRunnerWait | undefined): {
  readonly wait:
    | "room"
    | "offline"
    | "unable"
    | (typeof setupWaitPausedSaid)[SetupRunnerPausedBy]
    | "none";
  readonly free: CopyArgument;
  readonly needed: CopyArgument;
} {
  switch (wait?.wait) {
    case "Room":
      return {
        wait: "room",
        free: quantityFigureCopy(memoryMibFigure(wait.freeMib)),
        needed: quantityFigureCopy(memoryMibFigure(wait.neededMib)),
      };
    case "Offline":
      return { wait: "offline", free: "", needed: "" };
    case "Unable":
      return { wait: "unable", free: "", needed: "" };
    case "Paused":
      return { wait: setupWaitPausedSaid[wait.by], free: "", needed: "" };
    case undefined:
      return { wait: "none", free: "", needed: "" };
  }
}

function setupTicketMend(
  lack: Extract<
    SetupLack,
    {
      readonly lacks:
        "Ticket" | "Release" | "Dispatch" | "Landing" | "Decision";
    }
  >,
  at: SetupAt,
  offers: SetupTicketOffers | undefined,
): SetupThing {
  const create: Copy = {
    id: "setup-mend-ticket-create",
    args: {
      page: setupPage(at, navRoutes.ticketNew),
      create: setupPressed.ticket,
    },
  };
  const created: Copy = { id: "setup-mend-ticket-when" };
  if (lack.lacks === "Ticket" && offers !== undefined)
    return setupBriefAsked(at, offers, create, lack.pullRequest);
  if (lack.lacks === "Ticket")
    return setupHand(
      { id: "setup-mend-ticket-tell", args: { create } },
      created,
    );
  const ticket = String(lack.ticket);
  const page = setupTicketPage(at, lack.ticket);
  switch (lack.lacks) {
    case "Release":
      return setupHand(
        { id: "setup-mend-release-tell", args: { ticket, create } },
        created,
      );
    case "Dispatch":
      return setupHand(
        {
          id: "setup-mend-dispatch-tell",
          args: { ticket, page, dispatch: setupPressed.dispatch },
        },
        { id: "setup-mend-dispatch-when", args: { ticket } },
      );
    case "Landing":
      return {
        thing: "Run",
        command: "Watch",
        tell: {
          id: "setup-mend-finalization-tell",
          args: {
            ticket,
            phase: setupPhaseSaid(lack.phase),
            page,
            ends: lack.pullRequest ? "pull" : "finish",
            bootstrap: lack.bootstrapped ? "bootstrap" : "own",
            ...setupWaitSaid(lack.wait),
          },
        },
        workspace: at.workspace,
        project: at.project,
      };
    case "Decision":
      return setupHand(
        { id: "setup-mend-decision-tell", args: { ticket, page } },
        { id: "setup-mend-decision-when", args: { ticket } },
      );
  }
}

function setupUnreadMend(
  lack: Extract<SetupLack, { readonly lacks: "Read" }>,
  step: SetupStep,
): SetupThing {
  const said: Copy = {
    id: "setup-mend-unread-found",
    args: { step: step.step, detail: step.detail ?? "" },
  };
  switch (lack.fate.fate) {
    case "Failed":
      return {
        thing: "Failed",
        found: said,
        stale: lack.fate.outcome === "Unreadable",
      };
    case "Unasked":
      return { thing: "Failed", found: said, stale: false };
    case "Refused":
      return setupHand(
        { id: "setup-mend-unread-refused-tell", args: { step: step.step } },
        { id: "setup-runner-unread-refused-when" },
      );
    case "Cut":
      return setupHand(
        { id: "setup-mend-unread-cut-tell", args: { step: step.step } },
        setupLookAgain,
      );
  }
}

function setupMend(
  step: SetupStep,
  lack: SetupLack,
  at: SetupAt,
  mine: string | undefined,
  here: SetupRunnerHere | undefined,
  mcp: SetupMcpHere,
  offers: SetupTicketOffers | undefined,
): SetupThing {
  switch (lack.lacks) {
    case "Read":
      return setupUnreadMend(lack, step);
    case "Mcp":
      return setupMcpMend(at, mcp.packaged);
    case "Plugin":
      return setupPluginMend(lack.off);
    case "Workspace":
    case "Administration":
      return setupWorkspaceMend(lack, at);
    case "Project":
      return setupProjectMend(at);
    case "Account":
    case "App":
    case "Grant":
      return setupGithubMend(lack, at, mine);
    case "Binding":
    case "Configuration":
      return setupRepositoryMend(lack, at, mine);
    case "Runner":
    case "RunnerLive":
      return setupRunnerMend(lack, at, here, mcp.platform);
    case "Serving":
      return setupServingMend(at);
    case "Ticket":
    case "Release":
    case "Dispatch":
    case "Landing":
    case "Decision":
      return setupTicketMend(lack, at, offers);
  }
}

function setupListed(names: readonly string[]): CopyArgument {
  const flat = names.map(setupFlat);
  const last = flat.at(-1) ?? "";
  return flat.length < 2
    ? last
    : {
        id: "setup-listed",
        args: { names: flat.slice(0, -1).join(", "), last },
      };
}

function setupAsk(
  choice: Extract<SetupChoice, { readonly choice: "Open" }>,
  named: WorkspaceNamed,
): SetupThing {
  const of: Copy =
    choice.open === "workspace"
      ? { id: "setup-ask-workspace" }
      : {
          id: "setup-ask-project",
          args: {
            workspace:
              choice.workspace === undefined ? "" : named(choice.workspace),
          },
        };
  const shown = choice.among.slice(0, setupAskNamesMax);
  const more = choice.among.length - shown.length;
  const names: CopyArgument =
    more > 0
      ? {
          id: "setup-ask-more",
          args: { names: shown.join(", "), more: String(more) },
        }
      : setupListed(shown);
  const args = {
    of,
    whole: choice.whole ? "whole" : "part",
    flag: `--${choice.open}`,
  };
  return {
    thing: "Ask",
    ask:
      shown.length === 0
        ? { id: "setup-ask-unnamed", args }
        : { id: "setup-ask", args: { ...args, names } },
    flag: choice.open,
  };
}

function setupCarried(
  choice: SetupChoice,
  answers: SetupAnswers,
): SetupAnswers {
  const carried = setupAnswersCarried(answers);
  if (choice.choice === "Made")
    return choice.by === "Only"
      ? answers
      : { workspace: choice.workspace, project: choice.project, ...carried };
  return choice.open === "workspace"
    ? { workspace: undefined, project: answers.project, ...carried }
    : { workspace: choice.workspace, project: undefined, ...carried };
}

type SetupDoneConfiguration =
  | { readonly configuration: "imported" | "importing" | "none" }
  | { readonly configuration: "refused"; readonly last: Copy }
  | { readonly configuration: "merging"; readonly url: string };

function setupDoneTell(
  standing: SetupStanding,
  at: SetupAt,
  done: SetupDoneConfiguration,
): Copy {
  const detail = standing.steps.find((step) => step.step === "ticket")?.detail;
  return {
    id: "setup-done",
    args: {
      project: setupNamed(at),
      how: detail === undefined ? "unsaid" : "said",
      detail: detail ?? "",
      configuration: done.configuration,
      last: done.configuration === "refused" ? done.last : "",
      url: done.configuration === "merging" ? done.url : "",
      page: setupPage(at, navRoutes.ticketNew),
    },
  };
}

function setupMergeOffer(
  unmerged: SetupUnmerged,
  at: SetupAt,
  history: SetupHistory,
): SetupThing {
  return {
    thing: "Offer",
    command: "Merge",
    tell: {
      id: "setup-mend-merge-offer",
      args: {
        ticket: String(unmerged.ticket),
        url: unmerged.url,
        lean: history === "Long" ? "leave" : "ask",
      },
    },
    when: { id: "setup-offer-merge-when" },
    workspace: at.workspace,
    project: at.project,
  };
}

export type SetupMergeSeen =
  | { readonly seen: "Offered"; readonly history: SetupHistory }
  | ({ readonly seen: "Merged" } & SetupMergeSince)
  | { readonly seen: "Refused" };

export const setupMergeUnseen: SetupMergeSeen = {
  seen: "Offered",
  history: "Unread",
};

export const setupDocsPages = {
  configuration:
    "https://raw.githubusercontent.com/kasofsk/chuggy-docs/main/docs/configuration.md",
  image:
    "https://raw.githubusercontent.com/kasofsk/chuggy-docs/main/docs/jobs/image.md",
  sizing:
    "https://raw.githubusercontent.com/kasofsk/chuggy-docs/main/docs/jobs/sizing.md",
  runners:
    "https://raw.githubusercontent.com/kasofsk/chuggy-docs/main/docs/runners.md",
} as const;

function setupReviewTell(at: SetupAt, platform: SetupPlatform): Copy {
  const runner = runnerPackages[platform];
  return {
    id: "setup-more-review",
    args: {
      permissions: setupPage(at, settingsRoutes.project.permissions),
      placement: setupPage(at, settingsRoutes.project.placement),
      usage: setupPage(at, settingsRoutes.project.usage),
      directory: repositoryConfigurationRoot,
      configuration: setupDocsPages.configuration,
      sizing: setupDocsPages.sizing,
      program: runner.program,
      guide: runner.guideAddress,
    },
  };
}

function setupMoreConfigurationThing(
  at: SetupAt,
  merging: string | undefined,
): SetupThing {
  const { workspace, project } = at;
  if (merging !== undefined)
    return {
      thing: "More",
      more: "Merging",
      tell: { id: "setup-more-configuration-merging", args: { url: merging } },
      url: merging,
      directory: repositoryConfigurationRoot,
      workspace,
      project,
    };
  return {
    thing: "More",
    more: "Configuration",
    tell: {
      id: "setup-more-configuration",
      args: { directory: repositoryConfigurationRoot },
    },
    directory: repositoryConfigurationRoot,
    image: setupDocsPages.image,
    page: setupPage(at, settingsRoutes.project.repositories),
    workspace,
    project,
  };
}

function setupMoreThing(
  done: Copy,
  at: SetupAt,
  more: SetupMoreAnswer | undefined,
  platform: SetupPlatform,
  merging: string | undefined,
): SetupThing {
  const { workspace, project } = at;
  switch (more) {
    case undefined:
    case "offer":
      return {
        thing: "More",
        more: "Offer",
        tell: { id: "setup-more-offer", args: { done } },
        workspace,
        project,
      };
    case "runners":
      return {
        thing: "More",
        more: "Runners",
        tell: {
          id: "setup-more-runners",
          args: {
            line: claudeCodeRunnerLine(at.site, workspace, project, false),
            runners: setupDocsPages.runners,
          },
        },
        workspace,
        project,
      };
    case "configuration":
      return setupMoreConfigurationThing(at, merging);
    case "review":
      return {
        thing: "More",
        more: "Review",
        tell: setupReviewTell(at, platform),
        workspace,
        project,
      };
    case "none":
      return {
        thing: "Done",
        tell: {
          id: "setup-more-none",
          args: { line: claudeCodeLine(at.site) },
        },
      };
  }
}

function setupDoneThing(
  standing: SetupStanding,
  at: SetupAt,
  merge: SetupMergeSeen,
  more: SetupMoreAnswer | undefined,
  platform: SetupPlatform,
): SetupThing {
  const done = (configuration: SetupDoneConfiguration): SetupThing =>
    setupMoreThing(
      setupDoneTell(standing, at, configuration),
      at,
      more,
      platform,
      configuration.configuration === "merging" ? configuration.url : undefined,
    );
  if (merge.seen === "Refused") return done({ configuration: "none" });
  if (merge.seen === "Offered") {
    const { unmerged } = standing;
    if (unmerged === undefined) return done({ configuration: "none" });
    return more === undefined
      ? setupMergeOffer(unmerged, at, merge.history)
      : done({ configuration: "merging", url: unmerged.url });
  }
  if (standing.bootstrap === undefined)
    return done({ configuration: "imported" });
  const last = standing.bootstrap.lastImport;
  if (setupMergeImportFailed(merge, last))
    return done({ configuration: "refused", last: setupLastImport(last) });
  return {
    thing: "Run",
    command: "Merge",
    tell: setupDoneTell(standing, at, { configuration: "importing" }),
    workspace: at.workspace,
    project: at.project,
  };
}

const setupRunnerLacks: readonly SetupLack["lacks"][] = [
  "Runner",
  "RunnerLive",
];

function setupDue(
  standing: SetupStanding,
  lacks: readonly SetupLack["lacks"][],
): PartitionIdentity | undefined {
  if (standing.choice.choice === "Open") return undefined;
  const { workspace, project } = standing.choice;
  const lack = standing.steps.find((step) => step.lacks !== undefined)?.lacks;
  if (lack === undefined || !lacks.includes(lack.lacks)) return undefined;
  return workspace === undefined || project === undefined
    ? undefined
    : { tenant: workspace, project };
}

export function setupRunnerDue(
  standing: SetupStanding,
): PartitionIdentity | undefined {
  return setupDue(standing, setupRunnerLacks);
}

export function setupConfigurationDue(
  standing: SetupStanding,
):
  | { readonly partition: PartitionIdentity; readonly repository: string }
  | undefined {
  const partition = setupDue(standing, ["Configuration"]);
  const lack = standing.steps.find((step) => step.lacks !== undefined)?.lacks;
  return partition === undefined || lack?.lacks !== "Configuration"
    ? undefined
    : { partition, repository: lack.bound };
}

export function setupBindDue(standing: SetupStanding):
  | {
      readonly partition: PartitionIdentity;
      readonly repository: string;
      readonly url: string;
    }
  | undefined {
  const partition = setupDue(standing, ["Binding"]);
  const lack = standing.steps.find((step) => step.lacks !== undefined)?.lacks;
  if (partition === undefined || lack?.lacks !== "Binding") return undefined;
  const reach = lack.reach;
  return reach?.reach === "Granted"
    ? { partition, repository: reach.repository, url: reach.url }
    : undefined;
}

export function setupBindAwaited(standing: SetupStanding): boolean {
  if (setupDue(standing, ["Account", "App", "Grant", "Binding"]) === undefined)
    return false;
  const lack = standing.steps.find((step) => step.lacks !== undefined)?.lacks;
  return lack?.lacks !== "Binding" || lack.reach?.reach === "Ungranted";
}

export function setupConnectDue(standing: SetupStanding): string | undefined {
  const partition = setupDue(standing, ["Account"]);
  return partition === undefined
    ? undefined
    : setupConnectPage(
        {
          site: standing.site,
          workspace: partition.tenant,
          project: partition.project,
          named: workspaceNamesListed(standing.workspaces),
        },
        setupMine(standing),
      );
}

export interface SetupServeDue {
  readonly partition: PartitionIdentity;
}

export function setupServeDue(
  standing: SetupStanding,
): SetupServeDue | undefined {
  const partition = setupDue(standing, ["Serving"]);
  return partition === undefined ? undefined : { partition };
}

function setupAllDone(standing: SetupStanding): PartitionIdentity | undefined {
  if (standing.choice.choice === "Open") return undefined;
  const { workspace, project } = standing.choice;
  if (workspace === undefined || project === undefined) return undefined;
  return standing.steps.some((step) => step.lacks !== undefined)
    ? undefined
    : { tenant: workspace, project };
}

export function setupMergeDue(
  standing: SetupStanding,
):
  | { readonly partition: PartitionIdentity; readonly unmerged: SetupUnmerged }
  | undefined {
  const partition = setupAllDone(standing);
  const unmerged = standing.unmerged;
  return partition === undefined || unmerged === undefined
    ? undefined
    : { partition, unmerged };
}

export function setupMergeAwaited(standing: SetupStanding): boolean {
  return (
    setupAllDone(standing) !== undefined && standing.bootstrap !== undefined
  );
}

export function setupTicketDue(
  standing: SetupStanding,
): PartitionIdentity | undefined {
  return setupDue(standing, ["Ticket"]);
}

export function setupWatchAwaited(standing: SetupStanding): boolean {
  return setupDue(standing, ["Landing"]) !== undefined;
}

export function setupUsageDue(
  standing: SetupStanding,
): "Ticket" | "Landing" | undefined {
  if (setupTicketDue(standing) !== undefined) return "Ticket";
  if (setupDue(standing, ["Landing"]) === undefined) return undefined;
  const lack = standing.steps.find((step) => step.lacks !== undefined)?.lacks;
  return lack?.lacks === "Landing" && lack.wait?.wait === "Paused"
    ? "Landing"
    : undefined;
}

function setupUsageOverSaid(
  over: readonly SetupUsageOver[],
  held: boolean,
): Copy {
  const [first, second] = over;
  if (first === undefined) throw new Error("a usage over names a window");
  const one = {
    held: held ? "yes" : "no",
    reading: String(first.reading),
    window: setupUsageWindowSaid(first.window),
    threshold: String(first.threshold),
    offered: String(first.offered),
  };
  if (second === undefined) return { id: "setup-usage-over", args: one };
  return {
    id: "setup-usage-over-both",
    args: {
      ...one,
      readingOther: String(second.reading),
      windowOther: setupUsageWindowSaid(second.window),
      thresholdOther: String(second.threshold),
      offeredOther: String(second.offered),
    },
  };
}

function setupUsageHeldSaid(
  held: NonNullable<SetupUsage["held"]>,
  nowMs: number,
): Copy {
  const now = new Date(nowMs);
  const starts = held.starts ? "yes" : "no";
  const { by } = held;
  if (by.held === "Full")
    return {
      id: "setup-usage-full",
      args: {
        reading: String(by.reading),
        window: setupUsageWindowSaid(by.window),
        resets: instantText(new Date(by.resetsAt), now),
        starts,
      },
    };
  return by.resetsAt === undefined
    ? { id: "setup-usage-limit", args: { resets: "unknown", at: "", starts } }
    : {
        id: "setup-usage-limit",
        args: {
          resets: "known",
          at: instantText(new Date(by.resetsAt), now),
          starts,
        },
      };
}

interface SetupUsageThing {
  readonly thing: SetupThing | undefined;
  readonly said: Copy | undefined;
}

export interface SetupUsageRead {
  readonly usage: SetupUsage;
  readonly nowMs: number;
}

function setupUsageThing(
  standing: SetupStanding,
  answers: SetupAnswers,
  read: SetupUsageRead | undefined,
): SetupUsageThing {
  const due = setupUsageDue(standing);
  if (read === undefined || due === undefined)
    return { thing: undefined, said: undefined };
  const { usage, nowMs } = read;
  const said =
    usage.held === undefined
      ? undefined
      : setupUsageHeldSaid(usage.held, nowMs);
  if (
    usage.over.length === 0 ||
    answers.usage === setupUsageKeep ||
    standing.choice.choice === "Open"
  )
    return { thing: undefined, said };
  return {
    thing: {
      thing: "Usage",
      tell: setupUsageOverSaid(usage.over, usage.held !== undefined),
      over: usage.over,
      then: due === "Ticket" ? "Status" : "Watch",
      workspace: standing.choice.workspace ?? "",
      project: standing.choice.project ?? "",
    },
    said,
  };
}

interface SetupMcpHere {
  readonly platform: SetupPlatform;
  readonly packaged: SetupMcpPackaged;
}

export function setupMcpDue(
  standing: SetupStanding,
): PartitionIdentity | undefined {
  return setupDue(standing, ["Mcp"]);
}

function setupMine(standing: SetupStanding): string | undefined {
  return standing.remote === undefined
    ? undefined
    : repositoryLabel(standing.remote.said);
}

function setupThing(
  standing: SetupStanding,
  here: SetupRunnerHere | undefined,
  mcp: SetupMcpHere,
  offers: SetupTicketOffers | undefined,
  merge: SetupMergeSeen,
  more: SetupMoreAnswer | undefined,
): SetupThing {
  const named = workspaceNamesListed(standing.workspaces);
  if (standing.choice.choice === "Open")
    return setupAsk(standing.choice, named);
  const at: SetupAt = {
    site: standing.site,
    workspace: standing.choice.workspace ?? "",
    project: standing.choice.project ?? "",
    named,
  };
  const undone = standing.steps.find((step) => step.lacks !== undefined);
  if (undone?.lacks === undefined)
    return setupDoneThing(standing, at, merge, more, mcp.platform);
  return setupMend(
    undone,
    undone.lacks,
    at,
    setupMine(standing),
    here,
    mcp,
    offers,
  );
}

export function setupNext(
  standing: SetupStanding,
  answers: SetupAnswers,
  platform: SetupPlatform,
  here?: SetupRunnerHere,
  packaged: SetupMcpPackaged = { packaged: "Absent" },
  offers?: SetupTicketOffers,
  merge: SetupMergeSeen = setupMergeUnseen,
  usage?: SetupUsageRead,
): SetupNext {
  const carried = setupCarried(standing.choice, answers);
  const said = setupUsageThing(standing, answers, usage);
  const thing =
    said.thing ??
    setupThing(
      standing,
      here,
      { platform, packaged },
      offers,
      merge,
      answers.more,
    );
  return said.said === undefined
    ? { carried, thing }
    : { carried, thing, usage: said.said };
}
