import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";

import {
  asChangeProposalRequestIdentity,
  asForgeBindingId,
  asForgeCredentialReference,
  changeProposalRequest,
} from "../../src/interpreter/changeProposal.ts";
import {
  asFinalizerOwnerId,
  asGitObjectId,
  asGitRefName,
  asRepositoryId,
  type FinalizationClaim,
} from "../../src/interpreter/finalizer.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import { canonicalChangeProposalRequest } from "../../src/interpreter/finalizerPreparation.ts";
import {
  asProjectId,
  asRecoveryEpoch,
  asTenantId,
} from "../../src/interpreter/projectStore.ts";

const claim: FinalizationClaim = {
  partition: { tenant: asTenantId("acme"), project: asProjectId("atlas") },
  ticket: asTicketId(7),
  request: "request-a1b2c3",
  authorizingSeq: 1,
  requestGeneration: 1,
  claimGeneration: 1,
  state: "Open",
  kind: "RunFinalizer",
  recoveryEpoch: asRecoveryEpoch("epoch-1"),
  owner: asFinalizerOwnerId("finalizer-1"),
};

const goldenCanonical =
  "22:chuggy:finalization:v18:proposal4:acme5:atlas1:714:request-a1b2c3";

const goldenDigest =
  "6c146b9cd3c5694499df4d7273bbedddbf91c6690471b49ed3cd55d4b1f1f0ae";

test("a proposal's identity is the claim's and not the request's", () => {
  const canonical = canonicalChangeProposalRequest(claim);
  assert.equal(canonical, goldenCanonical);
  assert.equal(
    createHash("sha256").update(canonical, "utf8").digest("hex"),
    goldenDigest,
  );
});

test("the partition a request carries reaches the credential and nothing else", () => {
  const of = (partition: { tenant: string; project: string }) =>
    changeProposalRequest({
      binding: {
        forge: asForgeBindingId("forge-alpha"),
        credential: asForgeCredentialReference("forge-alpha-proposals"),
      },
      repository: asRepositoryId("https://forge.invalid/acme/atlas.git"),
      partition: {
        tenant: asTenantId(partition.tenant),
        project: asProjectId(partition.project),
      },
      request: asChangeProposalRequestIdentity(goldenDigest),
      headRef: asGitRefName("refs/heads/chuggy/ticket-7"),
      headCommit: asGitObjectId("b".repeat(40)),
      baseRef: asGitRefName("refs/heads/main"),
      baseCommit: asGitObjectId("c".repeat(40)),
      title: "ticket 7",
      body: "propose it",
    });
  const here = of({ tenant: "acme", project: "atlas" });
  const elsewhere = of({ tenant: "other", project: "elsewhere" });
  assert.deepEqual(here.partition, {
    tenant: "acme",
    project: "atlas",
  });
  assert.equal(here.request, elsewhere.request);
  assert.deepEqual(
    { ...here, partition: undefined },
    { ...elsewhere, partition: undefined },
    "two partitions produce one request in every field the forge is asked with",
  );
});
