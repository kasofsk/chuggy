import type {
  ProposalMergeRefusal,
  RunUsageWindow,
} from "../../../../src/contract/rosters.ts";
import type { ApiFailure } from "./apiRequest.ts";
import { copyOrDataText } from "./copy.ts";
import type { Copy, CopyArgument, CopyOrData, CopyText } from "./copy.ts";
import {
  setupAnswerArguments,
  setupAnswersNone,
  setupAnswersCarried,
  setupChatHostAnswers,
  setupApiKeyFileFlag,
  setupChatHostFlag,
  setupTokenFileFlag,
  setupCommandArguments,
  setupUsageFlag,
  setupUsageKeep,
  setupUsagePercentFlag,
  setupConfigurationFlag,
  setupImageFlag,
  setupIntentFlag,
  setupNameFlag,
  setupOpenedFlag,
  setupOpenedGithub,
  setupPluginFlag,
  setupPluginSkip,
  setupStartFlag,
  setupStartYes,
  setupMoreFlag,
  setupMoreAnswers,
  setupTestFlag,
  setupTitleFlag,
  setupToolchainsFlag,
  setupWaitSecsMax,
} from "./setupArguments.ts";
import type {
  SetupAnswers,
  SetupAskFault,
  SetupCommand,
  SetupMoreAnswer,
} from "./setupArguments.ts";
import type {
  SetupBlank,
  SetupCheckEnded,
  SetupCheckFault,
  SetupConfigurationEnded,
  SetupImportAnswered,
} from "./setupConfigurationEnded.ts";
import { setupPlatforms } from "./setupPorts.ts";
import type { SetupMachineFault, SetupPlatform } from "./setupPorts.ts";
import {
  setupLoopbackAddress,
  setupNodeMajorMin,
  setupPluginId,
  setupPluginSkill,
  setupProgramPath,
} from "./setupProgram.ts";
import {
  setupActFound,
  setupReplaceFlag,
  setupRunnerNamed,
  setupRunnerNoteSaid,
  setupRunnerStopExit,
  setupRunnerStopSaid,
} from "./setupRunnerSaid.ts";
import type {
  SetupChildFailed,
  SetupRunnerAct,
  SetupRunnerAt,
  SetupRunnerEnded,
  SetupRunnerNote,
  SetupServerEnded,
} from "./setupRunnerSaid.ts";
import { setupCommandLine, setupFlat } from "./setupText.ts";
import type { SetupUsageAnswered, SetupUsageOver } from "./setupUsage.ts";

export const setupSignInEndings = [
  "SignedIn",
  "NoRenewal",
  "Declined",
  "Refused",
  "Mismatched",
  "ExchangeFailed",
  "SiteChanged",
  "SiteRefused",
  "WorkspacesUnread",
  "Expired",
  "SiteUnusable",
  "Busy",
  "Faulted",
] as const;

export type SetupSignInEnded = (typeof setupSignInEndings)[number];

export type SetupSignInOpened = "Opened" | "NotOpened" | "Attached";

export type SetupFault =
  | SetupMachineFault
  | { readonly fault: "Unstarted" }
  | { readonly fault: "Unexpected" };

export const setupSteps = [
  "plugin",
  "workspace",
  "project",
  "mcp",
  "github",
  "repository",
  "runner",
  "ticket",
] as const;

export type SetupStepName = (typeof setupSteps)[number];

export const setupStepStates = ["done", "waiting", "todo", "unread"] as const;

export type SetupStepState = (typeof setupStepStates)[number];

export interface SetupStepSaid {
  readonly step: SetupStepName;
  readonly state: SetupStepState;
  readonly detail: CopyOrData | undefined;
}

export type SetupMore =
  "Offer" | "Runners" | "Configuration" | "Merging" | "Review";

export type SetupThing =
  | { readonly thing: "Done"; readonly tell: Copy }
  | {
      readonly thing: "More";
      readonly more: Exclude<SetupMore, "Configuration" | "Merging">;
      readonly tell: Copy;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "More";
      readonly more: "Configuration";
      readonly tell: Copy;
      readonly directory: string;
      readonly image: string;
      readonly page: string;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "More";
      readonly more: "Merging";
      readonly tell: Copy;
      readonly url: string;
      readonly directory: string;
      readonly workspace: string;
      readonly project: string;
    }
  | { readonly thing: "Hand"; readonly tell: Copy; readonly when: Copy }
  | {
      readonly thing: "Offer";
      readonly command: Exclude<SetupOfferCommand, "Plugin">;
      readonly tell: Copy;
      readonly when: Copy;
      readonly workspace: string;
      readonly project: string | undefined;
      readonly chatHost?: boolean;
      readonly elsewhere?: string;
      readonly credential?: boolean;
    }
  | {
      readonly thing: "Offer";
      readonly command: "Plugin";
      readonly tell: Copy;
      readonly when: Copy;
    }
  | {
      readonly thing: "Run";
      readonly command: "Bind";
      readonly tell: Copy;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "Run";
      readonly command: "Merge" | "Watch";
      readonly tell: Copy;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "Ask";
      readonly ask: Copy;
      readonly flag: "workspace" | "project";
    }
  | {
      readonly thing: "Name";
      readonly ask: Copy;
      readonly workspace: string;
      readonly project: string | undefined;
    }
  | {
      readonly thing: "Brief";
      readonly ask: Copy;
      readonly named: CopyArgument;
      readonly workspace: string;
      readonly project: string;
      readonly choose: boolean;
      readonly bootstrapOffered: boolean;
    }
  | {
      readonly thing: "First";
      readonly named: CopyArgument;
      readonly tell: Copy;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "Configure";
      readonly tell: Copy;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "Usage";
      readonly tell: Copy;
      readonly over: readonly SetupUsageOver[];
      readonly then: "Status" | "Watch";
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly thing: "Failed";
      readonly found: Copy;
      readonly stale: boolean;
    };

export type SetupBindAnswered =
  | {
      readonly answered: "Bound";
      readonly said: Copy;
      readonly project: string;
    }
  | { readonly answered: "Refused"; readonly refusal: Copy };

export type SetupMergeRefusal = ProposalMergeRefusal | "Forbidden";

export type SetupMergeAnswered =
  | { readonly answered: "Merged"; readonly mergeCommit: string | undefined }
  | { readonly answered: "Refused"; readonly refusal: SetupMergeRefusal }
  | { readonly answered: "Failed"; readonly failure: Copy };

export type SetupServeWritten =
  | { readonly written: true }
  | { readonly written: false; readonly failure: Copy };

export interface SetupServeAnswered {
  readonly given: SetupServeWritten;
}

export type SetupTicketAnswered =
  | {
      readonly answered: "Filed";
      readonly ticket: number;
      readonly configuration: string;
      readonly bootstrap: boolean;
    }
  | { readonly answered: "Refused"; readonly refusal: Copy };

export type SetupProjectEnded =
  | { readonly ended: "Made"; readonly project: string; readonly name: string }
  | {
      readonly ended: "Refused";
      readonly refusal: Copy;
      readonly again: boolean;
    };

export type SetupPluginDid = "Installed" | "Updated" | "Enabled";

export type SetupPluginEnded =
  | {
      readonly ended: "On";
      readonly did: SetupPluginDid;
      readonly folder: string;
    }
  | { readonly ended: "Claudeless" }
  | {
      readonly ended: "Old";
      readonly version: string | undefined;
      readonly least: string;
    }
  | {
      readonly ended: "Failed";
      readonly act: SetupRunnerAct;
      readonly failed: SetupChildFailed;
    }
  | { readonly ended: "Unlisted" | "Off" };

export interface SetupNext {
  readonly carried: SetupAnswers;
  readonly thing: SetupThing;
  readonly usage?: Copy;
}

export type SetupReport =
  | { readonly report: "NodeOld"; readonly major: number | undefined }
  | { readonly report: "Unserved"; readonly platform: string }
  | { readonly report: "AskedWrongly"; readonly fault: SetupAskFault }
  | { readonly report: "SiteUnknown" }
  | {
      readonly report: "Opening";
      readonly site: string | undefined;
      readonly repository: string | undefined;
    }
  | {
      readonly report: "Busy";
      readonly asked: SetupCommand;
      readonly site: string | undefined;
      readonly pid: number | undefined;
    }
  | {
      readonly report: "Faulted";
      readonly asked: SetupCommand;
      readonly site: string | undefined;
      readonly fault: SetupFault;
    }
  | {
      readonly report: "SiteUnusable";
      readonly site: string;
      readonly phase: "Unreachable" | "Unconfigured";
      readonly asked: SetupCommand;
    }
  | {
      readonly report: "IssuerUnanswered";
      readonly site: string;
      readonly asked: SetupCommand;
    }
  | {
      readonly report: "Unagreed";
      readonly site: string;
      readonly asked: SetupCommand;
    }
  | {
      readonly report: "SignedOut";
      readonly site: string;
      readonly directory: string;
      readonly ended: SetupSignInEnded | undefined;
    }
  | {
      readonly report: "SignedOutHere";
      readonly site: string;
      readonly held: boolean;
    }
  | {
      readonly report: "Checklist";
      readonly site: string;
      readonly login?: string | undefined;
      readonly found: readonly Copy[];
      readonly steps: readonly SetupStepSaid[];
      readonly next: SetupNext;
    }
  | {
      readonly report: "WorkspacesUnread";
      readonly site: string;
      readonly outcome: ApiFailure["outcome"];
      readonly asked: SetupCommand;
    }
  | {
      readonly report: "SignInWaiting";
      readonly site: string;
      readonly port: number;
      readonly opened: SetupSignInOpened;
    }
  | {
      readonly report: "SignInEnded";
      readonly site: string;
      readonly ended: SetupSignInEnded;
      readonly login?: string | undefined;
    }
  | {
      readonly report: "Runner";
      readonly site: string | undefined;
      readonly login?: string | undefined;
      readonly workspace: string;
      readonly project: string | undefined;
      readonly notes: readonly SetupRunnerNote[];
      readonly ended: SetupRunnerEnded;
    }
  | {
      readonly report: "Project";
      readonly site: string;
      readonly login?: string | undefined;
      readonly workspace: string;
      readonly workspaceName?: string;
      readonly project: string | undefined;
      readonly name: string;
      readonly ended: SetupProjectEnded;
    }
  | {
      readonly report: "Mcp";
      readonly site: string;
      readonly workspace: string;
      readonly project: string;
      readonly notes: readonly SetupRunnerNote[];
      readonly ended: SetupServerEnded;
    }
  | {
      readonly report: "Plugin";
      readonly site: string | undefined;
      readonly ended: SetupPluginEnded;
    }
  | {
      readonly report: "Configuration";
      readonly ended: SetupConfigurationEnded;
    }
  | {
      readonly report: "Check";
      readonly ended: SetupCheckEnded;
    }
  | {
      readonly report: "Import";
      readonly repository: string | undefined;
      readonly answered: SetupImportAnswered | undefined;
      readonly checklist: Extract<
        SetupReport,
        { readonly report: "Checklist" }
      >;
    }
  | {
      readonly report: "Bind";
      readonly opened: string | undefined;
      readonly openBefore: boolean;
      readonly repository: string | undefined;
      readonly answered: SetupBindAnswered | undefined;
      readonly checklist: Extract<
        SetupReport,
        { readonly report: "Checklist" }
      >;
    }
  | {
      readonly report: "Merge";
      readonly url: string | undefined;
      readonly answered: SetupMergeAnswered | undefined;
      readonly checklist: Extract<
        SetupReport,
        { readonly report: "Checklist" }
      >;
    }
  | {
      readonly report: "Serve";
      readonly project: string | undefined;
      readonly answered: SetupServeAnswered | undefined;
      readonly checklist: Extract<
        SetupReport,
        { readonly report: "Checklist" }
      >;
    }
  | {
      readonly report: "Ticket";
      readonly answered: SetupTicketAnswered | undefined;
      readonly checklist: Extract<
        SetupReport,
        { readonly report: "Checklist" }
      >;
    }
  | {
      readonly report: "Usage";
      readonly answered: SetupUsageAnswered;
      readonly checklist: Extract<
        SetupReport,
        { readonly report: "Checklist" }
      >;
    }
  | {
      readonly report: "RunnerOut";
      readonly workspace: string;
      readonly project: string | undefined;
      readonly notes: readonly SetupRunnerNote[];
      readonly out: SetupReport;
    };

export type SetupMachineCommand = Extract<
  SetupCommand,
  "Mcp" | "Runner" | "ChatHost"
>;

export type SetupOfferCommand =
  SetupMachineCommand | Extract<SetupCommand, "Serve" | "Plugin" | "Merge">;

function setupRunCommand(at: SetupRunnerAt): "Runner" | "ChatHost" {
  return at.project === undefined ? "ChatHost" : "Runner";
}

export const setupWords = [
  "site",
  "found",
  "step",
  "did",
  "tell",
  "ask",
  "rule",
  "next",
] as const;

type SetupWord = (typeof setupWords)[number];

type SetupLine =
  | readonly [Exclude<SetupWord, "step" | "next">, Copy]
  | readonly ["step", SetupStepSaid]
  | readonly ["next", string];

export const setupNextStop = "stop";

interface SetupSaying {
  readonly script: string;
  readonly answers: SetupAnswers;
  readonly partWay: boolean;
  readonly again: boolean;
  readonly opened: boolean;
}

const setupWentNoFurther: Copy = { id: "setup-came-no-further" };

function setupCameTo(saying: SetupSaying): Copy {
  return saying.partWay ? setupWentNoFurther : { id: "setup-came-nothing" };
}

function setupCommandOf(
  saying: SetupSaying,
  command: SetupCommand,
  rest: readonly string[] = [],
): string {
  return setupCommandLine([
    "node",
    saying.script,
    ...setupCommandArguments(command),
    ...setupAnswerArguments(saying.answers, command),
    ...rest,
  ]);
}

function setupNextLine(
  saying: SetupSaying,
  command: SetupCommand,
  rest: readonly string[] = [],
): SetupLine {
  return ["next", setupCommandOf(saying, command, rest)];
}

function setupSiteFlag(site: string | undefined): readonly string[] {
  return site === undefined ? [] : ["--site", site];
}

const setupFlagSite = "--site";
const setupFlagWorkspace = "--workspace";
const setupFlagProject = "--project";

const setupSiteExample = "https://chuggy.example";

function setupCommandWords() {
  const [
    signIn = "",
    signOut = "",
    made = "",
    mcp = "",
    runner = "",
    chatHost = "",
    configuration = "",
    check = "",
    imported = "",
    bound = "",
    merged = "",
    served = "",
    filed = "",
    watched = "",
    plugged = "",
    used = "",
  ] = [
    ...setupCommandArguments("SignIn"),
    ...setupCommandArguments("SignOut"),
    ...setupCommandArguments("Project"),
    ...setupCommandArguments("Mcp"),
    ...setupCommandArguments("Runner"),
    ...setupCommandArguments("ChatHost"),
    ...setupCommandArguments("Configuration"),
    ...setupCommandArguments("Check"),
    ...setupCommandArguments("Import"),
    ...setupCommandArguments("Bind"),
    ...setupCommandArguments("Merge"),
    ...setupCommandArguments("Serve"),
    ...setupCommandArguments("Ticket"),
    ...setupCommandArguments("Watch"),
    ...setupCommandArguments("Plugin"),
    ...setupCommandArguments("Usage"),
  ];
  return {
    signIn,
    signOut,
    made,
    mcp,
    runner,
    chatHost,
    configuration,
    check,
    imported,
    bound,
    merged,
    served,
    filed,
    watched,
    plugged,
    used,
  };
}

function setupAskFlagSaid(words: ReturnType<typeof setupCommandWords>): Copy {
  const { made, runner, chatHost, configuration, filed, bound, used } = words;
  return {
    id: "setup-asked-flag",
    args: {
      workspace: setupFlagWorkspace,
      project: setupFlagProject,
      site: setupFlagSite,
      wait: "--wait-secs",
      replace: setupReplaceFlag,
      chatHost,
      chatHostFlag: setupChatHostFlag,
      tokenFile: setupTokenFileFlag,
      apiKeyFile: setupApiKeyFileFlag,
      runner,
      name: setupNameFlag,
      made,
      test: setupTestFlag,
      configuration,
      title: setupTitleFlag,
      intent: setupIntentFlag,
      image: setupImageFlag,
      toolchains: setupToolchainsFlag,
      chosen: setupConfigurationFlag,
      filed,
      plugin: setupPluginFlag,
      opened: setupOpenedFlag,
      bound,
      start: setupStartFlag,
      more: setupMoreFlag,
      usage: setupUsageFlag,
      fiveHour: setupUsagePercentFlag("five_hour"),
      sevenDay: setupUsagePercentFlag("seven_day"),
      used,
    },
  };
}

function setupAskFaultSaidTicket(
  fault: "Brief" | "Image",
  filed: string,
): Copy {
  const image = setupImageFlag;
  const toolchains = setupToolchainsFlag;
  return fault === "Brief"
    ? {
        id: "setup-asked-brief",
        args: {
          filed,
          title: setupTitleFlag,
          intent: setupIntentFlag,
          image,
          toolchains,
        },
      }
    : { id: "setup-asked-image", args: { image, toolchains } };
}

function setupAskRunnerSaid(fault: "ChatHost" | "Credential"): Copy {
  if (fault === "Credential")
    return {
      id: "setup-asked-credential",
      args: { token: setupTokenFileFlag, apiKey: setupApiKeyFileFlag },
    };
  const [yes, no] = setupChatHostAnswers;
  return {
    id: "setup-asked-chat-host",
    args: { flag: setupChatHostFlag, yes, no },
  };
}

function setupAskFaultSaid(fault: SetupAskFault): Copy {
  const words = setupCommandWords();
  const { made, chatHost, configuration, filed, bound } = words;
  const names = { workspace: setupFlagWorkspace, project: setupFlagProject };
  switch (fault) {
    case "Command":
      return { id: "setup-asked-command", args: words };
    case "Flag":
      return setupAskFlagSaid(words);
    case "Site":
      return {
        id: "setup-asked-site",
        args: { flag: setupFlagSite, example: setupSiteExample },
      };
    case "WaitSecs":
      return {
        id: "setup-asked-wait-secs",
        args: { flag: "--wait-secs", secs: String(setupWaitSecsMax) },
      };
    case "Name":
      return { id: "setup-asked-name", args: names };
    case "Project":
      return { id: "setup-asked-project", args: { ...names, ...words } };
    case "Workspace":
      return {
        id: "setup-asked-workspace",
        args: { workspace: setupFlagWorkspace, chatHost },
      };
    case "Replace":
      return { id: "setup-asked-replace", args: { flag: setupReplaceFlag } };
    case "ChatHost":
    case "Credential":
      return setupAskRunnerSaid(fault);
    case "ProjectName":
      return {
        id: "setup-asked-project-name",
        args: { made, workspace: setupFlagWorkspace, name: setupNameFlag },
      };
    case "Test":
      return {
        id: "setup-asked-test",
        args: { flag: setupTestFlag, configuration },
      };
    case "Brief":
    case "Image":
      return setupAskFaultSaidTicket(fault, filed);
    case "Plugin":
      return {
        id: "setup-asked-plugin",
        args: { flag: setupPluginFlag, skip: setupPluginSkip },
      };
    case "Start":
      return {
        id: "setup-asked-start",
        args: { flag: setupStartFlag, yes: setupStartYes },
      };
    case "Opened":
      return {
        id: "setup-asked-opened",
        args: { flag: setupOpenedFlag, github: setupOpenedGithub, bound },
      };
    case "Usage":
    case "Percent":
      return setupAskUsageSaid(fault, words.used);
    case "More":
      return setupAskMoreSaid;
  }
}

const setupAskMoreSaid: Copy = {
  id: "setup-asked-more",
  args: { flag: setupMoreFlag, answers: setupMoreAnswers.join(", ") },
};

function setupAskUsageSaid(fault: "Usage" | "Percent", used: string): Copy {
  return fault === "Usage"
    ? {
        id: "setup-asked-usage",
        args: { flag: setupUsageFlag, keep: setupUsageKeep },
      }
    : {
        id: "setup-asked-percent",
        args: {
          used,
          fiveHour: setupUsagePercentFlag("five_hour"),
          sevenDay: setupUsagePercentFlag("seven_day"),
        },
      };
}

const setupPlatformNames: Readonly<Record<SetupPlatform, string>> = {
  linux: "Linux",
  darwin: "macOS",
};

function setupUnservedLines(platform: string): readonly SetupLine[] {
  const [first = "", ...rest] = setupPlatforms.map(
    (name) => setupPlatformNames[name],
  );
  const served = rest.reduce<CopyArgument>(
    (one, other) => ({ id: "setup-platforms-and", args: { one, other } }),
    first,
  );
  return [
    ["found", { id: "setup-unserved-found", args: { served, platform } }],
    ["tell", { id: "setup-unserved-tell", args: { served } }],
    ["next", setupNextStop],
  ];
}

function setupSignedInSaid(site: string, login: string | undefined): SetupLine {
  return login === undefined
    ? setupSiteSaid(site, "setup-site-signed-in")
    : ["site", { id: "setup-site-signed-in-as", args: { site, login } }];
}

function setupSiteSaid(
  site: string,
  id:
    | "setup-site-named"
    | "setup-site-signed-in"
    | "setup-site-signed-out"
    | "setup-site-unconfirmed"
    | "setup-site-unreachable"
    | "setup-site-unconfigured"
    | "setup-site-issuer"
    | "setup-site-unagreed",
): SetupLine {
  return ["site", { id, args: { site } }];
}

function setupRuleLines(
  directory: string,
  saying: SetupSaying,
): readonly SetupLine[] {
  return [
    ["rule", { id: "setup-rule-drive", args: { stop: setupNextStop } }],
    ["rule", { id: "setup-rule-explore" }],
    ["rule", { id: "setup-rule-directory", args: { directory } }],
    setupSignOutRule(saying),
  ];
}

function setupOpeningLines(
  report: Extract<SetupReport, { readonly report: "Opening" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const repository: CopyArgument = report.repository ?? {
    id: "setup-start-folder",
  };
  const answers: SetupAnswers = { ...saying.answers, start: setupStartYes };
  const yes: SetupSaying = { ...saying, answers };
  const when: Copy = { id: "setup-start-when" };
  const run: SetupLine =
    report.site === undefined
      ? [
          "rule",
          {
            id: "setup-rule-start-site",
            args: {
              command: setupCommandOf(yes, "Status", [setupFlagSite]),
              example: setupSiteExample,
              when,
            },
          },
        ]
      : [
          "rule",
          {
            id: "setup-runner-rule",
            args: {
              command: setupCommandOf(
                yes,
                "Status",
                setupSiteFlag(report.site),
              ),
              when,
            },
          },
        ];
  return [
    report.site === undefined
      ? ["found", { id: "setup-site-unknown" }]
      : setupSiteSaid(report.site, "setup-site-signed-out"),
    ["tell", { id: "setup-start-tell", args: { repository } }],
    ["rule", { id: "setup-rule-drive", args: { stop: setupNextStop } }],
    ["rule", { id: "setup-rule-start-wait" }],
    run,
    ["next", setupNextStop],
  ];
}

function setupSignOutRule(saying: SetupSaying): SetupLine {
  const command = setupCommandLine([
    "node",
    saying.script,
    ...setupCommandArguments("SignOut"),
  ]);
  return ["rule", { id: "setup-rule-sign-out", args: { command } }];
}

function setupSignedOutHereLines(
  report: Extract<SetupReport, { readonly report: "SignedOutHere" }>,
): readonly SetupLine[] {
  const site = report.site;
  return [
    setupSiteSaid(site, "setup-site-signed-out"),
    report.held
      ? ["did", { id: "setup-sign-out-did", args: { site } }]
      : ["found", { id: "setup-sign-out-none", args: { site } }],
    ["tell", { id: "setup-sign-out-tell" }],
    ["next", setupNextStop],
  ];
}

function setupWaitingLines(
  report: Extract<SetupReport, { readonly report: "SignInWaiting" }>,
): readonly SetupLine[] {
  const address = setupLoopbackAddress(report.port);
  const open: SetupLine = [
    "tell",
    {
      id: "setup-waiting-open-tell",
      args: { finish: { id: "setup-waiting-finish", args: { address } } },
    },
  ];
  const waits: SetupLine = ["rule", { id: "setup-waiting-rule" }];
  switch (report.opened) {
    case "Opened":
      return [
        ["did", { id: "setup-waiting-opened", args: { address } }],
        ["found", { id: "setup-waiting-open" }],
        open,
        waits,
      ];
    case "Attached":
      return [["found", { id: "setup-waiting-attached" }], open, waits];
    case "NotOpened":
      return [
        ["found", { id: "setup-waiting-unopened" }],
        ["tell", { id: "setup-waiting-unopened-tell", args: { address } }],
      ];
  }
}

interface SetupStop {
  readonly found: Copy;
  readonly tell: Copy;
  readonly when: Copy;
}

function setupStopSaid(stop: SetupStop): readonly SetupLine[] {
  return [
    ["found", stop.found],
    ["tell", stop.tell],
  ];
}

function setupStopRule(
  stop: Pick<SetupStop, "when">,
  command: string,
): readonly SetupLine[] {
  return [
    ["rule", { id: "setup-runner-rule", args: { command, when: stop.when } }],
    ["next", setupNextStop],
  ];
}

function setupNodeStop(major: number | undefined): SetupStop {
  const needs: Copy = {
    id: "setup-node-needs",
    args: { major: String(setupNodeMajorMin) },
  };
  const found: Copy =
    major === undefined
      ? { id: "setup-node-unsaid" }
      : { id: "setup-node-is", args: { major: String(major) } };
  return {
    found: { id: "setup-node-found", args: { found, needs } },
    tell: { id: "setup-node-tell", args: { needs } },
    when: { id: "setup-node-when", args: { needs } },
  };
}

const setupAskedAgain: Copy = { id: "setup-when-sign-in-again" };

function setupDeclinedTold(left: Copy): Copy {
  return { id: "setup-ended-declined-tell", args: { left } };
}

const setupEndingsHeld = {
  NoRenewal: {
    found: { id: "setup-ended-no-renewal-found" },
    tell: { id: "setup-ended-no-renewal-tell" },
    when: { id: "setup-ended-no-renewal-when" },
  },
  Declined: {
    found: { id: "setup-ended-declined-found" },
    tell: setupDeclinedTold({ id: "setup-came-unchanged" }),
    when: { id: "setup-ended-declined-when" },
  },
  Refused: {
    found: { id: "setup-ended-refused-found" },
    tell: { id: "setup-ended-refused-tell" },
    when: setupAskedAgain,
  },
  Mismatched: {
    found: { id: "setup-ended-mismatched-found" },
    tell: { id: "setup-ended-mismatched-tell" },
    when: setupAskedAgain,
  },
  ExchangeFailed: {
    found: { id: "setup-ended-exchange-found" },
    tell: { id: "setup-ended-exchange-tell" },
    when: setupAskedAgain,
  },
  SiteRefused: {
    found: { id: "setup-ended-site-refused-found" },
    tell: { id: "setup-ended-site-refused-tell" },
    when: setupAskedAgain,
  },
  Expired: {
    found: { id: "setup-ended-expired-found" },
    tell: { id: "setup-ended-expired-tell" },
    when: { id: "setup-ended-expired-when" },
  },
  SiteUnusable: {
    found: { id: "setup-ended-unusable-found" },
    tell: { id: "setup-ended-unusable-tell" },
    when: setupAskedAgain,
  },
  Busy: {
    found: { id: "setup-ended-busy-found" },
    tell: { id: "setup-ended-busy-tell" },
    when: setupAskedAgain,
  },
  Faulted: {
    found: { id: "setup-ended-faulted-found" },
    tell: { id: "setup-ended-faulted-tell" },
    when: setupAskedAgain,
  },
} as const satisfies Partial<Readonly<Record<SetupSignInEnded, SetupStop>>>;

type SetupSignInHeld = keyof typeof setupEndingsHeld;

const setupEndingsStanding: Readonly<
  Record<Exclude<SetupSignInEnded, SetupSignInHeld | "SignedIn">, Copy>
> = {
  SiteChanged: { id: "setup-ended-site-changed" },
  WorkspacesUnread: { id: "setup-ended-workspaces-unread" },
};

export function setupSignInHeld(
  ended: SetupSignInEnded,
): ended is SetupSignInHeld {
  return Object.hasOwn(setupEndingsHeld, ended);
}

function setupHeldStop(ended: SetupSignInHeld, saying: SetupSaying): SetupStop {
  const held: SetupStop = setupEndingsHeld[ended];
  return ended === "Declined" && saying.partWay
    ? { ...held, tell: setupDeclinedTold(setupWentNoFurther) }
    : held;
}

function setupEndedLines(
  report: Extract<SetupReport, { readonly report: "SignInEnded" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  if (report.ended === "SignedIn")
    return [
      setupSignedInSaid(report.site, report.login),
      setupSignOutRule(saying),
      setupNextLine(saying, "Status"),
    ];
  const head = setupSiteSaid(report.site, "setup-site-signed-out");
  if (!setupSignInHeld(report.ended))
    return [
      head,
      ["found", setupEndingsStanding[report.ended]],
      setupNextLine(saying, "Status"),
    ];
  const held: SetupStop = setupEndingsHeld[report.ended];
  return [
    head,
    ...setupStopSaid(held),
    ...setupStopRule(held, setupCommandOf(saying, "SignIn")),
  ];
}

function setupSignedOutLines(
  report: Extract<SetupReport, { readonly report: "SignedOut" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const head = setupSiteSaid(report.site, "setup-site-signed-out");
  const stood: SetupStop | undefined =
    report.ended !== undefined && setupSignInHeld(report.ended)
      ? setupHeldStop(report.ended, saying)
      : undefined;
  if (stood === undefined)
    return [
      head,
      ...setupRuleLines(report.directory, saying),
      setupNextLine(saying, "SignIn"),
    ];
  return [
    head,
    ...setupStopSaid(stood),
    ...setupRuleLines(report.directory, saying),
    ...setupStopRule(stood, setupCommandOf(saying, "SignIn")),
  ];
}

const setupAskedRetry: Copy = { id: "setup-runner-when-try-again" };

function setupFaultStop(fault: SetupFault): SetupStop {
  switch (fault.fault) {
    case "Unwritable": {
      const args = { path: fault.path };
      return {
        found: { id: "setup-fault-unwritable-found", args },
        tell: { id: "setup-fault-unwritable-tell", args },
        when: { id: "setup-fault-unwritable-when", args },
      };
    }
    case "Unreadable": {
      const args = { path: fault.path };
      return {
        found: { id: "setup-fault-unreadable-found", args },
        tell: { id: "setup-fault-unreadable-tell", args },
        when: { id: "setup-fault-unreadable-when", args },
      };
    }
    case "Unkept": {
      const args = { path: fault.path };
      return {
        found: { id: "setup-fault-unkept-found", args },
        tell: { id: "setup-fault-unkept-tell", args },
        when: { id: "setup-fault-unwritable-when", args },
      };
    }
    case "Homeless":
      return {
        found: { id: "setup-fault-homeless-found" },
        tell: { id: "setup-fault-homeless-tell" },
        when: { id: "setup-fault-homeless-when" },
      };
    case "Unstarted":
      return {
        found: { id: "setup-fault-unstarted-found" },
        tell: { id: "setup-fault-unstarted-tell" },
        when: setupAskedRetry,
      };
    case "Unexpected":
      return {
        found: { id: "setup-fault-unexpected-found" },
        tell: { id: "setup-fault-unexpected-tell" },
        when: setupAskedRetry,
      };
  }
}

function setupBusyStop(pid: number | undefined, came: Copy): SetupStop {
  const running: Copy = { id: "setup-busy-found" };
  return {
    found:
      pid === undefined
        ? running
        : { id: "setup-busy-found-pid", args: { running, pid: String(pid) } },
    tell: { id: "setup-busy-tell", args: { came } },
    when: { id: "setup-busy-when" },
  };
}

function setupStoppedLines(
  report: Extract<SetupReport, { readonly report: "Busy" | "Faulted" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const stop =
    report.report === "Busy"
      ? setupBusyStop(report.pid, setupCameTo(saying))
      : setupFaultStop(report.fault);
  const command = setupCommandOf(
    saying,
    report.asked,
    setupSiteFlag(report.site),
  );
  return [...setupStopSaid(stop), ...setupStopRule(stop, command)];
}

function setupFetched(site: string, saying: SetupSaying): string {
  const fetched = setupCommandLine([
    "curl",
    "-fsS",
    `${site}${setupProgramPath}`,
    "-o",
    saying.script,
  ]);
  return `${fetched} && ${setupCommandOf(saying, "Status")}`;
}

const setupLookAgain: Copy = { id: "setup-runner-when-look-again" };

function setupStaleLines(
  site: string,
  saying: SetupSaying,
): readonly SetupLine[] {
  return [
    ["tell", { id: "setup-stale-tell" }],
    ...setupStopRule(
      { when: { id: "setup-stale-when" } },
      setupFetched(site, saying),
    ),
  ];
}

function setupUnreadLines(
  report: Extract<SetupReport, { readonly report: "WorkspacesUnread" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  if (report.outcome === "Unauthenticated")
    return [
      setupSiteSaid(report.site, "setup-site-signed-out"),
      ["found", { id: "setup-forgotten" }],
      setupNextLine(saying, "SignIn"),
    ];
  const head = setupSiteSaid(report.site, "setup-site-unconfirmed");
  if (report.outcome === "Unreadable")
    return [
      head,
      ["found", { id: "setup-stale" }],
      ...setupStaleLines(report.site, saying),
    ];
  const stop: SetupStop = {
    found: {
      id: "setup-workspaces-unread-found",
      args: { outcome: report.outcome },
    },
    tell: { id: "setup-workspaces-unread-tell" },
    when: setupLookAgain,
  };
  return [
    head,
    ...setupStopSaid(stop),
    ...setupStopRule(stop, setupCommandOf(saying, report.asked)),
  ];
}

function setupSessionStop(
  report: Extract<
    SetupReport,
    { readonly report: "SiteUnusable" | "IssuerUnanswered" }
  >,
  came: Copy,
): SetupStop {
  if (report.report === "IssuerUnanswered")
    return {
      found: { id: "setup-issuer-found" },
      tell: { id: "setup-issuer-tell" },
      when: setupAskedRetry,
    };
  const args = { site: report.site, came };
  switch (report.phase) {
    case "Unreachable":
      return {
        found: { id: "setup-unreachable-found" },
        tell: { id: "setup-unreachable-tell", args },
        when: setupAskedRetry,
      };
    case "Unconfigured":
      return {
        found: { id: "setup-unconfigured-found" },
        tell: { id: "setup-unconfigured-tell", args },
        when: setupAskedRetry,
      };
  }
}

const setupSitePhases = {
  Unreachable: "setup-site-unreachable",
  Unconfigured: "setup-site-unconfigured",
} as const;

function setupSessionLines(
  report: Extract<
    SetupReport,
    { readonly report: "SiteUnusable" | "IssuerUnanswered" }
  >,
  saying: SetupSaying,
): readonly SetupLine[] {
  const said =
    report.report === "SiteUnusable"
      ? setupSitePhases[report.phase]
      : "setup-site-issuer";
  const stop = setupSessionStop(report, setupCameTo(saying));
  const command = setupCommandOf(
    saying,
    report.asked,
    setupSiteFlag(report.site),
  );
  return [
    setupSiteSaid(report.site, said),
    ...setupStopSaid(stop),
    ...setupStopRule(stop, command),
  ];
}

function setupUnagreedAgain(asked: SetupCommand): SetupCommand {
  return asked === "Ticket" || asked === "Usage" ? "Status" : asked;
}

function setupUnagreedLines(
  report: Extract<SetupReport, { readonly report: "Unagreed" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const stop: SetupStop = {
    found: { id: "setup-unagreed-found" },
    tell: { id: "setup-unagreed-tell", args: { site: report.site } },
    when: { id: "setup-unagreed-when" },
  };
  return [
    setupSiteSaid(report.site, "setup-site-unagreed"),
    ...setupStopSaid(stop),
    ["rule", { id: "setup-unagreed-rule" }],
    ...setupStopRule(
      stop,
      setupCommandOf(
        saying,
        setupUnagreedAgain(report.asked),
        setupSiteFlag(report.site),
      ),
    ),
  ];
}

function setupFailedLines(
  site: string,
  thing: Extract<SetupThing, { readonly thing: "Failed" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  if (!thing.stale)
    return [
      ["found", thing.found],
      ["tell", { id: "setup-failed-tell" }],
      ...setupStopRule(
        { when: setupLookAgain },
        setupCommandOf(saying, "Status"),
      ),
    ];
  return [
    ["found", { id: "setup-failed-stale", args: { found: thing.found } }],
    ...setupStaleLines(site, saying),
  ];
}

function setupSayingOf(saying: SetupSaying, named: SetupRunnerAt): SetupSaying {
  const { workspace, project } = named;
  return {
    ...saying,
    answers: {
      workspace,
      project,
      ...setupAnswersCarried(saying.answers),
      ...(saying.answers.chatHost === undefined
        ? {}
        : { chatHost: saying.answers.chatHost }),
    },
  };
}

function setupSkipping(saying: SetupSaying): SetupSaying {
  return {
    ...saying,
    answers: { ...saying.answers, plugin: setupPluginSkip },
  };
}

function setupChatHostRule(): SetupLine {
  const [yes, no] = setupChatHostAnswers;
  return [
    "rule",
    {
      id: "setup-runner-rule-chat-host",
      args: { flag: setupChatHostFlag, yes, no },
    },
  ];
}

function setupOfferLines(
  thing: Extract<SetupThing, { readonly thing: "Offer" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  if (thing.command !== "Plugin") {
    const chatHost = thing.chatHost === true;
    const [yes] = setupChatHostAnswers;
    const of = setupSayingOf(saying, thing);
    const command = setupCommandOf(
      of,
      thing.command,
      chatHost ? [setupChatHostFlag, yes] : [],
    );
    const self = thing.command === "Merge" ? setupMergeSelfLines(of) : [];
    return [
      ["tell", thing.tell],
      [
        "rule",
        thing.credential === true
          ? {
              id: "setup-runner-rule-credential",
              args: {
                token: setupCommandOf(of, thing.command, [setupTokenFileFlag]),
                apiKey: setupCommandOf(of, thing.command, [
                  setupApiKeyFileFlag,
                ]),
                when: thing.when,
              },
            }
          : { id: "setup-runner-rule", args: { command, when: thing.when } },
      ],
      ...self,
      ...(chatHost ? [setupChatHostRule()] : []),
      ...(thing.elsewhere === undefined
        ? []
        : [
            [
              "rule",
              {
                id: "setup-runner-rule-elsewhere",
                args: { line: thing.elsewhere },
              },
            ] as const,
          ]),
      ["next", setupNextStop],
    ];
  }
  const command = setupCommandOf(saying, "Plugin");
  return [
    ["tell", thing.tell],
    ["rule", { id: "setup-runner-rule", args: { command, when: thing.when } }],
    [
      "rule",
      {
        id: "setup-rule-plugin-skip",
        args: { command: setupCommandOf(setupSkipping(saying), "Status") },
      },
    ],
    ["next", setupNextStop],
  ];
}

export const setupImportPressed: Copy = { id: "repositories-import-now" };

function setupMergeSelfLines(saying: SetupSaying): readonly SetupLine[] {
  return [
    [
      "rule",
      {
        id: "setup-rule-merge-self",
        args: { command: setupMoreCommand(saying, "offer") },
      },
    ],
  ];
}

function setupMoreCommand(saying: SetupSaying, more: SetupMoreAnswer): string {
  return setupCommandOf(saying, "Status", [setupMoreFlag, more]);
}

function setupMoreCommands(
  saying: SetupSaying,
): Readonly<Record<"runners" | "configuration" | "review", string>> {
  return {
    runners: setupMoreCommand(saying, "runners"),
    configuration: setupMoreCommand(saying, "configuration"),
    review: setupMoreCommand(saying, "review"),
  };
}

function setupEndLines(
  thing: Extract<SetupThing, { readonly thing: "Done" | "More" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  if (thing.thing === "Done")
    return [
      ["tell", thing.tell],
      ["next", setupNextStop],
    ];
  const of = setupSayingOf(saying, thing);
  const commands = setupMoreCommands(of);
  if (thing.more === "Offer")
    return [
      ["tell", thing.tell],
      [
        "rule",
        {
          id: "setup-rule-more",
          args: { ...commands, none: setupMoreCommand(of, "none") },
        },
      ],
      ["next", setupNextStop],
    ];
  return [
    ["tell", thing.tell],
    ...setupEndOwnLines(thing, of, commands.configuration),
    ["rule", { id: "setup-rule-more-next", args: commands }],
    ["next", setupNextStop],
  ];
}

function setupEndOwnLines(
  thing: Extract<SetupThing, { readonly thing: "More" }>,
  of: SetupSaying,
  configuration: string,
): readonly SetupLine[] {
  switch (thing.more) {
    case "Offer":
    case "Review":
      return [];
    case "Runners":
      return [["rule", { id: "setup-rule-more-runners" }]];
    case "Merging":
      return [
        [
          "rule",
          {
            id: "setup-rule-more-configuration-merging",
            args: {
              directory: thing.directory,
              url: thing.url,
              command: configuration,
            },
          },
        ],
      ];
    case "Configuration":
      return [
        [
          "rule",
          {
            id: "setup-rule-more-configuration",
            args: {
              directory: thing.directory,
              configuration: setupCommandOf(of, "Configuration"),
              image: thing.image,
              check: setupCommandOf(of, "Check"),
              import: setupCommandOf(of, "Import"),
              page: thing.page,
              press: setupImportPressed,
            },
          },
        ],
      ];
  }
}

function setupRunLines(
  thing: Extract<SetupThing, { readonly thing: "Run" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  if (thing.command === "Merge" || thing.command === "Watch")
    return [
      ["tell", thing.tell],
      [
        "rule",
        thing.command === "Merge"
          ? { id: "setup-rule-merge-again" }
          : { id: "setup-rule-watch" },
      ],
      setupNextLine(setupSayingOf(saying, thing), thing.command),
    ];
  const rule: Copy = saying.again
    ? { id: "setup-rule-bind-again" }
    : { id: "setup-rule-bind" };
  return [
    ["tell", thing.tell],
    ["rule", rule],
    setupNextLine(
      setupSayingOf(saying, thing),
      thing.command,
      saying.opened ? [setupOpenedFlag, setupOpenedGithub] : [],
    ),
  ];
}

function setupAnswered(
  saying: SetupSaying,
  flag: "workspace" | "project",
): string {
  const answers = { ...saying.answers, [flag]: undefined };
  return setupCommandOf({ ...saying, answers }, "Status", [`--${flag}`]);
}

function setupThingLines(
  report: Extract<SetupReport, { readonly report: "Checklist" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const thing = report.next.thing;
  switch (thing.thing) {
    case "Done":
    case "More":
      return setupEndLines(thing, saying);
    case "Hand":
      return [
        ["tell", thing.tell],
        ...setupStopRule(thing, setupCommandOf(saying, "Status")),
      ];
    case "Offer":
      return setupOfferLines(thing, saying);
    case "Run":
      return setupRunLines(thing, saying);
    case "Ask":
      return [
        ["ask", thing.ask],
        [
          "rule",
          {
            id: "setup-rule-ask",
            args: { command: setupAnswered(saying, thing.flag) },
          },
        ],
        ["next", setupNextStop],
      ];
    case "Name": {
      const { workspace, project } = thing;
      const answers = {
        workspace,
        project,
        ...setupAnswersCarried(saying.answers),
      };
      return [
        ["ask", thing.ask],
        [
          "rule",
          {
            id: "setup-rule-ask-name",
            args: {
              command: setupCommandOf({ ...saying, answers }, "Project", [
                setupNameFlag,
              ]),
            },
          },
        ],
        ["next", setupNextStop],
      ];
    }
    case "Brief":
      return setupBriefLines(thing, saying);
    case "First":
      return setupFirstLines(thing, saying);
    case "Configure":
      return [
        ["tell", thing.tell],
        ...setupConfigureRule(setupSayingOf(saying, thing)),
      ];
    case "Usage":
      return setupUsageOfferLines(thing, saying);
    case "Failed":
      return setupFailedLines(report.site, thing, saying);
  }
}

function setupUsageOfferLines(
  thing: Extract<SetupThing, { readonly thing: "Usage" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const of = setupSayingOf(saying, thing);
  const percents = thing.over.flatMap((over) => [
    setupUsagePercentFlag(over.window),
    String(over.offered),
  ]);
  const kept: SetupSaying = {
    ...of,
    answers: { ...of.answers, usage: setupUsageKeep },
  };
  return [
    ["ask", thing.tell],
    [
      "rule",
      {
        id: "setup-rule-usage",
        args: { command: setupCommandOf(of, "Usage", percents) },
      },
    ],
    [
      "rule",
      {
        id: "setup-rule-usage-keep",
        args: { command: setupCommandOf(kept, thing.then) },
      },
    ],
    ["next", setupNextStop],
  ];
}

function setupBriefLines(
  thing: Extract<SetupThing, { readonly thing: "Brief" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const image: readonly SetupLine[] = thing.bootstrapOffered
    ? [["rule", { id: "setup-rule-image", args: { project: thing.named } }]]
    : [];
  return [
    ...image,
    ["ask", thing.ask],
    [
      "rule",
      {
        id: "setup-rule-ticket",
        args: {
          command: setupCommandOf(setupSayingOf(saying, thing), "Ticket"),
          title: setupTitleFlag,
          intent: setupIntentFlag,
          choose: thing.choose ? "choose" : "given",
          configuration: setupConfigurationFlag,
          worker: thing.bootstrapOffered ? "worker" : "none",
          image: setupImageFlag,
          toolchains: setupToolchainsFlag,
        },
      },
    ],
    ["next", setupNextStop],
  ];
}

function setupFirstLines(
  thing: Extract<SetupThing, { readonly thing: "First" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  return [
    ["rule", { id: "setup-rule-image", args: { project: thing.named } }],
    ["tell", thing.tell],
    [
      "rule",
      {
        id: "setup-rule-ticket-first",
        args: {
          command: setupCommandOf(setupSayingOf(saying, thing), "Ticket"),
          image: setupImageFlag,
          toolchains: setupToolchainsFlag,
          title: setupTitleFlag,
          intent: setupIntentFlag,
        },
      },
    ],
    ["next", setupNextStop],
  ];
}

function setupConfigureRule(saying: SetupSaying): readonly SetupLine[] {
  return [
    [
      "rule",
      {
        id: "setup-rule-configuration",
        args: {
          with: setupCommandOf(saying, "Configuration", [setupTestFlag]),
          without: setupCommandOf(saying, "Configuration"),
        },
      },
    ],
    ["next", setupNextStop],
  ];
}

const setupBlankSaid: Readonly<Record<SetupBlank, Copy>> = {
  Image: { id: "setup-configuration-blank-image" },
  Test: { id: "setup-configuration-blank-test" },
};

function setupOutsideLines(
  saying: SetupSaying,
  command: "Configuration" | "Check",
): readonly SetupLine[] {
  const stop: SetupStop = {
    found: { id: "setup-configuration-outside-found" },
    tell: { id: "setup-configuration-outside-tell" },
    when: { id: "setup-configuration-outside-when" },
  };
  return [
    ...setupStopSaid(stop),
    ...setupStopRule(stop, setupCommandOf(saying, command)),
  ];
}

function setupConfigurationLines(
  ended: SetupConfigurationEnded,
  saying: SetupSaying,
): readonly SetupLine[] {
  switch (ended.ended) {
    case "Written":
      return [
        [
          "did",
          { id: "setup-configuration-written", args: { path: ended.path } },
        ],
        ...ended.blanks.map(({ blank, field }): SetupLine => [
          "tell",
          {
            id: "setup-configuration-blank",
            args: { field, what: setupBlankSaid[blank] },
          },
        ]),
        ["tell", { id: "setup-configuration-written-tell" }],
        ...setupStopRule(
          { when: { id: "setup-configuration-filled-when" } },
          setupCommandOf(saying, "Check"),
        ),
      ];
    case "Kept":
      return [
        [
          "found",
          {
            id: "setup-configuration-kept-found",
            args: { paths: ended.paths.join(", ") },
          },
        ],
        setupNextLine(saying, "Check"),
      ];
    case "Outside":
      return setupOutsideLines(saying, "Configuration");
  }
}

function setupCheckFaultSaid(fault: SetupCheckFault): Copy {
  return {
    id: "setup-check-fault",
    args: {
      path: fault.path,
      fault: fault.fault,
      detail: fault.detail ?? "",
      detailed: fault.detail === undefined ? "none" : "some",
      fields: fault.fields.join(", "),
      at: fault.fields.length === 0 ? "none" : "some",
    },
  };
}

function setupCheckLines(
  ended: SetupCheckEnded,
  saying: SetupSaying,
): readonly SetupLine[] {
  switch (ended.ended) {
    case "Clean":
      return [
        [
          "found",
          {
            id: "setup-check-clean-found",
            args: { count: ended.paths.length, paths: ended.paths.join(", ") },
          },
        ],
        ["tell", { id: "setup-check-clean-tell" }],
        ...setupStopRule(
          { when: { id: "setup-check-pushed-when" } },
          setupCommandOf(saying, "Import"),
        ),
      ];
    case "Refused": {
      const more = ended.count - ended.faults.length;
      return [
        ...ended.faults.map((fault): SetupLine => [
          "found",
          setupCheckFaultSaid(fault),
        ]),
        ...(more > 0
          ? [
              [
                "found",
                { id: "setup-check-faults-more", args: { more } },
              ] as const,
            ]
          : []),
        ["tell", { id: "setup-check-refused-tell" }],
        ...setupStopRule(
          { when: { id: "setup-check-fixed-when" } },
          setupCommandOf(saying, "Check"),
        ),
      ];
    }
    case "Absent":
      return [
        [
          "found",
          {
            id: "setup-check-absent-found",
            args: { directory: ended.directory },
          },
        ],
        ...setupConfigureRule(saying),
      ];
    case "Outside":
      return setupOutsideLines(saying, "Check");
  }
}

function setupImportSaid(
  report: Extract<SetupReport, { readonly report: "Import" }>,
): readonly SetupLine[] {
  const repository = report.repository ?? "";
  const answered = report.answered;
  if (answered === undefined) return [["found", { id: "setup-import-none" }]];
  return answered.answered === "Imported"
    ? [["did", { id: "setup-import-did", args: { repository } }]]
    : [
        [
          "found",
          {
            id: "setup-import-refused",
            args: { repository, refusal: answered.refusal },
          },
        ],
        ...answered.faults.map((fault): SetupLine => [
          "found",
          setupCheckFaultSaid(fault),
        ]),
      ];
}

function setupBindWaited(
  report: Extract<SetupReport, { readonly report: "Bind" }>,
): boolean {
  return (
    report.answered === undefined &&
    report.checklist.next.thing.thing === "Run" &&
    report.checklist.next.thing.command === "Bind"
  );
}

function setupBindSaid(
  report: Extract<SetupReport, { readonly report: "Bind" }>,
): readonly SetupLine[] {
  const repository = report.repository ?? "";
  const answered = report.answered;
  if (answered === undefined)
    return [
      [
        "found",
        {
          id: setupBindWaited(report) ? "setup-bind-waited" : "setup-bind-none",
        },
      ],
    ];
  return answered.answered === "Bound"
    ? [
        [
          "did",
          { id: "setup-bind-did", args: { repository, said: answered.said } },
        ],
        [
          "tell",
          {
            id: "setup-bind-connected",
            args: { repository, project: answered.project },
          },
        ],
      ]
    : [
        [
          "found",
          {
            id: "setup-bind-refused",
            args: { repository, refusal: answered.refusal },
          },
        ],
      ];
}

function setupBindLines(
  report: Extract<SetupReport, { readonly report: "Bind" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const [site, ...rest] = setupLines(report.checklist, {
    ...saying,
    again: setupBindWaited(report),
    opened: report.opened !== undefined || report.openBefore,
  });
  const address = report.opened;
  return [
    ...(site === undefined ? [] : [site]),
    ...(address === undefined
      ? []
      : [["did", { id: "setup-waiting-opened", args: { address } }] as const]),
    ...setupBindSaid(report),
    ...rest,
  ];
}

const setupMergeRefusals: Readonly<Record<SetupMergeRefusal, Copy>> = {
  Closed: { id: "setup-merge-refusal-closed" },
  Conflicting: { id: "setup-merge-refusal-conflicting" },
  Blocked: { id: "setup-merge-refusal-blocked" },
  Behind: { id: "setup-merge-refusal-behind" },
  HeadMoved: { id: "setup-merge-refusal-head-moved" },
  NotMergeable: { id: "setup-merge-refusal-not-mergeable" },
  AppDenied: { id: "setup-merge-refusal-app-denied" },
  Forbidden: { id: "setup-merge-refusal-forbidden" },
};

function setupMergeSaid(
  report: Extract<SetupReport, { readonly report: "Merge" }>,
): readonly SetupLine[] {
  const url = report.url ?? "";
  const answered = report.answered;
  if (answered === undefined) return [["found", { id: "setup-merge-none" }]];
  switch (answered.answered) {
    case "Merged":
      return [["did", { id: "setup-merge-did", args: { url } }]];
    case "Refused":
      return [
        [
          "found",
          {
            id: "setup-merge-refused",
            args: { url, refusal: setupMergeRefusals[answered.refusal] },
          },
        ],
      ];
    case "Failed":
      return [
        [
          "found",
          {
            id: "setup-merge-failed",
            args: { url, failure: answered.failure },
          },
        ],
      ];
  }
}

function setupMergeLines(
  report: Extract<SetupReport, { readonly report: "Merge" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const [site, ...rest] = setupLines(report.checklist, saying);
  return [
    ...(site === undefined ? [] : [site]),
    ...setupMergeSaid(report),
    ...rest,
  ];
}

function setupServeSaid(
  report: Extract<SetupReport, { readonly report: "Serve" }>,
): readonly SetupLine[] {
  const project = report.project ?? "";
  const given = report.answered?.given;
  if (given === undefined) return [["found", { id: "setup-serve-none" }]];
  return given.written
    ? [["did", { id: "setup-serve-given", args: { project } }]]
    : [
        [
          "found",
          {
            id: "setup-serve-given-failed",
            args: { project, failure: given.failure },
          },
        ],
      ];
}

function setupServeLines(
  report: Extract<SetupReport, { readonly report: "Serve" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const [site, ...rest] = setupLines(report.checklist, saying);
  return [
    ...(site === undefined ? [] : [site]),
    ...setupServeSaid(report),
    ...rest,
  ];
}

function setupTicketSaid(
  report: Extract<SetupReport, { readonly report: "Ticket" }>,
): readonly SetupLine[] {
  const answered = report.answered;
  if (answered === undefined) return [["found", { id: "setup-ticket-none" }]];
  return answered.answered === "Filed"
    ? [
        [
          "did",
          {
            id: "setup-ticket-did",
            args: {
              ticket: String(answered.ticket),
              configuration: answered.configuration,
              bootstrap: answered.bootstrap ? "bootstrap" : "own",
            },
          },
        ],
      ]
    : [
        [
          "found",
          { id: "setup-ticket-unfiled", args: { refusal: answered.refusal } },
        ],
      ];
}

function setupTicketLines(
  report: Extract<SetupReport, { readonly report: "Ticket" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const [site, ...rest] = setupLines(report.checklist, saying);
  return [
    ...(site === undefined ? [] : [site]),
    ...setupTicketSaid(report),
    ...rest,
  ];
}

export function setupUsageWindowSaid(window: RunUsageWindow): Copy {
  switch (window) {
    case "five_hour":
      return { id: "setup-usage-window-five-hour" };
    case "seven_day":
      return { id: "setup-usage-window-seven-day" };
  }
}

function setupUsageSaid(answered: SetupUsageAnswered): readonly SetupLine[] {
  switch (answered.answered) {
    case "Raised":
      return answered.raised.map(({ window, percent }): SetupLine => [
        "did",
        {
          id: "setup-usage-raised",
          args: {
            window: setupUsageWindowSaid(window),
            percent: String(percent),
          },
        },
      ]);
    case "Refused":
      return [
        [
          "found",
          { id: "setup-usage-refused", args: { refusal: answered.refusal } },
        ],
      ];
    case "Failed":
      return [
        [
          "found",
          { id: "setup-usage-failed", args: { failure: answered.failure } },
        ],
      ];
  }
}

function setupUsageLines(
  report: Extract<SetupReport, { readonly report: "Usage" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const [site, ...rest] = setupLines(report.checklist, saying);
  return [
    ...(site === undefined ? [] : [site]),
    ...setupUsageSaid(report.answered),
    ...rest,
  ];
}

function setupImportLines(
  report: Extract<SetupReport, { readonly report: "Import" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const [site, ...rest] = setupLines(report.checklist, saying);
  return [
    ...(site === undefined ? [] : [site]),
    ...setupImportSaid(report),
    ...rest,
  ];
}

function setupChecklistLines(
  report: Extract<SetupReport, { readonly report: "Checklist" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  return [
    setupSignedInSaid(report.site, report.login),
    ...report.found.map((found): SetupLine => ["found", found]),
    ...report.steps.map((step): SetupLine => ["step", step]),
    ...(report.next.usage === undefined
      ? []
      : [["tell", report.next.usage] as const]),
    ...setupThingLines(report, saying),
  ];
}

function setupAgainOf(
  again: "Again" | "Status" | "Mcp",
  at: SetupRunnerAt,
): SetupCommand {
  switch (again) {
    case "Again":
      return setupRunCommand(at);
    case "Status":
    case "Mcp":
      return again;
  }
}

function setupNoteLines(
  report: Extract<
    SetupReport,
    { readonly report: "Mcp" | "Runner" | "RunnerOut" }
  >,
): readonly SetupLine[] {
  return report.notes.map((note) => setupRunnerNoteSaid(note, report));
}

function setupRunnerLines(
  report: Extract<SetupReport, { readonly report: "Runner" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const named = setupRunnerNamed(report);
  const of = setupSayingOf(saying, report);
  const head: readonly SetupLine[] = [
    ...(report.site === undefined
      ? []
      : [setupSignedInSaid(report.site, report.login)]),
    ...setupNoteLines(report),
  ];
  switch (report.ended.ended) {
    case "Live":
    case "Credentialed":
      return [...head, setupNextLine(of, "Status")];
    case "Hosted":
      return [
        ...head,
        ["found", { id: "setup-hosted-found", args: { project: named } }],
        setupNextLine(of, "Status"),
      ];
    case "Stopped": {
      const stop = setupRunnerStopSaid(report.ended.stop, report);
      const command = setupAgainOf(stop.again, report);
      const rest = [
        ...(stop.replace === undefined ? [] : [setupReplaceFlag, stop.replace]),
      ];
      return [
        ...head,
        ...setupStopSaid(stop),
        ...setupStopRule(stop, setupCommandOf(of, command, rest)),
      ];
    }
  }
}

function setupServerLines(
  report: Extract<SetupReport, { readonly report: "Mcp" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const of = setupSayingOf(saying, report);
  const head: readonly SetupLine[] = [
    setupSiteSaid(report.site, "setup-site-named"),
    ...setupNoteLines(report),
  ];
  if (report.ended.ended === "Served")
    return [...head, setupNextLine(of, "Status")];
  const stop = setupRunnerStopSaid(report.ended.stop, report);
  const command = stop.again === "Status" ? "Status" : "Mcp";
  return [
    ...head,
    ...setupStopSaid(stop),
    ...setupStopRule(stop, setupCommandOf(of, command)),
  ];
}

function setupProjectLines(
  report: Extract<SetupReport, { readonly report: "Project" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const { workspace, ended } = report;
  const carried = setupAnswersCarried(saying.answers);
  const head = setupSignedInSaid(report.site, report.login);
  if (ended.ended === "Made")
    return [
      head,
      [
        "did",
        {
          id: "setup-project-made",
          args: {
            project: setupRunnerNamed({ ...report, project: ended.project }),
            name: ended.name,
          },
        },
      ],
      setupNextLine(
        {
          ...saying,
          answers: { workspace, project: ended.project, ...carried },
        },
        "Status",
      ),
    ];
  const { refusal } = ended;
  const command = ended.again
    ? setupCommandOf(
        {
          ...saying,
          answers: {
            workspace,
            project: report.project,
            name: report.name,
            ...carried,
          },
        },
        "Project",
      )
    : setupCommandOf(
        { ...saying, answers: { workspace, project: undefined, ...carried } },
        "Status",
      );
  return [
    head,
    ["found", { id: "setup-project-refused-found", args: { refusal } }],
    ["tell", { id: "setup-project-refused-tell", args: { refusal } }],
    ...setupStopRule(
      { when: ended.again ? setupAskedRetry : setupLookAgain },
      command,
    ),
  ];
}

function setupPluginOffSaid(
  ended: Exclude<SetupPluginEnded, { readonly ended: "On" }>,
): Copy {
  switch (ended.ended) {
    case "Claudeless":
      return { id: "setup-plugin-claudeless" };
    case "Old":
      return {
        id: "setup-plugin-old",
        args: {
          version: ended.version ?? "",
          said: ended.version === undefined ? "unsaid" : "said",
          least: ended.least,
        },
      };
    case "Failed":
      return setupActFound(ended.act, ended.failed);
    case "Unlisted":
      return { id: "setup-plugin-unlisted", args: { plugin: setupPluginId } };
    case "Off":
      return { id: "setup-plugin-off", args: { plugin: setupPluginId } };
  }
}

function setupPluginLines(
  report: Extract<SetupReport, { readonly report: "Plugin" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  const { ended } = report;
  const site = setupSiteFlag(report.site);
  if (ended.ended !== "On")
    return [
      [
        "found",
        {
          id: "setup-plugin-passed",
          args: { found: setupPluginOffSaid(ended) },
        },
      ],
      setupNextLine(setupSkipping(saying), "Status", site),
    ];
  const { workspace, project } = saying.answers;
  return [
    [
      "did",
      {
        id: "setup-plugin-did",
        args: {
          did: ended.did,
          uninstall: setupCommandLine([
            "claude",
            "plugin",
            "uninstall",
            setupPluginId,
          ]),
        },
      },
    ],
    ["tell", { id: "setup-plugin-reload-tell" }],
    [
      "rule",
      {
        id: "setup-rule-skill",
        args: { skill: setupPluginSkill(ended.folder) },
      },
    ],
    ...setupStopRule(
      { when: { id: "setup-plugin-reload-when" } },
      setupCommandOf(
        { ...saying, answers: { workspace, project } },
        "Status",
        site,
      ),
    ),
  ];
}

function setupNodeOldSaid(
  major: number | undefined,
  saying: SetupSaying,
): readonly SetupLine[] {
  const stop = setupNodeStop(major);
  return [
    ...setupStopSaid(stop),
    ...setupStopRule(stop, setupCommandOf(saying, "Status")),
  ];
}

function setupSiteUnknownLines(saying: SetupSaying): readonly SetupLine[] {
  return [
    ["found", { id: "setup-site-unknown" }],
    [
      "rule",
      {
        id: "setup-rule-site",
        args: {
          command: setupCommandOf(saying, "Status", [setupFlagSite]),
          example: setupSiteExample,
        },
      },
    ],
    ["next", setupNextStop],
  ];
}

function setupLinesAskedWrongly(
  fault: SetupAskFault,
  bare: SetupSaying,
): readonly SetupLine[] {
  return [["found", setupAskFaultSaid(fault)], setupNextLine(bare, "Status")];
}

function setupLines(
  report: SetupReport,
  saying: SetupSaying,
): readonly SetupLine[] {
  const bare: SetupSaying = { ...saying, answers: setupAnswersNone };
  switch (report.report) {
    case "NodeOld":
      return setupNodeOldSaid(report.major, bare);
    case "Unserved":
      return setupUnservedLines(report.platform);
    case "AskedWrongly":
      return setupLinesAskedWrongly(report.fault, bare);
    case "SiteUnknown":
      return setupSiteUnknownLines(saying);
    case "Opening":
      return setupOpeningLines(report, saying);
    case "Busy":
    case "Faulted":
      return setupStoppedLines(report, saying);
    case "WorkspacesUnread":
      return setupUnreadLines(report, saying);
    case "SignInWaiting":
      return setupSignInWaitingLines(report, saying);
    case "SignInEnded":
      return setupEndedLines(report, saying);
    case "SignedOutHere":
      return setupSignedOutHereLines(report);
    case "SignedOut":
      return setupSignedOutLines(report, saying);
    case "SiteUnusable":
    case "IssuerUnanswered":
      return setupSessionLines(report, saying);
    case "Unagreed":
      return setupUnagreedLines(report, saying);
    case "Checklist":
      return setupChecklistLines(report, {
        ...saying,
        answers: report.next.carried,
      });
    case "Project":
      return setupProjectLines(report, saying);
    case "Configuration":
      return setupConfigurationLines(report.ended, saying);
    case "Check":
      return setupCheckLines(report.ended, saying);
    case "Import":
      return setupImportLines(report, saying);
    case "Bind":
      return setupBindLines(report, saying);
    case "Merge":
      return setupMergeLines(report, saying);
    case "Serve":
      return setupServeLines(report, saying);
    case "Ticket":
      return setupTicketLines(report, saying);
    case "Usage":
      return setupUsageLines(report, saying);
    case "Mcp":
      return setupServerLines(report, saying);
    case "Plugin":
      return setupPluginLines(report, saying);
    case "Runner":
      return setupRunnerLines(report, saying);
    case "RunnerOut":
      return [
        ...setupNoteLines(report),
        ...setupLines(report.out, { ...saying, partWay: true }),
      ];
  }
}

function setupSignInWaitingLines(
  report: Extract<SetupReport, { readonly report: "SignInWaiting" }>,
  saying: SetupSaying,
): readonly SetupLine[] {
  return [
    setupSiteSaid(report.site, "setup-site-signed-out"),
    ...setupWaitingLines(report),
    setupNextLine(saying, "SignIn"),
  ];
}

const setupColumnGap = 2;

function setupWidth(words: readonly string[]): number {
  return Math.max(...words.map((word) => word.length)) + setupColumnGap;
}

function setupPrinted(line: SetupLine, text: CopyText): string {
  if (line[0] === "next") return `next: ${setupFlat(line[1])}`;
  if (line[0] !== "step") return `${line[0]}: ${setupFlat(text(line[1]))}`;
  const { step, state, detail } = line[1];
  const said = detail === undefined ? "" : copyOrDataText(text, detail);
  const laid = `${step.padEnd(setupWidth(setupSteps))}${state.padEnd(setupWidth(setupStepStates))}${setupFlat(said)}`;
  return `step: ${laid.trimEnd()}`;
}

export function setupReportLines(
  report: SetupReport,
  script: string,
  text: CopyText,
  answers: SetupAnswers = setupAnswersNone,
): readonly string[] {
  return setupLines(report, {
    script,
    answers,
    partWay: false,
    again: false,
    opened: false,
  }).map((line) => setupPrinted(line, text));
}

const setupEndedFailures: ReadonlySet<SetupSignInEnded> = new Set([
  "Refused",
  "ExchangeFailed",
  "SiteRefused",
  "WorkspacesUnread",
  "SiteUnusable",
  "Busy",
  "Faulted",
]);

export function setupReportExit(report: SetupReport): 0 | 1 | 2 {
  switch (report.report) {
    case "NodeOld":
    case "Unserved":
    case "AskedWrongly":
    case "SiteUnknown":
      return 2;
    case "Busy":
    case "Faulted":
    case "SiteUnusable":
    case "IssuerUnanswered":
    case "WorkspacesUnread":
      return 1;
    case "Opening":
    case "SignedOut":
    case "SignedOutHere":
    case "SignInWaiting":
    case "Unagreed":
      return 0;
    case "SignInEnded":
      return setupEndedFailures.has(report.ended) ? 1 : 0;
    case "Checklist":
      return report.next.thing.thing === "Failed" ? 1 : 0;
    case "Project":
      return report.ended.ended === "Made" ? 0 : 1;
    case "Configuration":
      return report.ended.ended === "Outside" ? 1 : 0;
    case "Check":
      return report.ended.ended === "Refused" ||
        report.ended.ended === "Outside"
        ? 1
        : 0;
    case "Import":
    case "Bind":
    case "Merge":
    case "Serve":
    case "Ticket":
    case "Usage":
      return setupReportExit(report.checklist);
    case "Plugin":
      return 0;
    case "Mcp":
    case "Runner":
      return report.ended.ended === "Stopped"
        ? setupRunnerStopExit(report.ended.stop)
        : 0;
    case "RunnerOut":
      return setupReportExit(report.out);
  }
}
