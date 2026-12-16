export function checkedPositiveBound(value: number, what: string): number {
  if (!Number.isSafeInteger(value) || value < 1)
    throw new RangeError(`${what} must be a positive safe integer`);
  return value;
}
