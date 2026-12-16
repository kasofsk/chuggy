import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import type { ChildProcessByStdio } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import type { Readable } from "node:stream";
import { after } from "node:test";
import { setTimeout as slept } from "node:timers/promises";

import type { SetupPacing } from "../../ui/chuggy-ui/app/core/setupPacing.ts";
import { pacingVariable } from "../../ui/chuggy-ui/terminal/ports.ts";

import { standIn } from "./standIn.ts";
import type { StandIn } from "./standIn.ts";

export const program = resolve(
  process.env["CHUG_SETUP_PROGRAM"] ?? "ui/chuggy-ui/terminal/main.ts",
);

const pollMs = 50;

export const waitMsMax = 20_000;

export const runMsMax = 60_000;

const outputBytesMax = 65_536;

const requestMsMax = 15_000;

const unregisteredExit = 70;

const pacing: Partial<SetupPacing> = { signInPollMs: 25, livePollMs: 100 };

export function paced(
  quicker: Partial<SetupPacing>,
): Readonly<Record<string, string>> {
  return { [pacingVariable]: JSON.stringify({ ...pacing, ...quicker }) };
}

export interface Finished {
  readonly code: number | null;
  readonly stdout: string;
  readonly stderr: string;
}

export interface Ran extends Finished {
  readonly lines: readonly string[];
}

export interface Home {
  readonly home: string;
  readonly directory: string;
  readonly store: string;
  readonly beside: string;
  readonly bin: string;
  readonly folder: string;
  readonly written: string[];
  readonly served: (site: string) => void;
  readonly checkout: (origin?: string) => Promise<void>;
  readonly run: (
    argv: readonly string[],
    environment?: Readonly<Record<string, string>>,
  ) => Promise<Ran>;
  readonly opened: () => Promise<string>;
  readonly file: (name: string) => string | undefined;
  readonly held: (site: string) => string | undefined;
  readonly lock: () => string | undefined;
  readonly dispose: () => Promise<void>;
}

export async function eventually<T>(found: () => T | undefined): Promise<T> {
  for (let waitedMs = 0; waitedMs < waitMsMax; waitedMs += pollMs) {
    const value = found();
    if (value !== undefined) return value;
    await slept(pollMs);
  }
  throw new Error("what was waited for did not happen");
}

export function finished(
  child: ChildProcessByStdio<null, Readable, Readable>,
): Promise<Finished> {
  return new Promise((resolve, reject) => {
    const said = { stdout: "", stderr: "" };
    let bytes = 0;
    const abandoned = (why: string): void => {
      clearTimeout(deadline);
      child.kill("SIGKILL");
      child.stdout.destroy();
      child.stderr.destroy();
      reject(new Error(why));
    };
    const deadline = setTimeout(() => {
      abandoned("a process was still running at its deadline");
    }, runMsMax);
    const heard = (stream: "stdout" | "stderr") => (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > outputBytesMax) abandoned("a process wrote past the cap");
      else said[stream] += chunk.toString("utf8");
    };
    child.stdout.on("data", heard("stdout"));
    child.stderr.on("data", heard("stderr"));
    child.once("error", (failure) => {
      clearTimeout(deadline);
      reject(failure);
    });
    child.once("close", (code) => {
      clearTimeout(deadline);
      resolve({ code, ...said });
    });
  });
}

async function ran(
  argv: readonly string[],
  environment: NodeJS.ProcessEnv,
  folder: string,
): Promise<Ran> {
  const done = await finished(
    spawn(process.execPath, [program, ...argv], {
      cwd: folder,
      env: environment,
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
  const lines = done.stdout.split("\n").filter((line) => line !== "");
  return { ...done, lines };
}

async function helped(
  command: readonly string[],
  cwd: string,
  environment: NodeJS.ProcessEnv,
): Promise<string> {
  const [program = "", ...rest] = command;
  const done = await finished(
    spawn(program, rest, {
      cwd,
      env: environment,
      stdio: ["ignore", "pipe", "pipe"],
    }),
  );
  assert.equal(done.code, 0, `${command.join(" ")}: ${done.stderr}`);
  return done.stdout;
}

export async function shellWords(command: string): Promise<readonly string[]> {
  const printed = await helped(
    ["/bin/sh", "-c", `set -- ${command}\nprintf '%s\\0' "$@"`],
    tmpdir(),
    {},
  );
  return printed.split("\0").slice(0, -1);
}

const line = /^(site|found|step|did|tell|ask|rule|next): \S.*$/u;

export function dialect(done: Ran, said: string): void {
  assert.equal(done.stderr, "", said);
  assert.ok(done.stdout.endsWith("\n"), said);
  assert.ok(done.lines.length > 0, said);
  for (const text of done.lines) assert.match(text, line, said);
  assert.deepEqual(
    done.lines.filter((text) => text.startsWith("next: ")),
    [done.lines.at(-1)],
    said,
  );
}

export const platformSaid = "CHUG_STAND_IN_PLATFORM";

export const userSaid = "CHUG_STAND_IN_USER";

function registrar(running: string): string {
  return [
    'import { rmSync, writeFileSync } from "node:fs";',
    `const mine = ${JSON.stringify(running)} + "/" + process.pid;`,
    `try { writeFileSync(mine, ""); } catch { process.exit(${String(unregisteredExit)}); }`,
    'process.once("exit", () => { try { rmSync(mine, { force: true }); } catch {} });',
    `const platform = process.env[${JSON.stringify(platformSaid)}];`,
    'if (platform !== undefined) Object.defineProperty(process, "platform", { value: platform });',
    `const user = process.env[${JSON.stringify(userSaid)}];`,
    'if (user !== undefined) Object.defineProperty(process, "getuid", { value: () => Number(user) });',
  ].join("\n");
}

function real(name: string): string {
  const found = (process.env["PATH"] ?? "")
    .split(":")
    .filter((directory) => directory.startsWith("/"))
    .map((directory) => join(directory, name))
    .find((path) => existsSync(path));
  if (found === undefined) throw new Error(`the suite found no ${name}`);
  return found;
}

export function gone(pid: number): boolean {
  try {
    process.kill(pid, 0);
  } catch (failure: unknown) {
    return (failure as NodeJS.ErrnoException).code === "ESRCH";
  }
  try {
    const stat = readFileSync(`/proc/${String(pid)}/stat`, "utf8");
    return ["Z", "X"].includes(stat.charAt(stat.lastIndexOf(")") + 2));
  } catch {
    return false;
  }
}

export function ended(pid: number): void {
  try {
    process.kill(pid, "SIGKILL");
  } catch (failure: unknown) {
    if ((failure as NodeJS.ErrnoException).code !== "ESRCH") throw failure;
  }
}

async function emptied(root: string, running: string): Promise<void> {
  const closed = join(root, "ran");
  renameSync(running, closed);
  const pids = readdirSync(closed)
    .map(Number)
    .filter((pid) => Number.isInteger(pid) && pid > 0);
  for (const pid of pids) ended(pid);
  await eventually(() => (pids.every(gone) ? true : undefined));
}

async function checkedOut(
  folder: string,
  kept: string,
  origin: string | undefined,
): Promise<void> {
  const quiet = { PATH: process.env["PATH"], HOME: kept };
  await helped(["git", "init", "--quiet"], folder, quiet);
  if (origin !== undefined)
    await helped(["git", "config", "remote.origin.url", origin], folder, quiet);
}

export function servedArguments(site: string): readonly string[] {
  return ["mcp", "--site", site, "--workspace", "acme", "--project", "widgets"];
}

function servedIn(kept: string, folder: string, site: string): void {
  const server = {
    type: "stdio",
    command: "chuggy-linux",
    args: servedArguments(site),
    env: {},
  };
  writeFileSync(
    join(kept, ".claude.json"),
    JSON.stringify({
      projects: { [realpathSync(folder)]: { mcpServers: { chuggy: server } } },
    }),
  );
}

function heldIn(store: string, site: string): string | undefined {
  const path = join(store, encodeURIComponent(site));
  return existsSync(path)
    ? readFileSync(path, "utf8").replace(/\n$/u, "")
    : undefined;
}

function lockIn(store: string): string | undefined {
  if (!existsSync(join(store, "lock"))) return undefined;
  const said = readdirSync(join(store, "lock"));
  return said.length === 1 && said[0] === "free" ? undefined : said.join();
}

function home(): Home {
  const root = mkdtempSync(join(tmpdir(), "chuggy-setup-"));
  const kept = join(root, "home");
  const beside = join(root, "beside");
  const folder = join(root, "folder");
  const running = join(root, "running");
  const bin = join(root, "bin");
  const directory = join(kept, ".chuggy-setup");
  const store = join(kept, ".config", "chuggy", "sign-ins");
  const record = join(beside, "opened");
  const opener = join(beside, "opener.sh");
  for (const made of [kept, beside, folder, running, bin]) mkdirSync(made);
  symlinkSync(real("git"), join(bin, "git"));
  writeFileSync(join(root, "registrar.mjs"), registrar(running));
  writeFileSync(
    opener,
    `#!/bin/sh\nprintf '%s' "$1" > "${record}.part" && /bin/mv "${record}.part" "${record}"\n`,
  );
  chmodSync(opener, 0o755);
  const preload = `--import ${JSON.stringify(join(root, "registrar.mjs"))}`;
  const written: string[] = [];
  const file = (name: string): string | undefined =>
    existsSync(join(directory, name))
      ? readFileSync(join(directory, name), "utf8")
      : undefined;
  return {
    home: kept,
    directory,
    store,
    beside,
    bin,
    folder,
    written,
    file,
    served: (site) => {
      servedIn(kept, folder, site);
    },
    checkout: (origin) => checkedOut(folder, kept, origin),
    held: (site) => heldIn(store, site),
    lock: () => lockIn(store),
    run: async (argv, environment = {}) => {
      const surroundings = {
        HOME: kept,
        PATH: bin,
        GIT_CEILING_DIRECTORIES: root,
        BROWSER: opener,
        NODE_OPTIONS: [process.env["NODE_OPTIONS"] ?? "", preload]
          .join(" ")
          .trim(),
        ...paced({}),
        ...environment,
      };
      const done = await ran(argv, surroundings, folder);
      written.push(done.stdout, done.stderr);
      return done;
    },
    opened: () =>
      eventually(() => {
        if (!existsSync(record)) return undefined;
        const address = readFileSync(record, "utf8");
        rmSync(record);
        return address;
      }),
    dispose: async () => {
      if (!existsSync(root)) return;
      await emptied(root, running);
      rmSync(root, { recursive: true, force: true });
    },
  };
}

export async function browsed(
  address: string,
  method = "GET",
): Promise<Response> {
  return fetch(address, {
    method,
    redirect: "manual",
    signal: AbortSignal.timeout(requestMsMax),
  });
}

export async function person(address: string): Promise<Response> {
  const first = await browsed(address);
  const second = await browsed(first.headers.get("location") ?? "");
  return browsed(second.headers.get("location") ?? "");
}

export async function signedIn(
  installation: StandIn,
  machine: Home,
  played: (address: string) => Promise<unknown> = person,
): Promise<Ran> {
  const running = machine.run(["sign-in", "--site", installation.site]);
  await played(await machine.opened());
  return running;
}

export interface Making {
  readonly machine: () => Home;
  readonly installation: () => Promise<StandIn>;
}

export function making(): Making {
  const homes: Home[] = [];
  const standIns: StandIn[] = [];
  after(async () => {
    const failures: unknown[] = [];
    for (const made of homes)
      await made.dispose().catch((failure: unknown) => failures.push(failure));
    for (const made of standIns) await made.close();
    if (failures.length > 0)
      throw new AggregateError(failures, "a home could not be ended");
  });
  return {
    machine: () => {
      const made = home();
      homes.push(made);
      return made;
    },
    installation: async () => {
      const made = await standIn();
      standIns.push(made);
      return made;
    },
  };
}
