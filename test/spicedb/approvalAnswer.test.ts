import assert from "node:assert/strict";
import { test } from "node:test";

import type { SessionId } from "../../src/interpreter/agentSession.ts";
import {
  nativeActionAnswerer,
  type NativeActionAsked,
} from "../../src/interpreter/nativeActionAnswer.ts";
import {
  oidcPrincipalSubject,
  type Principal,
} from "../../src/interpreter/principal.ts";
import { projectPrincipalGrant } from "../../src/interpreter/projectGrant.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import {
  spicedbHarnessAccess,
  spicedbHarnessGrants,
  spicedbHarnessIssuer,
  spicedbHarnessPartition,
  spicedbHarnessSomeone,
  spicedbHarnessSuite,
} from "./harness.ts";

spicedbHarnessSuite();

const grants = spicedbHarnessGrants();

async function granted(
  partition: Partition,
  label: string,
  relation: string,
): Promise<Principal> {
  const principal = spicedbHarnessSomeone(label);
  const subject = oidcPrincipalSubject(spicedbHarnessIssuer, principal);
  assert.ok(subject !== undefined);
  await grants.write(
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      project: partition.project,
      relation,
    }),
  );
  return principal;
}

async function staffed(label: string) {
  const partition = spicedbHarnessPartition(label);
  return {
    partition,
    admin: await granted(partition, `${label}-admin`, "admins"),
    developer: await granted(partition, `${label}-developer`, "developers"),
    viewer: await granted(partition, `${label}-viewer`, "viewers"),
    stranger: spicedbHarnessSomeone(`${label}-stranger`),
  };
}

const session = "approval-session" as SessionId;

async function answersTo(
  project: Awaited<ReturnType<typeof staffed>>,
  asked: NativeActionAsked,
  callers: readonly (readonly [Principal, SessionId?])[],
): Promise<readonly string[]> {
  const access = spicedbHarnessAccess();
  const answers: string[] = [];
  for (const [principal, viaSession] of callers) {
    const answer = await nativeActionAnswerer(
      access,
      viaSession === undefined ? { principal } : { principal, viaSession },
      project.partition,
      asked,
    );
    answers.push(answer.answerer === "Refused" ? answer.code : answer.answerer);
  }
  return answers;
}

test("a Developer approval admits whoever holds develop, and refuses a viewer and a session by name", async () => {
  const project = await staffed("approval-developer");
  assert.deepEqual(
    await answersTo(
      project,
      { kind: "EvaluationApproval", approvers: "Developer" },
      [
        [project.developer],
        [project.admin],
        [project.viewer],
        [project.developer, session],
        [project.stranger],
      ],
    ),
    ["Answerer", "Answerer", "NotAnApprover", "ApproverNotAPerson", "NotFound"],
  );
});

test("an Admin approval admits only whoever holds administer", async () => {
  const project = await staffed("approval-admin");
  assert.deepEqual(
    await answersTo(
      project,
      { kind: "EvaluationApproval", approvers: "Admin" },
      [
        [project.admin],
        [project.developer],
        [project.viewer],
        [project.admin, session],
      ],
    ),
    ["Answerer", "NotAnApprover", "NotAnApprover", "ApproverNotAPerson"],
  );
});

test("a principal list admits exactly the readers it names, and no developer or administrator it does not", async () => {
  const project = await staffed("approval-listed");
  assert.deepEqual(
    await answersTo(
      project,
      {
        kind: "EvaluationApproval",
        approvers: [project.viewer, project.stranger],
      },
      [
        [project.viewer],
        [project.stranger],
        [project.developer],
        [project.admin],
      ],
    ),
    ["Answerer", "NotFound", "NotAnApprover", "NotAnApprover"],
  );
});

test("an escalation is answered by whoever holds develop, as before", async () => {
  const project = await staffed("approval-escalation");
  assert.deepEqual(
    await answersTo(project, { kind: "TicketEscalation" }, [
      [project.developer],
      [project.developer, session],
      [project.viewer],
    ]),
    ["Answerer", "Answerer", "NotFound"],
  );
});
