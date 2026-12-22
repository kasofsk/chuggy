import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";

import { nativeHttpMediaType } from "../../src/contract/http.ts";
import type { HttpErrorEnvelope } from "../../src/contract/http.ts";
import {
  threadEntryResponseSchema,
  threadsResponseSchema,
} from "../../src/contract/responses.ts";
import type { ProjectAccess } from "../../src/interpreter/projectAccess.ts";
import {
  oidcPrincipal,
  type Principal,
} from "../../src/interpreter/principal.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import {
  projectPrincipalGrant,
  tenantPrincipalGrant,
} from "../../src/interpreter/projectGrant.ts";
import { sessionStoreDouble } from "../postgres/storeDouble.ts";
import {
  threadRigApp,
  threadRigOpen,
  threadRigProject,
  type ThreadRig,
} from "../postgres/threadHarness.ts";
import {
  spicedbHarnessAccess,
  spicedbHarnessAccessAt,
  spicedbHarnessGrants,
  spicedbHarnessIssuer,
  spicedbHarnessSuite,
  spicedbHarnessUnreachable,
} from "./harness.ts";

spicedbHarnessSuite();

let rig: ThreadRig;

before(async () => {
  rig = await threadRigOpen();
});

after(async () => {
  await rig.close();
});

const grants = spicedbHarnessGrants();
const storeReads = sessionStoreDouble();
const authorized = { authorization: "Bearer valid" };
const versioned = { ...authorized, "content-type": nativeHttpMediaType };

function threadApp(principal: Principal, access: ProjectAccess) {
  return threadRigApp({ rig, principal, access, store: storeReads });
}

function pathOf(partition: Partition): string {
  return `/api/v1/tenants/${partition.tenant}/projects/${partition.project}/threads`;
}

async function admittedMember(
  label: string,
): Promise<{ partition: Partition; principal: Principal; subject: string }> {
  const partition = await threadRigProject(rig, `spicedb-${label}`);
  const subject = `member-${label}-${randomUUID()}`;
  await grants.write(
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      project: partition.project,
      relation: "developers",
    }),
  );
  await grants.write(
    tenantPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      relation: "hosted_execution",
    }),
  );
  return {
    partition,
    principal: oidcPrincipal(spicedbHarnessIssuer, subject),
    subject,
  };
}

test("a thread's owner is the principal a tuple in the authority admits", async () => {
  const { partition, principal } = await admittedMember("owner");
  await using app = threadApp(principal, spicedbHarnessAccess());
  const opened = await app.inject({
    method: "POST",
    url: pathOf(partition),
    headers: versioned,
    payload: { key: randomUUID() },
  });
  assert.equal(opened.statusCode, 201, opened.body);
  const entry = threadEntryResponseSchema.parse(opened.json());
  assert.equal(entry.owner, principal);
  assert.equal(entry.state, "Open");
});

test("a thread whose principal the authority no longer admits stands orphaned", async () => {
  const { partition, principal, subject } = await admittedMember("orphan");
  const reader = await admittedMember("orphan-reader");
  await grants.write(
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: reader.subject,
      tenant: partition.tenant,
      project: partition.project,
      relation: "developers",
    }),
  );
  await using owning = threadApp(principal, spicedbHarnessAccess());
  const opened = await owning.inject({
    method: "POST",
    url: pathOf(partition),
    headers: versioned,
    payload: { key: randomUUID() },
  });
  assert.equal(opened.statusCode, 201, opened.body);
  const entry = threadEntryResponseSchema.parse(opened.json());

  await grants.remove(
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject,
      tenant: partition.tenant,
      project: partition.project,
      relation: "developers",
    }),
  );
  await using reading = threadApp(reader.principal, spicedbHarnessAccess());
  const listed = await reading.inject({
    url: pathOf(partition),
    headers: authorized,
  });
  assert.equal(listed.statusCode, 200, listed.body);
  const listing = threadsResponseSchema.parse(listed.json());
  assert.deepEqual(
    listing.threads.map((thread) => [
      thread.session,
      thread.owner,
      thread.state,
    ]),
    [[entry.session, undefined, "Orphaned"]],
  );
});

test("a viewer reads the project's threads and is answered on opening one what a caller outside the project is", async () => {
  const { partition, principal } = await admittedMember("viewed");
  const viewer = `viewer-${randomUUID()}`;
  await grants.write(
    projectPrincipalGrant({
      issuer: spicedbHarnessIssuer,
      subject: viewer,
      tenant: partition.tenant,
      project: partition.project,
      relation: "viewers",
    }),
  );
  await using owning = threadApp(principal, spicedbHarnessAccess());
  const opened = await owning.inject({
    method: "POST",
    url: pathOf(partition),
    headers: versioned,
    payload: { key: randomUUID() },
  });
  assert.equal(opened.statusCode, 201, opened.body);
  const { session } = threadEntryResponseSchema.parse(opened.json());
  await using viewing = threadApp(
    oidcPrincipal(spicedbHarnessIssuer, viewer),
    spicedbHarnessAccess(),
  );
  const listed = await viewing.inject({
    url: pathOf(partition),
    headers: authorized,
  });
  assert.equal(listed.statusCode, 200, listed.body);
  assert.deepEqual(
    threadsResponseSchema
      .parse(listed.json())
      .threads.map((thread) => thread.session),
    [session],
  );
  await using outside = threadApp(
    oidcPrincipal(spicedbHarnessIssuer, `outside-${randomUUID()}`),
    spicedbHarnessAccess(),
  );
  const refusals = [];
  for (const app of [viewing, outside]) {
    const refused = await app.inject({
      method: "POST",
      url: pathOf(partition),
      headers: versioned,
      payload: { key: randomUUID() },
    });
    refusals.push([refused.statusCode, refused.json<HttpErrorEnvelope>()]);
  }
  assert.equal(refusals[0]?.[0], 404);
  assert.deepEqual(refusals[0], refusals[1]);
});

test("an authority that cannot be reached answers 503 and never falls open", async () => {
  const { partition, principal } = await admittedMember("outage");
  await using app = threadApp(
    principal,
    spicedbHarnessAccessAt(spicedbHarnessUnreachable),
  );
  const asked = await app.inject({
    url: pathOf(partition),
    headers: authorized,
  });
  assert.equal(asked.statusCode, 503, asked.body);
  assert.equal(
    asked.json<HttpErrorEnvelope>().error.code,
    "AuthorityUnavailable",
  );
  assert.equal(asked.headers["retry-after"], "1");
});
