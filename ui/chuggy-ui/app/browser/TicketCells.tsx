import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { agoFigure } from "../core/figures.ts";
import type { ProjectTableRow } from "../core/projectTableRows.ts";
import { verdictTone } from "../core/tones.ts";
import { Figure } from "./ui/Figure.tsx";
import { StatusBadge } from "./ui/StatusBadge.tsx";

export const cellAbsent = "—";

export function TicketTitleWords(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly title: string | undefined;
}): ReactNode {
  const params = { ...props.partition, ticket: String(props.ticket) };
  return props.title === undefined ? (
    <span className="text-ink-3">{cellAbsent}</span>
  ) : (
    <Link to="/$tenant/$project/tickets/$ticket" params={params}>
      {props.title}
    </Link>
  );
}

export function TicketTitleNumber(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
}): ReactNode {
  const params = { ...props.partition, ticket: String(props.ticket) };
  return (
    <Link
      className="ticket-row-number"
      to="/$tenant/$project/tickets/$ticket"
      params={params}
    >
      {props.ticket}
    </Link>
  );
}

export function TicketRowExecutionCell(props: {
  readonly row: ProjectTableRow;
}): ReactNode {
  const verdict = props.row.executionVerdict;
  if (verdict === undefined)
    return <span className="text-ink-3">{cellAbsent}</span>;
  return (
    <StatusBadge tone={verdictTone(verdict)} size="small">
      {verdict}
    </StatusBadge>
  );
}

export function TicketActivity(props: {
  readonly activityAt: string | undefined;
  readonly nowMs: number;
}): ReactNode {
  return props.activityAt === undefined ? (
    cellAbsent
  ) : (
    <Figure figure={agoFigure(props.activityAt, props.nowMs)} />
  );
}
