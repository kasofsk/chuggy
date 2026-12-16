import { defineConfig, devices } from "@playwright/test";
import { tmpdir } from "node:os";
import { join } from "node:path";

const evidenceDir =
  process.env["CHUG_RIG_EVIDENCE_DIR"] ??
  join(tmpdir(), "chuggy-rig-acceptance");

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  outputDir: join(evidenceDir, "runs"),
  fullyParallel: false,
  workers: 1,
  retries: 0,
  forbidOnly: true,
  timeout: 600_000,
  expect: { timeout: 30_000 },
  reporter: [
    ["list"],
    ["json", { outputFile: join(evidenceDir, "report.json") }],
  ],
  use: {
    ...devices["Desktop Chrome"],
    ignoreHTTPSErrors: false,
    screenshot: "only-on-failure",
    trace: "retain-on-failure",
  },
});
