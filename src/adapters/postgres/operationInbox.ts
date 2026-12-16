import type pg from "pg";

import type {
  Accepted,
  Cancellation,
  Cancelled,
  OperationId,
  OperationInbox,
  OperationStanding,
  Submission,
} from "../../interpreter/operationInbox.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import {
  silentTicketServiceMetrics,
  checkedTicketServiceConfig,
  ticketServiceDefaults,
  type TicketServiceConfig,
  type TicketServiceMetrics,
} from "../../interpreter/ticketService.ts";
import type { IdempotencyKeying } from "./keying.ts";
import {
  postgresOperationsAccept,
  postgresOperationsCancel,
  postgresOperationsRead,
} from "./operations.ts";

export function postgresOperationInbox(
  pool: pg.Pool,
  keying: IdempotencyKeying,
  config: TicketServiceConfig = ticketServiceDefaults,
  metrics: TicketServiceMetrics = silentTicketServiceMetrics,
): OperationInbox {
  const checked = checkedTicketServiceConfig(config);
  return {
    accept: (submission: Submission): Promise<Accepted> =>
      postgresOperationsAccept(pool, keying, submission, checked, metrics),

    cancel: (cancellation: Cancellation): Promise<Cancelled> =>
      postgresOperationsCancel(pool, cancellation),

    operation: (
      partition: Partition,
      operation: OperationId,
    ): Promise<OperationStanding | undefined> =>
      postgresOperationsRead(pool, partition, operation),
  };
}
