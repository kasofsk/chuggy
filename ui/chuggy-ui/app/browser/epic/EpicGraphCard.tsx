import { useRef } from "react";
import type { KeyboardEvent, PointerEvent, ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { EpicGraphTicket } from "../../core/epicGraph.ts";
import { epicGraphTitledOf } from "../../core/epicGraphLayers.ts";
import type { LandingQueuePlace } from "../../core/landingQueues.ts";
import { ticketStateLabelOf } from "../../core/ticketHeader.ts";
import { LandingQueueChip } from "../ticket/LandingQueueChip.tsx";
import { TicketStateLabel } from "../ticket/TicketStateLabel.tsx";

import "./epicGraph.css";
import { Tooltip } from "../ui/Tooltip.tsx";

export interface EpicGraphPort {
  readonly ticket: number;
  readonly met: boolean;
  readonly lit: boolean;
}

export type EpicGraphPreviewBy = "pointer" | "focus";

export type EpicGraphPreviewed = (
  ticket: number,
  previewed: boolean,
  by: EpicGraphPreviewBy,
) => void;

export interface EpicGraphCardDrawn {
  readonly selected: boolean;
  readonly dimmed: boolean;
  readonly step: number | undefined;
  readonly goal: boolean;
  readonly kickerHidden: boolean;
}

function EpicGraphCardPorts(props: {
  readonly ports: readonly EpicGraphPort[];
}): ReactNode {
  if (props.ports.length === 0) return null;
  return (
    <span className="epic-card-ports" aria-hidden="true">
      {props.ports.map((port) => (
        <span
          key={port.ticket}
          className="epic-card-port"
          data-ticket={port.ticket}
          data-met={port.met ? "" : undefined}
          data-lit={port.lit ? "" : undefined}
        />
      ))}
    </span>
  );
}

function EpicGraphCardHead(props: {
  readonly ticket: EpicGraphTicket;
  readonly kicker: string | undefined;
  readonly place: LandingQueuePlace | undefined;
}): ReactNode {
  const text = useCopyText();
  const { node, standing } = props.ticket;
  return (
    <span className="epic-card-head">
      <span className="epic-card-mark">
        <TicketStateLabel standing={standing} size="small" compact />
      </span>
      <span className="epic-card-number">{String(node.ticket)}</span>
      {props.kicker === undefined ? null : (
        <span className="epic-card-kicker">{props.kicker}</span>
      )}
      {node.member ? null : (
        <span className="epic-card-outside">
          {text({ id: "epics-card-outside-tag" })}
        </span>
      )}
      <LandingQueueChip place={props.place} inLink />
    </span>
  );
}

function useEpicGraphCardHandlers(
  ticket: number,
  onSelect: (ticket: number) => void,
  onPreview: EpicGraphPreviewed,
) {
  const pressed = useRef(false);
  const pointed = (previewed: boolean) => (event: PointerEvent) => {
    if (event.pointerType === "touch") return;
    onPreview(ticket, previewed, "pointer");
  };
  return {
    onClick: () => {
      onSelect(ticket);
    },
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key !== "Enter") return;
      event.preventDefault();
      onSelect(ticket);
    },
    onPointerEnter: pointed(true),
    onPointerLeave: pointed(false),
    onPointerDown: () => {
      pressed.current = true;
    },
    onPointerUp: () => {
      pressed.current = false;
    },
    onFocus: () => {
      if (pressed.current) pressed.current = false;
      else onPreview(ticket, true, "focus");
    },
    onBlur: () => {
      pressed.current = false;
      onPreview(ticket, false, "focus");
    },
  };
}

function EpicGraphCardFoot(props: {
  readonly drawn: EpicGraphCardDrawn;
  readonly done: number;
  readonly count: number;
}): ReactNode {
  const text = useCopyText();
  const { drawn, done, count } = props;
  return (
    <>
      {drawn.goal ? (
        <span className="epic-card-goal">
          {text({ id: "epics-graph-done", args: { done, count } })}
        </span>
      ) : null}
      {drawn.step === undefined ? null : (
        <span className="epic-card-step" aria-hidden="true">
          {drawn.step}
        </span>
      )}
    </>
  );
}

export function EpicGraphCard(props: {
  readonly ticket: EpicGraphTicket;
  readonly ports: readonly EpicGraphPort[];
  readonly drawn: EpicGraphCardDrawn;
  readonly place: LandingQueuePlace | undefined;
  readonly onSelect: (ticket: number) => void;
  readonly onPreview: EpicGraphPreviewed;
}): ReactNode {
  const text = useCopyText();
  const handlers = useEpicGraphCardHandlers(
    props.ticket.node.ticket,
    props.onSelect,
    props.onPreview,
  );
  const { node, standing } = props.ticket;
  const { drawn } = props;
  const label = ticketStateLabelOf(standing);
  const title = node.title ?? text({ id: "epics-card-untitled" });
  const titled = epicGraphTitledOf(title);
  const kicker = drawn.kickerHidden ? undefined : titled.kicker;
  const ticket = String(node.ticket);
  const met = props.ports.filter((port) => port.met).length;
  return (
    <div
      className="epic-card"
      data-ticket={node.ticket}
      data-member={node.member ? "" : undefined}
      data-outside={node.member ? undefined : ""}
      data-tone={label.tone}
      data-standing={standing}
      data-dim={drawn.dimmed ? "" : undefined}
      data-step={drawn.step}
      data-goal={drawn.goal ? "" : undefined}
    >
      <Tooltip trigger="control" text={title}>
        <button
          type="button"
          className="epic-card-button"
          aria-pressed={drawn.selected}
          aria-label={text({
            id: node.member ? "epics-card" : "epics-card-outside",
            args: {
              ticket,
              title,
              state: text(label.word),
              done: met,
              count: props.ports.length,
            },
          })}
          {...handlers}
        >
          <EpicGraphCardPorts ports={props.ports} />
          <EpicGraphCardHead
            ticket={props.ticket}
            kicker={kicker}
            place={props.place}
          />
          <span className="epic-card-title">{titled.rest}</span>
          <EpicGraphCardFoot
            drawn={drawn}
            done={met}
            count={props.ports.length}
          />
        </button>
      </Tooltip>
    </div>
  );
}
