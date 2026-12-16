import { isDeepStrictEqual } from "node:util";

import type { ConfigurationOverrides } from "../contract/configurationOverrides.ts";
import type { ProjectAccessKind } from "./projectAccess.ts";

export function overridesNamed(
  overrides: ConfigurationOverrides | undefined,
): boolean {
  return (
    overrides !== undefined &&
    Object.values(overrides).some((field) => field !== undefined)
  );
}

export function overridesAccess(
  overrides: ConfigurationOverrides | undefined,
): ProjectAccessKind {
  return overridesNamed(overrides) ? "OverrideTicketConfig" : "Mutate";
}

export function overridesRevisionAccess(
  stored:
    | {
        readonly authoringVersion: number;
        readonly overrides?: ConfigurationOverrides;
      }
    | undefined,
  input: {
    readonly expectedVersion: number;
    readonly overrides?: ConfigurationOverrides | undefined;
  },
): ProjectAccessKind {
  if (!overridesNamed(input.overrides)) return "Mutate";
  return stored?.authoringVersion === input.expectedVersion &&
    isDeepStrictEqual(stored.overrides, input.overrides)
    ? "Mutate"
    : "OverrideTicketConfig";
}
