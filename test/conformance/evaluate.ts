import type { Config } from "../../src/domain/config.ts";
import {
  invariantBundle,
  type NamedInvariant,
  type StepView,
} from "../../src/domain/invariants.ts";

export interface BundleVerdict {
  readonly failed: readonly string[];
  readonly refused: readonly string[];
}

export function evaluateBundle(
  config: Config,
  view: StepView,
  roster: readonly NamedInvariant[] = invariantBundle,
): BundleVerdict {
  const failed: string[] = [];
  const refused: string[] = [];
  for (const member of roster) {
    try {
      if (!member.holds(config, view)) failed.push(member.invariant);
    } catch (error: unknown) {
      const why = error instanceof Error ? error.message : String(error);
      refused.push(`${member.invariant} (${why})`);
    }
  }
  return { failed, refused };
}

export function bundleHolds(verdict: BundleVerdict): boolean {
  return verdict.failed.length === 0 && verdict.refused.length === 0;
}
