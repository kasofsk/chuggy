import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { cycleLabel } from "../../core/ticketLedger.ts";
import type {
  TicketStepAddress,
  TicketStepBox,
  TicketStepColumn,
  TicketStepEvaluator,
  TicketStepLine,
  TicketStepPhase,
  TicketSteps,
} from "../../core/ticketSteps.ts";
import { Chevron } from "../ui/Chevron.tsx";
import { TicketRunMarkDrawn } from "./TicketRunMark.tsx";
import { TicketRunTime } from "./TicketRunTime.tsx";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy } from "../../core/copy.ts";

import "./ticket.css";

type TicketStepsParams = PartitionIdentity & { readonly ticket: string };

function TicketStepLink(props: {
  readonly address: TicketStepAddress;
  readonly params: TicketStepsParams;
  readonly className: string;
  readonly children: ReactNode;
}): ReactNode {
  const { address, params } = props;
  if (address?.to === "Run")
    return (
      <Link
        to="/$tenant/$project/tickets/$ticket/runs/$task"
        params={{ ...params, task: String(address.task) }}
        className={props.className}
      >
        {props.children}
      </Link>
    );
  if (address?.to === "Landing")
    return (
      <Link
        to="/$tenant/$project/tickets/$ticket/landing"
        params={params}
        className={props.className}
      >
        {props.children}
      </Link>
    );
  return <div className={props.className}>{props.children}</div>;
}

function TicketStepLineDrawn(props: {
  readonly line: TicketStepLine;
  readonly nowMs: number;
  readonly said?: boolean;
}): ReactNode {
  const { line } = props;
  if (line.line === "Words") return line.words;
  return (
    <TicketRunTime
      runs={line.runs}
      nowMs={props.nowMs}
      running={line.live && props.said !== false}
    />
  );
}

function TicketStepEvaluatorDrawn(props: {
  readonly evaluator: TicketStepEvaluator;
  readonly params: TicketStepsParams;
  readonly nowMs: number;
}): ReactNode {
  const { evaluator } = props;
  return (
    <li>
      <TicketStepLink
        address={evaluator.address}
        params={props.params}
        className="ticket-steps-evaluator"
      >
        <TicketRunMarkDrawn mark={evaluator.mark} tone={evaluator.tone} />
        <span className="ticket-steps-name">{evaluator.name}</span>
        <span className="ticket-steps-time">
          {evaluator.line === undefined ? null : (
            <TicketStepLineDrawn
              line={evaluator.line}
              nowMs={props.nowMs}
              said={false}
            />
          )}
        </span>
      </TicketStepLink>
    </li>
  );
}

function TicketStepBoxDrawn(props: {
  readonly box: TicketStepBox;
  readonly params: TicketStepsParams;
  readonly nowMs: number;
}): ReactNode {
  const { box } = props;
  return (
    <div className="ticket-steps-body">
      <TicketStepLink
        address={box.address}
        params={props.params}
        className="ticket-steps-box"
      >
        <span className="ticket-steps-mark">
          <TicketRunMarkDrawn mark={box.mark} tone={box.tone} />
        </span>
        <span className="ticket-steps-name">{box.name}</span>
        <span className="ticket-steps-line">
          <TicketStepLineDrawn line={box.line} nowMs={props.nowMs} />
        </span>
      </TicketStepLink>
      {box.evaluators.length === 0 ? null : (
        <ul className="ticket-steps-evaluators">
          {box.evaluators.map((evaluator) => (
            <TicketStepEvaluatorDrawn
              key={evaluator.name}
              evaluator={evaluator}
              params={props.params}
              nowMs={props.nowMs}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

function ticketStepsPhaseLabel(phase: TicketStepPhase): Copy {
  switch (phase) {
    case "Work":
      return { id: "ticket-steps-phase-work" };
    case "Evaluation":
      return { id: "ticket-steps-phase-evaluation" };
    case "Finalization":
      return { id: "ticket-steps-phase-finalization" };
  }
}

function TicketStepColumnDrawn(props: {
  readonly column: TicketStepColumn;
  readonly last: boolean;
  readonly params: TicketStepsParams;
  readonly nowMs: number;
}): ReactNode {
  const { column } = props;
  const text = useCopyText();
  return (
    <div
      role="group"
      aria-label={text(ticketStepsPhaseLabel(column.phase))}
      className="ticket-steps-column"
      data-edge={column.edge}
    >
      {column.boxes.map((box, index) => (
        <div
          key={`${box.name}/${String(index)}`}
          className="ticket-steps-cell"
          data-first={index === 0 ? "" : undefined}
        >
          {index === 0 ? (
            <p className="ticket-steps-phase">
              {text(ticketStepsPhaseLabel(column.phase))}
              {column.boxes.length > 1 ? (
                <span className="ticket-steps-order">
                  {text({ id: "ticket-steps-in-order" })}
                </span>
              ) : null}
            </p>
          ) : (
            <p className="ticket-steps-phase" aria-hidden="true" />
          )}
          <TicketStepBoxDrawn
            box={box}
            params={props.params}
            nowMs={props.nowMs}
          />
          {props.last && index === column.boxes.length - 1 ? null : (
            <span className="ticket-steps-next" aria-hidden="true">
              <Chevron className="ticket-steps-chevron" />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

export function TicketStepsDrawn(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly steps: TicketSteps;
  readonly nowMs: number;
}): ReactNode {
  const { steps } = props;
  const params = { ...props.partition, ticket: String(props.ticket) };
  const text = useCopyText();
  return (
    <section className="ticket-steps" aria-labelledby="ticket-steps-title">
      <header className="ticket-steps-head">
        <h2 id="ticket-steps-title">
          {steps.cycle === undefined
            ? text({ id: "ticket-steps-heading" })
            : text(cycleLabel(steps.cycle))}
        </h2>
        <span className="ticket-steps-aside">
          {steps.cycle === undefined
            ? text({ id: "ticket-steps-none-run-yet" })
            : steps.previous}
        </span>
        {steps.cycle === undefined ? null : (
          <Link
            to="/$tenant/$project/tickets/$ticket/runs"
            params={params}
            className="ticket-steps-all"
          >
            {text({ id: "ticket-all-runs" })}
            <Chevron className="ticket-steps-chevron" />
          </Link>
        )}
      </header>
      <div className="ticket-steps-grid">
        {steps.columns.map((column, index) => (
          <TicketStepColumnDrawn
            key={column.phase}
            column={column}
            last={index === steps.columns.length - 1}
            params={params}
            nowMs={props.nowMs}
          />
        ))}
      </div>
    </section>
  );
}
