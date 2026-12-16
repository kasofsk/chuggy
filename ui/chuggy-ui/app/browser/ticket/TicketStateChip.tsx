import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { TicketPhase } from "../../../../../src/contract/rosters.ts";
import { ticketStateLabelOf } from "../../core/ticketHeader.ts";
import type { TicketListStanding } from "../../core/ticketListView.ts";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { TicketStateLabel } from "./TicketStateLabel.tsx";

import "../ProjectTable.css";

export interface TicketStateDispatch {
  readonly busy: boolean;
  readonly offline: boolean;
  readonly press: () => void;
}

export function TicketStateChip(props: {
  readonly ticket: number;
  readonly standing: TicketListStanding;
  readonly dispatch?: TicketStateDispatch | undefined;
}): ReactNode {
  const { standing, dispatch } = props;
  const text = useCopyText();
  const label = <TicketStateLabel standing={standing} size="regular" />;
  if (dispatch !== undefined)
    return (
      <button
        type="button"
        className="ticket-list-standing"
        data-standing={standing}
        aria-label={text({
          id: "ticket-dispatch-aria-label",
          args: { number: String(props.ticket) },
        })}
        aria-busy={dispatch.busy || undefined}
        disabled={dispatch.busy || dispatch.offline}
        onClick={dispatch.press}
      >
        {label}
      </button>
    );
  return (
    <span className="ticket-list-standing" data-standing={standing}>
      {label}
    </span>
  );
}

export function dependencyStandingOf(
  phase: TicketPhase,
  pending?: TicketListStanding,
): TicketListStanding {
  return phase === "Pending" ? (pending ?? "Blocked") : phase;
}

export function TicketDependencyChip(props: {
  readonly ticket: number;
  readonly standing: TicketListStanding;
}): ReactNode {
  const text = useCopyText();
  const label = ticketStateLabelOf(props.standing);
  return (
    <Tooltip trigger="abbreviation" text={text(label.word)}>
      <span className="ticket-dependency" data-standing={props.standing}>
        <StatusBadge tone={label.tone} size="small">
          {`#${String(props.ticket)}`}
        </StatusBadge>
      </span>
    </Tooltip>
  );
}

export function TicketStateCount(props: {
  readonly standing: TicketListStanding;
  readonly count: number;
  readonly pressed: boolean;
  readonly dimmed: boolean;
  readonly compact: boolean;
  readonly onPress: () => void;
}): ReactNode {
  const text = useCopyText();
  const label = ticketStateLabelOf(props.standing);
  const word = text(label.word);
  return (
    <Tooltip trigger="control" text={props.compact ? word : undefined}>
      <button
        type="button"
        className="ticket-state-count"
        data-standing={props.standing}
        data-dimmed={props.dimmed || undefined}
        aria-pressed={props.pressed}
        onClick={props.onPress}
      >
        <span className="ticket-state-count-face" aria-hidden="true">
          <StatusBadge
            tone={label.tone}
            size="regular"
            compact={props.compact}
            figure={String(props.count)}
          >
            {word}
          </StatusBadge>
        </span>
        <span className="visually-hidden">
          {text({
            id: "project-table-state-count",
            args: { state: word, count: props.count },
          })}
        </span>
      </button>
    </Tooltip>
  );
}
