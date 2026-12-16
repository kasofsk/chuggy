import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type {
  ExecutionResponse,
  ExecutionSummary,
} from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy } from "../../core/copy.ts";
import {
  approvalAnsweredLine,
  approvalHappened,
  approvalStandingOf,
} from "../../core/evaluationApprovals.ts";
import { sinceFigure } from "../../core/figures.ts";
import { creatorLabel } from "../../core/labels.ts";
import { runReasonOf } from "../../core/runReason.ts";
import { useCreatorNames } from "../creatorNames.ts";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Figure } from "../ui/Figure.tsx";
import { Identity } from "../ui/Identity.tsx";

type ApprovalAnswered = NonNullable<
  NonNullable<ExecutionResponse["result"]>["approval"]
>;

function ApprovalAnsweredBy(props: {
  readonly partition: PartitionIdentity;
  readonly read: ExecutionResponse;
  readonly answered: ApprovalAnswered;
}): ReactNode {
  const text = useCopyText();
  const names = useCreatorNames(props.partition);
  const line = approvalAnsweredLine(props.read);
  if (line === undefined) return null;
  return (
    <>
      {text(line)}{" "}
      <Identity label={creatorLabel(props.answered.principal, names)} />
    </>
  );
}

function ticketRunApprovalUnanswered(read: ExecutionResponse): Copy {
  return approvalStandingOf(read) === "Withdrawn"
    ? { id: "ticket-approval-withdrawn" }
    : { id: "ticket-approval-waiting" };
}

export function TicketRunApprovalLine(props: {
  readonly partition: PartitionIdentity;
  readonly read: ExecutionResponse;
}): ReactNode {
  const text = useCopyText();
  const answered = props.read.result?.approval;
  if (answered === undefined)
    return text(ticketRunApprovalUnanswered(props.read));
  const said =
    answered.feedback === undefined
      ? undefined
      : runReasonOf(answered.feedback)?.line;
  return (
    <>
      <ApprovalAnsweredBy
        partition={props.partition}
        read={props.read}
        answered={answered}
      />
      {said === undefined ? null : ` · ${said}`}
    </>
  );
}

export function TicketRunApprovalTime(props: {
  readonly execution: ExecutionSummary;
  readonly nowMs: number;
}): ReactNode {
  const { at, happened } = approvalHappened(props.execution);
  return (
    <span className="ticket-run-time">
      <span className="ticket-run-time-main">
        <Figure figure={sinceFigure(at, props.nowMs, happened)} />
      </span>
    </span>
  );
}

export function TicketRunApprovalSummary(props: {
  readonly partition: PartitionIdentity;
  readonly read: ExecutionResponse;
  readonly nowMs: number;
}): ReactNode {
  const text = useCopyText();
  const answered = props.read.result?.approval;
  if (answered === undefined)
    return <EmptyState label={text(ticketRunApprovalUnanswered(props.read))} />;
  return (
    <div className="grid gap-2">
      <p className="ticket-run-meta">
        <span>
          <ApprovalAnsweredBy
            partition={props.partition}
            read={props.read}
            answered={answered}
          />
        </span>
        <Figure
          figure={sinceFigure(answered.answeredAt, props.nowMs, {
            id: "figures-happened-answered",
          })}
        />
      </p>
      {answered.feedback === undefined ? null : (
        <p className="whitespace-pre-wrap">{answered.feedback}</p>
      )}
    </div>
  );
}
