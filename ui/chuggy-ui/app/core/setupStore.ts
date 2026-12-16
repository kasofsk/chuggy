import { z } from "zod";

import {
  signInStoreAccessName,
  signInStoreEndedName,
  signInStoreFileName,
  signInStoreLockHolder,
  signInStoreLockStale,
  signInStoreLockWord,
  signInStoreText,
  signInStoreTokenRead,
} from "../../../../src/contract/signInStore.ts";

import { setupSiteRead } from "./setupArguments.ts";
import { setupFiles, SetupMachineError } from "./setupPorts.ts";
import type {
  SetupFilesPort,
  SetupPorts,
  SetupStorePort,
} from "./setupPorts.ts";
import { setupSignInEndings } from "./setupReport.ts";
import type { SetupSignInEnded } from "./setupReport.ts";
import { sessionRefreshTokenKey } from "./sessionHolder.ts";
import type { KeyValuePort } from "./sessionHolder.ts";

export const setupLockRetryMs = 100;

export const setupLockWaitMs = 5_000;

const setupSessionSchema = z.strictObject({
  site: z.string().min(1),
  refreshToken: z.string().min(1).optional(),
});

function setupParsed<T>(
  schema: z.ZodType<T>,
  text: string | undefined,
): T | undefined {
  if (text === undefined) return undefined;
  try {
    const parsed = schema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

function setupSessionParsed(
  files: SetupFilesPort,
): z.infer<typeof setupSessionSchema> | undefined {
  const stored = setupParsed(
    setupSessionSchema,
    files.read(setupFiles.session),
  );
  return stored === undefined || setupSiteRead(stored.site) !== stored.site
    ? undefined
    : stored;
}

export function setupSessionSite(files: SetupFilesPort): string | undefined {
  return setupSessionParsed(files)?.site;
}

export function setupSessionSiteWritten(
  files: SetupFilesPort,
  site: string,
): void {
  files.write(setupFiles.session, JSON.stringify({ site }));
}

export function setupTokenRead(
  store: SetupStorePort,
  site: string,
): string | undefined {
  const text = store.read(signInStoreFileName(site));
  return text === undefined ? undefined : signInStoreTokenRead(text);
}

function setupTokenRecordsRemoved(store: SetupStorePort, site: string): void {
  try {
    store.remove(signInStoreAccessName(site));
  } catch (failure: unknown) {
    if (!(failure instanceof SetupMachineError)) throw failure;
  }
  store.remove(signInStoreEndedName(site));
}

export function setupTokenRemoved(
  store: SetupStorePort,
  site: string,
): boolean {
  const name = signInStoreFileName(site);
  const held = store.read(name) !== undefined;
  if (held) store.remove(name);
  setupTokenRecordsRemoved(store, site);
  return held;
}

export function setupSessionMoved(
  files: SetupFilesPort,
  store: SetupStorePort,
): void {
  const stored = setupSessionParsed(files);
  if (stored?.refreshToken === undefined) return;
  if (setupTokenRead(store, stored.site) === undefined) {
    store.write(
      signInStoreFileName(stored.site),
      signInStoreText(stored.refreshToken),
    );
    setupTokenRecordsRemoved(store, stored.site);
  }
  setupSessionSiteWritten(files, stored.site);
}

export const setupSessionRoomBytes = 16_384;

export interface SetupTokenStore extends KeyValuePort {
  readonly roomed: () => void;
  readonly kept: () => void;
}

function setupAsThrown(failure: unknown): unknown {
  return failure;
}

function setupUnkept(failure: unknown): unknown {
  return failure instanceof SetupMachineError &&
    failure.fault.fault === "Unwritable"
    ? new SetupMachineError({ fault: "Unkept", path: failure.fault.path })
    : failure;
}

export function setupTokenStore(
  store: SetupStorePort,
  site: string,
  held: string | undefined,
): SetupTokenStore {
  const name = signInStoreFileName(site);
  let refreshToken = held;
  let room = false;
  let refused: { readonly failure: unknown } | undefined;
  const noting = (step: () => void, thrown: (failure: unknown) => unknown) => {
    try {
      step();
    } catch (failure: unknown) {
      refused ??= { failure: thrown(failure) };
      throw refused.failure;
    }
  };
  const keep = (next: string | undefined): void => {
    refreshToken = next;
    room = false;
    noting(
      () => {
        if (next === undefined) store.remove(name);
        else store.write(name, signInStoreText(next));
      },
      next === undefined ? setupAsThrown : setupUnkept,
    );
    noting(() => {
      setupTokenRecordsRemoved(store, site);
    }, setupAsThrown);
  };
  return {
    read: (key) =>
      key === sessionRefreshTokenKey ? (refreshToken ?? null) : null,
    write: (key, value) => {
      if (key === sessionRefreshTokenKey) keep(value);
    },
    remove: (key) => {
      if (key === sessionRefreshTokenKey && refreshToken !== undefined)
        keep(undefined);
    },
    roomed: () => {
      if (room) return;
      noting(() => {
        store.reserve(name, setupSessionRoomBytes);
      }, setupAsThrown);
      room = true;
    },
    kept: () => {
      if (refused !== undefined) throw refused.failure;
    },
  };
}

type SetupLockPorts = Pick<
  SetupPorts,
  "files" | "store" | "lock" | "nowMs" | "sleepMs" | "process"
>;

function setupLockSwept(ports: SetupLockPorts): void {
  ports.files.sweep(setupFiles.session);
  ports.store.sweep();
}

export async function setupLockTaken(
  ports: SetupLockPorts,
  waitMs: number,
): Promise<boolean> {
  const turns = Math.ceil(waitMs / setupLockRetryMs) + 1;
  for (let turn = 0; turn < turns; turn += 1) {
    const held = ports.lock.read();
    const nowMs = ports.nowMs();
    const nobodys =
      held === undefined ||
      signInStoreLockStale(held, nowMs, ports.process.alive);
    const mine = signInStoreLockWord(ports.process.pid, nowMs);
    if (nobodys && ports.lock.swap(held, mine)) {
      try {
        setupLockSwept(ports);
      } catch (failure: unknown) {
        ports.lock.swap(mine, undefined);
        throw failure;
      }
      return true;
    }
    if (turn + 1 < turns) await ports.sleepMs(setupLockRetryMs);
  }
  return false;
}

export function setupLockHeldBy(ports: SetupLockPorts): number | undefined {
  const held = ports.lock.read();
  return held === undefined ? undefined : signInStoreLockHolder(held)?.pid;
}

export function setupLockReleased(ports: SetupLockPorts): void {
  const held = ports.lock.read();
  if (held === undefined) return;
  if (signInStoreLockHolder(held)?.pid !== ports.process.pid) return;
  try {
    setupLockSwept(ports);
  } finally {
    ports.lock.swap(held, undefined);
  }
}

export type SetupSignInNote =
  | {
      readonly note: "Waiting";
      readonly site: string;
      readonly port: number;
      readonly pid: number;
      readonly endsAtMs: number;
    }
  | {
      readonly note: "Ended";
      readonly site: string;
      readonly ended: SetupSignInEnded;
      readonly endedAtMs: number;
      readonly told: boolean;
      readonly login?: string | undefined;
    };

const setupSignInNoteSchema = z.discriminatedUnion("note", [
  z.strictObject({
    note: z.literal("Waiting"),
    site: z.string().min(1),
    port: z.number().int().positive(),
    pid: z.number().int().positive(),
    endsAtMs: z.number(),
  }),
  z.strictObject({
    note: z.literal("Ended"),
    site: z.string().min(1),
    ended: z.enum(setupSignInEndings),
    endedAtMs: z.number(),
    told: z.boolean(),
    login: z.string().min(1).optional(),
  }),
]);

export function setupSignInNoteRead(
  files: SetupFilesPort,
): SetupSignInNote | undefined {
  return setupParsed(setupSignInNoteSchema, files.read(setupFiles.signIn));
}

export function setupSignInNoteWritten(
  files: SetupFilesPort,
  note: SetupSignInNote,
): void {
  files.write(setupFiles.signIn, JSON.stringify(note));
}
