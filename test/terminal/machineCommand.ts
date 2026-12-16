import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readlinkSync,
  writeFileSync,
} from "node:fs";
import { dirname, join } from "node:path";

import { setupPluginId } from "../../ui/chuggy-ui/app/core/setupProgram.ts";

import {
  machineFiles,
  machineNamePart,
  machineRunAs,
  machineSender,
  machineWrapper,
} from "./machineShape.ts";
import type {
  MachineAct,
  MachineCall,
  MachineKnobs,
  MachineState,
} from "./machineShape.ts";

const [script = "", state = "", name = "", ...argv] = process.argv.slice(1);

function held<T>(file: string): T {
  return JSON.parse(readFileSync(join(state, file), "utf8")) as T;
}

const knobs = held<MachineKnobs>(machineFiles.knobs);
const home = process.env["HOME"] ?? "";
const set = process.env["XDG_CONFIG_HOME"] ?? "";
const config = set.startsWith("/") ? set : join(home, ".config");
const settings = join(config, "chuggy-linux", "runner.json");
const login = join(config, "chuggy-linux", "claude", "token");

function leads(): boolean {
  const stat = readFileSync("/proc/self/stat", "utf8");
  const session = stat.slice(stat.lastIndexOf(")") + 2).split(" ")[3];
  return Number(session) === process.pid;
}

function recorded(): void {
  const call: MachineCall = {
    name,
    argv,
    stdin: readlinkSync("/proc/self/fd/0"),
    leads: leads(),
  };
  appendFileSync(join(state, machineFiles.calls), `${JSON.stringify(call)}\n`);
}

function said(exit: number, out = "", aside = ""): number {
  process.stdout.write(out);
  process.stderr.write(aside);
  return exit;
}

function halved(word: string): string {
  const cut = Math.floor(word.length / 2);
  return `${word.slice(0, cut)} ${word.slice(cut)}`;
}

function failing(act: MachineAct): number | undefined {
  const failure = knobs.fails[act];
  if (failure === undefined) return undefined;
  const echoed = failure.echoes
    ? ` (${name} ${argv.join(" ")}; ${argv.map(halved).join(" ")})`
    : "";
  return said(failure.exit, "", `${failure.aside}${echoed}\n`);
}

function written(path: string, text: string, mode = 0o600): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text, { mode });
}

function npm(): number {
  if (argv[0] === "prefix") return said(0, `${knobs.prefix}\n`);
  if (argv[0] !== "i" || argv[1] !== "-g") return said(1, "", "npm: no\n");
  const failed = failing("install");
  if (failed !== undefined) return failed;
  const at = argv.indexOf("--prefix");
  const prefix = at < 0 ? knobs.prefix : (argv[at + 1] ?? "");
  const program = (argv.at(-1) ?? "").includes("chuggy-darwin")
    ? "chuggy-darwin"
    : "chuggy-linux";
  written(
    join(prefix, "bin", program),
    machineWrapper(process.execPath, script, state, program),
    0o755,
  );
  written(
    join(prefix, "lib", "node_modules", program, "package.json"),
    JSON.stringify({ name: program, version: knobs.version }),
  );
  return said(0, "\nadded 12 packages in 3s\n");
}

const claudeConfig = join(
  process.env["CLAUDE_CONFIG_DIR"] ?? home,
  ".claude.json",
);

interface ClaudeConfig {
  readonly projects?: Readonly<
    Record<string, { readonly mcpServers?: Readonly<Record<string, unknown>> }>
  >;
}

function claude(): number {
  if (argv.join(" ") === "plugin list --json")
    return said(
      0,
      `${JSON.stringify([
        {
          id: setupPluginId,
          version: "0.1.0",
          scope: "user",
          enabled: true,
          installPath: join(home, ".claude", "plugins", "cache", "chuggy"),
        },
      ])}\n`,
    );
  const [group, verb, scopeFlag, scope, server = ""] = argv;
  if (group !== "mcp" || scopeFlag !== "--scope" || scope !== "local")
    return said(1, "", "claude: no\n");
  const config = existsSync(claudeConfig)
    ? (JSON.parse(readFileSync(claudeConfig, "utf8")) as ClaudeConfig)
    : {};
  const folder = process.cwd();
  const servers: Record<string, unknown> = {
    ...config.projects?.[folder]?.mcpServers,
  };
  const added = verb === "add";
  if (!added && verb !== "remove") return said(1, "", "claude: no\n");
  if (added === Object.hasOwn(servers, server))
    return said(
      1,
      "",
      `MCP server ${server} ${added ? "already exists" : "not found"} in local config\n`,
    );
  if (added) {
    const [command = "", ...args] = argv.slice(argv.indexOf("--") + 1);
    servers[server] = { type: "stdio", command, args, env: {} };
  } else delete servers[server];
  written(
    claudeConfig,
    JSON.stringify({
      ...config,
      projects: { ...config.projects, [folder]: { mcpServers: servers } },
    }),
  );
  return said(0, `${added ? "Added" : "Removed"} MCP server ${server}\n`);
}

function unitOf(file: string): string {
  const base = file.slice(file.lastIndexOf("/") + 1).replace(/\.json$/u, "");
  return `chuggy-linux-${base}.service`;
}

const units = join(config, "systemd", "user");
const requestMsMax = 10_000;

function fileOf(held: {
  readonly kind?: string;
  readonly tenant: string;
  readonly owner?: string;
}): string {
  const owned = `${machineNamePart(held.tenant)}.${machineNamePart(held.owner ?? "")}`;
  const name =
    held.kind === "Personal" ? `${owned}.json` : `${owned}.chat.host.json`;
  return join(config, "chuggy", "pools", name);
}

function takesChat(): boolean {
  const prefix = dirname(dirname(process.env[machineRunAs] ?? ""));
  const manifest = join(
    prefix,
    "lib",
    "node_modules",
    "chuggy-linux",
    "package.json",
  );
  const text = existsSync(manifest) ? readFileSync(manifest, "utf8") : "";
  const version = /"version":"(\d+)\.(\d+)\./u.exec(text);
  return Number(version?.[1] ?? 0) > 0 || Number(version?.[2] ?? 0) >= 35;
}

async function register(): Promise<number> {
  const personal = argv[1] === "--personal";
  const chat = argv.at(-1) === "--chat";
  if (chat && !takesChat())
    return said(1, "", "error: unknown option '--chat'\n");
  if (personal && !takesChat())
    return said(1, "", "error: unknown option '--personal'\n");
  const [flag, api = "", word = ""] = argv.slice(
    personal ? 2 : 1,
    chat ? -1 : undefined,
  );
  const token = word.startsWith("--token=") ? word.slice(8) : "";
  if (flag !== "--api" || !/^[A-Za-z0-9_-]{43}$/u.test(token))
    return said(2, "", "--token is not a registration token\n");
  const answer =
    chat || personal
      ? await fetch(`${api}/api/v1/personal-runner-registrations`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            [machineSender]: "runner",
          },
          body: JSON.stringify({ token }),
          signal: AbortSignal.timeout(requestMsMax),
        })
      : undefined;
  if (answer?.status !== 201)
    return said(
      1,
      "",
      "the registration token is unknown, spent or expired; mint another in chuggy's console\n",
    );
  const pool = (await answer.json()) as {
    kind?: string;
    tenant: string;
    owner?: string;
  };
  const file = fileOf(pool);
  const unit = unitOf(file);
  const wrote = existsSync(file) ? "replaced" : "wrote";
  written(file, JSON.stringify(pool));
  return said(
    0,
    existsSync(join(units, unit))
      ? `${wrote} ${file}; chuggy denies the pool's earlier registration, so its service stops until it is restarted:\n  systemctl --user restart ${unit}\n`
      : `wrote ${file}; next:\n  chuggy-linux doctor --pool ${file}\n  chuggy-linux install-service --pool ${file}\n`,
  );
}

function doctor(file: string): number {
  const pool = file.slice(file.lastIndexOf("/") + 1).replace(/\.json$/u, "");
  const ok = [
    `ok    pool file: ${file} names pool ${pool.replaceAll(".", "/")}`,
    `ok    runner configuration: ${settings}: concurrencyMax 1, sessionsMax 2`,
    "ok    runtime directory: /run/user/1000/chuggy-linux",
    `ok    Claude credential: Subscription, from the Claude token file ${login}, this runner's own`,
    "ok    container engine: docker at unix:///var/run/docker.sock lists 0 of this pool's containers",
    "ok    job network: chuggy-jobs is present",
    "ok    pool token: issued by https://auth.example/oauth2/token",
    "ok    plane: https://pool.chuggy.example/ answered a poll",
  ];
  if (!existsSync(settings))
    return said(
      1,
      `${ok[0] ?? ""}\n`,
      `FAIL  runner configuration: ${settings} is missing\n`,
    );
  return knobs.doctor === null
    ? said(0, `${ok.join("\n")}\n`)
    : said(knobs.doctor.exit, `${ok[0] ?? ""}\n`, knobs.doctor.aside);
}

function service(file: string): number {
  const unit = unitOf(file);
  const path = join(units, unit);
  if (existsSync(path)) {
    const serves = /^ExecStart=.* --pool (\S+)$/mu.exec(
      readFileSync(path, "utf8"),
    )?.[1];
    if (serves !== file)
      return said(
        1,
        "",
        serves === undefined
          ? `${path} has no ExecStart chuggy-linux wrote; remove it if it is stale\n`
          : `${path} serves ${serves}, not ${file}; remove it if it is stale\n`,
      );
  }
  const copy = dirname(dirname(process.env[machineRunAs] ?? ""));
  written(
    path,
    `[Service]\nExecStart=${process.execPath} ${join(copy, "lib", "node_modules", "chuggy-linux", "cli.mjs")} run --pool ${file}\n`,
    0o644,
  );
  return said(
    0,
    `wrote ${path}; start it with:\n  systemctl --user daemon-reload\n  systemctl --user enable --now ${unit}\n  loginctl enable-linger\n`,
  );
}

async function runner(): Promise<number> {
  const last = argv.at(-1) ?? "";
  switch (argv[0] ?? "") {
    case "register":
      return failing("register") ?? register();
    case "doctor":
      return doctor(last);
    case "install-service":
      return failing("service") ?? service(last);
    default:
      return said(2, "", "chuggy-linux: no such command\n");
  }
}

function kept(change: (state: MachineState) => MachineState): void {
  writeFileSync(
    join(state, machineFiles.state),
    JSON.stringify(change(held<MachineState>(machineFiles.state))),
  );
}

function up(unit: string, enable: boolean): number {
  if (!existsSync(join(units, unit)))
    return said(1, "", `Failed: Unit file ${unit} does not exist.\n`);
  kept((was) => ({
    ...was,
    units: {
      ...was.units,
      [unit]: {
        enabled: enable || was.units[unit]?.enabled === true,
        active: knobs.stays,
      },
    },
  }));
  return said(0);
}

function unitSaid(unit: string, asks: "enabled" | "active"): number {
  const is = held<MachineState>(machineFiles.state).units[unit]?.[asks];
  if (asks === "enabled")
    return said(is === true ? 0 : 1, is === true ? "enabled\n" : "disabled\n");
  return said(is === true ? 0 : 3, is === true ? "active\n" : "inactive\n");
}

function unitShown(unit: string): number {
  const is = held<MachineState>(machineFiles.state).units[unit]?.active;
  return said(
    0,
    is === true
      ? "ActiveState=active\nSubState=running\nMainPID=4242\nExecMainStatus=0\n"
      : "ActiveState=inactive\nSubState=dead\nMainPID=0\nExecMainStatus=0\n",
  );
}

function systemctl(): number {
  const [verb = "", ...rest] = argv.filter((word) => word !== "--user");
  const unit = rest.at(-1) ?? "";
  switch (verb) {
    case "show":
      if (!knobs.services)
        return said(1, "", "Failed to connect to bus: No medium found\n");
      return rest[0] === "--property"
        ? said(0, "Version=255.4-1ubuntu8\n")
        : unitShown(rest[0] ?? "");
    case "daemon-reload":
      return failing("reload") ?? said(0);
    case "is-enabled":
      return unitSaid(unit, "enabled");
    case "is-active":
      return unitSaid(unit, "active");
    case "enable":
      return failing("start") ?? up(unit, true);
    case "restart":
      return failing("restart") ?? up(unit, false);
    default:
      return said(1, "", "systemctl: no such verb\n");
  }
}

function loginctl(): number {
  if (argv[0] === "show-user") {
    const { linger } = held<MachineState>(machineFiles.state);
    return knobs.lingerSaid
      ? said(0, `Linger=${linger ? "yes" : "no"}\n`)
      : said(1, "", "Failed to get user: No such process\n");
  }
  if (!argv.includes("enable-linger")) return said(1, "", "loginctl: no\n");
  if (knobs.lingerAsks)
    return said(
      1,
      "",
      "Could not enable linger: Interactive authentication required.\n",
    );
  kept((was) => ({ ...was, linger: true }));
  return said(0);
}

function engineInfo(): string {
  const info =
    name === "podman"
      ? { host: { memTotal: knobs.memoryBytes } }
      : { MemTotal: knobs.memoryBytes };
  return `${JSON.stringify(info)}\n`;
}

function engine(): number {
  if (knobs.engines[name] === true && argv[0] === "info")
    return said(0, engineInfo());
  if (knobs.engines[name] === true && argv[0] === "ps") return said(0);
  return knobs.engines[name] === true
    ? said(0, "27.3.1\n")
    : said(
        1,
        "",
        "permission denied while trying to connect to the daemon socket\n",
      );
}

async function answered(): Promise<number> {
  switch (name) {
    case "npm":
      return npm();
    case "chuggy-linux":
      return runner();
    case "claude":
      return claude();
    case "systemctl":
      return systemctl();
    case "loginctl":
      return loginctl();
    case "docker":
    case "podman":
      return engine();
    case "git":
      return said(128, "", "fatal: not a git repository\n");
    default:
      return said(1, "", `${name}: a password is required\n`);
  }
}

recorded();
process.exitCode = await answered();
