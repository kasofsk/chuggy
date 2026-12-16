import assert from "node:assert/strict";

export function populated<Item>(
  roster: readonly Item[],
  named: string,
): readonly Item[] {
  assert.ok(roster.length > 0, `${named} is empty, so this proves nothing`);
  return roster;
}
