import {
  mkdirSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, join } from "node:path";

import {
  signInStoreDraftName,
  signInStoreLockFree,
  signInStoreLockHolder,
  signInStoreLockName,
} from "../../../src/contract/signInStore.ts";
import { SetupMachineError } from "../app/core/setupPorts.ts";
import type { SetupLockPort } from "../app/core/setupPorts.ts";
import { attempted, directoryMode, failed, fileMode, tried } from "./files.ts";

const free = signInStoreLockFree;

function holders(name: string): boolean {
  return signInStoreLockHolder(name) !== undefined;
}

function entry(word: string | undefined): string {
  if (word === undefined) return free;
  if (!holders(word))
    throw new Error("the lock was asked to say what is not a holder's word");
  return word;
}

function said(lock: string, names: readonly string[]): string | undefined {
  const words = names.filter((name) => name === free || holders(name));
  if (words.length > 1)
    throw new SetupMachineError({ fault: "Unreadable", path: lock });
  const [word] = words;
  if (word === undefined) return names.toSorted()[0];
  return word === free ? undefined : word;
}

function made(directory: string, lock: string, word: string): boolean {
  const draft = join(
    directory,
    signInStoreDraftName(signInStoreLockName, process.pid),
  );
  attempted("Unwritable", directory, () => {
    mkdirSync(directory, { recursive: true, mode: directoryMode });
  });
  return attempted("Unwritable", lock, () => {
    rmSync(draft, { recursive: true, force: true });
    mkdirSync(draft, { mode: directoryMode });
    try {
      writeFileSync(join(draft, word), "", { mode: fileMode, flag: "wx" });
      renameSync(draft, lock);
      return true;
    } catch (failure: unknown) {
      if (failed(failure, "ENOTEMPTY") || failed(failure, "EEXIST"))
        return false;
      throw failure;
    } finally {
      rmSync(draft, { recursive: true, force: true });
    }
  });
}

function moved(lock: string, from: string, next: string): boolean {
  const done = tried("Unwritable", lock, () => {
    renameSync(join(lock, from), join(lock, next));
    return true;
  });
  return done === true;
}

export function lockIn(directory: string): SetupLockPort {
  const lock = join(directory, signInStoreLockName);
  return {
    read: () =>
      said(lock, tried("Unreadable", lock, () => readdirSync(lock)) ?? []),
    swap: (from, next) => {
      if (from !== undefined && basename(from) !== from) return false;
      if (moved(lock, from ?? free, entry(next))) return true;
      return from === undefined && made(directory, lock, entry(next));
    },
  };
}
