import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { copyTextEn } from "../app/copy/catalog.ts";
import type { Copy } from "../app/core/copy.ts";
import { setupProgramPath } from "../app/core/setupProgram.ts";
import { setupReportExit, setupReportLines } from "../app/core/setupReport.ts";
import type { SetupReport } from "../app/core/setupReport.ts";

const startMsMax = 30_000;

const outputBytesMax = 16_384;

const first: SetupReport = {
  report: "Opening",
  site: undefined,
  repository: undefined,
};

function said(built: string): Copy {
  const path = built;
  if (!existsSync(built)) return { id: "setup-built-absent", args: { path } };
  const home = mkdtempSync(join(tmpdir(), "chuggy-setup-built-"));
  try {
    const ran = spawnSync(process.execPath, [built], {
      cwd: home,
      env: { HOME: home, PATH: process.env["PATH"] ?? "" },
      encoding: "utf8",
      timeout: startMsMax,
      killSignal: "SIGKILL",
      maxBuffer: outputBytesMax,
    });
    if (ran.error !== undefined)
      return { id: "setup-built-unended", args: { path } };
    if (readdirSync(home).length > 0)
      return { id: "setup-built-wrote", args: { path } };
    const printed = `${setupReportLines(first, built, copyTextEn).join("\n")}\n`;
    if (ran.stdout === printed && ran.status === setupReportExit(first))
      return { id: "setup-built-starts", args: { path } };
    const exit = String(ran.status);
    const error = ran.stderr.split("\n").find((line) => /Error/u.test(line));
    return error === undefined
      ? { id: "setup-built-unstarted", args: { path, exit } }
      : {
          id: "setup-built-unstarted-said",
          args: { path, exit, said: error.trim() },
        };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}

const built = resolve(process.argv[2] ?? "dist", setupProgramPath.slice(1));
const found = said(built);
process.stdout.write(`${copyTextEn(found)}\n`);
if (found.id !== "setup-built-starts") process.exitCode = 1;
