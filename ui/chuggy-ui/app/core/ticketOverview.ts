import type {
  DraftResponse,
  ExecutionSummary,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import type { TicketPhase } from "../../../../src/contract/rosters.ts";
import type { Copy } from "./copy.ts";
import { durationFigure } from "./figures.ts";
import type { Figure } from "./figures.ts";
import { branchName } from "./labels.ts";
import { runTimeOf } from "./runTotals.ts";
import { draftReleaseOf } from "./ticketEdit.ts";
import type { TicketLanding } from "./ticketLandings.ts";

export interface TicketOverviewBranch {
  readonly branch: string;
  readonly target: string | undefined;
}

export function ticketOverviewBranchOf(
  ticket: Pick<TicketResponse, "brief">,
  landings: readonly TicketLanding[],
): TicketOverviewBranch | undefined {
  const brief = ticket.brief;
  if (brief?.branch === undefined) return undefined;
  const finalization = brief.finalization;
  const newest = landings.at(-1)?.detail;
  const target =
    finalization?.kind === "None"
      ? undefined
      : (finalization?.target ?? newest?.proposal?.base ?? newest?.targetRef);
  return {
    branch: branchName(brief.branch),
    target: target === undefined ? undefined : branchName(target),
  };
}

function ticketOverviewLive(row: ExecutionSummary): boolean {
  return row.status !== "Terminal" && row.status !== "Cancelled";
}

export function ticketOverviewRunning(
  executions: readonly ExecutionSummary[],
): boolean {
  return executions.some(ticketOverviewLive);
}

export interface TicketOverviewRunTime {
  readonly ran: Figure;
  readonly waited: Figure;
}

export function ticketOverviewRunTime(
  executions: readonly ExecutionSummary[],
  nowMs: number,
): TicketOverviewRunTime | undefined {
  if (executions.length === 0) return undefined;
  const time = runTimeOf(executions, nowMs);
  return {
    ran:
      time.ranMs === undefined
        ? { kind: "Absent", why: { id: "figures-absent-waiting" } }
        : durationFigure(time.ranMs),
    waited: durationFigure(time.waitedMs),
  };
}

export interface TicketOverviewDependency {
  readonly ticket: number;
  readonly phase: TicketPhase;
}

export function ticketOverviewDependenciesOf(
  ticket: TicketResponse,
): readonly TicketOverviewDependency[] {
  return (ticket.dependencies ?? []).map((number) => ({
    ticket: number,
    phase: ticket.revokedDependencies.includes(number)
      ? "Revoked"
      : (ticket.openDependencies.find((open) => open.ticket === number)
          ?.phase ?? "Done"),
  }));
}

export function ticketOverviewUnreleased(
  draft: DraftResponse,
): Copy | undefined {
  const release = draftReleaseOf(draft);
  if (release.release !== "Ahead") return undefined;
  const count = release.current - release.released;
  return { id: "ticket-overview-unreleased-count", args: { count } };
}
