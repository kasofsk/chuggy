import {
  closeSync,
  ftruncateSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  writeFileSync,
  writeSync,
} from "node:fs";
import { join } from "node:path";

import {
  signInStoreDraftName,
  signInStoreDraftOf,
} from "../../../src/contract/signInStore.ts";
import { SetupMachineError } from "../app/core/setupPorts.ts";
import type {
  SetupFile,
  SetupFilesPort,
  SetupStorePort,
} from "../app/core/setupPorts.ts";

export const fileMode = 0o600;
export const directoryMode = 0o700;

export function failed(failure: unknown, code: string): boolean {
  return (
    failure instanceof Error && (failure as NodeJS.ErrnoException).code === code
  );
}

export function absent(failure: unknown): boolean {
  return failed(failure, "ENOENT") || failed(failure, "ENOTDIR");
}

export function attempted<T>(
  fault: "Unwritable" | "Unreadable",
  path: string,
  step: () => T,
): T {
  try {
    return step();
  } catch (failure: unknown) {
    if (failure instanceof SetupMachineError) throw failure;
    throw new SetupMachineError({ fault, path });
  }
}

export function tried<T>(
  fault: "Unwritable" | "Unreadable",
  path: string,
  step: () => T,
): T | undefined {
  return attempted(fault, path, () => {
    try {
      return step();
    } catch (failure: unknown) {
      if (absent(failure)) return undefined;
      throw failure;
    }
  });
}

function drafts(
  directory: string,
  of: (file: string) => boolean,
): readonly string[] {
  const names =
    tried("Unreadable", directory, () => readdirSync(directory)) ?? [];
  return names.filter((name) => {
    const file = signInStoreDraftOf(name);
    return file !== undefined && of(file);
  });
}

function filled(draft: string, text: string): boolean {
  const copy = tried("Unwritable", draft, () => openSync(draft, "r+"));
  if (copy === undefined) return false;
  try {
    const octets = Buffer.from(text, "utf8");
    writeSync(copy, octets, 0, octets.length, 0);
    ftruncateSync(copy, octets.length);
  } finally {
    closeSync(copy);
  }
  return true;
}

function filesAt<F extends string>(directory: string) {
  const placed = (file: F): string => join(directory, file);
  const draft = (file: F): string =>
    join(directory, signInStoreDraftName(file, process.pid));
  const removed = (path: string): void => {
    tried("Unwritable", path, () => {
      rmSync(path, { force: true });
    });
  };
  const made = (): void => {
    attempted("Unwritable", directory, () => {
      mkdirSync(directory, { recursive: true, mode: directoryMode });
    });
  };
  const kept = new Set<F>();
  const fresh = (file: F, held: string | Buffer): void => {
    rmSync(draft(file), { force: true });
    writeFileSync(draft(file), held, { mode: fileMode, flag: "wx" });
  };
  return {
    read: (file: F) =>
      tried("Unreadable", placed(file), () =>
        readFileSync(placed(file), "utf8"),
      ),
    write: (file: F, text: string) => {
      made();
      attempted("Unwritable", placed(file), () => {
        if (!(kept.delete(file) && filled(draft(file), text)))
          fresh(file, text);
        renameSync(draft(file), placed(file));
      });
    },
    reserve: (file: F, bytes: number) => {
      made();
      attempted("Unwritable", placed(file), () => {
        kept.delete(file);
        fresh(file, Buffer.alloc(bytes, " "));
        kept.add(file);
      });
    },
    remove: (file: F) => {
      removed(placed(file));
    },
    sweep: (of: (file: string) => boolean) => {
      for (const file of kept) if (of(file)) kept.delete(file);
      for (const name of drafts(directory, of)) removed(join(directory, name));
    },
  };
}

export function filesIn(directory: string): SetupFilesPort {
  const files = filesAt<SetupFile>(directory);
  return {
    ...files,
    sweep: (file) => {
      files.sweep((name) => name === file);
    },
  };
}

export function storeIn(directory: string): SetupStorePort {
  const files = filesAt<string>(directory);
  return {
    ...files,
    sweep: () => {
      files.sweep(() => true);
    },
  };
}
