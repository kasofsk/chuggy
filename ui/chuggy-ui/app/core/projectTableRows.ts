import type { ProjectTicket } from "../../../../src/contract/responses.ts";
import type { TicketPhase } from "../../../../src/contract/rosters.ts";

import type { Copy } from "./copy.ts";
import { setVerdict } from "./ticketLedger.ts";
import { ticketTaker } from "./ticketOffers.ts";
import type { SetVerdict } from "./ticketLedger.ts";
import { ticketBadgeLabel } from "./ticketSections.ts";
import type { UpNextOpenDependency } from "./upNextOrder.ts";

export interface ProjectTableRow {
  readonly ticket: number;
  readonly title: string | undefined;
  readonly repository: string | undefined;
  readonly creator: string | undefined;
  readonly owner: string | undefined;
  readonly phase: TicketPhase;
  readonly sequence: number;
  readonly badge: Copy | undefined;
  readonly executionVerdict: SetVerdict | undefined;
  readonly activityAt: string;
  readonly openDependencies: readonly UpNextOpenDependency[];
  readonly revokedDependencies: readonly number[];
  readonly epics?: ProjectTicket["epics"] | undefined;
}

export function projectTableRowOwner(row: ProjectTableRow): string | undefined {
  return row.owner ?? row.creator;
}

function laterActivityAt(
  changedAt: string,
  executionAt: string | undefined,
): string {
  if (executionAt === undefined) return changedAt;
  return Date.parse(executionAt) > Date.parse(changedAt)
    ? executionAt
    : changedAt;
}

export function projectTableRow(ticket: ProjectTicket): ProjectTableRow {
  const execution = ticket.latestExecution;
  return {
    ticket: ticket.ticket,
    title: ticket.title,
    repository: ticket.repository,
    creator: ticket.creator,
    owner: ticketTaker(ticket),
    phase: ticket.phase,
    sequence: ticket.sequence,
    badge: ticketBadgeLabel(ticket.phase, ticket.escalation),
    executionVerdict:
      execution === undefined ? undefined : setVerdict([execution]),
    activityAt: laterActivityAt(
      ticket.changedAt,
      execution?.terminalAt ?? execution?.registeredAt,
    ),
    openDependencies: ticket.openDependencies,
    revokedDependencies: ticket.revokedDependencies,
    epics: ticket.epics,
  };
}
