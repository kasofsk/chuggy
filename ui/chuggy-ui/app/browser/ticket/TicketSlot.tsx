import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { EscalationStep } from "../../core/codeLabels.ts";
import { settingsRoutes } from "../../core/settingsNav.ts";
import type {
  NeedsYouRun,
  ReasonAttempt,
  TicketSlot as Slot,
} from "../../core/ticketSituation.ts";
import { RunReasonText, useRunReason } from "../RunEvidence.tsx";
import { Chevron } from "../ui/Chevron.tsx";
import { TicketNow } from "./TicketNow.tsx";
import { TicketRunMarkDrawn } from "./TicketRunMark.tsx";
import { TicketRunLine } from "./TicketRuns.tsx";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy } from "../../core/copy.ts";

import "./ticket.css";

function needsYouStepLabel(step: EscalationStep): Copy {
  switch (step) {
    case "Runners":
      return { id: "ticket-situation-step-runners" };
    case "Repositories":
      return { id: "ticket-situation-step-repositories" };
  }
}

function NeedsYouStep(props: {
  readonly partition: PartitionIdentity;
  readonly step: EscalationStep | undefined;
}): ReactNode {
  const text = useCopyText();
  if (props.step === undefined) return null;
  return (
    <span className="ticket-card-where">
      <Link
        to={
          props.step === "Runners"
            ? settingsRoutes.project.myRunner
            : settingsRoutes.project.repositories
        }
        params={props.partition}
      >
        {text(needsYouStepLabel(props.step))}
      </Link>
    </span>
  );
}

function NeedsYouReason(props: {
  readonly partition: PartitionIdentity;
  readonly reason: ReasonAttempt;
}): ReactNode {
  const reason = useRunReason(
    props.partition,
    props.reason.execution,
    props.reason.attempt,
  );
  return reason === undefined ? null : (
    <>
      <p className="ticket-card-reason">{reason.line}</p>
      <RunReasonText
        partition={props.partition}
        execution={props.reason.execution}
        attempt={props.reason.attempt}
      />
    </>
  );
}

function NeedsYouRunLine(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly run: NeedsYouRun;
  readonly reasoned: boolean;
}): ReactNode {
  const text = useCopyText();
  const step = props.run.step ?? text({ id: "ticket-term-run" });
  return (
    <p className="ticket-card-line">
      {props.reasoned ? null : (
        <TicketRunLine
          partition={props.partition}
          execution={props.run.execution}
        />
      )}{" "}
      <Link
        to="/$tenant/$project/tickets/$ticket/runs/$task"
        params={{
          ...props.partition,
          ticket: String(props.ticket),
          task: String(props.run.task),
        }}
        className="ticket-card-link"
      >
        {text({ id: "ticket-situation-read-the", args: { step } })}
        <Chevron className="ticket-card-chevron" />
      </Link>
    </p>
  );
}

function Awaiting(props: {
  readonly slot: Extract<Slot, { slot: "Awaiting" }>;
  readonly approvals: ReactNode;
}): ReactNode {
  const text = useCopyText();
  return (
    <section
      className="ticket-card"
      data-tone="parked"
      aria-label={text({ id: "ticket-awaiting-aria-label" })}
      role="status"
    >
      <div className="ticket-card-head">
        <TicketRunMarkDrawn mark="Alert" tone="parked" />
        <strong className="ticket-card-title">{props.slot.detail}</strong>
      </div>
      {props.approvals}
    </section>
  );
}

function NeedsYou(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly slot: Extract<Slot, { slot: "NeedsYou" }>;
  readonly overrides: ReactNode;
  readonly approvals: ReactNode;
}): ReactNode {
  const { slot } = props;
  const text = useCopyText();
  return (
    <section
      className="ticket-card"
      data-tone="parked"
      aria-label={text({ id: "ticket-needs-you-aria-label" })}
      role="status"
    >
      <div className="ticket-card-head">
        <TicketRunMarkDrawn mark="Alert" tone="parked" />
        <strong className="ticket-card-title">{slot.detail}</strong>
        {slot.where === undefined ? null : (
          <span className="ticket-card-where">{slot.where}</span>
        )}
        <NeedsYouStep partition={props.partition} step={slot.step} />
      </div>
      {slot.reason === undefined ? null : (
        <NeedsYouReason partition={props.partition} reason={slot.reason} />
      )}
      {slot.run === undefined ? null : (
        <NeedsYouRunLine
          partition={props.partition}
          ticket={props.ticket}
          run={slot.run}
          reasoned={slot.reason !== undefined}
        />
      )}
      {slot.more === undefined ? null : (
        <p className="ticket-card-more">{slot.more}</p>
      )}
      {props.approvals}
      {props.overrides}
    </section>
  );
}

export function TicketSlot(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly slot: Slot;
  readonly overrides?: ReactNode;
  readonly approvals?: ReactNode;
  readonly nowMs: number;
}): ReactNode {
  const slot = props.slot;
  switch (slot.slot) {
    case "NeedsYou":
      return (
        <NeedsYou
          partition={props.partition}
          ticket={props.ticket}
          slot={slot}
          overrides={props.overrides}
          approvals={props.approvals}
        />
      );
    case "Awaiting":
      return <Awaiting slot={slot} approvals={props.approvals} />;
    case "Now":
      return (
        <TicketNow
          partition={props.partition}
          ticket={props.ticket}
          running={slot.running}
          nowMs={props.nowMs}
        />
      );
    case "Nothing":
      return null;
  }
}
