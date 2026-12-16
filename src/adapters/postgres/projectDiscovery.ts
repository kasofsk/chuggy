import type pg from "pg";

import type {
  DecisionInput,
  ProjectDiscovery,
  Readiness,
  ReadinessCleared,
} from "../../interpreter/projectDiscovery.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import {
  silentTicketServiceMetrics,
  type TicketServiceMetrics,
} from "../../interpreter/ticketService.ts";
import {
  postgresReadinessClear,
  postgresReadinessConsumable,
  postgresReadinessReady,
} from "./readiness.ts";

export function postgresProjectDiscovery(
  pool: pg.Pool,
  metrics: TicketServiceMetrics = silentTicketServiceMetrics,
): ProjectDiscovery {
  return {
    ready: (
      partitionsMax: number,
      after?: Partition,
    ): Promise<readonly Readiness[]> =>
      postgresReadinessReady(pool, partitionsMax, after),

    next: (
      partition: Partition,
      agingIntervalSeconds?: number,
    ): Promise<DecisionInput | undefined> =>
      postgresReadinessConsumable(
        pool,
        partition,
        agingIntervalSeconds,
        metrics,
      ),

    clearReadiness: (readiness: Readiness): Promise<ReadinessCleared> =>
      postgresReadinessClear(pool, readiness),
  };
}
