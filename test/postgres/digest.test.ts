import assert from "node:assert/strict";
import { test } from "node:test";

import {
  journalChainDigest,
  journalChainGenesis,
  journalEnvelopeDigest,
} from "../../src/adapters/postgres/digest.ts";
import {
  asProjectId,
  asTenantId,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import { encodeEntry } from "../../src/interpreter/wire.ts";
import { postgresHarnessEntry, postgresHarnessJournal } from "./harness.ts";
import { asOperationId } from "../../src/interpreter/operationInbox.ts";

const pinnedPartition: Partition = {
  tenant: asTenantId("tenant-pinned"),
  project: asProjectId("project-pinned"),
};

const otherPartitions: readonly Partition[] = [
  { ...pinnedPartition, tenant: asTenantId("tenant-other") },
  { ...pinnedPartition, project: asProjectId("project-other") },
];

const pinnedGenesis =
  "8dc0f12f39ff19bd64e93e1909a62fa3f157c26b1c2cf345a8389d4513d83e27";

const pinnedWire: readonly string[] = [
  '{"seq":1,"event":{"type":"TicketCreated","value":{"id":1,"content":21,"dependencies":[],"workConfiguration":{"workload":22,"inputs":23,"executionRequirements":24,"resultContract":25},"evaluationPlan":{"stages":[{"key":1,"evaluators":[{"key":1,"task":{"workload":1,"inputs":2,"executionRequirements":3,"resultContract":4}}]}]},"finalizationConfiguration":26}}}',
  '{"seq":2,"event":{"type":"TicketDispatched","value":{"ticket":1,"source":9}}}',
];

const pinnedDigests: readonly string[] = [
  "4595e93b722f23f83862a05de58676f755af25ab0fd792a0bc6e0b0efa7e6353",
  "d06cc99da23f8340ecba5deeadb58e7de51312c85ee68e47b8ac7dfbd07e9d73",
];

test("the encoder writes the bytes these vectors were taken from", () => {
  const journal = postgresHarnessJournal();
  assert.equal(journal.length, pinnedWire.length);
  assert.deepEqual(journal.map(encodeEntry), pinnedWire);
});

test("the genesis that partition chains from is the one written down here", () => {
  assert.equal(journalChainGenesis(pinnedPartition), pinnedGenesis);
});

test("the chain those bytes produce is the one written down here", () => {
  let previous = pinnedGenesis;
  const chained = pinnedWire.map((text) => {
    previous = journalChainDigest(pinnedPartition, previous, text);
    return previous;
  });
  assert.deepEqual(chained, pinnedDigests);
});

test("a chain built for one partition does not verify under another", () => {
  const first = encodeEntry(postgresHarnessEntry(0));
  const genesis = journalChainGenesis(pinnedPartition);
  const home = journalChainDigest(pinnedPartition, genesis, first);
  for (const other of otherPartitions) {
    assert.notEqual(journalChainGenesis(other), genesis);
    assert.notEqual(
      journalChainDigest(other, journalChainGenesis(other), first),
      home,
    );
    assert.notEqual(journalChainDigest(other, genesis, first), home);
  }
});

test("the complete envelope digest covers cause and release configuration", () => {
  const entry = postgresHarnessEntry(0);
  const previous = journalChainGenesis(pinnedPartition);
  const envelope = {
    entryText: encodeEntry(entry),
    cause: { kind: "Operation" as const, id: asOperationId("operation") },
    configuration: {
      configurationRevision: "config-1",
      configurationDigest: "digest-1",
    },
    eventSchemaVersion: 1 as const,
    decisionSemanticsVersion: 1 as const,
  };
  const digest = journalEnvelopeDigest(pinnedPartition, previous, envelope);
  assert.notEqual(
    journalEnvelopeDigest(pinnedPartition, previous, {
      ...envelope,
      cause: { kind: "Operation", id: asOperationId("other-operation") },
    }),
    digest,
  );
  assert.notEqual(
    journalEnvelopeDigest(pinnedPartition, previous, {
      ...envelope,
      configuration: {
        ...envelope.configuration,
        configurationDigest: "digest-2",
      },
    }),
    digest,
  );
  assert.notEqual(
    journalEnvelopeDigest(pinnedPartition, previous, {
      ...envelope,
      eventSchemaVersion: 2,
    }),
    digest,
  );
  assert.notEqual(
    journalEnvelopeDigest(pinnedPartition, previous, {
      ...envelope,
      decisionSemanticsVersion: 2,
    }),
    digest,
  );
});

test("the chain covers the stored text and not what it decodes to", () => {
  const stored = pinnedWire[0];
  assert.ok(stored !== undefined);
  const spaced = JSON.stringify(JSON.parse(stored), undefined, 1);
  assert.deepEqual(JSON.parse(spaced), JSON.parse(stored));
  assert.notEqual(
    journalChainDigest(pinnedPartition, pinnedGenesis, spaced),
    journalChainDigest(pinnedPartition, pinnedGenesis, stored),
  );
});
