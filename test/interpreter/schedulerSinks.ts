import {
  silentExecutionSchedulerMetrics,
  type ExecutionSchedulerMetrics,
} from "../../src/interpreter/executionScheduler.ts";
import {
  telemetryObservations,
  telemetryRecording,
  telemetryThrowing,
} from "./telemetrySinks.ts";

export const allSchedulerObservations: readonly string[] =
  telemetryObservations(silentExecutionSchedulerMetrics);

export function recordingMetrics(seen: string[]): ExecutionSchedulerMetrics {
  return telemetryRecording(allSchedulerObservations, seen);
}

export function throwingMetrics(thrown: string[]): ExecutionSchedulerMetrics {
  return telemetryThrowing(allSchedulerObservations, thrown);
}
