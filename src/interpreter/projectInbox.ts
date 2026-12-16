import { inboxPhases } from "../contract/http.ts";
import type { Phase } from "../domain/phase.ts";
import type { AuthorizedResult } from "./authorizedProject.ts";
import {
  projectPageLimitMax,
  ticketsWithLatestExecutions,
  type ProjectNativeAction,
  type ProjectNativeActionAsked,
  type TicketActivityPosition,
  type TicketResource,
} from "./nativeWeb.ts";
import type { OperationalReadStore } from "./operationsView.ts";
import type { AccessTokenVia } from "./operationInbox.ts";
import type { SessionId } from "./agentSession.ts";
import {
  nativeActionCallerOf,
  nativeActionsAnswerable,
} from "./nativeActionAnswer.ts";
import { evaluationApprovalsChangesRead } from "./evaluationApprovalChanges.ts";
import type { HandoffContentPort } from "./finalizerPreparation.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";

export interface InboxReadQuery {
  readonly phases: readonly Phase[];
  readonly after?: TicketActivityPosition;
  readonly limit: number;
}

export interface InboxReadPage {
  readonly count: number;
  readonly tickets: readonly TicketResource[];
  readonly actions: readonly ProjectNativeActionAsked[];
  readonly nextAfter?: TicketActivityPosition;
}

export interface InboxReadStore {
  inbox(partition: Partition, query: InboxReadQuery): Promise<InboxReadPage>;
}

export interface ProjectInboxQuery {
  readonly after?: TicketActivityPosition;
  readonly limit: number;
}

export interface ProjectInboxEntry {
  readonly ticket: TicketResource;
  readonly actions: readonly ProjectNativeAction[];
}

export interface ProjectInboxPage {
  readonly entries: readonly ProjectInboxEntry[];
  readonly count: number;
  readonly nextAfter?: TicketActivityPosition;
}

export interface ProjectInbox {
  read(
    principal: Principal,
    partition: Partition,
    query: ProjectInboxQuery,
    viaSession?: SessionId,
    viaToken?: AccessTokenVia,
  ): Promise<AuthorizedResult<ProjectInboxPage>>;
}

export interface ProjectInboxPorts {
  readonly store: InboxReadStore;
  readonly operationalReads: Pick<
    OperationalReadStore,
    "ticketLatestExecutions"
  >;
  readonly handoffs?: HandoffContentPort;
}

function checkedProjectInboxQuery(query: ProjectInboxQuery): ProjectInboxQuery {
  if (
    !Number.isSafeInteger(query.limit) ||
    query.limit < 1 ||
    query.limit > projectPageLimitMax
  )
    throw new RangeError(
      `inbox page limit must be between 1 and ${String(projectPageLimitMax)}`,
    );
  if (
    query.after !== undefined &&
    (!Number.isSafeInteger(query.after.sequence) || query.after.sequence < 0)
  )
    throw new RangeError("inbox cursor sequence is invalid");
  return query;
}

function projectInboxEntries(
  tickets: readonly TicketResource[],
  actions: readonly ProjectNativeAction[],
): readonly ProjectInboxEntry[] {
  return tickets.map((ticket) => ({
    ticket,
    actions: actions.filter((action) => action.ticket === ticket.ticket),
  }));
}

export function projectInbox(
  access: ProjectAccess,
  ports: ProjectInboxPorts,
): ProjectInbox {
  return {
    read: async (principal, partition, query, viaSession, viaToken) => {
      const asked = checkedProjectInboxQuery(query);
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { result: "NotFound" };
      const page = await ports.store.inbox(partition, {
        phases: inboxPhases,
        ...(asked.after === undefined ? {} : { after: asked.after }),
        limit: asked.limit,
      });
      if (
        page.tickets.length > asked.limit ||
        new Set(page.tickets.map((ticket) => ticket.ticket)).size !==
          page.tickets.length
      )
        throw new Error("inbox: a page holds a ticket twice or past its limit");
      const tickets = await ticketsWithLatestExecutions(
        ports.operationalReads,
        partition,
        page.tickets,
        principal,
      );
      const actions = await nativeActionsAnswerable(
        access,
        nativeActionCallerOf(principal, viaSession, viaToken),
        partition,
        await evaluationApprovalsChangesRead(
          ports.handoffs,
          partition,
          page.actions,
        ),
      );
      return {
        result: "Authorized",
        value: {
          entries: projectInboxEntries(tickets, actions),
          count: page.count,
          ...(page.nextAfter === undefined
            ? {}
            : { nextAfter: page.nextAfter }),
        },
      };
    },
  };
}
