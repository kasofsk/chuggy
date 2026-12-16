import { z } from "zod";

import { identitySchema } from "../../../../src/contract/http.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";

import { runnerPackages, runnerRegisterCommand } from "./runners.ts";
import type { SetupCredentialGiven } from "./setupArguments.ts";
import type { RunnerKind, RunnerPackage } from "./runners.ts";
import {
  setupEngineSpareMib,
  setupFitOf,
  setupJobMemoryMib,
  setupMacRead,
} from "./setupFit.ts";
import type { SetupFit, SetupFitProbes, SetupMac } from "./setupFit.ts";
import { SetupMachineError, setupPlatformOf } from "./setupPorts.ts";
import type {
  SetupChildEnded,
  SetupPlatform,
  SetupPorts,
  SetupSurroundings,
} from "./setupPorts.ts";
import {
  setupEngines,
  setupJobUser,
  setupRegisterRefusal,
} from "./setupRunnerSaid.ts";
import type {
  SetupChildFailed,
  SetupClaudeCredential,
  SetupClaudeKind,
  SetupDockerBarred,
  SetupEngine,
  SetupEngineAsked,
} from "./setupRunnerSaid.ts";
import { setupExcerpt, setupFlat } from "./setupText.ts";

export const setupProbeWaitMs = 20_000;

export const setupChildBytesMax = 65_536;

const setupTextBytesMax = 65_536;

export interface SetupRunnerPlaces {
  readonly settings: string;
  readonly login: string;
  readonly apiKey: string;
  readonly pools: string;
  readonly units: string;
  readonly own: string;
}

function setupPath(...parts: readonly string[]): string {
  return parts.join("/");
}

export function setupRunnerPlaces(
  surroundings: SetupSurroundings,
): SetupRunnerPlaces {
  const { home, configHome } = surroundings;
  if (home === undefined) throw new SetupMachineError({ fault: "Homeless" });
  const own = setupPath(home, ".local");
  const platform = setupPlatformOf(surroundings);
  const program = runnerPackages[platform].program;
  if (platform === "darwin") {
    const support = setupPath(home, "Library", "Application Support", program);
    return {
      settings: setupPath(support, "runner.json"),
      login: setupPath(support, "claude", "token"),
      apiKey: setupPath(support, "claude", "api-key"),
      pools: setupPath(home, ".config", "chuggy", "pools"),
      units: setupPath(home, "Library", "LaunchAgents"),
      own,
    };
  }
  const config =
    configHome !== undefined && configHome.startsWith("/")
      ? configHome.replace(/\/+$/u, "")
      : setupPath(home, ".config");
  return {
    settings: setupPath(config, program, "runner.json"),
    login: setupPath(config, program, "claude", "token"),
    apiKey: setupPath(config, program, "claude", "api-key"),
    pools: setupPath(config, "chuggy", "pools"),
    units: setupPath(config, "systemd", "user"),
    own,
  };
}

export function setupChildFailed(
  ended: SetupChildEnded,
  waitMs: number,
  secrets: readonly string[],
): SetupChildFailed | undefined {
  switch (ended.ended) {
    case "Unstarted":
      return { how: "Unstarted" };
    case "Unended":
      return { how: "Unended", secs: Math.round(waitMs / 1_000) };
    case "Exited":
      return ended.exit === 0
        ? undefined
        : {
            how: "Exit",
            exit: ended.exit,
            excerpt: setupExcerpt(
              ended.err.trim() === "" ? ended.out : ended.err,
              secrets,
            ),
          };
  }
}

export function setupRegisterFailed(
  ended: SetupChildEnded,
  waitMs: number,
): SetupChildFailed | undefined {
  if (ended.ended !== "Exited") return setupChildFailed(ended, waitMs, []);
  if (ended.exit === 0) return undefined;
  const refusal = setupRegisterRefusal(ended.err);
  return { how: "ExitUnquoted", exit: ended.exit, refusal };
}

function setupProbed(
  ports: SetupPorts,
  command: readonly string[],
): Promise<SetupChildEnded> {
  return ports.process.run(command, setupProbeWaitMs, setupChildBytesMax);
}

function setupWell(ended: SetupChildEnded): boolean {
  return ended.ended === "Exited" && ended.exit === 0;
}

const setupEngineProbes: Readonly<Record<SetupEngine, readonly string[]>> = {
  docker: ["docker", "version", "--format", "{{.Server.Version}}"],
  podman: ["podman", "info", "--format", "{{.Host.Os}}"],
};

export type SetupRunnerRoom =
  | { readonly room: "Open"; readonly engine: SetupEngine }
  | { readonly room: "Serviceless" }
  | {
      readonly room: "Engineless";
      readonly asked: readonly SetupEngineAsked[];
      readonly start: string | undefined;
    }
  | {
      readonly room: "DockerBarred";
      readonly user: string | undefined;
      readonly how: SetupDockerBarred;
    };

export type SetupSettingsNamed = Extract<
  SetupSettingsRead,
  { readonly settings: "Read" }
>;

async function setupEngineAsked(
  ports: SetupPorts,
  engine: SetupEngine,
): Promise<SetupEngineAsked> {
  const ended = await setupProbed(ports, setupEngineProbes[engine]);
  if (setupWell(ended)) return { engine, answered: "Yes" };
  return { engine, answered: ended.ended === "Unstarted" ? "Absent" : "No" };
}

async function setupBarredHow(
  ports: SetupPorts,
  named: SetupSettingsNamed | undefined,
): Promise<SetupDockerBarred | undefined> {
  if (named !== undefined) return { barred: "Named", settings: named.path };
  const { answered } = await setupEngineAsked(ports, "podman");
  return answered === "Yes" ? undefined : { barred: "Podmanless", answered };
}

async function setupEngineRoom(
  ports: SetupPorts,
  named: SetupSettingsNamed | undefined,
): Promise<SetupRunnerRoom> {
  const user = ports.surroundings.user;
  if (user !== setupJobUser && named?.engine !== "podman") {
    const how = await setupBarredHow(ports, named);
    return how === undefined
      ? { room: "Open", engine: "podman" }
      : { room: "DockerBarred", user, how };
  }
  const asked: SetupEngineAsked[] = [];
  for (const engine of named === undefined ? setupEngines : [named.engine]) {
    const answer = await setupEngineAsked(ports, engine);
    if (answer.answered === "Yes") return { room: "Open", engine };
    asked.push(answer);
  }
  return { room: "Engineless", asked, start: undefined };
}

const setupServicesProbe = [
  "systemctl",
  "--user",
  "show",
  "--property",
  "Version",
];

export const setupColimaStart = ["colima", "start"] as const;

export const setupColimaAtLogin = [
  "brew",
  "services",
  "start",
  "colima",
] as const;

export async function setupRunnerRoom(
  ports: SetupPorts,
  named: SetupSettingsNamed | undefined,
): Promise<SetupRunnerRoom> {
  if (setupPlatformOf(ports.surroundings) === "darwin") {
    const asked = await setupEngineAsked(ports, "docker");
    return asked.answered === "Yes"
      ? { room: "Open", engine: "docker" }
      : {
          room: "Engineless",
          asked: [asked],
          start: setupColimaStart.join(" "),
        };
  }
  if (!setupWell(await setupProbed(ports, setupServicesProbe)))
    return { room: "Serviceless" };
  return setupEngineRoom(ports, named);
}

const setupWholePath = z.string().startsWith("/");

const setupCredentialSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("Subscription"), tokenFile: setupWholePath }),
  z.object({ kind: z.literal("ApiKey"), apiKeyFile: setupWholePath }),
  z.object({
    kind: z.literal("Bedrock"),
    apiKeyFile: setupWholePath.optional(),
    credentialsFile: setupWholePath.optional(),
    profile: z.string().optional(),
  }),
  z.object({ kind: z.literal("Vertex"), credentialsFile: setupWholePath }),
  z.object({ kind: z.literal("Foundry"), apiKeyFile: setupWholePath }),
]);

const setupPositive = z.number().int().positive().safe();

const setupChatSettingsSchema = z.object({
  sessionsMax: setupPositive.optional(),
  sessionMemoryMib: setupPositive.optional(),
});

export type SetupChatSettings = z.infer<typeof setupChatSettingsSchema>;

const setupSettingsSchema = z.object({
  claudeTokenFile: setupWholePath.optional(),
  claudeCredential: setupCredentialSchema.optional(),
  engine: z.enum(setupEngines).optional(),
  chat: setupChatSettingsSchema.optional(),
});

function setupCredentialHeld(
  credential: z.infer<typeof setupCredentialSchema>,
): SetupClaudeCredential | undefined {
  switch (credential.kind) {
    case "Subscription":
      return { kind: "Subscription", path: credential.tokenFile };
    case "Bedrock": {
      const { apiKeyFile, credentialsFile, profile } = credential;
      if (credentialsFile !== undefined)
        return apiKeyFile === undefined
          ? {
              kind: "Bedrock",
              path: credentialsFile,
              profile: profile ?? "default",
            }
          : undefined;
      return apiKeyFile !== undefined && profile === undefined
        ? { kind: "Bedrock", path: apiKeyFile, profile: undefined }
        : undefined;
    }
    case "Vertex":
      return { kind: "Vertex", path: credential.credentialsFile };
    case "ApiKey":
    case "Foundry":
      return { kind: credential.kind, path: credential.apiKeyFile };
  }
}

function setupCredentialNamed(
  named: z.infer<typeof setupSettingsSchema>,
): SetupClaudeCredential | undefined {
  const { claudeTokenFile, claudeCredential } = named;
  if (claudeCredential === undefined)
    return claudeTokenFile === undefined
      ? undefined
      : { kind: "Subscription", path: claudeTokenFile };
  return claudeTokenFile === undefined
    ? setupCredentialHeld(claudeCredential)
    : undefined;
}

export type SetupSettingsRead =
  | { readonly settings: "Absent" }
  | { readonly settings: "Unread" }
  | {
      readonly settings: "Read";
      readonly path: string;
      readonly engine: SetupEngine;
      readonly credential: SetupClaudeCredential;
      readonly chat: SetupChatSettings;
    };

function setupJson(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

export function setupSettingsRead(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
): SetupSettingsRead {
  if (ports.disk.kind(places.settings) === "None")
    return { settings: "Absent" };
  const parsed = setupSettingsSchema.safeParse(
    setupJson(ports.disk.text(places.settings, setupTextBytesMax)),
  );
  const credential = parsed.success
    ? setupCredentialNamed(parsed.data)
    : undefined;
  return parsed.success && credential !== undefined
    ? {
        settings: "Read",
        path: places.settings,
        engine: parsed.data.engine ?? setupEngines[0],
        credential,
        chat: parsed.data.chat ?? {},
      }
    : { settings: "Unread" };
}

export function setupSettingsHeld(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
): Readonly<Record<string, unknown>> | undefined {
  const held = setupJson(ports.disk.text(places.settings, setupTextBytesMax));
  return typeof held === "object" && held !== null && !Array.isArray(held)
    ? (held as Readonly<Record<string, unknown>>)
    : undefined;
}

export function setupSettingsChat(
  held: Readonly<Record<string, unknown>>,
): SetupChatSettings | undefined {
  const parsed = setupChatSettingsSchema.safeParse(held["chat"] ?? {});
  return parsed.success ? parsed.data : undefined;
}

export function setupSettingsChatText(
  held: Readonly<Record<string, unknown>>,
  size: Pick<SetupChatSize, "sessionsMax" | "sessionMemoryMib">,
): string {
  const had = held["chat"];
  const chat = typeof had === "object" && had !== null ? had : {};
  const settings = {
    ...held,
    chat: {
      ...chat,
      sessionsMax: size.sessionsMax,
      sessionMemoryMib: size.sessionMemoryMib,
    },
  };
  return `${JSON.stringify(settings, null, 2)}\n`;
}

export const setupChatSessionMemoryMib = 1_024;

export const setupChatSessionsMax = 4;

export interface SetupChatSize {
  readonly engineMib: number | undefined;
  readonly inUseMib: number | undefined;
  readonly room: number;
  readonly sessionsMax: number;
  readonly sessionMemoryMib: number;
}

export function setupChatSized(
  engineMib: number | undefined,
  inUseMib: number | undefined,
  chat: SetupChatSettings,
): SetupChatSize {
  const sessionMemoryMib = chat.sessionMemoryMib ?? setupChatSessionMemoryMib;
  const left =
    engineMib === undefined || inUseMib === undefined
      ? 0
      : engineMib - inUseMib - setupJobMemoryMib - setupEngineSpareMib;
  const room = Math.max(
    0,
    Math.min(setupChatSessionsMax, Math.floor(left / sessionMemoryMib)),
  );
  return {
    engineMib,
    inUseMib,
    room,
    sessionsMax: chat.sessionsMax ?? Math.max(1, room),
    sessionMemoryMib,
  };
}

const setupEngineInfo: Readonly<Record<SetupEngine, readonly string[]>> = {
  docker: ["docker", "info", "--format", "{{json .}}"],
  podman: ["podman", "info", "--format", "{{json .}}"],
};

const setupEngineBytes = z.number().int().positive().safe();

const setupEngineMemorySchemas = {
  docker: z
    .object({ MemTotal: setupEngineBytes })
    .transform((info) => info.MemTotal),
  podman: z
    .object({ host: z.object({ memTotal: setupEngineBytes }) })
    .transform((info) => info.host.memTotal),
} as const;

const setupEngineMachineSchema = z.object({ Name: z.string() });

const setupBytesPerMib = 2 ** 20;

export interface SetupEngineInfo {
  readonly memoryMib: number | undefined;
  readonly machine: string | undefined;
}

export async function setupEngineInfoRead(
  ports: SetupPorts,
  engine: SetupEngine,
): Promise<SetupEngineInfo> {
  const printed = setupJson(
    await ports.process.read(
      setupEngineInfo[engine],
      setupProbeWaitMs,
      setupChildBytesMax,
    ),
  );
  const memory = setupEngineMemorySchemas[engine].safeParse(printed);
  const machine = setupEngineMachineSchema.safeParse(printed);
  return {
    memoryMib: memory.success
      ? Math.floor(memory.data / setupBytesPerMib)
      : undefined,
    machine:
      engine === "docker" && machine.success ? machine.data.Name : undefined,
  };
}

const setupPoolLabel = "io.chuggy.pool";

const setupContainersSchema = z.array(
  z.object({
    Name: z.string(),
    Config: z.object({
      Labels: z.record(z.string(), z.string()).nullish(),
    }),
    HostConfig: z.object({ Memory: z.number().nullish() }).nullish(),
  }),
);

const setupSizeUnitBytes: ReadonlyMap<string, number> = new Map([
  ["B", 1],
  ["kB", 1e3],
  ["KB", 1e3],
  ["MB", 1e6],
  ["GB", 1e9],
  ["TB", 1e12],
  ["KiB", 2 ** 10],
  ["MiB", 2 ** 20],
  ["GiB", 2 ** 30],
  ["TiB", 2 ** 40],
]);

function setupSizeBytes(size: string): number | undefined {
  const match = /^(\d+(?:\.\d+)?)([A-Za-z]+)$/u.exec(size);
  if (match === null) return undefined;
  const unit = setupSizeUnitBytes.get(match[2] ?? "");
  return unit === undefined ? undefined : Number(match[1]) * unit;
}

function setupStatsUsedBytes(
  printed: string,
  names: ReadonlySet<string>,
): number | undefined {
  let used = 0;
  for (const line of printed.split("\n")) {
    const match = /^(\S+) (\S+) \/ /u.exec(line.trim());
    if (match === null || !names.has(match[1] ?? "")) continue;
    const bytes = setupSizeBytes(match[2] ?? "");
    if (bytes === undefined) return undefined;
    used += bytes;
  }
  return used;
}

function setupEngineAsk(
  ports: SetupPorts,
  engine: SetupEngine,
  argv: readonly string[],
): Promise<string | undefined> {
  return ports.process.read(
    [engine, ...argv],
    setupProbeWaitMs,
    setupChildBytesMax,
  );
}

export async function setupEngineInUseRead(
  ports: SetupPorts,
  engine: SetupEngine,
): Promise<number | undefined> {
  const listed = await setupEngineAsk(ports, engine, [
    "ps",
    "--quiet",
    "--no-trunc",
  ]);
  if (listed === undefined) return undefined;
  const ids = listed.split("\n").filter((line) => line.trim() !== "");
  if (ids.length === 0) return 0;
  const inspected = setupContainersSchema.safeParse(
    setupJson(
      await setupEngineAsk(ports, engine, ["container", "inspect", ...ids]),
    ),
  );
  if (!inspected.success) return undefined;
  const running = inspected.data.map((container) => {
    const capBytes = container.HostConfig?.Memory ?? 0;
    const pooled = container.Config.Labels?.[setupPoolLabel] !== undefined;
    return {
      name: container.Name.replace(/^\//u, ""),
      cappedBytes: pooled && capBytes > 0 ? capBytes : undefined,
    };
  });
  const cappedBytes = running.reduce(
    (sum, { cappedBytes: bytes }) => sum + (bytes ?? 0),
    0,
  );
  const measured = new Set(
    running.flatMap(({ name, cappedBytes: bytes }) =>
      bytes === undefined ? [name] : [],
    ),
  );
  const usedBytes =
    measured.size === 0
      ? 0
      : setupEngineUsedBytes(
          await setupEngineAsk(ports, engine, [
            "stats",
            "--no-stream",
            "--format",
            "{{.Name}} {{.MemUsage}}",
          ]),
          measured,
        );
  return usedBytes === undefined
    ? undefined
    : Math.ceil((cappedBytes + usedBytes) / setupBytesPerMib);
}

function setupEngineUsedBytes(
  printed: string | undefined,
  measured: ReadonlySet<string>,
): number | undefined {
  return printed === undefined
    ? undefined
    : setupStatsUsedBytes(printed, measured);
}

export async function setupEngineMemoryRead(
  ports: SetupPorts,
  engine: SetupEngine,
): Promise<number | undefined> {
  return (await setupEngineInfoRead(ports, engine)).memoryMib;
}

export function setupFitProbesOf(ports: SetupPorts): SetupFitProbes {
  return {
    read: (command) =>
      ports.process.read(command, setupProbeWaitMs, setupChildBytesMax),
    text: (path) => ports.disk.text(path, setupTextBytesMax),
    home: ports.surroundings.home,
    colimaHome: ports.surroundings.colimaHome,
  };
}

export async function setupFitRead(
  ports: SetupPorts,
  engine: SetupEngine | undefined,
): Promise<{
  readonly fit: SetupFit;
  readonly engineMib: number | undefined;
  readonly mac: SetupMac | undefined;
}> {
  const info =
    engine === undefined
      ? { memoryMib: undefined, machine: undefined }
      : await setupEngineInfoRead(ports, engine);
  const platform = setupPlatformOf(ports.surroundings);
  const mac =
    platform === "darwin"
      ? await setupMacRead(setupFitProbesOf(ports), info.machine)
      : undefined;
  return {
    fit: setupFitOf(platform, mac, info.memoryMib),
    engineMib: info.memoryMib,
    mac,
  };
}

const setupGuideLimits = { timeoutSecsMax: 7_200, outputBytesMax: 1_048_576 };

export function setupSettingsText(
  platform: SetupPlatform,
  engine: SetupEngine,
  credential: SetupCredentialGiven,
): string {
  const settings = {
    ...(platform === "darwin" ? {} : { engine }),
    concurrencyMax: 1,
    sessionsMax: 2,
    ...(credential.kind === "Subscription"
      ? { claudeTokenFile: credential.path }
      : {
          claudeCredential: { kind: "ApiKey", apiKeyFile: credential.path },
        }),
    ...setupGuideLimits,
    environment: {},
    network: "chuggy-jobs",
  };
  return `${JSON.stringify(settings, null, 2)}\n`;
}

const setupCredentialPrefixes: Readonly<
  Record<SetupCredentialGiven["kind"], string>
> = { Subscription: "sk-ant-oat", ApiKey: "sk-ant-api" };

const setupCredentialBytesMax = 4_096;

export type SetupCredentialRead =
  | { readonly read: "Held"; readonly text: string }
  | {
      readonly read: "Refused";
      readonly why: "Missing" | "Empty" | "Unlike";
    };

export function setupCredentialPath(
  surroundings: SetupSurroundings,
  path: string,
): string {
  return path.startsWith("/")
    ? path
    : setupPath(surroundings.folder.replace(/\/+$/u, ""), path);
}

export function setupCredentialRead(
  ports: SetupPorts,
  given: SetupCredentialGiven,
): SetupCredentialRead {
  if (ports.disk.kind(given.path) !== "File")
    return { read: "Refused", why: "Missing" };
  const text = ports.disk.text(given.path, setupCredentialBytesMax);
  const held = text?.trim();
  if (held === "") return { read: "Refused", why: "Empty" };
  return held !== undefined &&
    held.startsWith(setupCredentialPrefixes[given.kind]) &&
    !/\s/u.test(held)
    ? { read: "Held", text: `${held}\n` }
    : { read: "Refused", why: "Unlike" };
}

export interface SetupPackageFound {
  readonly command: string;
  readonly version: string | undefined;
}

export interface SetupPackageProbe {
  readonly found: SetupPackageFound | undefined;
  readonly prefix: string | undefined;
  readonly mine: boolean;
}

const setupVersionSchema = z.object({
  version: z.string().regex(/^\d+\.\d+\.\d+[0-9A-Za-z.+-]*$/u),
});

export const setupPackageLeast = "0.14.0";

export const setupChatPackageLeast = "0.35.0";

export const setupPackageLeasts: Readonly<
  Record<SetupPlatform, { readonly runner: string; readonly chat: string }>
> = {
  linux: { runner: setupPackageLeast, chat: setupChatPackageLeast },
  darwin: { runner: "0.23.0", chat: "0.23.0" },
};

function setupVersionParts(version: string): readonly number[] {
  return version.split(/[.+-]/u, 3).map(Number);
}

export function setupPackageCurrent(
  found: SetupPackageFound,
  least: string,
): boolean {
  if (found.version === undefined) return false;
  const had = setupVersionParts(found.version);
  const floor = setupVersionParts(least);
  const at = had.findIndex((part, index) => part !== floor[index]);
  return at < 0 || (had[at] ?? 0) > (floor[at] ?? 0);
}

export function setupVersionLater(one: string, other: string): string {
  return setupPackageCurrent({ command: "", version: one }, other)
    ? one
    : other;
}

function setupCommandIn(prefix: string, offered: RunnerPackage): string {
  return setupPath(prefix, "bin", offered.program);
}

function setupPackageIn(
  ports: SetupPorts,
  prefix: string,
  offered: RunnerPackage,
): SetupPackageFound | undefined {
  const command = setupCommandIn(prefix, offered);
  if (ports.disk.kind(command) !== "File") return undefined;
  const manifest = setupPath(
    prefix,
    "lib",
    "node_modules",
    offered.program,
    "package.json",
  );
  const read = setupVersionSchema.safeParse(
    setupJson(ports.disk.text(manifest, setupTextBytesMax)),
  );
  return { command, version: read.success ? read.data.version : undefined };
}

function setupPrefixRead(printed: string | undefined): string | undefined {
  const prefix = printed?.trim() ?? "";
  return prefix.startsWith("/") && setupFlat(prefix) === prefix
    ? prefix.replace(/\/+$/u, "")
    : undefined;
}

export async function setupPackageProbed(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
  least: string,
  offered: RunnerPackage,
): Promise<SetupPackageProbe> {
  const prefix = setupPrefixRead(
    await ports.process.read(
      ["npm", "prefix", "-g"],
      setupProbeWaitMs,
      setupChildBytesMax,
    ),
  );
  const mine =
    prefix !== undefined &&
    ports.disk.writable(setupPath(prefix, "lib", "node_modules")) &&
    ports.disk.writable(setupPath(prefix, "bin"));
  const held = [
    prefix === undefined ? undefined : setupPackageIn(ports, prefix, offered),
    setupPackageIn(ports, places.own, offered),
  ].filter((there) => there !== undefined);
  const found =
    held.find((there) => setupPackageCurrent(there, least)) ?? held[0];
  return { found, prefix, mine };
}

function setupInstallPrefix(
  places: SetupRunnerPlaces,
  probe: SetupPackageProbe,
): string {
  return probe.mine && probe.prefix !== undefined ? probe.prefix : places.own;
}

export function setupInstallCommandPath(
  places: SetupRunnerPlaces,
  probe: SetupPackageProbe,
  offered: RunnerPackage,
): string {
  return setupCommandIn(setupInstallPrefix(places, probe), offered);
}

export function setupPackageInstalled(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
  probe: SetupPackageProbe,
  offered: RunnerPackage,
): SetupPackageFound | undefined {
  return setupPackageIn(ports, setupInstallPrefix(places, probe), offered);
}

export function setupInstallCommand(
  places: SetupRunnerPlaces,
  probe: SetupPackageProbe,
  offered: RunnerPackage,
): readonly string[] {
  const words = offered.installCommand.split(" ");
  return probe.mine
    ? words
    : [...words.slice(0, -1), "--prefix", places.own, ...words.slice(-1)];
}

export function setupRegisterCommand(
  offered: RunnerPackage,
  command: string,
  site: string,
  token: string,
  kind: RunnerKind,
): readonly string[] {
  const [, ...rest] = runnerRegisterCommand(offered, site, token, kind).split(
    " ",
  );
  return [command, ...rest];
}

export interface SetupRunnerHere {
  readonly room: SetupRunnerRoom;
  readonly held: SetupRunnerHeld | undefined;
  readonly chat: boolean;
  readonly claude: SetupClaudeKind | undefined;
  readonly settings:
    | { readonly path: string; readonly credential: SetupClaudeCredential }
    | undefined;
  readonly loginMissing: SetupClaudeCredential | undefined;
  readonly fit: SetupFit;
}

function setupPoolNamePart(text: string): string {
  return [...new TextEncoder().encode(text)]
    .map((octet) => {
      const char = String.fromCharCode(octet);
      return /^[A-Za-z0-9-]$/u.test(char)
        ? char
        : `_${octet.toString(16).padStart(2, "0")}`;
    })
    .join("");
}

const setupPoolFileSuffix = ".json";

const setupChatFileSuffix = ".chat.host.json";

export interface SetupFile {
  readonly path: string;
}

const setupNamePart = /^(?:[A-Za-z0-9-]|_[0-9a-f]{2})+$/u;

export function setupChatFiles(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
  tenant: string,
): readonly SetupFile[] {
  const prefix = `${setupPoolNamePart(tenant)}.`;
  return ports.disk
    .names(places.pools)
    .toSorted()
    .flatMap((name) => {
      if (!name.startsWith(prefix) || !name.endsWith(setupChatFileSuffix))
        return [];
      const member = name.slice(prefix.length, -setupChatFileSuffix.length);
      const path = setupPath(places.pools, name);
      return setupNamePart.test(member) && ports.disk.kind(path) === "File"
        ? [{ path }]
        : [];
    });
}

export function setupPersonalFiles(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
  tenant: string,
): readonly SetupFile[] {
  const prefix = `${setupPoolNamePart(tenant)}.`;
  return ports.disk
    .names(places.pools)
    .toSorted()
    .flatMap((name) => {
      if (!name.startsWith(prefix) || !name.endsWith(setupPoolFileSuffix))
        return [];
      const member = name.slice(prefix.length, -setupPoolFileSuffix.length);
      const path = setupPath(places.pools, name);
      return setupNamePart.test(member) && ports.disk.kind(path) === "File"
        ? [{ path }]
        : [];
    });
}

const setupChatFileSchema = z.object({ clientId: identitySchema });

export function setupFileClient(
  ports: SetupPorts,
  file: SetupFile,
): string | undefined {
  const parsed = setupChatFileSchema.safeParse(
    setupJson(ports.disk.text(file.path, setupTextBytesMax)),
  );
  return parsed.success ? parsed.data.clientId : undefined;
}

export function setupCredentialUnset(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
): SetupCredentialGiven {
  return ports.disk.kind(places.login) !== "File" &&
    ports.disk.kind(places.apiKey) === "File"
    ? { kind: "ApiKey", path: places.apiKey }
    : { kind: "Subscription", path: places.login };
}

function setupClaudeHere(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
  settings: SetupSettingsRead,
): SetupClaudeKind | undefined {
  switch (settings.settings) {
    case "Absent":
      return setupCredentialUnset(ports, places).kind;
    case "Unread":
      return undefined;
    case "Read":
      return settings.credential.kind;
  }
}

export type SetupRunnerHeld = "Personal";

function setupRunnerHeld(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
  tenant: string,
): SetupRunnerHeld | undefined {
  return setupPersonalFiles(ports, places, tenant).length > 0
    ? "Personal"
    : undefined;
}

export async function setupRunnerHere(
  ports: SetupPorts,
  partition: PartitionIdentity,
): Promise<SetupRunnerHere> {
  const places = setupRunnerPlaces(ports.surroundings);
  const settings = setupSettingsRead(ports, places);
  const room = await setupRunnerRoom(
    ports,
    settings.settings === "Read" ? settings : undefined,
  );
  const open = room.room === "Open";
  const { fit } = await setupFitRead(ports, setupRoomEngine(room));
  const credential: SetupClaudeCredential | undefined =
    settings.settings === "Read"
      ? settings.credential
      : settings.settings === "Absent"
        ? setupCredentialUnset(ports, places)
        : undefined;
  return {
    room,
    held: open ? setupRunnerHeld(ports, places, partition.tenant) : undefined,
    chat: open && setupChatFiles(ports, places, partition.tenant).length > 0,
    claude: setupClaudeHere(ports, places, settings),
    settings:
      settings.settings === "Read"
        ? { path: places.settings, credential: settings.credential }
        : undefined,
    loginMissing:
      credential !== undefined && ports.disk.kind(credential.path) !== "File"
        ? credential
        : undefined,
    fit,
  };
}

function setupRoomEngine(room: SetupRunnerRoom): SetupEngine | undefined {
  if (room.room === "Open") return room.engine;
  return room.room === "Engineless" && room.start !== undefined
    ? "docker"
    : undefined;
}

export interface SetupUnit {
  readonly name: string;
  readonly path: string;
}

export function setupUnitOf(
  platform: SetupPlatform,
  places: SetupRunnerPlaces,
  file: SetupFile,
): SetupUnit {
  const base = file.path.slice(
    file.path.lastIndexOf("/") + 1,
    -setupPoolFileSuffix.length,
  );
  const program = runnerPackages[platform].program;
  if (platform === "darwin") {
    const name = `${program}.${base}`;
    return { name, path: setupPath(places.units, `${name}.plist`) };
  }
  const name = `${program}-${base}.service`;
  return { name, path: setupPath(places.units, name) };
}

export function setupUnitText(
  ports: SetupPorts,
  unit: SetupUnit,
): string | undefined {
  return ports.disk.text(unit.path, setupTextBytesMax);
}

export const setupRunnerCommands = {
  check: (command: string, file: SetupFile): readonly string[] => [
    command,
    "doctor",
    "--pool",
    file.path,
  ],
  service: (
    platform: SetupPlatform,
    command: string,
    file: SetupFile,
  ): readonly string[] => [
    command,
    platform === "darwin" ? "install-agent" : "install-service",
    "--pool",
    file.path,
  ],
  reload: ["systemctl", "--user", "daemon-reload"],
  start: (unit: SetupUnit): readonly string[] => [
    "systemctl",
    "--user",
    "enable",
    "--now",
    unit.name,
  ],
  restart: (unit: SetupUnit): readonly string[] => [
    "systemctl",
    "--user",
    "restart",
    unit.name,
  ],
  unload: (domain: string, unit: SetupUnit): readonly string[] => [
    "launchctl",
    "bootout",
    `${domain}/${unit.name}`,
  ],
  load: (domain: string, unit: SetupUnit): readonly string[] => [
    "launchctl",
    "bootstrap",
    domain,
    unit.path,
  ],
  kick: (domain: string, unit: SetupUnit): readonly string[] => [
    "launchctl",
    "kickstart",
    "-k",
    `${domain}/${unit.name}`,
  ],
} as const;

export async function setupAgentDomain(ports: SetupPorts): Promise<string> {
  const user = ports.surroundings.user ?? "";
  const desktop = await setupProbed(ports, [
    "launchctl",
    "print",
    `gui/${user}`,
  ]);
  return `${setupWell(desktop) ? "gui" : "user"}/${user}`;
}

export interface SetupServiceIs {
  readonly is: boolean;
  readonly said: string | undefined;
  readonly pid: number | undefined;
  readonly exit: number | undefined;
}

function setupServiceWords(said: string): string {
  return /^[a-z-]+( [a-z-]+)*$/u.test(said) ? said : "";
}

function setupServiceWhole(said: string | undefined): number | undefined {
  return said !== undefined && /^(0|[1-9][0-9]{0,9})$/u.test(said)
    ? Number(said)
    : undefined;
}

export async function setupAgentIs(
  ports: SetupPorts,
  domain: string,
  unit: SetupUnit,
): Promise<SetupServiceIs & { readonly loaded: boolean }> {
  const ended = await setupProbed(ports, [
    "launchctl",
    "print",
    `${domain}/${unit.name}`,
  ]);
  const none = { pid: undefined, exit: undefined };
  if (ended.ended !== "Exited")
    return { loaded: false, is: false, said: undefined, ...none };
  if (!setupWell(ended)) return { loaded: false, is: false, said: "", ...none };
  const key = (name: string) =>
    new RegExp(`^\\t${name} = (.*)$`, "mu").exec(ended.out)?.[1];
  const said = setupServiceWords(key("state") ?? "");
  return {
    loaded: true,
    is: said === "running",
    said,
    pid: setupServiceWhole(key("pid")),
    exit: setupServiceWhole(
      /^([0-9]+)(: .*)?$/u.exec(key("last exit code") ?? "")?.[1],
    ),
  };
}

export type SetupServicesAt =
  | { readonly platform: "linux" }
  | { readonly platform: "darwin"; readonly domain: string };

export async function setupUnitShown(
  ports: SetupPorts,
  unit: SetupUnit,
): Promise<SetupServiceIs> {
  const ended = await setupProbed(ports, [
    "systemctl",
    "--user",
    "show",
    unit.name,
    "--property=ActiveState,SubState,MainPID,ExecMainStatus",
  ]);
  const shown = new Map(
    ended.ended === "Exited"
      ? ended.out.split("\n").flatMap((line) => {
          const at = line.indexOf("=");
          return at < 0
            ? []
            : [[line.slice(0, at), line.slice(at + 1)] as const];
        })
      : [],
  );
  const active = shown.get("ActiveState");
  if (!setupWell(ended) || active === undefined)
    return { is: false, said: undefined, pid: undefined, exit: undefined };
  const state = setupServiceWords(active);
  const sub = setupServiceWords(shown.get("SubState") ?? "");
  const pid = setupServiceWhole(shown.get("MainPID"));
  const running = pid !== undefined && pid !== 0;
  const exit = setupServiceWhole(shown.get("ExecMainStatus"));
  return {
    is: state === "active",
    said: state === "" || sub === "" ? state : `${state} (${sub})`,
    pid: running ? pid : undefined,
    exit: running || exit === 0 ? undefined : exit,
  };
}

export function setupRestartAll(
  places: SetupRunnerPlaces,
  at: SetupServicesAt,
): string {
  const program = runnerPackages[at.platform].program;
  if (at.platform === "linux")
    return `systemctl --user restart '${program}-*.service'`;
  const agents = `'${places.units.replaceAll("'", "'\\''")}'/${program}.*.plist`;
  return `for agent in ${agents}; do launchctl kickstart -k ${at.domain}/"$(basename "$agent" .plist)"; done`;
}

export async function setupUnitIs(
  ports: SetupPorts,
  verb: "is-enabled" | "is-active",
  unit: SetupUnit,
): Promise<{ readonly is: boolean; readonly said: string | undefined }> {
  const ended = await setupProbed(ports, [
    "systemctl",
    "--user",
    verb,
    unit.name,
  ]);
  if (ended.ended !== "Exited") return { is: false, said: undefined };
  const said = setupFlat(ended.out);
  if (!setupWell(ended) && said === "") return { is: false, said: undefined };
  return { is: setupWell(ended), said: /^[a-z-]+$/u.test(said) ? said : "" };
}

export async function setupLingerRead(
  ports: SetupPorts,
): Promise<"Yes" | "No" | "Unread"> {
  const user = ports.surroundings.user;
  if (user === undefined) return "Unread";
  const ended = await setupProbed(ports, [
    "loginctl",
    "show-user",
    user,
    "--property",
    "Linger",
  ]);
  if (ended.ended !== "Exited" || ended.exit !== 0) return "Unread";
  const said = /^Linger=(yes|no)$/mu.exec(ended.out)?.[1];
  return said === "yes" ? "Yes" : said === "no" ? "No" : "Unread";
}

export function setupLingerCommand(ports: SetupPorts): readonly string[] {
  const user = ports.surroundings.user;
  return [
    "loginctl",
    "--no-ask-password",
    "enable-linger",
    ...(user === undefined ? [] : [user]),
  ];
}

export const setupLingerByHand = ["loginctl", "enable-linger"] as const;
