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

export interface NativeActionCaller {
  readonly principal: Principal;
  readonly viaSession?: SessionId;
  readonly viaToken?: AccessTokenVia;
}

export type NativeActionAsked =
  | { readonly kind: "TicketEscalation" }
  | {
      readonly kind: "EvaluationApproval";
      readonly approvers: ApprovalApprovers;
      readonly destructive?: EvaluationApprovalDestructive;
      readonly shown?: EvaluationApprovalShown;
      readonly changesAt?: EvaluationApprovalChangesAt;
    };

export type NativeActionJudged =
  | { readonly kind: "TicketEscalation" }
  | EvaluationApprovalChangesRead<
      Extract<NativeActionAsked, { readonly kind: "EvaluationApproval" }>
    >;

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

function nativeActionAnswererIsAgent(caller: NativeActionCaller): boolean {
  return caller.viaSession !== undefined || caller.viaToken !== undefined;
}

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

export async function nativeActionJudged(
  handoffs: HandoffContentPort | undefined,
  partition: Partition,
  asked: NativeActionAsked,
): Promise<NativeActionJudged> {
  return asked.kind === "EvaluationApproval"
    ? evaluationApprovalChangesReadOf(handoffs, partition, asked)
    : asked;
}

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

interface NativeActionRead {
  readonly kind: NativeActionKind;
  readonly approval?: EvaluationApprovalRuled;
}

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

export type NativeActionAnswered<Action extends NativeActionRead> = Omit<
  Action,
  "approval"
> & {
  readonly approval?: NonNullable<Action["approval"]> & {
    readonly rule: EvaluationApprovalRule;
  };
  readonly answerable: boolean;
};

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
