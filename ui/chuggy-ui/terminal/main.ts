import { script } from "./nodeGate.ts";

import { copyTextEn } from "../app/copy/catalog.ts";
import { setupAnswersAsked } from "../app/core/setupArguments.ts";
import { setupReportExit, setupReportLines } from "../app/core/setupReport.ts";
import { setupRun } from "../app/core/setupRun.ts";
import { pacingOf, portsOf } from "./ports.ts";

const argv = process.argv.slice(2);

void setupRun(portsOf(script), argv, pacingOf()).then((report) => {
  const lines = setupReportLines(
    report,
    script,
    copyTextEn,
    setupAnswersAsked(argv),
  );
  process.stdout.write(`${lines.join("\n")}\n`);
  process.exitCode = setupReportExit(report);
});
