import {
  agreementPoliciesChangedCode,
  type AgreementRequest,
  type AgreementStanding,
  type AgreementStandingEntry,
} from "../../../../src/contract/agreementPlane.ts";

import type { ApiResult } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";

export type AgreementNotice = "None" | "Changed" | "NotRecorded";

export interface AgreementAsking {
  readonly gate: "Asking";
  readonly policies: readonly AgreementStandingEntry[];
  readonly notice: AgreementNotice;
  readonly busy: boolean;
}

export type AgreementPassedBy = "Standing" | "Unasked";

export interface AgreementPassed {
  readonly gate: "Passed";
  readonly by: AgreementPassedBy;
  readonly reading: boolean;
}

export type AgreementGate =
  | { readonly gate: "Unread" }
  | { readonly gate: "Reading" }
  | AgreementAsking
  | { readonly gate: "NotRead"; readonly busy: boolean }
  | AgreementPassed;

export const agreementGateUnread: AgreementGate = { gate: "Unread" };

export const agreementWords = {
  title: { id: "agreements-title" },
  needed: { id: "agreements-needed" },
  agree: { id: "agreements-agree" },
  signOut: { id: "agreements-sign-out" },
  notReadTitle: { id: "agreements-not-read-title" },
  notRead: { id: "agreements-not-read" },
  retry: { id: "agreements-retry" },
} as const satisfies Readonly<Record<string, Copy>>;

export interface AgreementNoticeDrawn {
  readonly tone: "info" | "danger";
  readonly line: Copy;
}

export type AgreementGateDrawn =
  | { readonly drawn: "Opening" }
  | {
      readonly drawn: "Page";
      readonly policies: readonly AgreementStandingEntry[];
      readonly notice: AgreementNoticeDrawn | undefined;
      readonly busy: boolean;
    }
  | { readonly drawn: "NotRead"; readonly busy: boolean }
  | { readonly drawn: "Router" };

function agreementNoticeDrawn(
  notice: AgreementNotice,
): AgreementNoticeDrawn | undefined {
  switch (notice) {
    case "None":
      return undefined;
    case "Changed":
      return { tone: "info", line: { id: "agreements-changed" } };
    case "NotRecorded":
      return { tone: "danger", line: { id: "agreements-not-recorded" } };
  }
}

export function agreementGateDrawn(gate: AgreementGate): AgreementGateDrawn {
  switch (gate.gate) {
    case "Unread":
    case "Reading":
      return { drawn: "Opening" };
    case "Asking":
      return {
        drawn: "Page",
        policies: gate.policies,
        notice: agreementNoticeDrawn(gate.notice),
        busy: gate.busy,
      };
    case "NotRead":
      return { drawn: "NotRead", busy: gate.busy };
    case "Passed":
      return { drawn: "Router" };
  }
}

export function agreementGateOpened(
  gate: AgreementGate,
  asked: boolean,
): AgreementGate {
  if (asked || gate.gate !== "Unread") return gate;
  return { gate: "Passed", by: "Unasked", reading: false };
}

export type AgreementRead = "First" | "Retry";

export function agreementReadable(
  gate: AgreementGate,
  read: AgreementRead,
): boolean {
  switch (read) {
    case "First":
      return gate.gate === "Unread";
    case "Retry":
      return gate.gate === "NotRead" && !gate.busy;
  }
}

export function agreementSendable(
  gate: AgreementGate,
): gate is AgreementAsking {
  return gate.gate === "Asking" && !gate.busy && gate.policies.length > 0;
}

export function agreementPending(gate: AgreementGate): AgreementGate {
  switch (gate.gate) {
    case "Unread":
    case "Reading":
      return { gate: "Reading" };
    case "Asking":
    case "NotRead":
      return { ...gate, busy: true };
    case "Passed":
      return { ...gate, reading: true };
  }
}

export function agreementHeard(
  gate: AgreementGate,
): AgreementPassed | undefined {
  if (gate.gate !== "Passed" || gate.reading) return undefined;
  return { ...gate, reading: true };
}

export function agreementHeardAnswered(
  passed: AgreementPassed,
  result: ApiResult<AgreementStanding>,
): AgreementGate {
  return agreementStandingGate(
    result,
    passed.by === "Standing" ? "Changed" : "None",
  );
}

export function agreementStandingGate(
  result: ApiResult<AgreementStanding>,
  notice: AgreementNotice,
): AgreementGate {
  if (result.outcome !== "Ok") return { gate: "NotRead", busy: false };
  const policies = result.value.policies.filter(
    (entry) => entry.agreedAt === undefined,
  );
  if (policies.length === 0)
    return { gate: "Passed", by: "Standing", reading: false };
  return { gate: "Asking", policies, notice, busy: false };
}

export function agreementSent(
  policies: readonly AgreementStandingEntry[],
): AgreementRequest {
  if (policies.length === 0)
    throw new Error("an agreement names at least one policy");
  return {
    agreements: policies.map(({ policy, version, digest }) => ({
      policy,
      version,
      digest,
    })),
  };
}

export type AgreementAnswer =
  | { readonly follows: "Gate"; readonly gate: AgreementGate }
  | { readonly follows: "ReadAgain" };

export function agreementAnswered(
  asking: AgreementAsking,
  result: ApiResult<AgreementStanding>,
): AgreementAnswer {
  if (result.outcome === "Ok")
    return { follows: "Gate", gate: agreementStandingGate(result, "None") };
  if (
    result.outcome === "Conflict" &&
    result.code === agreementPoliciesChangedCode
  )
    return { follows: "ReadAgain" };
  return {
    follows: "Gate",
    gate: { ...asking, notice: "NotRecorded", busy: false },
  };
}
