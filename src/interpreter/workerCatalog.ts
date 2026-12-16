import { textCodePointsCount } from "../contract/http.ts";
import { workerImageCharsMax } from "../contract/workerPool.ts";
import { asRepositoryConfigurationName } from "./repositoryConfigurationIdentity.ts";

export interface Worker {
  readonly name: string;
  readonly version: string;
}

export interface OfferedWorker extends Worker {
  readonly image: string;
}

export { workerImageCharsMax };
export const workerVersionCharsMax = 64;

export const offeredImagesMax = 100;

export function asWorkerName(value: unknown): string | undefined {
  return asRepositoryConfigurationName(value);
}

export function asWorkerVersion(value: unknown): string | undefined {
  return typeof value === "string" &&
    value.length > 0 &&
    textCodePointsCount(value) <= workerVersionCharsMax &&
    value.isWellFormed()
    ? value
    : undefined;
}
