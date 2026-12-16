import {
  queueFailedCheckCharsMax,
  queueFailedChecksMax,
  textCodePointsCount,
} from "../contract/http.ts";
import { taskConfigurationLineFault } from "../contract/taskConfiguration.ts";

export interface QueueFailedChecks {
  readonly names: readonly string[];
  readonly truncated: boolean;
}

function queueFailedCheckKept(name: string): boolean {
  return (
    taskConfigurationLineFault(name) === undefined &&
    textCodePointsCount(name) <= queueFailedCheckCharsMax
  );
}

export function queueFailedChecksOf(
  found: readonly string[],
  cut: boolean,
): QueueFailedChecks | undefined {
  const names: string[] = [];
  let truncated = cut;
  for (const name of new Set(found)) {
    if (!queueFailedCheckKept(name) || names.length >= queueFailedChecksMax)
      truncated = true;
    else names.push(name);
  }
  if (names.length === 0) return undefined;
  if (names.length > queueFailedChecksMax)
    throw new Error("queue failed checks: more names were kept than the bound");
  return { names, truncated };
}
