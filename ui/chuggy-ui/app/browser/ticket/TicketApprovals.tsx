import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { CopyText } from "../../core/copy.ts";
import type {
  ApprovalApprovers,
  ApprovalAsked,
  ApprovalChangeDrawn,
  ApprovalChangesDrawn,
} from "../../core/evaluationApprovals.ts";
import { creatorLabel } from "../../core/labels.ts";
import {
  approvalAnswerSendable,
  approvalAnswerWith,
  approvalFeedbackClamped,
  nativeActionAnswerKey,
} from "../../core/nativeActionAnswers.ts";
import { ticketActionLabel } from "../../core/codeLabels.ts";
import { ticketActionSentence } from "../../core/ticketActions.ts";
import type { TicketAction } from "../../core/ticketActions.ts";
import { useCreatorNames } from "../creatorNames.ts";
import { ArtifactPreview } from "../ExecutionArtifacts.tsx";
import { Disclosure } from "../ui/Disclosure.tsx";
import { Button } from "../ui/Button.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { Dialog } from "../ui/Dialog.tsx";
import { Field, Fields } from "../ui/Fields.tsx";
import { Identity } from "../ui/Identity.tsx";
import { Input } from "../ui/Input.tsx";
import { Notice } from "../ui/Notice.tsx";

export function approvalQuestionName(
  asked: ApprovalAsked,
  text: CopyText,
): string {
  return text({
    id: "ticket-approval-question",
    args: { step: asked.step, cycle: String(asked.cycle) },
  });
}

export function ApprovalApproversDrawn(props: {
  readonly partition: PartitionIdentity;
  readonly approvers: ApprovalApprovers;
}): ReactNode {
  const text = useCopyText();
  const names = useCreatorNames(props.partition);
  const approvers = props.approvers;
  if (approvers.by === "Role") return text(approvers.role);
  return (
    <span className="flex flex-wrap gap-2">
      {approvers.people.map((person) => (
        <Identity key={person} label={creatorLabel(person, names)} />
      ))}
    </span>
  );
}

function ApprovalReject(props: {
  readonly offer: TicketAction;
  readonly typed: string;
  readonly busy: boolean;
  readonly onReject: (feedback: string) => void;
  readonly onCancel: () => void;
}): ReactNode {
  const text = useCopyText();
  const [feedback, setFeedback] = useState(props.typed);
  return (
    <Confirm
      question={text({ id: "ticket-approval-reject-question" })}
      confirm={text(ticketActionLabel("Reject"))}
      busy={props.busy}
      ready={approvalAnswerSendable("Reject", feedback)}
      onConfirm={() => {
        props.onReject(feedback);
      }}
      onCancel={props.onCancel}
    >
      <Input
        label={text({ id: "ticket-approval-feedback-label" })}
        placeholder={text({ id: "ticket-approval-feedback-placeholder" })}
        value={feedback}
        autoFocus
        onChange={(typed) => {
          setFeedback(approvalFeedbackClamped(typed));
        }}
      />
    </Confirm>
  );
}

export function ApprovalRejectDialog(props: {
  readonly offer: TicketAction;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onReject: (answer: TicketAction) => void;
}): ReactNode {
  const text = useCopyText();
  const [feedback, setFeedback] = useState("");
  const sendable = approvalAnswerSendable("Reject", feedback);
  return (
    <Dialog
      title={text({ id: "ticket-approval-reject-question" })}
      size="form"
      open={props.open}
      onOpenChange={props.onOpenChange}
      foot={
        <>
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              props.onOpenChange(false);
            }}
          >
            {text({ id: "ticket-cancel" })}
          </Button>
          <Button
            variant="danger"
            size="sm"
            disabled={!sendable}
            onClick={() => {
              props.onOpenChange(false);
              props.onReject(approvalAnswerWith(props.offer, feedback));
              setFeedback("");
            }}
          >
            {text(ticketActionLabel("Reject"))}
          </Button>
        </>
      }
    >
      <Input
        label={text({ id: "ticket-approval-feedback-label" })}
        placeholder={text({ id: "ticket-approval-feedback-placeholder" })}
        value={feedback}
        autoFocus
        onChange={(typed) => {
          setFeedback(approvalFeedbackClamped(typed));
        }}
      />
    </Dialog>
  );
}

function ApprovalAnswersDoes(props: {
  readonly answers: readonly TicketAction[];
  readonly idOf: (index: number) => string;
  readonly unsendable: boolean;
}): ReactNode {
  const text = useCopyText();
  return (
    <>
      {props.unsendable ? (
        <Notice
          tone="parked"
          inline
          role="status"
          detail={text({ id: "ticket-approval-note-unsendable" })}
        />
      ) : null}
      <Fields variant="inline">
        {props.answers.map((offer, index) => (
          <Field
            key={nativeActionAnswerKey(offer)}
            name={text(ticketActionLabel(offer.action))}
          >
            <span id={props.idOf(index)}>
              {text(ticketActionSentence(offer.action))}
            </span>
          </Field>
        ))}
      </Fields>
    </>
  );
}

export function ApprovalAnswers(props: {
  readonly answers: readonly TicketAction[];
  readonly busy: boolean;
  readonly onAnswer: (answer: TicketAction) => void;
}): ReactNode {
  const text = useCopyText();
  const [note, setNote] = useState("");
  const [rejecting, setRejecting] = useState(false);
  const reject = props.answers.find((offer) => offer.action === "Reject");
  const does = useId();
  const doesOf = (index: number): string => `${does}-${String(index)}`;
  const unsendable = props.answers.some(
    (offer) => offer !== reject && !approvalAnswerSendable(offer.action, note),
  );
  return (
    <div className="grid gap-2">
      <Input
        label={text({ id: "ticket-approval-note-label" })}
        placeholder={text({ id: "ticket-approval-note-placeholder" })}
        value={note}
        disabled={props.busy}
        onChange={(typed) => {
          setNote(approvalFeedbackClamped(typed));
        }}
      />
      <div className="flex gap-2 items-baseline">
        {props.answers.map((offer, index) => {
          const disabled =
            props.busy ||
            (offer !== reject && !approvalAnswerSendable(offer.action, note));
          return (
            <Button
              key={nativeActionAnswerKey(offer)}
              variant={offer === reject ? "quiet" : "primary"}
              size="sm"
              disabled={disabled}
              describedBy={doesOf(index)}
              {...(offer === reject ? { expanded: rejecting } : {})}
              onClick={() => {
                if (offer === reject) setRejecting(!rejecting);
                else props.onAnswer(approvalAnswerWith(offer, note));
              }}
            >
              {text(ticketActionLabel(offer.action))}
            </Button>
          );
        })}
      </div>
      <ApprovalAnswersDoes
        answers={props.answers}
        idOf={doesOf}
        unsendable={unsendable}
      />
      {reject === undefined || !rejecting ? null : (
        <ApprovalReject
          offer={reject}
          typed={note}
          busy={props.busy}
          onReject={(feedback) => {
            setRejecting(false);
            props.onAnswer(approvalAnswerWith(reject, feedback));
          }}
          onCancel={() => {
            setRejecting(false);
          }}
        />
      )}
    </div>
  );
}

function ApprovalWork(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly cycle: number;
  readonly work: number | undefined;
}): ReactNode {
  const text = useCopyText();
  if (props.work === undefined)
    return (
      <Link
        to="/$tenant/$project/tickets/$ticket/runs"
        params={{ ...props.partition, ticket: String(props.ticket) }}
      >
        {text({
          id: "ticket-approval-work-runs",
          args: { cycle: String(props.cycle) },
        })}
      </Link>
    );
  const params = {
    ...props.partition,
    ticket: String(props.ticket),
    task: String(props.work),
  };
  return (
    <span className="flex flex-wrap gap-3">
      <Link
        to="/$tenant/$project/tickets/$ticket/runs/$task"
        params={params}
        search={{ view: "Summary" }}
      >
        {text({ id: "ticket-approval-work-result" })}
      </Link>
      <Link
        to="/$tenant/$project/tickets/$ticket/runs/$task"
        params={params}
        search={{ view: "Details" }}
      >
        {text({ id: "ticket-approval-work-artifacts" })}
      </Link>
    </span>
  );
}

function ApprovalChangeRows(props: {
  readonly changes: readonly ApprovalChangeDrawn[];
}): ReactNode {
  const text = useCopyText();
  return (
    <ul className="grid gap-1 min-w-0">
      {props.changes.map((change) => (
        <li
          key={`${change.effect}/${change.subject}`}
          className={`flex gap-2 items-baseline min-w-0${change.destructive ? " text-tone-fail" : ""}`}
        >
          <span aria-hidden="true" className="shrink-0">
            {change.sign}
          </span>
          <span className="shrink-0">{text(change.word)}</span>
          <code className="min-w-0">{change.subject}</code>
        </li>
      ))}
    </ul>
  );
}

function ApprovalChanges(props: {
  readonly changes: ApprovalChangesDrawn;
}): ReactNode {
  const text = useCopyText();
  const [unfolded, setUnfolded] = useState(false);
  const changes = props.changes;
  if (changes.read === "Said") return text(changes.said);
  return (
    <div className="grid gap-1 min-w-0">
      <span className="flex flex-wrap gap-3">
        {changes.counts.map((count) => (
          <span key={count.word.id}>
            {text(count.word)} {String(count.count)}
          </span>
        ))}
      </span>
      <ApprovalChangeRows changes={changes.shown} />
      {changes.folded.length === 0 ? null : (
        <Disclosure
          open={unfolded}
          onOpenChange={setUnfolded}
          label={text({
            id: "ticket-approval-changes-more",
            args: { count: String(changes.folded.length) },
          })}
          look={{ variant: "quiet", size: "sm" }}
          chevron
        >
          <div>
            <ApprovalChangeRows changes={changes.folded} />
          </div>
        </Disclosure>
      )}
    </div>
  );
}

function ApprovalShown(props: {
  readonly partition: PartitionIdentity;
  readonly shown: NonNullable<ApprovalAsked["shown"]>;
}): ReactNode {
  const text = useCopyText();
  const [open, setOpen] = useState(false);
  const shown = props.shown;
  if (shown.shown === "Absent")
    return text({ id: "ticket-approval-shown-absent" });
  return (
    <Disclosure
      open={open}
      onOpenChange={setOpen}
      label={text({ id: "ticket-approval-shown-open" })}
      look={{ variant: "quiet", size: "sm" }}
      chevron
    >
      <div className="min-w-0 max-w-full overflow-x-auto">
        <ArtifactPreview
          partition={props.partition}
          execution={shown.execution}
          ordinal={shown.ordinal}
          name={shown.output}
        />
      </div>
    </Disclosure>
  );
}

function ApprovalQuestionAnswers(props: {
  readonly asked: ApprovalAsked;
  readonly busy: boolean;
  readonly onAnswer: (answer: TicketAction) => void;
}): ReactNode {
  const text = useCopyText();
  const { asked } = props;
  if (asked.answers.length === 0)
    return (
      <p className="text-ink-3">
        {text({ id: "ticket-approval-answers-waiting" })}
      </p>
    );
  return (
    <>
      {asked.withheld === undefined ? null : (
        <p className="text-ink-3">{text(asked.withheld)}</p>
      )}
      <ApprovalAnswers
        answers={asked.answers}
        busy={props.busy}
        onAnswer={props.onAnswer}
      />
    </>
  );
}

export function TicketApprovalQuestion(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly asked: ApprovalAsked;
  readonly busy: boolean;
  readonly onAnswer: (answer: TicketAction) => void;
}): ReactNode {
  const { asked } = props;
  const text = useCopyText();
  const name = approvalQuestionName(asked, text);
  return (
    <div role="group" aria-label={name} className="grid gap-2 min-w-0">
      <strong>{name}</strong>
      <Fields>
        <Field name={text({ id: "ticket-approval-who" })}>
          <span className="flex flex-wrap gap-x-2 items-baseline">
            <ApprovalApproversDrawn
              partition={props.partition}
              approvers={asked.approvers}
            />
            {asked.approversBecause === undefined ? null : (
              <span className="text-ink-3 text-sm">
                {text(asked.approversBecause)}
              </span>
            )}
          </span>
        </Field>
        <Field
          name={text({ id: "ticket-approval-instructions" })}
          absent={asked.instructions === undefined}
        >
          <span className="whitespace-pre-wrap">
            {asked.instructions ??
              text({ id: "ticket-approval-no-instructions" })}
          </span>
        </Field>
        {asked.changes === undefined ? null : (
          <Field name={text({ id: "ticket-approval-changes" })}>
            <ApprovalChanges changes={asked.changes} />
          </Field>
        )}
        {asked.shown === undefined ? null : (
          <Field name={text(asked.shownName)}>
            <ApprovalShown partition={props.partition} shown={asked.shown} />
          </Field>
        )}
        <Field name={text({ id: "ticket-steps-phase-work" })}>
          <ApprovalWork
            partition={props.partition}
            ticket={props.ticket}
            cycle={asked.cycle}
            work={asked.work}
          />
        </Field>
      </Fields>
      <ApprovalQuestionAnswers
        asked={asked}
        busy={props.busy}
        onAnswer={props.onAnswer}
      />
    </div>
  );
}

export function TicketApprovals(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly approvals: readonly ApprovalAsked[];
  readonly busy: boolean;
  readonly onAnswer: (answer: TicketAction) => void;
}): ReactNode {
  return props.approvals.map((asked) => (
    <TicketApprovalQuestion
      key={asked.action}
      partition={props.partition}
      ticket={props.ticket}
      asked={asked}
      busy={props.busy}
      onAnswer={props.onAnswer}
    />
  ));
}
