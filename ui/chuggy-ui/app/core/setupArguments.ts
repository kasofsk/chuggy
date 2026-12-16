import type { RunUsageWindow } from "../../../../src/contract/rosters.ts";

import { setupLoopbackHost } from "./setupProgram.ts";
import { setupSayable } from "./setupText.ts";

export const setupWaitSecsDefault = 90;
export const setupWaitSecsMax = 600;

export const setupNameFlag = "--name";

export const setupTestFlag = "--test";

export const setupTitleFlag = "--title";
export const setupIntentFlag = "--intent";
export const setupConfigurationFlag = "--configuration";

export const setupImageFlag = "--image";
export const setupToolchainsFlag = "--toolchains";

export const setupOpenedFlag = "--opened";
export const setupOpenedGithub = "github";

export const setupListenSecsDefault = 600;

export type SetupAskFault =
  | "Command"
  | "Flag"
  | "Site"
  | "WaitSecs"
  | "Name"
  | "Project"
  | "Workspace"
  | "Replace"
  | "ChatHost"
  | "Credential"
  | "ProjectName"
  | "Test"
  | "Brief"
  | "Image"
  | "Plugin"
  | "Opened"
  | "Start"
  | "Usage"
  | "Percent"
  | "More";

export type SetupCommand =
  | "Status"
  | "SignIn"
  | "SignOut"
  | "Project"
  | "Mcp"
  | "Runner"
  | "ChatHost"
  | "Configuration"
  | "Check"
  | "Import"
  | "Bind"
  | "Merge"
  | "Serve"
  | "Ticket"
  | "Watch"
  | "Plugin"
  | "Usage";

export interface SetupAnswers {
  readonly workspace: string | undefined;
  readonly project: string | undefined;
  readonly name?: string | undefined;
  readonly plugin?: SetupPluginAnswer;
  readonly usage?: SetupUsageAnswer;
  readonly start?: SetupStartAnswer;
  readonly chatHost?: SetupChatHostAnswer;
  readonly more?: SetupMoreAnswer;
}

export const setupPluginSkip = "skip";

export type SetupPluginAnswer = typeof setupPluginSkip;

export const setupPluginFlag = "--plugin";

export const setupUsageKeep = "keep";

export type SetupUsageAnswer = typeof setupUsageKeep;

export const setupUsageFlag = "--usage";

const setupUsagePercentNames = {
  five_hour: "five-hour-percent",
  seven_day: "seven-day-percent",
} as const satisfies Readonly<Record<RunUsageWindow, SetupFlag>>;

export function setupUsagePercentFlag(window: RunUsageWindow): string {
  return `--${setupUsagePercentNames[window]}`;
}

export type SetupUsageRaised = Readonly<
  Partial<Record<RunUsageWindow, number>>
>;

export function setupAnswersCarried(
  answers: SetupAnswers,
): Pick<SetupAnswers, "plugin" | "usage"> {
  return {
    ...(answers.plugin === undefined ? {} : { plugin: answers.plugin }),
    ...(answers.usage === undefined ? {} : { usage: answers.usage }),
  };
}

export const setupMoreFlag = "--more";
export const setupMoreAnswers = [
  "offer",
  "runners",
  "configuration",
  "review",
  "none",
] as const;

export type SetupMoreAnswer = (typeof setupMoreAnswers)[number];

export const setupStartFlag = "--start";
export const setupStartYes = "yes";

export type SetupStartAnswer = typeof setupStartYes;

export const setupChatHostFlag = "--chat-host";
export const setupChatHostAnswers = ["yes", "no"] as const;

export type SetupChatHostAnswer = (typeof setupChatHostAnswers)[number];

export const setupTokenFileFlag = "--claude-token-file";
export const setupApiKeyFileFlag = "--anthropic-api-key-file";

export interface SetupCredentialGiven {
  readonly kind: "Subscription" | "ApiKey";
  readonly path: string;
}

export const setupAnswersNone: SetupAnswers = {
  workspace: undefined,
  project: undefined,
};

export type SetupAsked =
  | {
      readonly asked: "Status";
      readonly site: string | undefined;
      readonly answers: SetupAnswers;
    }
  | {
      readonly asked: "SignIn";
      readonly site: string | undefined;
      readonly waitSecs: number;
      readonly answers: SetupAnswers;
    }
  | {
      readonly asked: "SignOut";
      readonly site: string | undefined;
      readonly answers: SetupAnswers;
    }
  | {
      readonly asked: "Project";
      readonly site: string | undefined;
      readonly answers: SetupAnswers;
      readonly workspace: string;
      readonly name: string;
    }
  | {
      readonly asked: "Mcp";
      readonly site: string | undefined;
      readonly answers: SetupAnswers;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly asked: "Runner";
      readonly site: string | undefined;
      readonly waitSecs: number;
      readonly answers: SetupAnswers;
      readonly workspace: string;
      readonly project: string;
      readonly chatHost: SetupChatHostAnswer | undefined;
      readonly credential: SetupCredentialGiven | undefined;
    }
  | {
      readonly asked: "ChatHost";
      readonly site: string | undefined;
      readonly waitSecs: number;
      readonly answers: SetupAnswers;
      readonly workspace: string;
      readonly replace: string | undefined;
    }
  | {
      readonly asked: "Configuration";
      readonly site: undefined;
      readonly answers: SetupAnswers;
      readonly test: string | undefined;
    }
  | {
      readonly asked: "Check";
      readonly site: undefined;
      readonly answers: SetupAnswers;
    }
  | {
      readonly asked: "Import";
      readonly site: string | undefined;
      readonly answers: SetupAnswers;
    }
  | {
      readonly asked: "Bind";
      readonly site: string | undefined;
      readonly waitSecs: number;
      readonly answers: SetupAnswers;
      readonly opened: boolean;
    }
  | {
      readonly asked: "Merge";
      readonly site: string | undefined;
      readonly waitSecs: number;
      readonly answers: SetupAnswers;
    }
  | {
      readonly asked: "Serve";
      readonly site: string | undefined;
      readonly answers: SetupAnswers;
      readonly workspace: string;
      readonly project: string;
    }
  | {
      readonly asked: "Ticket";
      readonly site: string | undefined;
      readonly answers: SetupAnswers;
      readonly said: SetupTicketSaid | undefined;
      readonly worker: SetupTicketWorker | undefined;
      readonly configuration: string | undefined;
    }
  | {
      readonly asked: "Watch";
      readonly site: string | undefined;
      readonly waitSecs: number;
      readonly answers: SetupAnswers;
    }
  | {
      readonly asked: "Plugin";
      readonly site: string | undefined;
      readonly answers: SetupAnswers;
    }
  | {
      readonly asked: "Usage";
      readonly site: string | undefined;
      readonly answers: SetupAnswers;
      readonly raised: SetupUsageRaised;
    }
  | {
      readonly asked: "Listen";
      readonly site: string;
      readonly lifeSecs: number;
    }
  | { readonly asked: "Wrongly"; readonly fault: SetupAskFault };

export interface SetupTicketSaid {
  readonly title: string;
  readonly intent: string;
}

export interface SetupTicketWorker {
  readonly image: string;
  readonly toolchains: string;
}

type SetupRun = Exclude<SetupAsked["asked"], "Wrongly">;

const setupCommandWords = {
  "sign-in": "SignIn",
  "sign-out": "SignOut",
  project: "Project",
  mcp: "Mcp",
  runner: "Runner",
  "chat-host": "ChatHost",
  configuration: "Configuration",
  check: "Check",
  import: "Import",
  bind: "Bind",
  merge: "Merge",
  serve: "Serve",
  ticket: "Ticket",
  watch: "Watch",
  plugin: "Plugin",
  usage: "Usage",
  listen: "Listen",
} as const;

type SetupCommandWord = keyof typeof setupCommandWords;

const setupFlags = [
  "site",
  "wait-secs",
  "life-secs",
  "workspace",
  "project",
  "name",
  "replace",
  "chat-host",
  "claude-token-file",
  "anthropic-api-key-file",
  "test",
  "title",
  "intent",
  "configuration",
  "image",
  "toolchains",
  "plugin",
  "opened",
  "start",
  "usage",
  "five-hour-percent",
  "seven-day-percent",
  "more",
] as const;

type SetupFlag = (typeof setupFlags)[number];

const setupFlagsRead: Readonly<Record<SetupRun, readonly SetupFlag[]>> = {
  Status: ["site", "workspace", "project", "plugin", "usage", "start", "more"],
  SignIn: ["site", "wait-secs", "workspace", "project", "plugin", "usage"],
  SignOut: ["site", "workspace", "project", "plugin", "usage"],
  Project: ["site", "workspace", "project", "name", "plugin", "usage"],
  Mcp: ["site", "workspace", "project", "plugin", "usage"],
  Runner: [
    "site",
    "wait-secs",
    "workspace",
    "project",
    "chat-host",
    "claude-token-file",
    "anthropic-api-key-file",
    "plugin",
    "usage",
  ],
  ChatHost: ["site", "wait-secs", "workspace", "replace", "plugin", "usage"],
  Configuration: ["workspace", "project", "test", "plugin", "usage"],
  Check: ["workspace", "project", "plugin", "usage"],
  Import: ["site", "workspace", "project", "plugin", "usage"],
  Bind: [
    "site",
    "wait-secs",
    "workspace",
    "project",
    "plugin",
    "usage",
    "opened",
  ],
  Merge: ["site", "wait-secs", "workspace", "project", "plugin", "usage"],
  Serve: ["site", "workspace", "project", "plugin", "usage"],
  Ticket: [
    "site",
    "workspace",
    "project",
    "title",
    "intent",
    "image",
    "toolchains",
    "configuration",
    "plugin",
    "usage",
  ],
  Watch: ["site", "wait-secs", "workspace", "project", "plugin", "usage"],
  Plugin: ["site", "workspace", "project", "plugin", "usage"],
  Usage: [
    "site",
    "workspace",
    "project",
    "plugin",
    "usage",
    "five-hour-percent",
    "seven-day-percent",
  ],
  Listen: ["site", "life-secs"],
};

export function setupSiteRead(text: string): string | undefined {
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return undefined;
  }
  if (url.username !== "" || url.password !== "") return undefined;
  if (url.protocol === "https:") return url.origin;
  if (url.protocol === "http:" && url.hostname === setupLoopbackHost)
    return url.origin;
  return undefined;
}

function setupSecsRead(text: string, max: number): number | undefined {
  if (!/^\d{1,6}$/u.test(text)) return undefined;
  const secs = Number(text);
  return secs <= max ? secs : undefined;
}

interface SetupTokens {
  readonly command: SetupCommandWord | undefined;
  readonly flags: ReadonlyMap<SetupFlag, string>;
}

function setupFlagNamed(name: string): SetupFlag | undefined {
  return setupFlags.find((flag) => flag === name);
}

function setupTokens(argv: readonly string[]): SetupTokens | SetupAskFault {
  let command: SetupCommandWord | undefined;
  const flags = new Map<SetupFlag, string>();
  for (let at = 0; at < argv.length; at += 1) {
    const token = argv[at] ?? "";
    if (!token.startsWith("--")) {
      if (command !== undefined || !Object.hasOwn(setupCommandWords, token))
        return "Command";
      command = token as SetupCommandWord;
      continue;
    }
    const equals = token.indexOf("=");
    const flag = setupFlagNamed(
      token.slice(2, equals < 0 ? undefined : equals),
    );
    const value = equals < 0 ? argv[at + 1] : token.slice(equals + 1);
    if (flag === undefined || value === undefined || flags.has(flag))
      return "Flag";
    flags.set(flag, value);
    if (equals < 0) at += 1;
  }
  return { command, flags };
}

const setupPlaces: readonly string[] = [".", ".."];

function setupNameWhole(name: string | undefined): boolean {
  return (
    name === undefined || (setupSayable(name) && !setupPlaces.includes(name))
  );
}

function setupAnswersRead(
  flags: ReadonlyMap<SetupFlag, string>,
): SetupAnswers | undefined {
  const workspace = flags.get("workspace");
  const project = flags.get("project");
  const name = flags.get("name");
  if (!setupNameWhole(workspace) || !setupNameWhole(project)) return undefined;
  const plugin: Pick<SetupAnswers, "plugin"> = flags.has("plugin")
    ? { plugin: setupPluginSkip }
    : {};
  const start: Pick<SetupAnswers, "start"> = flags.has("start")
    ? { start: setupStartYes }
    : {};
  const usage: Pick<SetupAnswers, "usage"> = flags.has("usage")
    ? { usage: setupUsageKeep }
    : {};
  const given = flags.get("more");
  const chosen = setupMoreAnswers.find((answer) => answer === given);
  const more: Pick<SetupAnswers, "more"> =
    chosen === undefined ? {} : { more: chosen };
  return name === undefined
    ? { workspace, project, ...plugin, ...usage, ...start, ...more }
    : { workspace, project, name, ...plugin, ...usage, ...start, ...more };
}

function setupProjectAsked(
  site: string | undefined,
  answers: SetupAnswers,
): SetupAsked {
  const { workspace, name } = answers;
  if (workspace === undefined) return { asked: "Wrongly", fault: "Workspace" };
  if (name === undefined || !setupSayable(name))
    return { asked: "Wrongly", fault: "ProjectName" };
  return { asked: "Project", site, answers, workspace, name };
}

function setupChatHostAsked(
  site: string | undefined,
  waitSecs: number,
  answers: SetupAnswers,
  replace: string | undefined,
): SetupAsked {
  const { workspace } = answers;
  if (workspace === undefined) return { asked: "Wrongly", fault: "Workspace" };
  if (!setupNameWhole(replace)) return { asked: "Wrongly", fault: "Replace" };
  return {
    asked: "ChatHost",
    site,
    waitSecs,
    answers,
    workspace,
    replace,
  };
}

function setupChatHostRead(
  given: string | undefined,
): SetupChatHostAnswer | "Wrongly" | undefined {
  if (given === undefined) return undefined;
  return setupChatHostAnswers.find((answer) => answer === given) ?? "Wrongly";
}

function setupCredentialRead(
  flags: ReadonlyMap<SetupFlag, string>,
): SetupCredentialGiven | "Wrongly" | undefined {
  const token = flags.get("claude-token-file");
  const apiKey = flags.get("anthropic-api-key-file");
  if (token !== undefined && apiKey !== undefined) return "Wrongly";
  if (token !== undefined)
    return token === "" ? "Wrongly" : { kind: "Subscription", path: token };
  if (apiKey !== undefined)
    return apiKey === "" ? "Wrongly" : { kind: "ApiKey", path: apiKey };
  return undefined;
}

function setupConfigurationAsked(
  answers: SetupAnswers,
  test: string | undefined,
): SetupAsked {
  if (test !== undefined && !setupSayable(test))
    return { asked: "Wrongly", fault: "Test" };
  return { asked: "Configuration", site: undefined, answers, test };
}

function setupTicketPair(
  flags: ReadonlyMap<SetupFlag, string>,
  first: SetupFlag,
  second: SetupFlag,
): readonly [string, string] | "Wrongly" | undefined {
  const one = flags.get(first);
  const other = flags.get(second);
  if (one === undefined && other === undefined) return undefined;
  return one === undefined || other === undefined ? "Wrongly" : [one, other];
}

function setupTicketAsked(
  site: string | undefined,
  answers: SetupAnswers,
  flags: ReadonlyMap<SetupFlag, string>,
): SetupAsked {
  const said = setupTicketPair(flags, "title", "intent");
  const worker = setupTicketPair(flags, "image", "toolchains");
  if (said === "Wrongly") return { asked: "Wrongly", fault: "Brief" };
  if (worker === "Wrongly") return { asked: "Wrongly", fault: "Image" };
  if (said === undefined && worker === undefined)
    return { asked: "Wrongly", fault: "Brief" };
  return {
    asked: "Ticket",
    site,
    answers,
    said: said === undefined ? undefined : { title: said[0], intent: said[1] },
    worker:
      worker === undefined
        ? undefined
        : { image: worker[0], toolchains: worker[1] },
    configuration: flags.get("configuration"),
  };
}

function setupUsageAsked(
  site: string | undefined,
  answers: SetupAnswers,
  flags: ReadonlyMap<SetupFlag, string>,
): SetupAsked {
  let raised: SetupUsageRaised = {};
  for (const window of Object.keys(
    setupUsagePercentNames,
  ) as readonly RunUsageWindow[]) {
    const text = flags.get(setupUsagePercentNames[window]);
    if (text === undefined) continue;
    if (!/^\d{1,3}$/u.test(text)) return { asked: "Wrongly", fault: "Percent" };
    raised = { ...raised, [window]: Number(text) };
  }
  if (Object.keys(raised).length === 0)
    return { asked: "Wrongly", fault: "Percent" };
  return { asked: "Usage", site, answers, raised };
}

function setupBindAsked(
  site: string | undefined,
  waitSecs: number,
  answers: SetupAnswers,
  opened: string | undefined,
): SetupAsked {
  if (opened !== undefined && opened !== setupOpenedGithub)
    return { asked: "Wrongly", fault: "Opened" };
  return {
    asked: "Bind",
    site,
    waitSecs,
    answers,
    opened: opened !== undefined,
  };
}

function setupAskedOfProjectRun(
  asked: "Mcp" | "Serve" | "Runner",
  site: string | undefined,
  waitSecs: number,
  answers: SetupAnswers,
  flags: ReadonlyMap<SetupFlag, string>,
): SetupAsked {
  const { workspace, project } = answers;
  if (workspace === undefined || project === undefined)
    return { asked: "Wrongly", fault: "Project" };
  if (asked !== "Runner") return { asked, site, answers, workspace, project };
  const chatHost = setupChatHostRead(flags.get("chat-host"));
  if (chatHost === "Wrongly") return { asked: "Wrongly", fault: "ChatHost" };
  const credential = setupCredentialRead(flags);
  if (credential === "Wrongly")
    return { asked: "Wrongly", fault: "Credential" };
  return {
    asked,
    site,
    waitSecs,
    answers: chatHost === undefined ? answers : { ...answers, chatHost },
    workspace,
    project,
    chatHost,
    credential,
  };
}

function setupAskedOf(
  asked: SetupRun,
  flags: ReadonlyMap<SetupFlag, string>,
): SetupAsked {
  const given = flags.get("site");
  const site = given === undefined ? undefined : setupSiteRead(given);
  if (given !== undefined && site === undefined)
    return { asked: "Wrongly", fault: "Site" };
  const plugin = flags.get("plugin");
  if (plugin !== undefined && plugin !== setupPluginSkip)
    return { asked: "Wrongly", fault: "Plugin" };
  const start = flags.get("start");
  if (start !== undefined && start !== setupStartYes)
    return { asked: "Wrongly", fault: "Start" };
  const usage = flags.get("usage");
  if (usage !== undefined && usage !== setupUsageKeep)
    return { asked: "Wrongly", fault: "Usage" };
  const more = flags.get("more");
  if (more !== undefined && !setupMoreAnswers.some((answer) => answer === more))
    return { asked: "Wrongly", fault: "More" };
  const answers = setupAnswersRead(flags);
  if (answers === undefined) return { asked: "Wrongly", fault: "Name" };
  const wait = setupSecsRead(
    flags.get("wait-secs") ?? String(setupWaitSecsDefault),
    setupWaitSecsMax,
  );
  const life = setupSecsRead(
    flags.get("life-secs") ?? String(setupListenSecsDefault),
    setupListenSecsDefault,
  );
  if (wait === undefined || life === undefined)
    return { asked: "Wrongly", fault: "WaitSecs" };
  switch (asked) {
    case "Status":
    case "SignOut":
      return { asked, site, answers };
    case "SignIn":
    case "Merge":
    case "Watch":
      return { asked, site, waitSecs: wait, answers };
    case "Project":
      return setupProjectAsked(site, answers);
    case "Mcp":
    case "Serve":
    case "Runner":
      return setupAskedOfProjectRun(asked, site, wait, answers, flags);
    case "ChatHost":
      return setupChatHostAsked(site, wait, answers, flags.get("replace"));
    case "Configuration":
      return setupConfigurationAsked(answers, flags.get("test"));
    case "Check":
      return { asked, site: undefined, answers };
    case "Bind":
      return setupBindAsked(site, wait, answers, flags.get("opened"));
    case "Import":
    case "Plugin":
      return { asked, site, answers };
    case "Ticket":
      return setupTicketAsked(site, answers, flags);
    case "Usage":
      return setupUsageAsked(site, answers, flags);
    case "Listen":
      return site === undefined
        ? { asked: "Wrongly", fault: "Site" }
        : { asked, site, lifeSecs: life };
  }
}

export function setupAsked(argv: readonly string[]): SetupAsked {
  const tokens = setupTokens(argv);
  if (typeof tokens === "string") return { asked: "Wrongly", fault: tokens };
  const asked: SetupRun =
    tokens.command === undefined ? "Status" : setupCommandWords[tokens.command];
  for (const flag of tokens.flags.keys())
    if (!setupFlagsRead[asked].includes(flag))
      return { asked: "Wrongly", fault: "Flag" };
  return setupAskedOf(asked, tokens.flags);
}

export function setupCommandArguments(
  command: SetupCommand,
): readonly string[] {
  switch (command) {
    case "Status":
      return [];
    case "SignIn":
      return ["sign-in"];
    case "SignOut":
      return ["sign-out"];
    case "Project":
      return ["project"];
    case "Mcp":
      return ["mcp"];
    case "Runner":
      return ["runner"];
    case "ChatHost":
      return ["chat-host"];
    case "Configuration":
      return ["configuration"];
    case "Check":
      return ["check"];
    case "Import":
      return ["import"];
    case "Bind":
      return ["bind"];
    case "Merge":
      return ["merge"];
    case "Serve":
      return ["serve"];
    case "Ticket":
      return ["ticket"];
    case "Watch":
      return ["watch"];
    case "Plugin":
      return ["plugin"];
    case "Usage":
      return ["usage"];
  }
}

export function setupAnswerArguments(
  answers: SetupAnswers,
  command: SetupCommand = "Status",
): readonly string[] {
  return [
    ...(answers.workspace === undefined
      ? []
      : ["--workspace", answers.workspace]),
    ...(answers.project === undefined ? [] : ["--project", answers.project]),
    ...(command !== "Project" || answers.name === undefined
      ? []
      : [setupNameFlag, answers.name]),
    ...(answers.plugin === undefined ? [] : [setupPluginFlag, answers.plugin]),
    ...(answers.usage === undefined ? [] : [setupUsageFlag, answers.usage]),
    ...(command !== "Runner" || answers.chatHost === undefined
      ? []
      : [setupChatHostFlag, answers.chatHost]),
    ...(command !== "Status" || answers.start === undefined
      ? []
      : [setupStartFlag, answers.start]),
  ];
}

export function setupAnswersAsked(argv: readonly string[]): SetupAnswers {
  const asked = setupAsked(argv);
  return asked.asked === "Wrongly" || asked.asked === "Listen"
    ? setupAnswersNone
    : asked.answers;
}

export function setupListenArguments(
  site: string,
  lifeSecs: number,
): readonly string[] {
  return ["listen", "--site", site, "--life-secs", String(lifeSecs)];
}
