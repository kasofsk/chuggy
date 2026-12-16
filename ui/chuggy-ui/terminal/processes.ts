import { spawn } from "node:child_process";
import type { ChildProcess, SpawnOptions } from "node:child_process";

import type {
  SetupChildEnded,
  SetupLaunched,
  SetupProcessPort,
} from "../app/core/setupPorts.ts";

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (failure: unknown) {
    return (
      failure instanceof Error &&
      (failure as NodeJS.ErrnoException).code === "EPERM"
    );
  }
}

function started(
  command: readonly string[],
  options: SpawnOptions,
): ChildProcess | undefined {
  const [program, ...rest] = command;
  if (program === undefined) return undefined;
  try {
    return spawn(program, rest, options);
  } catch {
    return undefined;
  }
}

function launch(
  command: readonly string[],
  waitMs: number,
): Promise<SetupLaunched> {
  return new Promise<SetupLaunched>((resolve) => {
    const child = started(command, { detached: true, stdio: "ignore" });
    if (child === undefined) {
      resolve({ launched: "Unstarted" });
      return;
    }
    const running = setTimeout(() => {
      child.unref();
      resolve({ launched: "Running" });
    }, waitMs);
    child.once("error", () => {
      clearTimeout(running);
      resolve({ launched: "Unstarted" });
    });
    child.once("exit", (exit) => {
      clearTimeout(running);
      resolve({ launched: "Ended", exit: exit ?? 1 });
    });
  });
}

function ended(child: ChildProcess): void {
  try {
    if (child.pid !== undefined) process.kill(-child.pid, "SIGKILL");
  } catch {
    child.kill("SIGKILL");
  }
}

function read(
  command: readonly string[],
  waitMs: number,
  bytesMax: number,
): Promise<string | undefined> {
  return new Promise<string | undefined>((resolve) => {
    const child = started(command, {
      detached: true,
      stdio: ["ignore", "pipe", "ignore"],
    });
    const said = child?.stdout;
    if (child === undefined || said === null || said === undefined) {
      resolve(undefined);
      return;
    }
    const printed: Buffer[] = [];
    let bytes = 0;
    const answer = (answered: string | undefined): void => {
      clearTimeout(waiting);
      said.destroy();
      resolve(answered);
    };
    const cut = (): void => {
      ended(child);
      answer(undefined);
    };
    const waiting = setTimeout(cut, waitMs);
    said.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
      if (bytes > bytesMax) cut();
      else printed.push(chunk);
    });
    child.once("error", () => {
      answer(undefined);
    });
    child.once("close", (exit) => {
      answer(exit === 0 ? Buffer.concat(printed).toString("utf8") : undefined);
    });
  });
}

type Said = NonNullable<ChildProcess["stdout"]>;

function kept(said: Said, bytesMax: number): () => string {
  const printed: Buffer[] = [];
  let bytes = 0;
  said.on("data", (chunk: Buffer) => {
    const room = bytesMax - bytes;
    if (room > 0) printed.push(chunk.subarray(0, room));
    bytes += chunk.length;
  });
  said.on("error", () => undefined);
  return () => Buffer.concat(printed).toString("utf8");
}

const drainMsDefault = 2_000;

function run(
  command: readonly string[],
  waitMs: number,
  bytesMax: number,
  drainMs: number,
): Promise<SetupChildEnded> {
  return new Promise<SetupChildEnded>((resolve) => {
    const child = started(command, {
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    const { stdout, stderr } = child ?? { stdout: null, stderr: null };
    if (child === undefined || stdout === null || stderr === null) {
      resolve({ ended: "Unstarted" });
      return;
    }
    const out = kept(stdout, bytesMax);
    const err = kept(stderr, bytesMax);
    const timers: NodeJS.Timeout[] = [];
    const answer = (answered: SetupChildEnded): void => {
      for (const timer of timers) clearTimeout(timer);
      stdout.destroy();
      stderr.destroy();
      resolve(answered);
    };
    timers.push(
      setTimeout(() => {
        ended(child);
        answer({ ended: "Unended" });
      }, waitMs),
    );
    child.once("error", () => {
      answer({ ended: "Unstarted" });
    });
    child.once("exit", (exit) => {
      const exited = (): void => {
        answer({ ended: "Exited", exit: exit ?? 1, out: out(), err: err() });
      };
      child.once("close", exited);
      timers.push(setTimeout(exited, drainMs));
    });
  });
}

export function processesOf(
  script: string,
  drainMs = drainMsDefault,
): SetupProcessPort {
  return {
    pid: process.pid,
    alive,
    detach: (argv) => {
      const child = started(
        [process.execPath, ...process.execArgv, script, ...argv],
        { detached: true, stdio: "ignore" },
      );
      child?.once("error", () => undefined);
      child?.unref();
      return child?.pid;
    },
    launch,
    read,
    run: (command, waitMs, bytesMax) => run(command, waitMs, bytesMax, drainMs),
  };
}
