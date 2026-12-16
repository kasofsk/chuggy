import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { ExecutionsResponse } from "../../../../src/contract/responses.ts";
import {
  apiExecution,
  apiExecutions,
  apiOutputContent,
  apiRunConfiguration,
  apiRunError,
} from "./apiRoutes.ts";
import { consoleListQuery, consoleProjectQuery } from "./consoleQuery.ts";
import type { ConsoleQueryKept } from "./consoleQuery.ts";
import { projectListFolded } from "./projectQueryKeys.ts";
import { ticketExecutionsFolded } from "./ticketExecutions.ts";

export function executionQuery(
  partition: PartitionIdentity,
  execution: string,
  kept: ConsoleQueryKept = "Read",
  polledMs?: number,
) {
  return consoleProjectQuery(
    partition,
    "Execution",
    execution,
    (ports) => apiExecution(ports, partition, execution),
    polledMs,
    kept,
  );
}

function executionAttemptResource(
  execution: string,
  attempt: string,
  part: string,
): string {
  return `${execution}/attempts/${attempt}/${part}`;
}

export function runConfigurationQuery(
  partition: PartitionIdentity,
  execution: string,
  attempt: string,
) {
  return consoleProjectQuery(
    partition,
    "Execution",
    executionAttemptResource(execution, attempt, "configuration"),
    (ports) => apiRunConfiguration(ports, partition, execution, attempt),
  );
}

export function runErrorQuery(
  partition: PartitionIdentity,
  execution: string,
  attempt: string,
) {
  return consoleProjectQuery(
    partition,
    "Execution",
    executionAttemptResource(execution, attempt, "error"),
    (ports) => apiRunError(ports, partition, execution, attempt),
  );
}

export function outputContentQuery(
  partition: PartitionIdentity,
  execution: string,
  ordinal: number,
) {
  return consoleProjectQuery(
    partition,
    "Execution",
    `${execution}/artifacts/${String(ordinal)}`,
    (ports) => apiOutputContent(ports, partition, execution, ordinal),
  );
}

export function ticketExecutionsQuery(
  partition: PartitionIdentity,
  ticket: number,
) {
  return consoleListQuery(
    projectListFolded<ExecutionsResponse>(
      partition,
      "Execution",
      `ticket:${String(ticket)}`,
      (previous, change) => ticketExecutionsFolded(ticket, previous, change),
    ),
    (ports) => apiExecutions(ports, partition, { ticket }),
  );
}
