import { asBoundedText } from "./boundedText.ts";

declare const executionIdBrand: unique symbol;
declare const attemptIdBrand: unique symbol;
declare const capacityAccountBrand: unique symbol;
declare const clusterIdBrand: unique symbol;
declare const placementIdBrand: unique symbol;
declare const schedulerOwnerBrand: unique symbol;

export type ExecutionId = string & { readonly [executionIdBrand]: true };

export type AttemptId = string & { readonly [attemptIdBrand]: true };

export type CapacityAccountId = string & {
  readonly [capacityAccountBrand]: true;
};

export type ClusterId = string & { readonly [clusterIdBrand]: true };

export type PlacementId = string & { readonly [placementIdBrand]: true };

export type SchedulerOwnerId = string & {
  readonly [schedulerOwnerBrand]: true;
};

export const schedulerIdentityCharsMax = 256;

export function asSchedulerText(value: string, what: string): string {
  return asBoundedText(value, what, schedulerIdentityCharsMax);
}

export function asExecutionId(value: string): ExecutionId {
  return asSchedulerText(value, "execution id") as ExecutionId;
}

export function asAttemptId(value: string): AttemptId {
  return asSchedulerText(value, "attempt id") as AttemptId;
}

export function asCapacityAccountId(value: string): CapacityAccountId {
  return asSchedulerText(value, "capacity account") as CapacityAccountId;
}

export function asClusterId(value: string): ClusterId {
  return asSchedulerText(value, "cluster id") as ClusterId;
}

export function asPlacementId(value: string): PlacementId {
  return asSchedulerText(value, "placement id") as PlacementId;
}

export function asSchedulerOwnerId(value: string): SchedulerOwnerId {
  return asSchedulerText(value, "scheduler owner") as SchedulerOwnerId;
}
