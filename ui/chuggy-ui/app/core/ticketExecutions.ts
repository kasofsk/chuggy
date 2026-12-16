import { executionSummarySchema } from "../../../../src/contract/responses.ts";
import type {
  ExecutionSummary,
  ExecutionsResponse,
} from "../../../../src/contract/responses.ts";
import type { ProjectListChange } from "./projectQueryKeys.ts";

function executionOf(representation: unknown): ExecutionSummary | undefined {
  const parsed = executionSummarySchema.safeParse(representation);
  return parsed.success ? parsed.data : undefined;
}

function executionsWithout(
  previous: ExecutionsResponse,
  execution: string,
): ExecutionsResponse {
  return {
    ...previous,
    executions: previous.executions.filter(
      (held) => held.execution !== execution,
    ),
  };
}

function executionsWith(
  previous: ExecutionsResponse,
  arrived: ExecutionSummary,
): ExecutionsResponse {
  const held = previous.executions;
  const at = held.findIndex((row) => row.execution === arrived.execution);
  if (at >= 0)
    return {
      ...previous,
      executions: held.map((row, index) => (index === at ? arrived : row)),
    };
  const last = held.at(-1);
  if (
    previous.nextCursor !== undefined &&
    last !== undefined &&
    arrived.task > last.task
  )
    return previous;
  const before = held.findIndex((row) => row.task > arrived.task);
  const listed: ExecutionSummary[] = [...held];
  listed.splice(before < 0 ? listed.length : before, 0, arrived);
  return { ...previous, executions: listed };
}

export function ticketExecutionsFolded(
  ticket: number,
  previous: ExecutionsResponse | undefined,
  change: ProjectListChange,
): ExecutionsResponse | undefined {
  if (previous === undefined) return undefined;
  if (change.representation === null)
    return executionsWithout(previous, change.resource);
  const arrived = executionOf(change.representation);
  if (arrived === undefined || arrived.ticket !== ticket) return previous;
  return executionsWith(previous, arrived);
}
