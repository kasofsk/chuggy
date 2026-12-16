import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { TicketLandingsResponse } from "../../../../src/contract/responses.ts";
import type { ApiPorts, ApiResult } from "./apiRequest.ts";
import {
  apiDraft,
  apiInbox,
  apiLandingQueues,
  apiProject,
  apiTicket,
  apiTicketActionReach,
  apiTicketDispatchView,
  apiTicketLandings,
  apiTicketNativeActions,
} from "./apiRoutes.ts";
import { inboxList, inboxPage, inboxRowsRead } from "./inboxList.ts";
import { landingQueuesList, landingQueuesPolledMs } from "./landingQueues.ts";
import { consoleListQuery, consoleProjectQuery } from "./consoleQuery.ts";
import type { ConsoleQueryKept } from "./consoleQuery.ts";
import type { DispatchViewResponse } from "../../../../src/contract/responses.ts";
import {
  projectListReread,
  projectListRereadNamed,
} from "./projectQueryKeys.ts";
import type { ProjectList } from "./projectQueryKeys.ts";
import {
  ticketFilterList,
  ticketFilterPage,
  ticketFilterReadsCount,
} from "./projectTableFilters.ts";
import type { TicketListAsk } from "./projectTableFilters.ts";
import { projectTicketRowsRead } from "./projectTicketPages.ts";
import type { ProjectTicketRows } from "./projectTicketPages.ts";
import {
  ticketDeliveryPolledMs,
  ticketDeliveryResource,
} from "./ticketDelivery.ts";
import {
  ticketLandingsListName,
  ticketLandingsPolledMs,
} from "./ticketLandings.ts";

export function ticketDispatchList(
  partition: PartitionIdentity,
  ticket: number,
): ProjectList<DispatchViewResponse> {
  return projectListReread<DispatchViewResponse>(
    partition,
    "Ticket",
    `dispatch:${String(ticket)}`,
  );
}

export function ticketQuery(
  partition: PartitionIdentity,
  ticket: number,
  kept: ConsoleQueryKept = "Read",
) {
  return consoleProjectQuery(
    partition,
    "Ticket",
    String(ticket),
    (ports) => apiTicket(ports, partition, ticket),
    undefined,
    kept,
  );
}

export function draftQuery(
  partition: PartitionIdentity,
  ticket: number,
  kept: ConsoleQueryKept = "Read",
) {
  return consoleProjectQuery(
    partition,
    "Draft",
    String(ticket),
    (ports) => apiDraft(ports, partition, ticket),
    undefined,
    kept,
  );
}

export function ticketNativeActionsQuery(
  partition: PartitionIdentity,
  ticket: number,
) {
  return consoleProjectQuery(
    partition,
    "NativeAction",
    String(ticket),
    (ports) => apiTicketNativeActions(ports, partition, ticket),
  );
}

export function ticketDeliveryQuery(
  partition: PartitionIdentity,
  ticket: number,
) {
  return consoleProjectQuery(
    partition,
    "Ticket",
    ticketDeliveryResource(ticket),
    (ports) => apiTicketActionReach(ports, partition, ticket),
    ticketDeliveryPolledMs,
  );
}

export function ticketDispatchQuery(
  partition: PartitionIdentity,
  ticket: number,
) {
  return consoleListQuery(ticketDispatchList(partition, ticket), (ports) =>
    apiTicketDispatchView(ports, partition, ticket),
  );
}

export function ticketLandingsQuery(
  partition: PartitionIdentity,
  ticket: number,
) {
  return consoleListQuery(
    projectListRereadNamed<TicketLandingsResponse>(
      partition,
      "Ticket",
      ticketLandingsListName(ticket),
      (change) => change.resource === String(ticket),
    ),
    (ports) => apiTicketLandings(ports, partition, ticket),
    ticketLandingsPolledMs,
  );
}

export function landingQueuesQuery(partition: PartitionIdentity) {
  return consoleListQuery(
    landingQueuesList(partition),
    (ports) => apiLandingQueues(ports, partition),
    landingQueuesPolledMs,
  );
}

function ticketRowsRead(
  held: ProjectTicketRows | undefined,
  ports: ApiPorts,
  partition: PartitionIdentity,
  ask: TicketListAsk,
): Promise<ApiResult<ProjectTicketRows>> {
  return projectTicketRowsRead(
    held,
    (cursor, read) =>
      apiProject(ports, partition, ticketFilterPage(ask, { read, cursor })),
    ticketFilterReadsCount(ask),
  );
}

export function ticketRowsQuery(
  partition: PartitionIdentity,
  ask: TicketListAsk,
) {
  return consoleListQuery(
    ticketFilterList(partition, ask),
    (ports, _signal, held) => ticketRowsRead(held, ports, partition, ask),
  );
}

export function inboxQuery(partition: PartitionIdentity) {
  return consoleListQuery(inboxList(partition), (ports, _signal, held) =>
    inboxRowsRead(held, (cursor) =>
      apiInbox(ports, partition, inboxPage(cursor)),
    ),
  );
}
