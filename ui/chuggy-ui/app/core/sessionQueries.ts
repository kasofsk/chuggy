import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  ThreadResponse,
  ThreadsResponse,
} from "../../../../src/contract/responses.ts";
import { apiThread, apiThreads } from "./apiRoutes.ts";
import { consoleListQuery } from "./consoleQuery.ts";
import { sessionChangeSessionNamed } from "./sessionTranscript.ts";
import { threadUsagePaged } from "./threadCommands.ts";
import type { ThreadUsage } from "./threadCommands.ts";
import {
  projectListReread,
  projectListRereadNamed,
} from "./projectQueryKeys.ts";

export function threadsQuery(partition: PartitionIdentity) {
  return consoleListQuery(
    projectListReread<ThreadsResponse>(partition, "Session", "threads"),
    (ports) => apiThreads(ports, partition),
  );
}

export function threadQuery(partition: PartitionIdentity, session: string) {
  return consoleListQuery(
    projectListRereadNamed<ThreadResponse>(
      partition,
      "Session",
      `thread-${session}`,
      (change) => sessionChangeSessionNamed(change.resource) === session,
    ),
    (ports) => apiThread(ports, partition, session),
  );
}

export function threadUsageQuery(
  partition: PartitionIdentity,
  session: string,
) {
  return consoleListQuery(
    projectListRereadNamed<ThreadUsage>(
      partition,
      "Session",
      `thread-usage-${session}`,
      (change) => sessionChangeSessionNamed(change.resource) === session,
    ),
    (ports) =>
      threadUsagePaged((page) => apiThread(ports, partition, session, page)),
  );
}
