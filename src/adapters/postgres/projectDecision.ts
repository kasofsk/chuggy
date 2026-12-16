import type pg from "pg";
import { performance } from "node:perf_hooks";

import type {
  Decided,
  Decision,
  ProjectDecision,
} from "../../interpreter/projectDecision.ts";
import {
  postgresDecisionCommit,
  postgresDispatchViewRebuild,
} from "./decision.ts";
import {
  observe,
  silentTicketServiceMetrics,
  type DecisionMetricOutcome,
  type TicketServiceMetrics,
} from "../../interpreter/ticketService.ts";

function repeat(count: number, observation: () => void): void {
  for (let index = 0; index < count; index += 1) observe(observation);
}

export function postgresProjectDecision(
  pool: pg.Pool,
  metrics: TicketServiceMetrics = silentTicketServiceMetrics,
): ProjectDecision {
  return {
    rebuildDispatchView: (lease, view) =>
      postgresDispatchViewRebuild(pool, lease, view),
    decide: async (decision: Decision): Promise<Decided> => {
      const started = performance.now();
      const decided = await postgresDecisionCommit(pool, decision);
      const outcome: DecisionMetricOutcome =
        decided.decided === "Committed" ? "Journaled" : decided.decided;
      observe(() => {
        metrics.decision(outcome, performance.now() - started);
      });
      if (
        decided.decided === "Committed" &&
        decision.outcome.outcome === "Journaled"
      ) {
        const materialization = decision.outcome.materialization;
        repeat(materialization.execution.length, () => {
          metrics.focusedRequest("Execution");
        });
        repeat(materialization.finalization.length, () => {
          metrics.focusedRequest("Finalization");
        });
        repeat(materialization.actions.length, () => {
          metrics.nativeAction("Opened");
        });
        if (materialization.resolveAction !== undefined) {
          observe(() => {
            metrics.nativeAction("Resolved");
          });
        }
        repeat(materialization.withdrawActionsFor.length, () => {
          metrics.nativeAction("Withdrawn");
        });
      }
      return decided;
    },
  };
}
