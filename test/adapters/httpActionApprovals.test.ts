/**
 * The approvals route over a double of its service: what of a request reaches
 * the service, and what each of its answers is sent as. It reads no bearer of
 * the server's own, so the authentication hook is never asked.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import { actionApprovalsResponseSchema } from "../../src/contract/actionApprovals.ts";
import { nativeHttpRoutes } from "../../src/contract/http.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import type {
  ActionApprovalsRead,
  ActionApprovalsRequest,
} from "../../src/interpreter/actionApprovals.ts";
import { asGitObjectId } from "../../src/interpreter/finalizer.ts";
import { actionApprovalsApp } from "./actionReportFixtures.ts";

const commit = "c".repeat(40);
const approvalsPath = `/api/v1/tenants/acme/projects/atlas/actions/build/approvals/${commit}`;

/** The app with the approvals route over a service answering as told, every request it was asked and every other port reached recorded. */
function approvalsApp(
  calls: string[],
  asked: ActionApprovalsRequest[],
  result: ActionApprovalsRead,
) {
  return actionApprovalsApp(calls, {
    read: (request) => {
      asked.push(request);
      return Promise.resolve(result);
    },
  });
}

const answered: ActionApprovalsRead = {
  result: "Answered",
  answer: {
    commit: asGitObjectId(commit),
    approved: [
      { ticket: asTicketId(7), subject: "bucket/assets", effect: "Delete" },
    ],
    excluded: [{ ticket: asTicketId(5), why: "AncestryUnknown" }],
    complete: false,
  },
};

test("the route is the one the route table names", () => {
  assert.equal(
    nativeHttpRoutes.actionApprovals.replace(/:([a-z]+)/gu, (_whole, name) =>
      name === "tenant"
        ? "acme"
        : name === "project"
          ? "atlas"
          : name === "action"
            ? "build"
            : commit,
    ),
    approvalsPath,
  );
});

test("a read reaches the service as its address, its commit as written and its headers, and its answer is sent whole", async () => {
  const calls: string[] = [];
  const asked: ActionApprovalsRequest[] = [];
  await using app = approvalsApp(calls, asked, answered);
  const sent = await app.inject({
    method: "GET",
    url: "/api/v1/tenants/ac%6De/projects/atlas/actions/build.api-2/approvals/ABC",
    headers: { authorization: "Bearer presented" },
  });

  assert.equal(sent.statusCode, 200);
  assert.deepEqual(calls, []);
  const [request] = asked;
  assert.equal(asked.length, 1);
  assert.equal(request?.tenant, "acme");
  assert.equal(request.project, "atlas");
  assert.equal(request.action, "build.api-2");
  assert.equal(request.commit, "ABC");
  assert.equal(request.headers["authorization"], "Bearer presented");
  assert.deepEqual(
    actionApprovalsResponseSchema.parse(sent.json()),
    answered.answer,
  );
});

test("each answer of the service is sent as its status", async () => {
  for (const [result, status, body] of [
    [
      { result: "NotFound" },
      404,
      { error: { code: "NotFound", message: "Resource not found." } },
    ],
    [
      { result: "CommitInvalid" },
      400,
      {
        error: {
          code: "InvalidRequest",
          message:
            "The commit is not a full lowercase hexadecimal object name.",
        },
      },
    ],
  ] as const) {
    const calls: string[] = [];
    await using app = approvalsApp(calls, [], result);
    const sent = await app.inject({ method: "GET", url: approvalsPath });
    assert.equal(sent.statusCode, status, result.result);
    assert.deepEqual(sent.json(), body, result.result);
    assert.deepEqual(calls, [], result.result);
  }
});

test("a read the database could not answer is sent as unavailable, to be asked again", async () => {
  const calls: string[] = [];
  await using app = approvalsApp(calls, [], { result: "Unavailable" });
  const sent = await app.inject({ method: "GET", url: approvalsPath });
  assert.equal(sent.statusCode, 503);
  assert.equal(sent.headers["retry-after"], "1");
  assert.deepEqual(sent.json(), {
    error: {
      code: "ApprovalsUnavailable",
      message: "The request can be retried.",
    },
  });
  assert.deepEqual(calls, []);
});
