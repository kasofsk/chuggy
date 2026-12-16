import type { SetupProcessPort } from "./setupPorts.ts";

export const setupRemoteCommand: readonly string[] = [
  "git",
  "remote",
  "get-url",
  "origin",
];

export const setupRemoteWaitMs = 5_000;

export const setupRemoteBytesMax = 4_096;

export interface SetupRemote {
  readonly said: string;
  readonly key: string;
}

const setupRemoteSchemes: ReadonlySet<string> = new Set([
  "https:",
  "http:",
  "ssh:",
  "git:",
]);

const setupRemoteShort = /^(?:[^@/:\s]+@)?([^@/:\s]{2,}):(?!\/)(\S+)$/u;

function setupRemoteOf(host: string, path: string): SetupRemote | undefined {
  const within = path
    .replace(/^\/+|\/+$/gu, "")
    .replace(/\.git$/u, "")
    .replace(/\/+$/u, "");
  if (host === "" || within === "" || within.includes("@")) return undefined;
  const said = `${host.toLowerCase()}/${within}`;
  return { said, key: said.toLowerCase() };
}

export function setupRepositoryRead(address: string): SetupRemote | undefined {
  const text = address.trim();
  if (text === "" || /\s/u.test(text)) return undefined;
  const short = setupRemoteShort.exec(text);
  if (short !== null) return setupRemoteOf(short[1] ?? "", short[2] ?? "");
  let url: URL;
  try {
    url = new URL(text);
  } catch {
    return undefined;
  }
  return setupRemoteSchemes.has(url.protocol)
    ? setupRemoteOf(url.hostname, url.pathname)
    : undefined;
}

export function setupRepositoryOwner(address: string): string | undefined {
  const [, owner, name, ...more] =
    setupRepositoryRead(address)?.said.split("/") ?? [];
  return name === undefined || more.length > 0 ? undefined : owner;
}

export async function setupRemoteRead(
  process: SetupProcessPort,
  waitMs = setupRemoteWaitMs,
): Promise<SetupRemote | undefined> {
  const printed = await process.read(
    setupRemoteCommand,
    waitMs,
    setupRemoteBytesMax,
  );
  return printed === undefined ? undefined : setupRepositoryRead(printed);
}
