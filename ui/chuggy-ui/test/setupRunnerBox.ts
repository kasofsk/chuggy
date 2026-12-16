import { setupPluginId } from "../app/core/setupProgram.ts";
import { SetupMachineError } from "../app/core/setupPorts.ts";
import type { SetupChildEnded, SetupDiskPort } from "../app/core/setupPorts.ts";
import type { SetupEngine } from "../app/core/setupRunnerSaid.ts";
import {
  setupSiteChatRedeemed,
  setupSitePersonalId,
  setupSitePersonalRedeemed,
} from "./setupSite.ts";
import type { SetupSite } from "./setupSite.ts";

export const boxHome = "/home/person";
export const boxConfig = `${boxHome}/.config`;
export const boxSettings = `${boxConfig}/chuggy-linux/runner.json`;
export const boxLogin = `${boxConfig}/chuggy-linux/claude/token`;
export const boxApiKey = `${boxConfig}/chuggy-linux/claude/api-key`;
export const boxPools = `${boxConfig}/chuggy/pools`;
export const boxUnits = `${boxConfig}/systemd/user`;
export const boxMacSupport = `${boxHome}/Library/Application Support/chuggy-darwin`;
export const boxMacSettings = `${boxMacSupport}/runner.json`;
export const boxMacLogin = `${boxMacSupport}/claude/token`;
export const boxAgents = `${boxHome}/Library/LaunchAgents`;
export const boxPrefix = "/usr/local";
export const boxOwn = `${boxHome}/.local`;
export const boxPoolName = "shame";
export const boxLoginSecret = "sk-ant-oat01-box-claude-login-never-read";
export const boxFolder = `${boxHome}/work`;
export const boxClaudeConfig = `${boxHome}/.claude.json`;
export const boxEngineBytes = 12_562_779_340;

export const boxVersion = "0.35.0";

export const boxPid = 69807;

export type BoxAct =
  | "services"
  | "docker"
  | "podman"
  | "install"
  | "register"
  | "doctor"
  | "service"
  | "reload"
  | "enabled"
  | "active"
  | "shown"
  | "start"
  | "restart"
  | "linger"
  | "lingerOn"
  | "mcpAdd"
  | "mcpRemove"
  | "domain"
  | "agent"
  | "unload"
  | "load"
  | "kick"
  | "colimaStop"
  | "colimaStart";

export interface BoxColimaVm {
  running: boolean;
  vmType: "vz" | "qemu";
  vzRosetta: boolean;
  memoryBytes: number | undefined;
  arch: "aarch64" | "x86_64";
  rosettaOn: boolean;
}

export interface BoxMac {
  silicon: boolean;
  rosetta: boolean;
  memoryBytes: number;
  readonly profile: string;
  vm: BoxColimaVm | undefined;
}

export const boxActs = [
  "install",
  "register",
  "doctor",
  "service",
  "lingerOn",
  "reload",
  "start",
] as const satisfies readonly BoxAct[];

type BoxAnswer =
  SetupChildEnded | ((command: readonly string[]) => SetupChildEnded);

interface BoxUnit {
  enabled: boolean;
  active: boolean;
}

export interface RunnerBox {
  readonly paths: Map<string, string | undefined>;
  readonly links: Set<string>;
  readonly sealed: Set<string>;
  readonly read: string[];
  readonly ran: (readonly string[])[];
  readonly acts: BoxAct[];
  readonly answers: Map<BoxAct, BoxAnswer>;
  readonly lasts: Map<BoxAct, number>;
  after: (act: BoxAct) => void;
  prefix: string | undefined;
  plugins: string | undefined;
  release: string;
  engines: Record<SetupEngine, "Yes" | "No" | "Absent">;
  memoryBytes: number | undefined;
  containers: BoxContainer[];
  stats: string | undefined | null;
  services: boolean;
  linger: "yes" | "no" | undefined;
  lingerAsks: boolean;
  readonly units: Map<string, BoxUnit>;
  stays: boolean;
  polls: boolean;
  spawns: number;
  readonly spawnsLeft: Map<string, number>;
  exit: number | undefined;
  desktop: boolean;
  doctor: { readonly aside: string; readonly exit: number } | undefined;
  mac: BoxMac | undefined;
}

export interface BoxContainer {
  readonly id: string;
  readonly name: string;
  readonly labels: Readonly<Record<string, string>>;
  readonly memoryBytes: number;
  readonly usage: string;
  readonly restarts?: boolean;
}

export function exited(exit: number, out = "", err = ""): SetupChildEnded {
  return { ended: "Exited", exit, out, err };
}

export function runnerBox(): RunnerBox {
  return {
    paths: new Map<string, string | undefined>([
      [`${boxPrefix}/bin`, undefined],
      [`${boxPrefix}/lib/node_modules`, undefined],
      [boxLogin, boxLoginSecret],
    ]),
    links: new Set(),
    sealed: new Set(),
    read: [],
    ran: [],
    acts: [],
    answers: new Map(),
    lasts: new Map(),
    after: () => undefined,
    prefix: boxPrefix,
    plugins: JSON.stringify([
      {
        id: setupPluginId,
        version: "0.1.0",
        scope: "user",
        enabled: true,
        installPath: [boxHome, ".claude", "plugins", "chuggy"].join("/"),
      },
    ]),
    release: boxVersion,
    engines: { docker: "Yes", podman: "Absent" },
    memoryBytes: boxEngineBytes,
    containers: [],
    stats: null,
    services: true,
    linger: "no",
    lingerAsks: false,
    units: new Map(),
    stays: true,
    polls: true,
    spawns: 0,
    spawnsLeft: new Map(),
    exit: undefined,
    desktop: true,
    doctor: undefined,
    mac: undefined,
  };
}

function kind(box: RunnerBox, path: string): ReturnType<SetupDiskPort["kind"]> {
  if (box.paths.has(path))
    return box.paths.get(path) === undefined ? "Directory" : "File";
  return [...box.paths.keys()].some((held) => held.startsWith(`${path}/`))
    ? "Directory"
    : "None";
}

export function boxDisk(box: RunnerBox): SetupDiskPort {
  return {
    kind: (path) => kind(box, path),
    linked: (path) => box.links.has(path),
    names: (directory) => [
      ...new Set(
        [...box.paths.keys()]
          .filter((held) => held.startsWith(`${directory}/`))
          .map((held) => held.slice(directory.length + 1).split("/")[0] ?? ""),
      ),
    ],
    text: (path, bytesMax) => {
      box.read.push(path);
      const held = box.paths.get(path);
      return held === undefined || held.length > bytesMax ? undefined : held;
    },
    make: (path, text) => {
      if (box.sealed.has(path) || kind(box, path) !== "None")
        throw new SetupMachineError({ fault: "Unwritable", path });
      box.paths.set(path, text);
    },
    replace: (path, text) => {
      if (box.sealed.has(path) || kind(box, path) !== "File")
        throw new SetupMachineError({ fault: "Unwritable", path });
      box.paths.set(path, text);
    },
    writable: (directory) =>
      kind(box, directory) === "Directory" && !box.sealed.has(directory),
  };
}

export function boxNamePart(text: string): string {
  return [...new TextEncoder().encode(text)]
    .map((octet) =>
      /[A-Za-z0-9-]/u.test(String.fromCharCode(octet))
        ? String.fromCharCode(octet)
        : `_${octet.toString(16).padStart(2, "0")}`,
    )
    .join("");
}

export function boxPoolFile(tenant: string, project: string): string {
  return `${boxPools}/${boxNamePart(tenant)}.${boxNamePart(project)}.${boxPoolName}.json`;
}

export function boxUnitName(tenant: string, project: string): string {
  return `chuggy-linux-${boxNamePart(tenant)}.${boxNamePart(project)}.${boxPoolName}.service`;
}

export function boxPersonalFile(tenant: string, member: string): string {
  return `${boxPools}/${boxNamePart(tenant)}.${boxNamePart(member)}.json`;
}

export function boxPersonalUnitName(tenant: string, member: string): string {
  return `chuggy-linux-${boxNamePart(tenant)}.${boxNamePart(member)}.service`;
}

export function boxChatFile(tenant: string, member: string): string {
  return `${boxPools}/${boxNamePart(tenant)}.${boxNamePart(member)}.chat.host.json`;
}

export function boxChatUnitName(tenant: string, member: string): string {
  return `chuggy-linux-${boxNamePart(tenant)}.${boxNamePart(member)}.chat.host.service`;
}

export function boxAgentLabel(file: string): string {
  const base = file.slice(file.lastIndexOf("/") + 1).replace(/\.json$/u, "");
  return `chuggy-darwin.${base}`;
}

interface BoxPackage {
  readonly program: "chuggy-linux" | "chuggy-darwin";
  readonly settings: string;
  readonly login: string;
  readonly units: string;
  readonly unitOf: (file: string) => string;
  readonly unitPath: (file: string) => string;
}

function boxPackageOf(platform: string): BoxPackage {
  if (platform === "darwin")
    return {
      program: "chuggy-darwin",
      settings: boxMacSettings,
      login: boxMacLogin,
      units: boxAgents,
      unitOf: boxAgentLabel,
      unitPath: (file) => `${boxAgents}/${boxAgentLabel(file)}.plist`,
    };
  const unitOf = (file: string) => {
    const base = file.slice(file.lastIndexOf("/") + 1).replace(/\.json$/u, "");
    return `chuggy-linux-${base}.service`;
  };
  return {
    program: "chuggy-linux",
    settings: boxSettings,
    login: boxLogin,
    units: boxUnits,
    unitOf,
    unitPath: (file) => `${boxUnits}/${unitOf(file)}`,
  };
}

const told: readonly (readonly [BoxAct, string, readonly string[]])[] = [
  ["services", "systemctl", ["show"]],
  ["reload", "systemctl", ["daemon-reload"]],
  ["enabled", "systemctl", ["is-enabled"]],
  ["active", "systemctl", ["is-active"]],
  ["start", "systemctl", ["enable", "--now"]],
  ["restart", "systemctl", ["restart"]],
  ["docker", "docker", ["version"]],
  ["podman", "podman", ["info", "--format", "{{.Host.Os}}"]],
  ["install", "npm", ["i", "-g"]],
  ["linger", "loginctl", ["show-user"]],
  ["lingerOn", "loginctl", ["--no-ask-password", "enable-linger"]],
  ["register", "chuggy-linux", ["register"]],
  ["doctor", "chuggy-linux", ["doctor"]],
  ["service", "chuggy-linux", ["install-service"]],
  ["register", "chuggy-darwin", ["register"]],
  ["doctor", "chuggy-darwin", ["doctor"]],
  ["service", "chuggy-darwin", ["install-agent"]],
  ["domain", "launchctl", ["print"]],
  ["unload", "launchctl", ["bootout"]],
  ["load", "launchctl", ["bootstrap"]],
  ["kick", "launchctl", ["kickstart", "-k"]],
  ["mcpAdd", "claude", ["mcp", "add", "--scope", "local"]],
  ["mcpRemove", "claude", ["mcp", "remove", "--scope", "local"]],
  ["colimaStop", "colima", ["stop"]],
  ["colimaStart", "colima", ["start"]],
];

export function boxActOf(command: readonly string[]): BoxAct | undefined {
  const [program = "", ...rest] = command;
  const name = program.slice(program.lastIndexOf("/") + 1);
  const words = rest.filter((word) => word !== "--user");
  const act = told.find(
    ([, runs, first]) =>
      runs === name && first.every((word, at) => words[at] === word),
  )?.[0];
  if (act === "services" && words[1] !== "--property") return "shown";
  return act === "domain" && (words[1] ?? "").split("/").length > 2
    ? "agent"
    : act;
}

function boxClaude(box: RunnerBox): {
  projects?: Record<string, { mcpServers?: Record<string, unknown> }>;
} {
  const held = box.paths.get(boxClaudeConfig);
  return held === undefined
    ? {}
    : (JSON.parse(held) as ReturnType<typeof boxClaude>);
}

function boxServed(
  box: RunnerBox,
  command: readonly string[],
  added: boolean,
): SetupChildEnded {
  const name = command[5] ?? "";
  const config = boxClaude(box);
  const projects = config.projects ?? {};
  const servers = { ...projects[boxFolder]?.mcpServers };
  if (added === Object.hasOwn(servers, name))
    return exited(
      1,
      "",
      `MCP server ${name} ${added ? "already exists" : "not found"} in local config\n`,
    );
  if (added) {
    const [run = "", ...args] = command.slice(command.indexOf("--") + 1);
    servers[name] = { type: "stdio", command: run, args, env: {} };
  } else delete servers[name];
  box.paths.set(
    boxClaudeConfig,
    JSON.stringify({
      ...config,
      projects: { ...projects, [boxFolder]: { mcpServers: servers } },
    }),
  );
  return exited(0, `${added ? "Added" : "Removed"} MCP server ${name}\n`);
}

export function boxEngineInfo(
  box: RunnerBox,
  command: readonly string[],
): string | undefined {
  const name = command[0] === "podman" ? "podman" : "docker";
  if (box.engines[name] !== "Yes" || box.memoryBytes === undefined)
    return undefined;
  return JSON.stringify(
    name === "podman"
      ? { host: { memTotal: box.memoryBytes, os: "linux" } }
      : {
          MemTotal: box.memoryBytes,
          NCPU: 4,
          ...(box.mac === undefined ? {} : { Name: boxColimaName(box.mac) }),
        },
  );
}

export function boxEngineContainers(
  box: RunnerBox,
  command: readonly string[],
): string | undefined {
  const name = command[0] === "podman" ? "podman" : "docker";
  if (box.engines[name] !== "Yes") return undefined;
  const { containers } = box;
  if (command[1] === "ps")
    return containers.map(({ id }) => `${id}\n`).join("");
  if (command[1] === "container")
    return JSON.stringify(
      containers
        .filter(({ id }) => command.slice(3).includes(id))
        .map((container) => ({
          Name: `/${container.name}`,
          Config: { Labels: container.labels },
          HostConfig: { Memory: container.memoryBytes },
        })),
    );
  return box.stats === null
    ? containers
        .map(({ name: named, usage }) => `${named} ${usage} / 11.7GiB\n`)
        .join("")
    : box.stats;
}

function boxColimaName(mac: BoxMac): string {
  return mac.profile === "default" ? "colima" : `colima-${mac.profile}`;
}

function boxColimaProfile(command: readonly string[]): string {
  const at = command.indexOf("--profile");
  return at < 0 ? "default" : (command[at + 1] ?? "");
}

export function boxColimaYaml(profile: string): string {
  return `${boxHome}/.colima/${profile}/colima.yaml`;
}

function boxColimaSettings(vm: BoxColimaVm): string {
  return `cpu: 2\nmemory: 2\nvmType: ${vm.vmType}\nvzRosetta: ${String(vm.vzRosetta)}\n`;
}

export function boxMacRead(
  box: RunnerBox,
  command: readonly string[],
): string | undefined {
  const { mac } = box;
  const said = command.join(" ");
  if (said === "arch -x86_64 /usr/bin/true")
    return mac?.rosetta === true ? "" : undefined;
  if (said === "sysctl -n hw.optional.arm64")
    return mac === undefined ? undefined : mac.silicon ? "1\n" : "0\n";
  if (said === "sysctl -n hw.memsize")
    return mac === undefined ? undefined : `${String(mac.memoryBytes)}\n`;
  if (said === "docker context show")
    return mac === undefined ? undefined : `${boxColimaName(mac)}\n`;
  if (mac === undefined || command[0] !== "colima") return undefined;
  if (boxColimaProfile(command) !== mac.profile) return undefined;
  const { vm } = mac;
  switch (command[1] ?? "") {
    case "status":
      return vm?.running === true
        ? JSON.stringify({
            display_name: boxColimaName(mac),
            driver:
              vm.vmType === "vz" ? "macOS Virtualization.Framework" : "QEMU",
            arch: vm.arch,
            cpu: 2,
            ...(vm.memoryBytes === undefined ? {} : { memory: vm.memoryBytes }),
          })
        : undefined;
    case "list":
      return vm === undefined
        ? ""
        : `${JSON.stringify({
            name: mac.profile,
            status: vm.running ? "Running" : "Stopped",
            arch: vm.arch,
            cpus: 2,
            ...(vm.memoryBytes === undefined ? {} : { memory: vm.memoryBytes }),
          })}\n`;
    case "ssh":
      if (vm?.running !== true) return undefined;
      if (command.at(-1) === "/proc/sys/fs/binfmt_misc")
        return vm.rosettaOn
          ? "register\nrosetta\nstatus\n"
          : "register\nstatus\n";
      return vm.rosettaOn
        ? "enabled\ninterpreter /mnt/lima-rosetta/rosetta\n"
        : undefined;
    default:
      return undefined;
  }
}

function boxColimaStopped(box: RunnerBox): SetupChildEnded {
  const vm = box.mac?.vm;
  if (vm === undefined) return exited(1, "", "colima is not running\n");
  vm.running = false;
  box.engines.docker = "No";
  box.containers = box.containers.filter(({ restarts }) => restarts === true);
  return exited(0);
}

function boxColimaStarted(
  box: RunnerBox,
  command: readonly string[],
): SetupChildEnded {
  const { mac } = box;
  if (mac === undefined) return { ended: "Unstarted" };
  const memory = command.indexOf("--memory");
  const gib = memory < 0 ? undefined : Number(command[memory + 1]);
  const type = command.indexOf("--vm-type");
  const vm: BoxColimaVm = mac.vm ?? {
    running: false,
    vmType: command[type + 1] === "qemu" ? "qemu" : "vz",
    vzRosetta: false,
    memoryBytes: 2 * 2 ** 30,
    arch: "aarch64",
    rosettaOn: false,
  };
  if (gib !== undefined) vm.memoryBytes = gib * 2 ** 30;
  if (command.includes("--vz-rosetta")) vm.vzRosetta = true;
  vm.rosettaOn =
    vm.vmType === "vz" && vm.vzRosetta && mac.silicon && mac.rosetta;
  vm.running = true;
  mac.vm = vm;
  box.paths.set(boxColimaYaml(mac.profile), boxColimaSettings(vm));
  box.engines.docker = "Yes";
  box.memoryBytes = vm.memoryBytes;
  return exited(0);
}

export function boxMacMade(
  box: RunnerBox,
  mac: Omit<BoxMac, "vm" | "profile"> & {
    readonly profile?: string;
    readonly vm: BoxColimaVm | undefined;
  },
): void {
  const made: BoxMac = { profile: "default", ...mac };
  box.mac = made;
  const { vm } = made;
  if (vm !== undefined)
    box.paths.set(boxColimaYaml(made.profile), boxColimaSettings(vm));
  box.engines.docker = vm?.running === true ? "Yes" : "No";
  box.memoryBytes = vm?.memoryBytes;
}

function installed(box: RunnerBox, command: readonly string[]): void {
  const at = command.indexOf("--prefix");
  const prefix = at < 0 ? (box.prefix ?? "") : (command[at + 1] ?? "");
  const program = (command.at(-1) ?? "").includes("chuggy-darwin")
    ? "chuggy-darwin"
    : "chuggy-linux";
  box.paths.set(`${prefix}/bin/${program}`, "#!/usr/bin/env node");
  box.paths.set(
    `${prefix}/lib/node_modules/${program}/package.json`,
    JSON.stringify({ name: program, version: box.release }),
  );
}

export function boxServing(
  box: RunnerBox,
  at: {
    readonly site: string;
    readonly workspace: string;
    readonly project: string;
  },
  program: "chuggy-linux" | "chuggy-darwin" = "chuggy-linux",
): void {
  installed(box, ["npm", "install", "--global", program]);
  boxServed(
    box,
    ["claude", "mcp", "remove", "--scope", "local", "chuggy"],
    false,
  );
  boxServed(
    box,
    [
      "claude",
      "mcp",
      "add",
      "--scope",
      "local",
      "chuggy",
      "--",
      `${boxPrefix}/bin/${program}`,
      "mcp",
      "--site",
      at.site,
      "--workspace",
      at.workspace,
      "--project",
      at.project,
    ],
    true,
  );
}

function boxTakes(box: RunnerBox, program: string, chat: boolean): boolean {
  const name = program.slice(program.lastIndexOf("/") + 1);
  const prefix = program.slice(0, -`/bin/${name}`.length);
  const manifest = box.paths.get(
    `${prefix}/lib/node_modules/${name}/package.json`,
  );
  const version = /"version":"(\d+)\.(\d+)\./u.exec(manifest ?? "");
  const least = name === "chuggy-darwin" ? 23 : chat ? 35 : 4;
  return Number(version?.[1] ?? 0) > 0 || Number(version?.[2] ?? 0) >= least;
}

interface BoxWorld {
  readonly site: () => SetupSite;
  readonly origin: string;
  readonly platform: string;
}

function registered(
  box: RunnerBox,
  world: BoxWorld,
  command: readonly string[],
): SetupChildEnded {
  const [program = "", , ...said] = command;
  const personal = said[0] === "--personal";
  const words = personal ? said.slice(1) : said;
  const chat = words.at(-1) === "--chat";
  const option = personal ? "--personal" : "--chat";
  if ((chat || personal) && !boxTakes(box, program, chat))
    return exited(1, "", `error: unknown option '${option}'\n`);
  const [flag, api, token = ""] = chat ? words.slice(0, -1) : words;
  if (flag !== "--api" || api !== world.origin || !token.startsWith("--token="))
    return exited(2, "", "register needs --api and --token\n");
  const redeemed = token.slice("--token=".length);
  const answer = chat
    ? setupSiteChatRedeemed(world.site(), redeemed)
    : personal
      ? setupSitePersonalRedeemed(world.site(), redeemed)
      : undefined;
  if (answer?.status !== 201)
    return exited(
      1,
      "",
      "the registration token is unknown, spent or expired; mint another in chuggy's console\n",
    );
  const held = answer.body as { tenant: string; owner?: string };
  const file = chat
    ? boxChatFile(held.tenant, held.owner ?? "")
    : boxPersonalFile(held.tenant, held.owner ?? "");
  const at = boxPackageOf(world.platform);
  const unit = at.unitOf(file);
  const serves = box.paths.has(at.unitPath(file));
  const wrote = box.paths.has(file) ? "replaced" : "wrote";
  box.paths.set(file, JSON.stringify(answer.body));
  if (at.program === "chuggy-darwin")
    return exited(
      0,
      serves
        ? `${wrote} ${file}; chuggy denies the pool's earlier registration, so its agent stops until it is restarted:\n  launchctl kickstart -k ${boxDomain(box)}/${unit}\n`
        : `${wrote} ${file}; next:\n  chuggy-darwin doctor --pool ${file}\n  chuggy-darwin install-agent --pool ${file}\n`,
    );
  return exited(
    0,
    serves
      ? `${wrote} ${file}; chuggy denies the pool's earlier registration, so its service stops until it is restarted:\n  systemctl --user restart ${unit}\n`
      : `wrote ${file}; next:\n  chuggy-linux doctor --pool ${file}\n  chuggy-linux install-service --pool ${file}\n`,
  );
}

function checks(at: BoxPackage, file: string): readonly string[] {
  const pool = file.slice(file.lastIndexOf("/") + 1).replace(/\.json$/u, "");
  const ok = [
    `ok    pool file: ${file} names pool ${pool.replaceAll(".", "/")}`,
    `ok    runner configuration: ${at.settings}: concurrencyMax 1, sessionsMax 2`,
    at.program === "chuggy-darwin"
      ? "ok    Colima: docker answers from the colima context"
      : "ok    runtime directory: /run/user/1000/chuggy-linux",
    `ok    Claude credential: Subscription, from the Claude token file ${at.login}, this runner's own`,
    "ok    container engine: docker at unix:///var/run/docker.sock lists 0 of this pool's containers",
    "ok    job network: chuggy-jobs is missing, and a run makes it",
    "ok    pool token: issued by https://auth.example/oauth2/token",
    "ok    plane: https://pool.chuggy.example/ answered a poll",
  ];
  return file.endsWith(".chat.host.json")
    ? [
        ...ok,
        `ok    chat credential directory: ${at.login} is alone in its directory, which the chat supervisor is given read-only`,
        "ok    chat settings: sessionsMax 4, sessionMemoryMib 2048, idleSecs 600",
        "ok    chat supervisor: none is running",
        "ok    chat image: ghcr.io/kasofsk/chuggy-chat is here",
      ]
    : ok;
}

function checked(
  box: RunnerBox,
  at: BoxPackage,
  file: string,
): SetupChildEnded {
  const ok = checks(at, file);
  if (!box.paths.has(at.settings))
    return exited(
      1,
      `${ok[0] ?? ""}\n`,
      `FAIL  runner configuration: ${at.settings} is missing\n`,
    );
  return box.doctor === undefined
    ? exited(0, `${ok.join("\n")}\n`)
    : exited(box.doctor.exit, `${ok[0] ?? ""}\n`, box.doctor.aside);
}

export function boxUnitText(program: string, file: string): string {
  const copy = program.slice(0, -"/bin/chuggy-linux".length);
  return `[Service]\nExecStart=/usr/bin/node ${copy}/lib/node_modules/chuggy-linux/cli.mjs run --pool ${file}\n`;
}

function served(
  box: RunnerBox,
  program: string,
  file: string,
): SetupChildEnded {
  const unit = boxPackageOf("linux").unitOf(file);
  const path = `${boxUnits}/${unit}`;
  if (box.paths.has(path)) {
    const serves = /^ExecStart=.* --pool (\S+)$/mu.exec(
      box.paths.get(path) ?? "",
    )?.[1];
    if (serves !== file)
      return exited(
        1,
        "",
        serves === undefined
          ? `${path} has no ExecStart chuggy-linux wrote; remove it if it is stale\n`
          : `${path} serves ${serves}, not ${file}; remove it if it is stale\n`,
      );
  }
  box.paths.set(path, boxUnitText(program, file));
  return exited(
    0,
    `wrote ${path}; start it with:\n  systemctl --user daemon-reload\n  systemctl --user enable --now ${unit}\n  loginctl enable-linger\n`,
  );
}

export function boxAgentText(program: string, file: string): string {
  const copy = program.slice(0, -"/bin/chuggy-darwin".length);
  return `<plist><dict><key>ProgramArguments</key><array><string>/opt/homebrew/bin/node</string><string>${copy}/lib/node_modules/chuggy-darwin/cli.mjs</string><string>run</string><string>--pool</string><string>${file}</string></array></dict></plist>\n`;
}

function agentServed(
  box: RunnerBox,
  program: string,
  file: string,
): SetupChildEnded {
  const label = boxAgentLabel(file);
  const path = `${boxAgents}/${label}.plist`;
  const serves = /<string>--pool<\/string><string>([^<]*)<\/string>/u.exec(
    box.paths.get(path) ?? "",
  )?.[1];
  if (box.paths.has(path) && serves !== file)
    return exited(
      1,
      "",
      `${path} serves ${serves ?? "no pool file this runner named"}, not ${file}; remove that agent if it is stale, or rename the pool file\n`,
    );
  box.paths.set(path, boxAgentText(program, file));
  const domain = boxDomain(box);
  return exited(
    0,
    `wrote ${path}; start it, and Colima at login, with:\n  launchctl bootout ${domain}/${label}\n  launchctl bootstrap ${domain} ${path}\n  brew services start colima\n`,
  );
}

function polled(box: RunnerBox, world: BoxWorld, name: string): void {
  const site = world.site();
  for (const [tenant, host] of site.chat) {
    const file = boxChatFile(tenant, site.member);
    if (
      name !== boxChatUnitName(tenant, site.member) &&
      name !== boxAgentLabel(file)
    )
      continue;
    const held = box.paths.get(file) ?? "{}";
    const { clientId } = JSON.parse(held) as { readonly clientId?: string };
    if (host.id === clientId) host.live = true;
  }
  for (const [tenant, held] of site.personal) {
    const file = boxPersonalFile(tenant, site.member);
    if (
      name !== boxPersonalUnitName(tenant, site.member) &&
      name !== boxAgentLabel(file)
    )
      continue;
    const { clientId } = JSON.parse(box.paths.get(file) ?? "{}") as {
      readonly clientId?: string;
    };
    const at = held.live.findIndex(
      (_, index) => setupSitePersonalId(index) === clientId,
    );
    if (at >= 0) held.live[at] = true;
  }
}

function up(
  box: RunnerBox,
  world: BoxWorld,
  name: string,
  enable: boolean,
  path = `${boxUnits}/${name}`,
) {
  if (!box.paths.has(path))
    return exited(
      1,
      "",
      `Failed to enable unit: Unit file ${name} does not exist.\n`,
    );
  const unit = box.units.get(name) ?? { enabled: false, active: false };
  box.units.set(name, unit);
  unit.enabled ||= enable;
  unit.active = box.stays;
  box.spawnsLeft.set(name, box.spawns);
  if (unit.active && box.polls) polled(box, world, name);
  return exited(0);
}

function unitSaid(
  box: RunnerBox,
  name: string,
  asks: "enabled" | "active",
): SetupChildEnded {
  const is = box.units.get(name)?.[asks] === true;
  if (asks === "enabled")
    return exited(is ? 0 : 1, is ? "enabled\n" : "disabled\n");
  return exited(is ? 0 : 3, is ? "active\n" : "inactive\n");
}

function spawning(box: RunnerBox, name: string): boolean {
  const left = box.spawnsLeft.get(name) ?? 0;
  if (left > 0) box.spawnsLeft.set(name, left - 1);
  return left > 0;
}

function unitShown(box: RunnerBox, name: string): SetupChildEnded {
  const unit = box.units.get(name);
  const shown = (active: string, sub: string, pid: number, exit: number) =>
    exited(
      0,
      `ActiveState=${active}\nSubState=${sub}\nMainPID=${String(pid)}\nExecMainStatus=${String(exit)}\n`,
    );
  if (unit?.active === true)
    return spawning(box, name)
      ? shown("activating", "start", 0, 0)
      : shown("active", "running", boxPid, 0);
  if (box.exit === undefined || box.exit === 3)
    return shown("inactive", "dead", 0, box.exit ?? 0);
  return shown("activating", "auto-restart", 0, box.exit);
}

function agentPrinted(
  box: RunnerBox,
  target: string,
  label: string,
  active: boolean,
): SetupChildEnded {
  const state = !active
    ? "not running"
    : spawning(box, label)
      ? "spawn scheduled"
      : "running";
  const lines = [
    `${target} = {`,
    `\tactive count = ${active ? 1 : 0}`,
    `\tpath = ${boxAgents}/${label}.plist`,
    `\tstate = ${state}`,
    ...(state === "running" ? [`\tpid = ${String(boxPid)}`] : []),
    `\tlast exit code = ${box.exit === undefined ? "(never exited)" : `${String(box.exit)}: ${box.exit === 75 ? "EX_TEMPFAIL" : "Undefined error"}`}`,
    "\tendpoints = {",
    "\t\tstate = active",
    "\t}",
    "}",
  ];
  return exited(0, `${lines.join("\n")}\n`);
}

function boxDomain(box: RunnerBox): string {
  return box.desktop ? "gui/1000" : "user/1000";
}

function launchd(
  box: RunnerBox,
  world: BoxWorld,
  act: "domain" | "agent" | "unload" | "load" | "kick",
  command: readonly string[],
): SetupChildEnded {
  const target = command.at(-1) ?? "";
  if (act === "domain")
    return target === boxDomain(box)
      ? exited(
          0,
          `${target} = {\n\ttype = ${box.desktop ? "login" : "background"}\n}\n`,
        )
      : exited(
          113,
          "",
          "Bad request.\nCould not find domain for port identifier.\n",
        );
  if (act === "load") {
    const domain = command.at(-2) ?? "";
    const label = target.slice(target.lastIndexOf("/") + 1, -".plist".length);
    const unit = box.units.get(label);
    if (domain !== boxDomain(box) || !box.paths.has(target))
      return exited(5, "", "Bootstrap failed: 5: Input/output error\n");
    if (unit?.enabled === true)
      return exited(5, "", "Bootstrap failed: 17: File exists\n");
    return up(box, world, label, true, `${boxAgents}/${label}.plist`);
  }
  const at = target.lastIndexOf("/");
  const [domain, label] = [target.slice(0, at), target.slice(at + 1)];
  const unit = box.units.get(label);
  if (domain !== boxDomain(box) || unit?.enabled !== true)
    return act === "unload"
      ? exited(3, "", "Boot-out failed: 3: No such process\n")
      : exited(
          113,
          "",
          `Could not find service "${label}" in domain for user gui: 1000\n`,
        );
  switch (act) {
    case "agent":
      return agentPrinted(box, target, label, unit.active);
    case "unload":
      unit.enabled = false;
      unit.active = false;
      return exited(0);
    case "kick":
      return up(box, world, label, false, `${boxAgents}/${label}.plist`);
  }
}

function engine(box: RunnerBox, name: SetupEngine): SetupChildEnded {
  switch (box.engines[name]) {
    case "Yes":
      return exited(0, "27.3.1\n");
    case "No":
      return exited(
        1,
        "",
        "permission denied while trying to connect to the Docker daemon socket\n",
      );
    case "Absent":
      return { ended: "Unstarted" };
  }
}

function lingered(box: RunnerBox): SetupChildEnded {
  if (box.lingerAsks)
    return exited(
      1,
      "",
      "Could not enable linger: Interactive authentication required.\n",
    );
  box.linger = "yes";
  return exited(0);
}

function done(
  box: RunnerBox,
  world: BoxWorld,
  act: BoxAct,
  command: readonly string[],
): SetupChildEnded {
  const last = command.at(-1) ?? "";
  switch (act) {
    case "services":
      return box.services
        ? exited(0, "Version=255.4-1ubuntu8\n")
        : exited(1, "", "Failed to connect to bus: No medium found\n");
    case "docker":
    case "podman":
      return engine(box, act);
    case "install":
      installed(box, command);
      return exited(0, "\nadded 12 packages in 3s\n");
    case "register":
      return registered(box, world, command);
    case "doctor":
      return checked(box, boxPackageOf(world.platform), last);
    case "service":
      return world.platform === "darwin"
        ? agentServed(box, command[0] ?? "", last)
        : served(box, command[0] ?? "", last);
    case "colimaStop":
      return boxColimaStopped(box);
    case "colimaStart":
      return boxColimaStarted(box, command);
    case "reload":
      return exited(0);
    case "enabled":
    case "active":
      return unitSaid(box, last, act);
    case "shown":
      return unitShown(box, command.at(-2) ?? "");
    case "start":
      return up(box, world, last, true);
    case "restart":
      return up(box, world, last, false);
    case "linger":
      return box.linger === undefined
        ? exited(1, "", "Failed to get user: No such process\n")
        : exited(0, `Linger=${box.linger}\n`);
    case "lingerOn":
      return lingered(box);
    case "mcpAdd":
      return boxServed(box, command, true);
    case "mcpRemove":
      return boxServed(box, command, false);
    case "domain":
    case "agent":
    case "unload":
    case "load":
    case "kick":
      return launchd(box, world, act, command);
  }
}

export function boxRan(
  box: RunnerBox,
  world: BoxWorld,
  command: readonly string[],
  waitMs: number,
): SetupChildEnded {
  box.ran.push(command);
  const act = boxActOf(command);
  const program = command[0] ?? "";
  if (act === undefined || (program.includes("/") && !box.paths.has(program)))
    return { ended: "Unstarted" };
  box.acts.push(act);
  if ((box.lasts.get(act) ?? 0) > waitMs) return { ended: "Unended" };
  const told = box.answers.get(act);
  if (told !== undefined)
    return typeof told === "function" ? told(command) : told;
  const ended = done(box, world, act, command);
  box.after(act);
  return ended;
}
