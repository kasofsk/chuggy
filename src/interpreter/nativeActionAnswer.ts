/**
 * Who may answer one native action, and what an answer to it must carry.
 *
 * AN ESCALATION IS ANSWERED UNDER `Mutate`, as every submission is that names
 * no permit of its own. An evaluation approval
 * is answered by whom the approvers of its rule in force name, as the ticket
 * was released with them: `Developer` is anyone holding the project's develop
 * permit, `Admin` anyone holding its administer permit, and a list exactly the
 * principals it names, each of whom must still read the project. The rule is
 * read from the approvers and the change summary alone; the action's stored
 * capability is a tag of its kind and decides nothing. Where the rule cannot be
 * known, no person is an answerer and none is refused.
 *
 * A PERSON ANSWERS AN EVALUATION APPROVAL, NEVER AN AGENT. A request a session
 * bearer or an access token carried is a session's or a script's, whichever
 * principal it is authorized as, and does not answer one, whatever permits it
 * holds.
 *
 * NOT FOUND IS WHAT A CALLER WHO MAY NOT READ IS TOLD. Every other refusal is
 * named, so a member who may write the project but is not an approver is told
 * why, rather than that the action is not there.
 */

import type {
  NativeActionAnswerRefusalCode,
  NativeActionKind,
} from "../contract/rosters.ts";
import type { SessionId } from "./agentSession.ts";
import type { AccessTokenVia, Authority } from "./operationInbox.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { NativeActionResolution } from "./projectCommand.ts";
import type { Partition } from "./projectStore.ts";
import type { ApprovalApprovers } from "../contract/workloadConfiguration.ts";
import {
  evaluationApprovalShownApprovable,
  type EvaluationApprovalShown,
} from "./evaluationApprovalShown.ts";
import {
  evaluationApprovalChangesReadOf,
  type EvaluationApprovalChangesAt,
  type EvaluationApprovalChangesRead,
} from "./evaluationApprovalChanges.ts";
import type { HandoffContentPort } from "./finalizerPreparation.ts";
import {
  evaluationApprovalRule,
  evaluationApprovalRuleApprovable,
  type EvaluationApprovalDestructive,
  type EvaluationApprovalRule,
  type EvaluationApprovalRuled,
} from "./evaluationApprovalRule.ts";

/** Who is asking: the principal a request authenticated as, and the session or access token that carried it where one did. */
export interface NativeActionCaller {
  readonly principal: Principal;
  readonly viaSession?: SessionId;
  readonly viaToken?: AccessTokenVia;
}

/** What one action asks, as far as who may answer it and how: its kind, and an evaluation approval's approvers, its destructive rule where its workload has one, the document it shows where its workload shows one, and where its change summary is where its workload names one. */
export type NativeActionAsked =
  | { readonly kind: "TicketEscalation" }
  | {
      readonly kind: "EvaluationApproval";
      readonly approvers: ApprovalApprovers;
      readonly destructive?: EvaluationApprovalDestructive;
      readonly shown?: EvaluationApprovalShown;
      readonly changesAt?: EvaluationApprovalChangesAt;
    };

/** What one action asks as an answer to it is judged: what its change summary says in place of where it is. */
export type NativeActionJudged =
  | { readonly kind: "TicketEscalation" }
  | EvaluationApprovalChangesRead<
      Extract<NativeActionAsked, { readonly kind: "EvaluationApproval" }>
    >;

/** Whether a caller may answer an action: under the authority it acts as, not at all, not as far as it is told, or not knowably while its rule in force is unknown. */
export type NativeActionAnswerer =
  | { readonly answerer: "Answerer"; readonly authority: Authority }
  | { readonly answerer: "NotFound" }
  | { readonly answerer: "RuleUnknown" }
  | {
      readonly answerer: "Refused";
      readonly code: Extract<
        NativeActionAnswerRefusalCode,
        "ApproverNotAPerson" | "NotAnApprover"
      >;
    };

/** Whether a session or an access token carried the caller's request, which a person's approval is not asked of. */
function nativeActionAnswererIsAgent(caller: NativeActionCaller): boolean {
  return caller.viaSession !== undefined || caller.viaToken !== undefined;
}

/** The authority under which a caller who reads the project is one of the approvers, or none. */
async function nativeActionAnswererApproves(
  access: ProjectAccess,
  caller: NativeActionCaller,
  partition: Partition,
  approvers: ApprovalApprovers,
  read: Authority,
): Promise<Authority | undefined> {
  if (approvers === "Developer")
    return access.authorize(caller.principal, partition, "Mutate");
  if (approvers === "Admin")
    return access.authorize(caller.principal, partition, "Administer");
  return approvers.includes(caller.principal) ? read : undefined;
}

/** Whether `caller` may answer the action `asked` describes, under the rule its change summary puts in force, asked of the project's access. */
export async function nativeActionAnswerer(
  access: ProjectAccess,
  caller: NativeActionCaller,
  partition: Partition,
  asked: NativeActionJudged,
): Promise<NativeActionAnswerer> {
  if (asked.kind !== "EvaluationApproval") {
    const authority = await access.authorize(
      caller.principal,
      partition,
      "Mutate",
    );
    return authority === undefined
      ? { answerer: "NotFound" }
      : { answerer: "Answerer", authority };
  }
  const read = await access.authorize(caller.principal, partition, "Read");
  if (read === undefined) return { answerer: "NotFound" };
  if (nativeActionAnswererIsAgent(caller))
    return { answerer: "Refused", code: "ApproverNotAPerson" };
  const rule = evaluationApprovalRule(asked);
  if (rule.inForce === "Unknown") return { answerer: "RuleUnknown" };
  const authority = await nativeActionAnswererApproves(
    access,
    caller,
    partition,
    rule.approvers,
    read,
  );
  return authority === undefined
    ? { answerer: "Refused", code: "NotAnApprover" }
    : { answerer: "Answerer", authority };
}

/** What `asked` is judged as: an evaluation approval's change summary read where its workload names one. */
export async function nativeActionJudged(
  handoffs: HandoffContentPort | undefined,
  partition: Partition,
  asked: NativeActionAsked,
): Promise<NativeActionJudged> {
  return asked.kind === "EvaluationApproval"
    ? evaluationApprovalChangesReadOf(handoffs, partition, asked)
    : asked;
}

/** Why an answer is refused for what its approval shows: an approval showing no document it can is not approved, nor is one whose destructive rule is in force over a change chuggy could not classify. */
export function nativeActionShownRefusal(
  asked: NativeActionJudged,
  resolution: NativeActionResolution,
): "ShownDocumentUnavailable" | "ChangesUnclassified" | undefined {
  if (asked.kind !== "EvaluationApproval" || resolution !== "Approve")
    return undefined;
  if (!evaluationApprovalShownApprovable(asked.shown))
    return "ShownDocumentUnavailable";
  return evaluationApprovalRuleApprovable(evaluationApprovalRule(asked))
    ? undefined
    : "ChangesUnclassified";
}

/** Why an answer's feedback is refused for the action it answers, or nothing where it is what that action asks for. */
export function nativeActionFeedbackRefusal(
  kind: NativeActionKind,
  resolution: NativeActionResolution,
  feedback: string | undefined,
):
  | Extract<
      NativeActionAnswerRefusalCode,
      "FeedbackNotAsked" | "RejectionWithoutFeedback"
    >
  | undefined {
  if (kind !== "EvaluationApproval")
    return feedback === undefined ? undefined : "FeedbackNotAsked";
  return resolution === "Reject" && feedback === undefined
    ? "RejectionWithoutFeedback"
    : undefined;
}

/** The caller a request names, with the session or access token that carried it where one did. */
export function nativeActionCallerOf(
  principal: Principal,
  viaSession: SessionId | undefined,
  viaToken: AccessTokenVia | undefined,
): NativeActionCaller {
  return {
    principal,
    ...(viaSession === undefined ? {} : { viaSession }),
    ...(viaToken === undefined ? {} : { viaToken }),
  };
}

/** An action as a read answers it: its kind, and an evaluation approval's approvers, destructive rule and what its change summary says. */
interface NativeActionRead {
  readonly kind: NativeActionKind;
  readonly approval?: EvaluationApprovalRuled;
}

/** What a read action asks of whoever answers it, refusing an evaluation approval that names no approvers. */
function nativeActionAskedOf(action: NativeActionRead): NativeActionJudged {
  if (action.kind !== "EvaluationApproval") return { kind: action.kind };
  const { approval } = action;
  if (approval === undefined)
    throw new Error(
      "native action answer: an evaluation approval reads with no approvers",
    );
  return {
    kind: action.kind,
    approvers: approval.approvers,
    ...(approval.destructive === undefined
      ? {}
      : { destructive: approval.destructive }),
    ...(approval.changes === undefined ? {} : { changes: approval.changes }),
  };
}

/** `access` asking each kind at most once, which is all one caller in one project can be asked. */
export function nativeActionAccessOnce(access: ProjectAccess): ProjectAccess {
  const asked = new Map<string, Promise<Authority | undefined>>();
  return {
    ...access,
    authorize: (principal, partition, kind) => {
      const known = asked.get(kind);
      if (known !== undefined) return known;
      const answer = access.authorize(principal, partition, kind);
      asked.set(kind, answer);
      return answer;
    },
  };
}

/** An action as a caller reads it: an evaluation approval's rule in force beside what it asks, and whether the caller may answer it. */
export type NativeActionAnswered<Action extends NativeActionRead> = Omit<
  Action,
  "approval"
> & {
  readonly approval?: NonNullable<Action["approval"]> & {
    readonly rule: EvaluationApprovalRule;
  };
  readonly answerable: boolean;
};

/** Each of `actions` with its approval's rule in force, and whether `caller` may answer it under that rule, beside it. */
export async function nativeActionsAnswerable<Action extends NativeActionRead>(
  access: ProjectAccess,
  caller: NativeActionCaller,
  partition: Partition,
  actions: readonly Action[],
): Promise<readonly NativeActionAnswered<Action>[]> {
  const once = nativeActionAccessOnce(access);
  const answered: NativeActionAnswered<Action>[] = [];
  for (const action of actions) {
    const answerer = await nativeActionAnswerer(
      once,
      caller,
      partition,
      nativeActionAskedOf(action),
    );
    const { approval } = action;
    answered.push({
      ...action,
      ...(approval === undefined
        ? {}
        : {
            approval: { ...approval, rule: evaluationApprovalRule(approval) },
          }),
      answerable: answerer.answerer === "Answerer",
    });
  }
  return answered;
}
