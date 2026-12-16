import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";

import {
  machineFiles,
  machineNamePart,
  machineWrapper,
} from "./machineShape.ts";
import type {
  MachineCall,
  MachineKnobs,
  MachineState,
} from "./machineShape.ts";
import { setupSitePersonalId } from "../../ui/chuggy-ui/test/setupSite.ts";
import type { Home } from "./program.ts";
import type { StandIn } from "./standIn.ts";

const script = resolve("test/terminal/machineCommand.ts");

export const machineLoginSecret =
  "sk-ant-oat01-stand-in-claude-login-never-read";

export const machineEngineBytes = 12_562_779_340;

export const machineAskers = ["sudo", "su", "pkexec"] as const;

const programs = [
  "npm",
  "claude",
  "systemctl",
  "loginctl",
  "docker",
  "git",
] as const;

export interface Machine {
  readonly settings: string;
  readonly login: string;
  readonly pools: string;
  readonly units: string;
  readonly prefix: string;
  readonly own: string;
  readonly tell: (given: Partial<MachineKnobs>) => void;
  readonly has: (name: string, there?: boolean) => void;
  readonly calls: () => readonly MachineCall[];
  readonly forget: () => void;
  readonly state: () => MachineState;
  readonly keep: (state: MachineState) => void;
}

function knobsFirst(prefix: string): MachineKnobs {
  return {
    prefix,
    version: "0.35.0",
    engines: { docker: true, podman: true },
    memoryBytes: machineEngineBytes,
    services: true,
    lingerSaid: true,
    lingerAsks: false,
    stays: true,
    polls: true,
    doctor: null,
    fails: {},
  };
}

function lines(path: string): readonly string[] {
  return existsSync(path)
    ? readFileSync(path, "utf8")
        .split("\n")
        .filter((line) => line !== "")
    : [];
}

function machineStoodInClient(file: string): string | undefined {
  if (!existsSync(file)) return undefined;
  const held = JSON.parse(readFileSync(file, "utf8")) as {
    readonly clientId?: string;
  };
  return held.clientId;
}

function machinePersonalSeen(
  world: StandIn["world"],
  name: string,
  pools: string,
): void {
  for (const [tenant, held] of world.personal) {
    const named = `${machineNamePart(tenant)}.${machineNamePart(world.member)}`;
    if (name !== `chuggy-linux-${named}.service`) continue;
    const clientId =
      machineStoodInClient(join(pools, `${named}.json`)) ??
      setupSitePersonalId(held.live.length - 1);
    held.live.forEach((_, at) => {
      if (setupSitePersonalId(at) === clientId) held.live[at] = true;
    });
  }
}

export function machineStoodIn(home: Home, installation: StandIn): Machine {
  const state = join(home.beside, "machine");
  const prefix = join(home.beside, "prefix");
  const config = join(home.home, ".config");
  const login = join(config, "chuggy-linux", "claude", "token");
  const pools = join(config, "chuggy", "pools");
  const file = (name: keyof typeof machineFiles) =>
    join(state, machineFiles[name]);
  let knobs = knobsFirst(prefix);
  const has = (name: string, there = true): void => {
    rmSync(join(home.bin, name), { force: true });
    if (!there) return;
    const wrapper = machineWrapper(process.execPath, script, state, name);
    writeFileSync(join(home.bin, name), wrapper, { mode: 0o755 });
  };
  const read = (): MachineState =>
    JSON.parse(readFileSync(file("state"), "utf8")) as MachineState;
  for (const made of [
    state,
    join(prefix, "bin"),
    join(prefix, "lib", "node_modules"),
    dirname(login),
  ])
    mkdirSync(made, { recursive: true });
  writeFileSync(file("knobs"), JSON.stringify(knobs));
  writeFileSync(file("state"), JSON.stringify({ linger: false, units: {} }));
  writeFileSync(login, machineLoginSecret, { mode: 0o600 });
  chmodSync(login, 0o600);
  for (const name of [...programs, ...machineAskers]) has(name);
  installation.seen = () => {
    if (!knobs.polls) return;
    const world = installation.world;
    for (const [name, unit] of Object.entries(read().units)) {
      if (!unit.active) continue;
      machinePersonalSeen(world, name, pools);
      for (const [tenant, host] of world.chat) {
        const named = `${machineNamePart(tenant)}.${machineNamePart(world.member)}.chat.host`;
        if (name !== `chuggy-linux-${named}.service`) continue;
        const clientId = machineStoodInClient(join(pools, `${named}.json`));
        if (host.id === clientId) host.live = true;
      }
    }
  };
  return {
    settings: join(config, "chuggy-linux", "runner.json"),
    login,
    pools,
    units: join(config, "systemd", "user"),
    prefix,
    own: join(home.home, ".local"),
    tell: (given) => {
      knobs = { ...knobs, ...given };
      writeFileSync(file("knobs"), JSON.stringify(knobs));
    },
    has,
    calls: () =>
      lines(file("calls")).map((line) => JSON.parse(line) as MachineCall),
    forget: () => {
      rmSync(file("calls"), { force: true });
    },
    state: read,
    keep: (kept) => {
      writeFileSync(file("state"), JSON.stringify(kept));
    },
  };
}
