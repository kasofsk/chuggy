import { pathToFileURL } from "node:url";

import { createMetricsPlaneApp } from "../adapters/http/metricsPlaneServer.ts";
import {
  postgresMetricsPlaneReads,
  postgresMetricsPlaneReady,
} from "../adapters/postgres/metricsPlane.ts";
import {
  postgresLimitsDefault,
  postgresPool,
} from "../adapters/postgres/pool.ts";
import { metricsPlaneRole } from "../adapters/postgres/schema/shared.ts";
import {
  metricsPlane,
  metricsPlaneSeriesMaxDefault,
} from "../interpreter/metricsPlane.ts";
import {
  planeEnvironmentPositive,
  planeEnvironmentRequired,
} from "./planeEnvironment.ts";
import { planeStopping } from "./planeStopping.ts";

async function main(): Promise<void> {
  const settings = {
    issuer: planeEnvironmentRequired("CHUG_METRICS_PLANE_OIDC_ISSUER"),
    seriesMax: planeEnvironmentPositive(
      "CHUG_METRICS_PLANE_SERIES_MAX",
      metricsPlaneSeriesMaxDefault,
    ),
  };
  const readTimeoutMs = planeEnvironmentPositive(
    "CHUG_METRICS_PLANE_READ_TIMEOUT_MS",
    postgresLimitsDefault.statementTimeoutMs,
  );
  const host = process.env["CHUG_METRICS_PLANE_HOST"] ?? "127.0.0.1";
  const port = planeEnvironmentPositive("CHUG_METRICS_PLANE_PORT", 3_004);
  const pool = postgresPool(
    planeEnvironmentRequired("CHUG_METRICS_PLANE_DATABASE_URL"),
    postgresLimitsDefault,
  );
  const app = createMetricsPlaneApp({
    scrape: metricsPlane(
      postgresMetricsPlaneReads(pool, readTimeoutMs),
      settings,
    ).scrape,
    ready: () => postgresMetricsPlaneReady(pool, metricsPlaneRole),
  });
  planeStopping(app, "metrics plane", pool);
  await app.listen({ host, port });
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  await main().catch((failure: unknown) => {
    process.stderr.write(
      `metrics plane: ${failure instanceof Error ? failure.message : "startup failed"}\n`,
    );
    process.exitCode = 1;
  });
