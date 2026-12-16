import { projectPartition } from "./projectFixture.ts";

export function selectorSettingsBody(
  revision = 12,
  overrides: Readonly<Record<string, unknown>> = {},
  resolved: Readonly<Record<string, unknown>> = {},
): unknown {
  return {
    partition: projectPartition,
    revision,
    overrides,
    effective: {
      northStar: "north-star-1",
      threadStandingRules: "- standing-rule-1",
      ...resolved,
    },
  };
}
