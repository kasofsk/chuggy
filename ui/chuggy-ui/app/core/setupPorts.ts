import type { ApiFetchPort } from "./apiRequest.ts";
import type { Copy, CopyText } from "./copy.ts";
import type { PkceDigestPort } from "./pkce.ts";
import type { FetchJsonPort } from "./sessionHolder.ts";

export const setupDirectoryName = ".chuggy-setup";

export const setupFiles = {
  session: "session.json",
  signIn: "sign-in.json",
} as const;

export type SetupFile = (typeof setupFiles)[keyof typeof setupFiles];

export type SetupMachineFault =
  | { readonly fault: "Unwritable"; readonly path: string }
  | { readonly fault: "Unreadable"; readonly path: string }
  | { readonly fault: "Unkept"; readonly path: string }
  | { readonly fault: "Homeless" };

export class SetupMachineError extends Error {
  readonly fault: SetupMachineFault;

  constructor(fault: SetupMachineFault) {
    super("the machine did not do what chuggy setup asked of it");
    this.name = "SetupMachineError";
    this.fault = fault;
  }
}

export interface SetupFilesPort {
  readonly read: (file: SetupFile) => string | undefined;
  readonly write: (file: SetupFile, text: string) => void;
  readonly reserve: (file: SetupFile, bytes: number) => void;
  readonly remove: (file: SetupFile) => void;
  readonly sweep: (file: SetupFile) => void;
}

export interface SetupStorePort {
  readonly read: (name: string) => string | undefined;
  readonly write: (name: string, text: string) => void;
  readonly reserve: (name: string, bytes: number) => void;
  readonly remove: (name: string) => void;
  readonly sweep: () => void;
}

export interface SetupLockPort {
  readonly read: () => string | undefined;
  readonly swap: (
    held: string | undefined,
    next: string | undefined,
  ) => boolean;
}

export interface SetupHeard {
  readonly method: string;
  readonly path: string;
  readonly search: string;
}

export interface SetupAnswered {
  readonly status: number;
  readonly location?: string;
  readonly page?: Copy;
}

export interface SetupListening {
  readonly port: number;
  readonly close: (waitMs: number) => Promise<void>;
}

export type SetupListenPort = (
  host: string,
  answer: (heard: SetupHeard) => Promise<SetupAnswered>,
) => Promise<SetupListening>;

export type SetupLaunched =
  | { readonly launched: "Unstarted" }
  | { readonly launched: "Running" }
  | { readonly launched: "Ended"; readonly exit: number };

export type SetupChildEnded =
  | { readonly ended: "Unstarted" }
  | { readonly ended: "Unended" }
  | {
      readonly ended: "Exited";
      readonly exit: number;
      readonly out: string;
      readonly err: string;
    };

export interface SetupProcessPort {
  readonly pid: number;
  readonly alive: (pid: number) => boolean;
  readonly detach: (argv: readonly string[]) => number | undefined;
  readonly launch: (
    command: readonly string[],
    waitMs: number,
  ) => Promise<SetupLaunched>;
  readonly read: (
    command: readonly string[],
    waitMs: number,
    bytesMax: number,
  ) => Promise<string | undefined>;
  readonly run: (
    command: readonly string[],
    waitMs: number,
    bytesMax: number,
  ) => Promise<SetupChildEnded>;
}

export type SetupDiskKind = "File" | "Directory" | "Other" | "None";

export interface SetupDiskPort {
  readonly kind: (path: string) => SetupDiskKind;
  readonly linked: (path: string) => boolean;
  readonly names: (directory: string) => readonly string[];
  readonly text: (path: string, bytesMax: number) => string | undefined;
  readonly make: (path: string, text: string) => void;
  readonly replace: (path: string, text: string) => void;
  readonly writable: (directory: string) => boolean;
}

export const setupPlatforms = ["linux", "darwin"] as const;

export type SetupPlatform = (typeof setupPlatforms)[number];

export function setupPlatformServed(
  platform: string,
): SetupPlatform | undefined {
  return setupPlatforms.find((served) => served === platform);
}

export function setupPlatformOf(
  surroundings: SetupSurroundings,
): SetupPlatform {
  const platform = setupPlatformServed(surroundings.platform);
  if (platform === undefined)
    throw new Error(`unserved platform ${surroundings.platform}`);
  return platform;
}

export interface SetupSurroundings {
  readonly platform: string;
  readonly browser: string | undefined;
  readonly directory: string;
  readonly folder: string;
  readonly home: string | undefined;
  readonly configHome: string | undefined;
  readonly claudeHome: string | undefined;
  readonly colimaHome: string | undefined;
  readonly user: string | undefined;
}

export interface SetupPorts {
  readonly nowMs: () => number;
  readonly sleepMs: (ms: number, signal?: AbortSignal) => Promise<void>;
  readonly drawBytes: (count: number) => Uint8Array;
  readonly digest: PkceDigestPort;
  readonly fetchJson: FetchJsonPort;
  readonly apiFetch: ApiFetchPort;
  readonly files: SetupFilesPort;
  readonly store: SetupStorePort;
  readonly lock: SetupLockPort;
  readonly listen: SetupListenPort;
  readonly process: SetupProcessPort;
  readonly disk: SetupDiskPort;
  readonly surroundings: SetupSurroundings;
  readonly text: CopyText;
}
