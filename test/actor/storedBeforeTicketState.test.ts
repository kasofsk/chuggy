import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { commandSubject } from "../../src/actor/command.ts";
import { decisionSemanticsVersionCurrent } from "../../src/actor/decisionSemantics.ts";
import {
  genesis,
  replayStep,
  storedJournalLegalOn,
  type Replayed,
  type StoredEntry,
} from "../../src/actor/journal.ts";
import type { Config } from "../../src/domain/config.ts";
import { commandTaken, decide } from "../../src/domain/deciders.ts";
import type {
  Entry,
  Obligation,
  TicketCommand,
} from "../../src/domain/generated/modelTypes.ts";
import { asTicketId } from "../../src/domain/ids.ts";
import { genesisLedgers, ledgerAt } from "../../src/domain/ledger.ts";
import { ticketAt } from "../../src/domain/ticketGraph.ts";
import {
  decodeEntry,
  decodeObligation,
  decodeTicketCommand,
  encodeEntry,
  encodeObligation,
} from "../../src/generated/model-api.ts";
import { materializationOf } from "../../src/interpreter/decisionPlan.ts";
import {
  deriveDispatchCandidates,
  type DispatchContractPin,
} from "../../src/interpreter/dispatchView.ts";
import type { DecisionInput } from "../../src/interpreter/projectDiscovery.ts";
import {
  projectionChanges,
  projectionOf,
  projectWriterSpawnSourceRef,
} from "../../src/interpreter/projectWriter.ts";
import { reworkPolicy } from "../../src/interpreter/reworkCap.ts";
import { decodeTrace, stateValue } from "../itf/decode.ts";
import { decodeDecidedStep } from "../itf/vocabulary.ts";

interface StoredRow {
  readonly entry: unknown;
  readonly obligations: readonly unknown[];
}

interface Pinned {
  readonly commands?: readonly unknown[];
  readonly rows: readonly StoredRow[];
  readonly expected: readonly {
    readonly projection: unknown;
    readonly materialization: unknown;
    readonly spawnSource?: number;
    readonly candidates: readonly (readonly [number, number])[];
  }[];
  readonly final: unknown;
}

const pinned = JSON.parse(
  readFileSync(
    join(import.meta.dirname, "stored-before-ticket-state.json"),
    "utf8",
  ),
) as {
  readonly cyclesMax: number;
  readonly config: Config;
  readonly result: Readonly<Record<string, Pinned>>;
};

const goldenDir = join(
  import.meta.dirname,
  "..",
  "fixtures",
  "corpus-before-dependency-change",
);
const goldenNames = (
  JSON.parse(readFileSync(join(goldenDir, "manifest.json"), "utf8")) as {
    goldens: readonly { name: string }[];
  }
).goldens.map((row) => row.name);

const drivenName = "stored-rework-and-finalization-resume";

const contract: DispatchContractPin = {
  configurationRevision: "r",
  configurationDigest: "d",
  configurationCanonical: "c",
};

const input = { source: {} } as unknown as DecisionInput;

const plain = (value: unknown): unknown => JSON.parse(JSON.stringify(value));

function storedOf(journal: Pinned): readonly {
  readonly entry: Entry;
  readonly obligations: readonly Obligation[];
}[] {
  return journal.rows.map((row) => ({
    entry: decodeEntry(row.entry),
    obligations: row.obligations.map(decodeObligation),
  }));
}

function storedEntries(journal: Pinned): readonly StoredEntry[] {
  return storedOf(journal).map(({ entry }) => ({
    entry,
    semantics: decisionSemanticsVersionCurrent,
  }));
}

function reemitted(name: string): readonly StoredRow[] {
  const trace = decodeTrace(
    JSON.parse(
      readFileSync(join(goldenDir, `${name}.itf.json`), "utf8"),
    ) as unknown,
  );
  const stepVar = trace.vars.find((v) => v.endsWith("::lastStep"));
  assert.ok(stepVar, `${name} records no decision`);
  const rows: StoredRow[] = [];
  trace.states.forEach((state, at) => {
    if (at === 0 || stateValue(state, "mbt::actionTaken") === "settle") return;
    const decided = decodeDecidedStep(stateValue(state, stepVar));
    if (decided !== undefined)
      rows.push({
        entry: encodeEntry({ seq: rows.length + 1, event: decided.event }),
        obligations: decided.obligations.map(encodeObligation),
      });
  });
  return rows;
}

test("the pin covers every golden the manifest names and the driven journal", () => {
  assert.equal(decisionSemanticsVersionCurrent, 8);
  assert.deepEqual(
    Object.keys(pinned.result).sort(),
    [...goldenNames, drivenName].sort(),
  );
  assert.ok(pinned.result[drivenName]?.commands?.length);
});

for (const [name, journal] of Object.entries(pinned.result)) {
  test(`${name}: the stored journal is legal and derives what the previous image derived`, () => {
    assert.ok(storedJournalLegalOn(storedEntries(journal)));
    let held: Replayed = { graph: genesis, ledgers: genesisLedgers };
    const versions = new Map<number, number>();
    const contracts = new Map<number, DispatchContractPin>();
    storedOf(journal).forEach(({ entry, obligations }, at) => {
      const expected = journal.expected[at];
      assert.ok(expected, `${name} row ${String(at + 1)} has no pin`);
      const post = replayStep(held, entry.event);
      const projection = projectionChanges(held.graph, post.graph, entry.event);
      for (const row of projection) versions.set(row.ticket, entry.seq);
      if (entry.event.type === "TicketCreated")
        contracts.set(entry.event.value.id, contract);
      const where = `${name} row ${String(at + 1)} (${entry.event.type})`;
      assert.deepEqual(plain(projection), expected.projection, where);
      assert.deepEqual(
        plain(materializationOf(input, held, post, entry, obligations)),
        expected.materialization,
        where,
      );
      const spawn = obligations.find(
        (obligation) => obligation.type === "ExecuteTask",
      );
      assert.equal(
        spawn === undefined
          ? undefined
          : projectWriterSpawnSourceRef(
              ticketAt(post.graph, asTicketId(spawn.value.ticket)).state,
            ),
        expected.spawnSource,
        where,
      );
      assert.deepEqual(
        deriveDispatchCandidates(post.graph, versions, contracts).map(
          (candidate) => [candidate.ticket, candidate.ticketVersion],
        ),
        expected.candidates,
        where,
      );
      held = post;
    });
    assert.deepEqual(plain(projectionOf(held.graph)), journal.final);
  });
}

for (const name of goldenNames) {
  test(`${name}: the frozen golden decides the rows the previous image stored`, () => {
    const journal = pinned.result[name];
    assert.ok(journal, `${name} has no pin`);
    assert.deepEqual(plain(reemitted(name)), journal.rows);
  });
}

test("the driven journal's commands decide its rows again under the rework cap", () => {
  const journal = pinned.result[drivenName];
  assert.ok(journal?.commands);
  let held: Replayed = { graph: genesis, ledgers: genesisLedgers };
  const rows = journal.commands.map((text, at): StoredRow => {
    const command: TicketCommand = decodeTicketCommand(text);
    assert.ok(commandTaken(pinned.config, command));
    const subject = commandSubject(command);
    const ticket = held.graph.tickets.get(subject);
    const policy =
      ticket === undefined
        ? () => "EscalateEvaluationFailure" as const
        : reworkPolicy(
            ticket,
            ledgerAt(held.ledgers, subject),
            pinned.cyclesMax,
          );
    const decision = decide(held.graph, command, policy);
    assert.equal(decision.type, "TicketDecided", `command ${String(at + 1)}`);
    if (decision.type !== "TicketDecided") throw new Error("unreachable");
    held = replayStep(held, decision.value.event);
    return {
      entry: encodeEntry({ seq: at + 1, event: decision.value.event }),
      obligations: decision.value.obligations.map(encodeObligation),
    };
  });
  assert.deepEqual(plain(rows), journal.rows);
});
