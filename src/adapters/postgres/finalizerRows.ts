import {
  allPromotionDeclines,
  type PromotionDecline,
} from "../../interpreter/finalizer.ts";

export function finalizerBounded(value: number, what: string): void {
  if (!Number.isSafeInteger(value) || value <= 0) {
    throw new RangeError(
      `postgres finalizer: ${what} of ${String(value)} is not a positive bound`,
    );
  }
}

export function finalizerRowPresent<Value>(
  value: Value | null,
  what: string,
): Value {
  if (value === null) {
    throw new Error(
      `finalizer row: ${what} is null on a row that must have one`,
    );
  }
  return value;
}

export function finalizerRowValue<Value extends string>(
  admitted: readonly Value[],
  value: string,
  what: string,
): Value {
  const found = admitted.find((each) => each === value);
  if (found === undefined) {
    throw new Error(`finalizer row: ${value} is not a ${what} this code knows`);
  }
  return found;
}

export function finalizerRowDeclined(value: string | null): {
  readonly declined?: PromotionDecline;
} {
  return value === null
    ? {}
    : {
        declined: finalizerRowValue(
          allPromotionDeclines,
          value,
          "promotion decline",
        ),
      };
}
