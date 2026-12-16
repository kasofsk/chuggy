import {
  accessSync,
  closeSync,
  constants,
  fsyncSync,
  linkSync,
  lstatSync,
  mkdirSync,
  openSync,
  readSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname } from "node:path";

import type { SetupDiskKind, SetupDiskPort } from "../app/core/setupPorts.ts";
import { attempted, directoryMode, fileMode } from "./files.ts";

function kind(path: string): SetupDiskKind {
  try {
    const found = statSync(path);
    if (found.isFile()) return "File";
    return found.isDirectory() ? "Directory" : "Other";
  } catch {
    return "None";
  }
}

function linked(path: string): boolean {
  try {
    return lstatSync(path).isSymbolicLink();
  } catch {
    return false;
  }
}

function names(directory: string): readonly string[] {
  try {
    return readdirSync(directory);
  } catch {
    return [];
  }
}

function text(path: string, bytesMax: number): string | undefined {
  try {
    if (!statSync(path).isFile()) return undefined;
    const file = openSync(path, "r");
    try {
      const held = Buffer.alloc(bytesMax + 1);
      let length = 0;
      while (length < held.length) {
        const read = readSync(file, held, length, held.length - length, length);
        if (read === 0) return held.toString("utf8", 0, length);
        length += read;
      }
      return undefined;
    } finally {
      closeSync(file);
    }
  } catch {
    return undefined;
  }
}

function flushed(path: string, held: string): void {
  const file = openSync(path, "wx", fileMode);
  try {
    writeFileSync(file, held);
    fsyncSync(file);
  } finally {
    closeSync(file);
  }
}

function make(path: string, held: string): void {
  const draft = `${path}.${String(process.pid)}.draft`;
  attempted("Unwritable", path, () => {
    mkdirSync(dirname(path), { recursive: true, mode: directoryMode });
    rmSync(draft, { force: true });
    flushed(draft, held);
    try {
      linkSync(draft, path);
    } finally {
      rmSync(draft, { force: true });
    }
  });
}

function replace(path: string, held: string): void {
  const draft = `${path}.${String(process.pid)}.draft`;
  attempted("Unwritable", path, () => {
    if (!lstatSync(path).isFile()) throw new Error(`${path} is not a file`);
    rmSync(draft, { force: true });
    try {
      flushed(draft, held);
      renameSync(draft, path);
    } finally {
      rmSync(draft, { force: true });
    }
  });
}

function writable(directory: string): boolean {
  try {
    accessSync(directory, constants.W_OK | constants.X_OK);
    return statSync(directory).isDirectory();
  } catch {
    return false;
  }
}

export const disk: SetupDiskPort = {
  kind,
  linked,
  names,
  text,
  make,
  replace,
  writable,
};
