import type { KeyValuePort } from "../app/core/sessionHolder.ts";

export type HeldStore = KeyValuePort & { readonly held: Map<string, string> };

export function keyValueDouble(): HeldStore {
  const held = new Map<string, string>();
  return {
    held,
    read: (key) => held.get(key) ?? null,
    write: (key, value) => {
      held.set(key, value);
    },
    remove: (key) => {
      held.delete(key);
    },
  };
}
