import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isDeepStrictEqual } from "node:util";

import type { Config } from "../../src/domain/config.ts";
import type {
  LastDecision,
  TicketGraph,
} from "../../src/domain/generated/modelTypes.ts";
import type { StepView } from "../../src/domain/invariants.ts";
import { evolve } from "../../src/domain/evolve.ts";
import { evolveLedgers, type Ledgers } from "../../src/domain/ledger.ts";
import {
  decodeTrace,
  decodeValue,
  encodeValue,
  field,
  stateValue,
  type ItfMap,
  type ItfRecord,
  type ItfSet,
  type ItfState,
  type ItfTrace,
  type ItfTuple,
  type ItfValue,
  type ItfVariant,
} from "../itf/decode.ts";
import {
  decodeLastDecision,
  decodeLedgers,
  decodeTicketGraph,
  encodeLastDecision,
  encodeLedgers,
  encodeTicketGraph,
} from "../itf/vocabulary.ts";
import { CONFIGS } from "../domain/configs.ts";
import { replayStep, type Picks } from "./dispatch.ts";
import { bundleHolds, evaluateBundle, type BundleVerdict } from "./evaluate.ts";

const GOLDEN_DIR =
  process.env["CHUG_GOLDEN_DIR"] ?? join(import.meta.dirname, "..", "golden");

const DETAILED = 3;

const SUFFIX = ".itf.json";

interface Row {
  readonly name: string;
  readonly instance: string;
  readonly steps: number;
}

interface Golden {
  readonly row: Row;
  readonly raw: { states: Record<string, unknown>[] };
  readonly trace: ItfTrace;
  readonly ticketsVar: string;
  readonly stepVar: string;
  readonly prevVar: string;
  readonly ledgersVar: string;
  readonly prevLedgersVar: string;
}

interface Finding {
  readonly kind: string;
  readonly where: string;
  readonly what: string;
  readonly detail: readonly string[];
}

interface Run {
  readonly findings: Finding[];
  readonly decided: Set<string>;
  readonly carried: Set<string>;
  steps: number;
  evaluated: number;
}

function rows(): readonly Row[] {
  const doc = JSON.parse(
    readFileSync(join(GOLDEN_DIR, "manifest.json"), "utf8"),
  ) as { goldens?: unknown };
  const goldens: readonly Row[] = Array.isArray(doc.goldens)
    ? (doc.goldens as readonly Row[])
    : [];
  if (goldens.length === 0) {
    throw new Error(`replay: ${GOLDEN_DIR}/manifest.json lists no goldens`);
  }
  return goldens;
}

function loadGolden(row: Row): Golden {
  const raw = JSON.parse(
    readFileSync(join(GOLDEN_DIR, `${row.name}${SUFFIX}`), "utf8"),
  ) as { states: Record<string, unknown>[] };
  const trace = decodeTrace(raw);
  const ticketsVar = trace.vars.find((v) => v.endsWith("::tickets"));
  const stepVar = trace.vars.find((v) => v.endsWith("::lastStep"));
  const prevVar = trace.vars.find((v) => v.endsWith("::prevTickets"));
  const ledgersVar = trace.vars.find((v) => v.endsWith("::ledgers"));
  const prevLedgersVar = trace.vars.find((v) => v.endsWith("::prevLedgers"));
  if (
    ticketsVar === undefined ||
    stepVar === undefined ||
    prevVar === undefined ||
    ledgersVar === undefined ||
    prevLedgersVar === undefined
  ) {
    throw new Error(
      `replay: ${row.name}: the state variables are not in this trace`,
    );
  }
  return {
    row,
    raw,
    trace,
    ticketsVar,
    stepVar,
    prevVar,
    ledgersVar,
    prevLedgersVar,
  };
}

function stateAt(golden: Golden, index: number): ItfState {
  const state = golden.trace.states[index];
  if (state === undefined) {
    throw new Error(`replay: ${golden.row.name} has no state ${String(index)}`);
  }
  return state;
}

function rawAt(golden: Golden, index: number, name: string): unknown {
  const state = golden.raw.states[index];
  if (state === undefined) {
    throw new Error(`replay: ${golden.row.name} has no state ${String(index)}`);
  }
  return state[name];
}

function recorded(raw: ItfValue, name: string): boolean {
  return (
    typeof raw === "object" &&
    !Array.isArray(raw) &&
    raw.kind === "record" &&
    raw.fields.has(name)
  );
}

function actionOf(state: ItfState): string {
  const action = stateValue(state, "mbt::actionTaken");
  if (typeof action !== "string") {
    throw new Error(
      `replay: state ${String(state.index)} records no action name`,
    );
  }
  return action;
}

function picksOf(state: ItfState): Picks {
  const raw = stateValue(state, "mbt::nondetPicks");
  const some = (name: string): ItfValue | undefined => {
    if (!recorded(raw, name)) return undefined;
    const option = field(raw, name);
    if (
      typeof option !== "object" ||
      Array.isArray(option) ||
      option.kind !== "variant"
    ) {
      throw new Error(`replay: pick ${name} is not an option`);
    }
    return option.tag === "Some" ? option.value : undefined;
  };
  return {
    ticket: some("j"),
    dependencies: some("dependencies_"),
    stages: some("stages"),
    source: some("source"),
    onFailure: some("onFailure"),
    report: some("report"),
    result: some("result"),
    command: some("command"),
  };
}

function eventAt(golden: Golden, index: number): string | undefined {
  return decisionTag(
    decodeLastDecision(stateValue(stateAt(golden, index), golden.stepVar)),
  );
}

function decisionTag(last: LastDecision): string | undefined {
  if (last === "NoDecision") return undefined;
  return last.type === "Decided" ? last.value.event.type : last.value.type;
}

function ghostAt(
  golden: Golden,
  index: number,
): {
  readonly last: LastDecision;
  readonly pre: TicketGraph;
  readonly preLedgers: Ledgers;
} {
  const state = stateAt(golden, index);
  return {
    last: decodeLastDecision(stateValue(state, golden.stepVar)),
    pre: decodeTicketGraph(stateValue(state, golden.prevVar)),
    preLedgers: decodeLedgers(stateValue(state, golden.prevLedgersVar)),
  };
}

function terse(value: unknown): string {
  return terseValue(decodeValue(value));
}

function terseValue(value: ItfValue): string {
  if (typeof value === "bigint") return value.toString();
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(terseValue).join(", ")}]`;
  return terseContainer(value);
}

function terseContainer(
  value: ItfMap | ItfRecord | ItfSet | ItfTuple | ItfVariant,
): string {
  switch (value.kind) {
    case "set":
      return `{${value.elements.map(terseValue).join(", ")}}`;
    case "tuple":
      return value.elements.length === 0
        ? ""
        : `(${value.elements.map(terseValue).join(", ")})`;
    case "map":
      return `[${value.entries.map(terseEntry).join(", ")}]`;
    case "variant": {
      const payload = terseValue(value.value);
      return payload === "" ? value.tag : `${value.tag}(${payload})`;
    }
    case "record":
      return `{${[...value.fields]
        .map(([name, held]) => `${name}: ${terseValue(held)}`)
        .join(", ")}}`;
  }
}

function terseEntry([key, held]: readonly [ItfValue, ItfValue]): string {
  return `${terseValue(key)} -> ${terseValue(held)}`;
}

function terseField(value: ItfValue | undefined): string {
  return value === undefined ? "(absent)" : terseValue(value);
}

function ticketsOf(encoded: unknown): ReadonlyMap<string, ItfValue> {
  const decoded = decodeValue(encoded);
  const out = new Map<string, ItfValue>();
  if (
    typeof decoded !== "object" ||
    Array.isArray(decoded) ||
    decoded.kind !== "map"
  ) {
    return out;
  }
  for (const [key, ticket] of decoded.entries) {
    out.set(typeof key === "bigint" ? key.toString() : terseValue(key), ticket);
  }
  return out;
}

function fieldsOf(value: ItfValue | undefined): ReadonlyMap<string, ItfValue> {
  return typeof value === "object" &&
    !Array.isArray(value) &&
    value.kind === "record"
    ? value.fields
    : new Map<string, ItfValue>();
}

function fieldDiff(
  subject: string,
  got: ItfValue | undefined,
  want: ItfValue | undefined,
): string[] {
  const mine = fieldsOf(got);
  const theirs = fieldsOf(want);
  const names = [...new Set([...mine.keys(), ...theirs.keys()])].sort();
  const rows = names.flatMap((name) =>
    isDeepStrictEqual(mine.get(name), theirs.get(name))
      ? []
      : [
          `  ${subject} ${name}: replayed ${terseField(mine.get(name))}, golden ${terseField(theirs.get(name))}`,
        ],
  );
  return rows.length > 0
    ? rows
    : [
        `  ${subject} replayed: ${terseField(got)}`,
        `  ${subject} golden  : ${terseField(want)}`,
      ];
}

function graphDiff(got: unknown, want: unknown): string[] {
  const mine = ticketsOf(got);
  const theirs = ticketsOf(want);
  const ids = [...new Set([...mine.keys(), ...theirs.keys()])].sort();
  return ids.flatMap((id) => {
    if (mine.has(id) !== theirs.has(id)) {
      return [
        `  ticket ${id} is only in the ${mine.has(id) ? "replay" : "golden"}`,
      ];
    }
    return isDeepStrictEqual(mine.get(id), theirs.get(id))
      ? []
      : fieldDiff(`ticket ${id}`, mine.get(id), theirs.get(id));
  });
}

function graphLines(label: string, encoded: unknown): string[] {
  return [...ticketsOf(encoded)].map(
    ([id, ticket]) => `  ${label} ticket ${id}: ${terseValue(ticket)}`,
  );
}

function siteOf(golden: Golden, index: number, action: string): string {
  return `${golden.row.name} state ${String(index)} (${action})`;
}

function decisionFinding(
  golden: Golden,
  index: number,
  action: string,
  last: LastDecision,
): readonly Finding[] {
  const got = encodeValue(encodeLastDecision(last));
  const want = rawAt(golden, index, golden.stepVar);
  if (isDeepStrictEqual(got, want)) return [];
  return [
    {
      kind: "decision",
      where: siteOf(golden, index, action),
      what: "the decision diverged",
      detail: [
        `  decision replayed: ${terse(got)}`,
        `  decision golden  : ${terse(want)}`,
      ],
    },
  ];
}

function graphFinding(
  golden: Golden,
  index: number,
  action: string,
  view: StepView,
): readonly Finding[] {
  const got = encodeValue(encodeTicketGraph(view.post));
  const want = rawAt(golden, index, golden.ticketsVar);
  const gotLedgers = encodeValue(encodeLedgers(view.postLedgers));
  const wantLedgers = rawAt(golden, index, golden.ledgersVar);
  return [
    ...(isDeepStrictEqual(got, want)
      ? []
      : [
          {
            kind: "post-state",
            where: siteOf(golden, index, action),
            what: "the post-state diverged",
            detail: graphDiff(got, want),
          },
        ]),
    ...(isDeepStrictEqual(gotLedgers, wantLedgers)
      ? []
      : [
          {
            kind: "ledgers",
            where: siteOf(golden, index, action),
            what: "the ledgers diverged",
            detail: graphDiff(gotLedgers, wantLedgers),
          },
        ]),
  ];
}

function bundleWhat(verdict: BundleVerdict): string {
  const parts: string[] = [];
  if (verdict.failed.length > 0) {
    parts.push(`came back false: ${verdict.failed.join(", ")}`);
  }
  if (verdict.refused.length > 0) {
    parts.push(`could not be asked: ${verdict.refused.join(", ")}`);
  }
  return `these invariants ${parts.join("; ")}`;
}

function bundleFinding(
  golden: Golden,
  index: number,
  action: string,
  view: StepView,
  config: Config,
): readonly Finding[] {
  const verdict = evaluateBundle(config, view);
  if (bundleHolds(verdict)) return [];
  const where = `${GOLDEN_DIR}/${golden.row.name}${SUFFIX}`;
  return [
    {
      kind: "bundle",
      where: siteOf(golden, index, action),
      what: bundleWhat(verdict),
      detail: [
        `  decision: ${terse(encodeValue(encodeLastDecision(view.last)))}`,
        ...graphLines("post", encodeValue(encodeTicketGraph(view.post))),
        index === 0
          ? "  pre is this same state, which is what an initial state means"
          : `  pre is state ${String(index - 1)} of ${where}`,
      ],
    },
  ];
}

function checkInit(golden: Golden, config: Config, run: Run): void {
  const post = decodeTicketGraph(
    stateValue(stateAt(golden, 0), golden.ticketsVar),
  );
  const postLedgers = decodeLedgers(
    stateValue(stateAt(golden, 0), golden.ledgersVar),
  );
  run.evaluated++;
  run.findings.push(
    ...bundleFinding(
      golden,
      0,
      "init",
      { ...ghostAt(golden, 0), post, postLedgers },
      config,
    ),
  );
}

function checkStep(
  golden: Golden,
  config: Config,
  index: number,
  run: Run,
): void {
  const after = stateAt(golden, index);
  const action = actionOf(after);
  const pre = decodeTicketGraph(
    stateValue(stateAt(golden, index - 1), golden.ticketsVar),
  );
  const preLedgers = decodeLedgers(
    stateValue(stateAt(golden, index - 1), golden.ledgersVar),
  );
  const decision = replayStep(pre, action, picksOf(after));
  run.steps++;
  const moved =
    decision?.type === "TicketDecided"
      ? {
          graph: evolve(pre, decision.value.event),
          ledgers: evolveLedgers(pre, preLedgers, decision.value.event),
        }
      : { graph: pre, ledgers: preLedgers };
  const view: StepView =
    decision === undefined
      ? { ...ghostAt(golden, index - 1), post: pre, postLedgers: preLedgers }
      : {
          pre,
          preLedgers,
          last:
            decision.type === "TicketRefused"
              ? { type: "Refused", value: decision.value }
              : { type: "Decided", value: decision.value },
          post: moved.graph,
          postLedgers: moved.ledgers,
        };
  const tag = decisionTag(view.last);
  if (decision !== undefined && tag !== undefined) run.decided.add(tag);
  run.findings.push(
    ...decisionFinding(golden, index, action, view.last),
    ...graphFinding(golden, index, action, view),
  );
  run.evaluated++;
  run.findings.push(...bundleFinding(golden, index, action, view, config));
}

function replayGolden(golden: Golden, config: Config, run: Run): void {
  checkInit(golden, config, run);
  for (let index = 1; index < golden.trace.states.length; index++) {
    const carried = eventAt(golden, index);
    if (carried !== undefined) run.carried.add(carried);
    checkStep(golden, config, index, run);
  }
}

function inPrintOrder(findings: readonly Finding[]): readonly Finding[] {
  const seen = new Set<string>();
  const first: Finding[] = [];
  const rest: Finding[] = [];
  for (const finding of findings) {
    if (seen.has(finding.kind)) rest.push(finding);
    else {
      seen.add(finding.kind);
      first.push(finding);
    }
  }
  return [...first, ...rest];
}

function report(run: Run): string {
  if (run.findings.length === 0) return "";
  const kinds = new Set(run.findings.map((finding) => finding.kind)).size;
  const detailed = Math.max(DETAILED, kinds);
  const shown = inPrintOrder(run.findings)
    .slice(0, detailed)
    .flatMap((finding) => [
      `${finding.where}: ${finding.what}`,
      ...finding.detail,
    ]);
  const rest = run.findings.length - detailed;
  const tail =
    rest > 0 ? [`and ${String(rest)} further finding(s) not printed`] : [];
  const ordering = kinds > 1 ? ", one of each kind first" : "";
  return [
    `the replay found ${String(run.findings.length)} finding(s) against the committed corpus${ordering}:`,
    ...shown,
    ...tail,
  ].join("\n");
}

function replayCorpus(): Run {
  const run: Run = {
    findings: [],
    decided: new Set(),
    carried: new Set(),
    steps: 0,
    evaluated: 0,
  };
  for (const row of rows()) {
    const config = CONFIGS[row.instance];
    assert.ok(config, `${row.name}: ${row.instance} has no configuration here`);
    replayGolden(loadGolden(row), config, run);
  }
  return run;
}

let pass: Run | undefined;
function corpusRun(): Run {
  pass ??= replayCorpus();
  return pass;
}

test("every golden step reproduces the model's step, and every state holds the bundle", () => {
  const run = corpusRun();
  assert.ok(run.findings.length === 0, report(run));
});

test("the replay consumed every step and every state the manifest accounts for", () => {
  const run = corpusRun();
  const steps = rows().reduce((n, row) => n + row.steps, 0);
  assert.equal(
    run.steps,
    steps,
    "the replay did not consume every step the manifest counts",
  );
  assert.equal(
    run.evaluated,
    steps + rows().length,
    "the bundle was not evaluated on every state, initial states included",
  );
});

test("what the replay consumed is the whole corpus in the directory", () => {
  const named = new Set(rows().map((row) => row.name));
  const found = readdirSync(GOLDEN_DIR)
    .filter((entry) => entry.endsWith(SUFFIX))
    .map((entry) => entry.slice(0, -SUFFIX.length));
  for (const golden of found) {
    assert.ok(
      named.has(golden),
      `${golden}${SUFFIX} is in ${GOLDEN_DIR} with no manifest row, so nothing replayed it`,
    );
  }
  for (const row of named) {
    assert.ok(
      found.includes(row),
      `manifest row ${row} names a golden ${GOLDEN_DIR} does not hold`,
    );
  }
});

test("the deciders produced every event and every refusal the corpus carries", () => {
  assert.deepEqual(
    [...corpusRun().decided].sort(),
    [...corpusRun().carried].sort(),
  );
});

test("every golden's initial state is the one a fresh graph starts from", () => {
  for (const row of rows()) {
    const golden = loadGolden(row);
    assert.equal(
      decodeTicketGraph(stateValue(stateAt(golden, 0), golden.ticketsVar))
        .tickets.size,
      0,
      `${row.name}: a run starts with no tickets, because authoring is the only source`,
    );
  }
});
