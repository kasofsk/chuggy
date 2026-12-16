import assert from "node:assert/strict";
import { test } from "node:test";

import {
  recordScheduler,
  schedulerTelemetry,
  silentExecutionSchedulerMetrics,
  silentSchedulerTelemetry,
  type ExecutionSchedulerMetrics,
  type SchedulerTelemetry,
} from "../../src/interpreter/executionScheduler.ts";
import {
  allSchedulerObservations,
  recordingMetrics,
  throwingMetrics,
} from "./schedulerSinks.ts";
import { telemetryEmitted } from "./telemetrySinks.ts";

type Assignable<A, B> = [A] extends [B] ? true : false;

type Answers = {
  [Name in keyof ExecutionSchedulerMetrics]: ReturnType<
    ExecutionSchedulerMetrics[Name]
  >;
};

test("a bare sink cannot stand where the scheduler wants telemetry", () => {
  const bareIsNotTelemetry: Assignable<
    ExecutionSchedulerMetrics,
    SchedulerTelemetry
  > = false;
  const sealedIsTelemetry: Assignable<
    ReturnType<typeof schedulerTelemetry>,
    SchedulerTelemetry
  > = true;
  assert.equal(bareIsNotTelemetry, false);
  assert.equal(sealedIsTelemetry, true);
});

test("recording an observation answers nothing a branch could read", () => {
  const answersNothing: Assignable<
    ReturnType<typeof recordScheduler>,
    void
  > = true;
  const answersNoValue: Assignable<
    ReturnType<typeof recordScheduler>,
    boolean
  > = false;
  assert.equal(answersNothing, true);
  assert.equal(answersNoValue, false);
});

test("every declared observation answers nothing, so none of them can be read", () => {
  const everyAnswerIsNothing: Assignable<Answers[keyof Answers], void> = true;
  const noAnswerIsAValue: Assignable<Answers[keyof Answers], boolean> = false;
  assert.equal(everyAnswerIsNothing, true);
  assert.equal(noAnswerIsAValue, false);
});

test("a failing observation is not raised at the move that made it", () => {
  const thrown: string[] = [];
  const telemetry = schedulerTelemetry(throwingMetrics(thrown));
  recordScheduler(telemetry, (metrics) => {
    metrics.reaping(1);
  });
  assert.deepEqual(thrown, ["reaping"]);
});

test("a failing observation abandons the rest of its own block and nothing else", () => {
  const seen: string[] = [];
  const thrown: string[] = [];
  const telemetry = schedulerTelemetry({
    ...recordingMetrics(seen),
    reaping: () => {
      thrown.push("reaping");
      throw new Error("telemetry reaping failed");
    },
  });
  recordScheduler(telemetry, (metrics) => {
    metrics.reaping(1);
    metrics.fencing("Epoch", 2);
  });
  recordScheduler(telemetry, (metrics) => {
    metrics.fencing("Cancellation", 3);
  });
  assert.deepEqual(thrown, ["reaping"]);
  assert.deepEqual(seen, ["fencing:Cancellation:3"]);
});

test("the sink a caller supplies no telemetry for accepts every observation", () => {
  for (const name of allSchedulerObservations) {
    assert.equal(
      typeof silentExecutionSchedulerMetrics[
        name as keyof ExecutionSchedulerMetrics
      ],
      "function",
      `${name} has no silent arm`,
    );
  }
  recordScheduler(silentSchedulerTelemetry, (metrics) => {
    metrics.incident("ImpossibleState");
  });
});

test("every observation the scheduler declares is emitted by something", () => {
  const emitted = telemetryEmitted("recordScheduler");
  assert.ok(emitted.size > 0, "no call site was read, so this proves nothing");
  assert.deepEqual(
    allSchedulerObservations.filter((name) => !emitted.has(name)),
    [],
  );
});
