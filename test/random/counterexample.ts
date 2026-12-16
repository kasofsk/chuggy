import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Config } from "../../src/domain/config.ts";
import type { StepView } from "../../src/domain/invariants.ts";
import {
  encodeLastDecision,
  encodeLedgers,
  encodeTicketGraph,
  encodeOption,
} from "../itf/vocabulary.ts";
import { genesisLedgers } from "../../src/domain/ledger.ts";
import { encodeValue, type ItfValue } from "../itf/decode.ts";
import { drawnWire, type Drawn } from "./draws.ts";
import { initialView } from "../domain/fixtures.ts";
import { shrinkSteps } from "./shrink.ts";
import {
  walkInit,
  walkRecord,
  walkReplay,
  type Decide,
  type StepFailure,
  type WalkOutcome,
  type WalkStep,
} from "./walk.ts";

export function seedLabel(seed: number): string {
  return `0x${seed.toString(16)}`;
}

function nondetPicksOf(drawn: Drawn): unknown {
  return Object.fromEntries(
    Object.entries(drawnWire(drawn)).map(([name, wire]) => [
      name,
      encodeOption(wire as ItfValue | undefined),
    ]),
  );
}

export function counterexampleDocument(
  config: Config,
  instance: string,
  steps: readonly WalkStep[],
  decide: Decide,
): unknown {
  const ticketsVar = `${instance}::chuggy_domain::tickets`;
  const lastStepVar = `${instance}::chuggy_domain::lastStep`;
  const prevVar = `${instance}::chuggy_domain::prevTickets`;
  const ledgersVar = `${instance}::chuggy_domain::ledgers`;
  const prevLedgersVar = `${instance}::chuggy_domain::prevLedgers`;
  const variables = (view: StepView) => ({
    [lastStepVar]: encodeValue(encodeLastDecision(view.last)),
    [ledgersVar]: encodeValue(encodeLedgers(view.postLedgers)),
    [prevLedgersVar]: encodeValue(encodeLedgers(view.preLedgers)),
    [prevVar]: encodeValue(encodeTicketGraph(view.pre)),
    [ticketsVar]: encodeValue(encodeTicketGraph(view.post)),
  });
  const states: unknown[] = [
    {
      "#meta": { index: 0 },
      "mbt::actionTaken": "init",
      "mbt::nondetPicks": nondetPicksOf({}),
      ...variables(initialView(walkInit(config), genesisLedgers)),
    },
  ];
  for (const { step, view } of walkRecord(config, steps, decide)) {
    states.push({
      "#meta": { index: states.length },
      "mbt::actionTaken": step.action,
      "mbt::nondetPicks": nondetPicksOf(step.drawn),
      ...variables(view),
    });
  }
  return {
    "#meta": {
      format: "ITF",
      "format-description":
        "https://apalache-mc.org/docs/adr/015adr-trace.html",
      source: "test/random/walk.ts",
      status: "violation",
    },
    vars: [
      "mbt::actionTaken",
      "mbt::nondetPicks",
      lastStepVar,
      ledgersVar,
      prevLedgersVar,
      prevVar,
      ticketsVar,
    ],
    states,
  };
}

export interface WrittenCounterexample {
  readonly file: string;
  readonly directory: string;
}

export function writeCounterexample(
  directory: string,
  config: Config,
  instance: string,
  seed: number,
  steps: readonly WalkStep[],
  decide: Decide,
  purpose: string,
): WrittenCounterexample {
  const name = `walk-${instance}-${seedLabel(seed)}`;
  const document = counterexampleDocument(config, instance, steps, decide);
  mkdirSync(directory, { recursive: true });
  const file = join(directory, `${name}.itf.json`);
  writeFileSync(file, `${JSON.stringify(document, null, 2)}\n`);
  const manifest = {
    goldens: [
      {
        name,
        instance,
        seed: seedLabel(seed),
        source: "test/random/walk.ts",
        steps: steps.length,
        purpose,
      },
    ],
  };
  writeFileSync(
    join(directory, "manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );
  return { file, directory };
}

function failureLines(failure: StepFailure): string {
  const parts: string[] = [];
  if (failure.failed.length > 0) {
    parts.push(
      `these invariants came back false: ${failure.failed.join(", ")}`,
    );
  }
  if (failure.refused.length > 0) {
    parts.push(`these could not be asked: ${failure.refused.join(", ")}`);
  }
  if (failure.emissions.length > 0) {
    parts.push(`completion emissions: ${failure.emissions.join("; ")}`);
  }
  if (failure.broke !== undefined) parts.push(failure.broke);
  return parts.join("; ");
}

export function counterexampleReport(
  config: Config,
  instance: string,
  seed: number,
  outcome: WalkOutcome,
  decide: Decide,
  directory: string | undefined,
): string {
  const finding = outcome.finding;
  if (finding === undefined) {
    throw new Error("counterexample: the outcome carries no finding to report");
  }
  const lines = [
    `${instance} seed ${seedLabel(seed)}: step ${String(finding.step)} (${finding.action}): ${failureLines(finding.failure)}`,
  ];
  lines.push(
    ...counterexampleReportFixture(
      config,
      instance,
      seed,
      outcome,
      decide,
      directory,
    ),
  );
  lines.push(
    `rerun with: CHUG_WALK_SEED=${seedLabel(seed)} CHUG_WALK_INSTANCE=${instance} node --test test/random/walk.test.ts`,
  );
  return lines.join("\n");
}

function counterexampleReportFixture(
  config: Config,
  instance: string,
  seed: number,
  outcome: WalkOutcome,
  decide: Decide,
  directory: string | undefined,
): readonly string[] {
  if (outcome.finding?.failure.broke !== undefined) {
    return ["no fixture: the failing step produced no decision to record"];
  }
  const shrunk = shrinkSteps(config, outcome.steps, decide);
  const replayed = walkReplay(config, shrunk, decide);
  if (
    replayed.kind !== "finding" ||
    replayed.finding.failure.broke !== undefined
  ) {
    return [
      "no fixture: the shrunk trace's failing step produced no decision to record",
    ];
  }
  const where = directory ?? mkdtempSync(join(tmpdir(), "chuggy-walk-"));
  const written = writeCounterexample(
    where,
    config,
    instance,
    seed,
    shrunk,
    decide,
    `the walk's counterexample: ${failureLines(replayed.finding.failure)}`,
  );
  return [
    `shrunk to ${String(shrunk.length)} step(s) and written as a corpus: ${written.file}`,
    `replay it with: CHUG_GOLDEN_DIR=${written.directory} node --test test/conformance/replay.test.ts`,
  ];
}
