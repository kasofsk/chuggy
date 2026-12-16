import { writeSync } from "node:fs";

import { copyTextEn } from "../app/copy/catalog.ts";
import { setupNodeAccepted, setupNodeMajor } from "../app/core/setupProgram.ts";
import { setupReportExit, setupReportLines } from "../app/core/setupReport.ts";
import type { SetupReport } from "../app/core/setupReport.ts";

export const script = process.argv[1] ?? "chuggy-setup.mjs";

if (!setupNodeAccepted(process.versions.node)) {
  const report: SetupReport = {
    report: "NodeOld",
    major: setupNodeMajor(process.versions.node),
  };
  writeSync(1, `${setupReportLines(report, script, copyTextEn).join("\n")}\n`);
  process.exit(setupReportExit(report));
}
