import assert from "node:assert/strict";

const refusedValues: readonly number[] = [
  0,
  -1,
  1.5,
  Number.NaN,
  Number.POSITIVE_INFINITY,
];

function assertBoundIsRefused<Config extends object>(
  checked: (config: Config) => Config,
  offered: Config,
  name: string,
  why: string,
): void {
  assert.throws(
    () => checked(offered),
    (error: unknown) => {
      assert.ok(error instanceof RangeError);
      assert.match(error.message, new RegExp(`\\b${name}\\b`, "u"));
      return true;
    },
    why,
  );
}

export function assertBoundsAreRefused<Config extends object>(
  defaults: Config,
  checked: (config: Config) => Config,
): void {
  const bounds = Object.keys(defaults);
  assert.ok(
    bounds.length > 0,
    "the defaults name no bound, so this proves nothing",
  );
  for (const name of bounds) {
    for (const value of refusedValues) {
      assertBoundIsRefused(
        checked,
        { ...defaults, [name]: value },
        name,
        `${name} accepted ${String(value)}`,
      );
    }
    assertBoundIsRefused(
      checked,
      Object.fromEntries(
        Object.entries(defaults).filter(([named]) => named !== name),
      ) as Config,
      name,
      `a configuration naming no ${name} was accepted`,
    );
  }
}
