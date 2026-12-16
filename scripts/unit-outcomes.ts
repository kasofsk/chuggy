import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import type { TestsStreamEventMap } from "node:test";
import { inspect } from "node:util";

type TestEvent = TestsStreamEventMap["data"][0];

export const unitOutcomesLogCharsMax = 1_048_576;

export interface UnitOutcome {
  log: string;
  passed: boolean | undefined;
}

function unitOutcomesOf(
  outcomes: Map<string, UnitOutcome>,
  file: string | undefined,
): UnitOutcome | undefined {
  if (file === undefined) return undefined;
  const suite = relative(process.cwd(), resolve(file));
  let outcome = outcomes.get(suite);
  if (outcome === undefined) {
    outcome = { log: "", passed: undefined };
    outcomes.set(suite, outcome);
  }
  return outcome;
}

function unitOutcomesAppend(outcome: UnitOutcome, text: string): void {
  outcome.log += text;
  if (outcome.log.length > 2 * unitOutcomesLogCharsMax) {
    outcome.log = outcome.log.slice(-unitOutcomesLogCharsMax);
  }
}

function unitOutcomesFailure(name: string, error: unknown): string {
  const cause =
    error instanceof Error && error.cause !== undefined ? error.cause : error;
  const shown = inspect(cause).replaceAll("\n", "\n    ");
  return `✖ ${name}\n    ${shown}\n`;
}

export function unitOutcomesRead(
  outcomes: Map<string, UnitOutcome>,
  event: TestEvent,
): void {
  if (event.type === "test:stdout" || event.type === "test:stderr") {
    const outcome = unitOutcomesOf(outcomes, event.data.file);
    if (outcome !== undefined) unitOutcomesAppend(outcome, event.data.message);
  } else if (event.type === "test:fail" && event.data.todo === undefined) {
    const outcome = unitOutcomesOf(outcomes, event.data.file);
    if (outcome !== undefined) {
      unitOutcomesAppend(
        outcome,
        unitOutcomesFailure(event.data.name, event.data.details.error),
      );
    }
  } else if (event.type === "test:complete" && event.data.nesting === 0) {
    const file = event.data.file;
    const outcome = unitOutcomesOf(outcomes, file);
    if (outcome !== undefined && file !== undefined) {
      if (event.data.name === relative(process.cwd(), resolve(file))) {
        outcome.passed = event.data.details.passed;
      }
    }
  }
}

function unitOutcomesWrite(
  results: string,
  suite: string,
  outcome: UnitOutcome,
): void {
  const kept = join(results, suite);
  mkdirSync(dirname(kept), { recursive: true });
  writeFileSync(`${kept}.log`, outcome.log);
  writeFileSync(
    `${kept}.outcome`,
    outcome.passed === true ? "pass\n" : "fail\n",
  );
}

export default async function* unitOutcomes(
  source: AsyncIterable<TestEvent>,
): AsyncGenerator<string> {
  const results = process.env["CHUG_UNIT_RESULTS"];
  if (results === undefined || results === "") {
    throw new Error(
      "unit-outcomes: CHUG_UNIT_RESULTS names no directory to write to",
    );
  }
  const outcomes = new Map<string, UnitOutcome>();
  for await (const event of source) unitOutcomesRead(outcomes, event);
  for (const [suite, outcome] of outcomes) {
    if (outcome.passed === undefined) continue;
    unitOutcomesWrite(results, suite, outcome);
    yield `${outcome.passed ? "pass" : "fail"}\t${suite}\n`;
  }
}
