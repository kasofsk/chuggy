import type { MouseEvent, ReactNode } from "react";

import { phaseLabel } from "../../core/codeLabels.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { phaseTone } from "../../core/tones.ts";
import { StatusBadge } from "./StatusBadge.tsx";
import { useTicketReferenceHeld } from "./ticketReferenceHeld.tsx";
import type { TicketReferenceHeld } from "./ticketReferenceHeld.tsx";

import "./TicketReference.css";

function ticketReferenceWord(ticket: number): string {
  return `#${String(ticket)}`;
}

function ticketReferenceTaken(event: MouseEvent): boolean {
  return (
    event.button === 0 &&
    !event.metaKey &&
    !event.ctrlKey &&
    !event.shiftKey &&
    !event.altKey
  );
}

function TicketReferenceChip(props: {
  readonly ticket: number;
  readonly title: string | undefined;
  readonly held: TicketReferenceHeld;
}): ReactNode {
  const ticket = props.ticket;
  const facts = props.held.factsOf(ticket);
  const title = props.title ?? facts?.title;
  const tone = facts === undefined ? "neutral" : phaseTone(facts.phase);
  const text = useCopyText();
  return (
    <a
      href={props.held.hrefOf(ticket)}
      className="ticket-reference"
      onClick={(event) => {
        if (!ticketReferenceTaken(event)) return;
        event.preventDefault();
        props.held.open(ticket);
      }}
    >
      <StatusBadge tone={tone} size="small">
        <span className="num">{ticketReferenceWord(ticket)}</span>
        {title === undefined ? null : (
          <>
            {" "}
            <span className="ticket-reference-title">{title}</span>
          </>
        )}
        {facts === undefined ? null : (
          <span className="visually-hidden">
            {text(phaseLabel(facts.phase))}
          </span>
        )}
      </StatusBadge>
    </a>
  );
}

export function TicketReference(props: {
  readonly ticket: number;
  readonly title?: string | undefined;
}): ReactNode {
  const held = useTicketReferenceHeld();
  if (held === undefined) {
    const word = (
      <span className="num">{ticketReferenceWord(props.ticket)}</span>
    );
    return props.title === undefined ? (
      word
    ) : (
      <span>
        {word} {props.title}
      </span>
    );
  }
  return (
    <TicketReferenceChip
      ticket={props.ticket}
      title={props.title}
      held={held}
    />
  );
}
