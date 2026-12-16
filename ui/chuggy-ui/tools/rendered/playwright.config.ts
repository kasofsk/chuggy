import { defineConfig } from "@playwright/test";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  outputDir: join(tmpdir(), "chuggy-ui-rendered"),
  timeout: 120_000,
  retries: 0,
  workers: Math.max(1, Math.floor(availableParallelism() / 2)),
  forbidOnly: true,
  reporter: [["list"]],
  use: { browserName: "chromium", headless: true },
});
