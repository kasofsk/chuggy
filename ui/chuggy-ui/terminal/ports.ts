import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { setTimeout as slept } from "node:timers/promises";

import { copyTextEn } from "../app/copy/catalog.ts";
import type { ApiFetchInit } from "../app/core/apiRequest.ts";
import type { FetchJsonPort } from "../app/core/sessionHolder.ts";
import { setupPacingRead } from "../app/core/setupPacing.ts";
import type { SetupPacing } from "../app/core/setupPacing.ts";
import {
  signInStoreDirectory,
  signInStorePlatforms,
} from "../../../src/contract/signInStore.ts";
import {
  SetupMachineError,
  setupDirectoryName,
} from "../app/core/setupPorts.ts";
import type { SetupPorts } from "../app/core/setupPorts.ts";
import { setupFetchTimeoutMs } from "../app/core/setupSession.ts";
import { disk } from "./disk.ts";
import { filesIn, storeIn } from "./files.ts";
import { listen } from "./listener.ts";
import { lockIn } from "./lock.ts";
import { processesOf } from "./processes.ts";

export function apiFetch(url: string, init: ApiFetchInit): Promise<Response> {
  return fetch(url, { ...init, redirect: "error" });
}

export function fetchJsonWithin(timeoutMs: number): FetchJsonPort {
  return (url, init) =>
    fetch(url, {
      ...init,
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
}

async function digest(message: Uint8Array<ArrayBuffer>): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", message));
}

export function homeOf(named: () => string): string | undefined {
  try {
    const home = named();
    return isAbsolute(home) ? home : undefined;
  } catch {
    return undefined;
  }
}

function homeless(): never {
  throw new SetupMachineError({ fault: "Homeless" });
}

const homelessFiles = {
  read: homeless,
  write: homeless,
  reserve: homeless,
  remove: homeless,
  sweep: homeless,
};

const nowhere: Pick<SetupPorts, "files" | "store" | "lock"> = {
  files: homelessFiles,
  store: homelessFiles,
  lock: { read: homeless, swap: homeless },
};

function storeDefined(platform: string): boolean {
  return signInStorePlatforms.some((named) => named === platform);
}

function storeOf(home: string | undefined): string | undefined {
  return home === undefined || !storeDefined(process.platform)
    ? undefined
    : signInStoreDirectory({
        home,
        configHome: process.env["XDG_CONFIG_HOME"],
      });
}

function keptIn(
  home: string,
  store: string,
): Pick<SetupPorts, "files" | "store" | "lock"> {
  return {
    files: filesIn(join(home, setupDirectoryName)),
    store: storeIn(store),
    lock: lockIn(store),
  };
}

function saidFrom(home: string | undefined, path: string): string {
  return home !== undefined && path.startsWith(`${home}/`)
    ? join("~", path.slice(home.length + 1))
    : path;
}

export const pacingVariable = "CHUG_SETUP_PACING";

export function pacingOf(): SetupPacing {
  return setupPacingRead(process.env[pacingVariable]);
}

export function portsOf(script: string): SetupPorts {
  const home = homeOf(homedir);
  const store = storeOf(home);
  return {
    ...(home === undefined || store === undefined
      ? nowhere
      : keptIn(home, store)),
    nowMs: () => Date.now(),
    sleepMs: (ms, signal) => slept(ms, undefined, { signal }),
    drawBytes: (count) => crypto.getRandomValues(new Uint8Array(count)),
    digest,
    text: copyTextEn,
    fetchJson: fetchJsonWithin(setupFetchTimeoutMs),
    apiFetch,
    listen,
    process: processesOf(script),
    disk,
    surroundings: {
      platform: process.platform,
      browser: process.env["BROWSER"],
      directory: saidFrom(home, store ?? join("~", setupDirectoryName)),
      folder: process.cwd(),
      home,
      configHome: process.env["XDG_CONFIG_HOME"],
      claudeHome: process.env["CLAUDE_CONFIG_DIR"],
      colimaHome: process.env["COLIMA_HOME"],
      user: process.getuid === undefined ? undefined : String(process.getuid()),
    },
  };
}
