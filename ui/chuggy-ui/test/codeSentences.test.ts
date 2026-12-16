import { expect, test } from "vitest";

import {
  escalationKinds,
  operationStates,
} from "../../../src/contract/rosters.ts";
import {
  escalationKindSentence,
  mutationDeferralCodes,
  mutationDeferralSentence,
  mutationRefusalCodes,
  mutationRefusalSentence,
  operationFailureSentence,
  operationStateSentence,
} from "../app/core/codeSentences.ts";
import { failureWords } from "../app/core/failureWords.ts";
import { copyTextEn } from "../app/copy/catalog.ts";

function sentences(said: readonly string[], roster: readonly string[]): void {
  for (const sentence of said)
    for (const code of roster) expect(sentence).not.toContain(code);
  expect(new Set(said).size).toBe(said.length);
}

test("every escalation kind reads as a distinct sentence and not as its code", () => {
  sentences(
    escalationKinds.map((each) => copyTextEn(escalationKindSentence(each))),
    escalationKinds,
  );
});

test("every operation state reads as a distinct sentence", () => {
  sentences(
    operationStates.map((each) => copyTextEn(operationStateSentence(each))),
    [],
  );
});

test("every boundary refusal reads as a distinct sentence and not as its code", () => {
  sentences(
    mutationRefusalCodes.map((each) =>
      copyTextEn(mutationRefusalSentence(each)),
    ),
    [...mutationRefusalCodes],
  );
});

test("every deferral reads as a distinct sentence and not as its code", () => {
  sentences(
    mutationDeferralCodes.map((each) =>
      copyTextEn(mutationDeferralSentence(each)),
    ),
    [...mutationDeferralCodes],
  );
});

test("a refused cancellation reads as a sentence, not as its code", () => {
  const said = copyTextEn(
    operationFailureSentence({
      outcome: "Conflict",
      code: "OperationNotPending",
      body: undefined,
    }),
  );
  expect(said).toBe(copyTextEn(mutationRefusalSentence("OperationNotPending")));
  expect(said).not.toContain("OperationNotPending");
});

test("every refusal the two mutation routes answer with reaches a sentence", () => {
  for (const code of mutationRefusalCodes)
    expect(
      copyTextEn(
        operationFailureSentence({
          outcome: "Conflict",
          code,
          body: undefined,
        }),
      ),
    ).not.toContain(code);
  for (const code of mutationDeferralCodes)
    expect(
      copyTextEn(
        operationFailureSentence({
          outcome: "Retryable",
          code,
          retryAfterSeconds: 1,
        }),
      ),
    ).not.toContain(code);
});

test("a failure carrying an actor's refusal code is named as unrecognised", () => {
  const said = copyTextEn(
    operationFailureSentence({
      outcome: "Conflict",
      code: "TicketChanged",
      body: undefined,
    }),
  );
  expect(said).toContain("Unknown reason");
  expect(said).toContain("TicketChanged");
});

test("a failure the wire has no refusal for is its word, and carries no thrown text", () => {
  for (const [failure, word] of [
    [
      { outcome: "Unreachable", reason: "the connection was closed" },
      "No connection",
    ],
    [
      { outcome: "Unreadable", reason: "expected string at title" },
      "Unreadable",
    ],
  ] as const) {
    expect(copyTextEn(operationFailureSentence(failure))).toBe(word);
    const words = failureWords(failure);
    expect(copyTextEn(words.word)).toBe(word);
    expect(words.detail).toBe(failure.reason);
  }
});

test("a deferral belonging to no roster is named as one this console does not know", () => {
  const said = copyTextEn(mutationDeferralSentence("SubmissionQuotaExhausted"));
  expect(said).toContain("Unknown reason");
  expect(said).toContain("SubmissionQuotaExhausted");
});

test("a code belonging to no roster is named as one this console does not know", () => {
  const said = copyTextEn(
    operationFailureSentence({
      outcome: "Rejected",
      code: "InvalidRequest",
      status: 400,
      body: undefined,
    }),
  );
  expect(said).toContain("Unknown reason");
  expect(said).toContain("InvalidRequest");
});
