import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { sessionContextPageTurnsMax } from "../../../../src/contract/http.ts";
import type { ApiPorts } from "./apiRequest.ts";
import { apiRunContext, apiRunTurns } from "./apiRoutes.ts";
import {
  consolePartitionQuery,
  consoleProjectQuery,
  consoleTenantQuery,
} from "./consoleQuery.ts";
import {
  contextRunReadingsPageRows,
  contextRunReadingsPaged,
  contextRunTurnsPageRows,
  contextRunTurnsPaged,
} from "./contextRun.ts";
import { contextSessionPaged } from "./contextSession.ts";
import type { SessionContextMark } from "./contextSession.ts";
import { apiThreadContextAt } from "./threadHome.ts";
import type { ThreadHome } from "./threadHome.ts";

export function runTurnsQuery(
  partition: PartitionIdentity,
  execution: string,
  attempt: string,
  recorded: number,
) {
  return consoleProjectQuery(
    partition,
    "Execution",
    `${execution}/attempts/${attempt}/turns@${String(recorded)}`,
    (ports) =>
      contextRunTurnsPaged((after) =>
        apiRunTurns(ports, partition, execution, attempt, {
          after,
          limit: contextRunTurnsPageRows,
        }),
      ),
  );
}

export function runContextQuery(
  partition: PartitionIdentity,
  execution: string,
  attempt: string,
  recorded: number,
) {
  return consoleProjectQuery(
    partition,
    "Execution",
    `${execution}/attempts/${attempt}/context@${String(recorded)}`,
    (ports) =>
      contextRunReadingsPaged((after) =>
        apiRunContext(ports, partition, execution, attempt, {
          after,
          limit: contextRunReadingsPageRows,
        }),
      ),
  );
}

export function threadContextQuery(
  home: ThreadHome,
  session: string,
  at: SessionContextMark,
) {
  const resource = `thread-context-${session}@${at.mark}`;
  const read = (ports: ApiPorts) =>
    contextSessionPaged(
      (after) =>
        apiThreadContextAt(ports, home, session, {
          after,
          limit: sessionContextPageTurnsMax,
        }),
      at.newest,
    );
  return home.scope === "Project"
    ? consolePartitionQuery(home.partition, resource, read)
    : consoleTenantQuery(home.tenant, resource, read);
}
