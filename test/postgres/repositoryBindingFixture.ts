import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type pg from "pg";

import { postgresRepositoryBinding } from "../../src/adapters/postgres/repositoryBinding.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import { checkedRepositoryBindingCommand } from "../../src/interpreter/repositoryBinding.ts";
import type { RepositoryBindingOutcome } from "../../src/interpreter/repositoryBinding.ts";
import { postgresHarnessEpoch, type PostgresHarness } from "./harness.ts";

export async function fixtureBindRepository(
  harness: PostgresHarness,
  pool: pg.Pool,
  partition: Partition,
  repository: string,
): Promise<RepositoryBindingOutcome> {
  const recoveryEpoch = await postgresHarnessEpoch(harness.store);
  return postgresRepositoryBinding(pool).bind(
    checkedRepositoryBindingCommand({
      tenant: partition.tenant,
      project: partition.project,
      repository,
      recoveryEpoch,
      operation: `operation-${randomUUID()}`,
      authorityKind: "Administrator",
      authoritySubject: "test-operator",
    }),
  );
}

export async function fixtureBoundRepository(
  harness: PostgresHarness,
  pool: pg.Pool,
  partition: Partition,
  label: string,
): Promise<string> {
  const repository = `repository-${label}-${randomUUID()}`;
  assert.equal(
    await fixtureBindRepository(harness, pool, partition, repository),
    "Bound",
  );
  return repository;
}
