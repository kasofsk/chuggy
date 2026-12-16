import type { Config } from "../../src/domain/config.ts";
import { walkReplay, type Decide, type WalkStep } from "./walk.ts";

function shrinkWithout(
  steps: readonly WalkStep[],
  index: number,
): readonly WalkStep[] {
  return [...steps.slice(0, index), ...steps.slice(index + 1)];
}

export function shrinkSteps(
  config: Config,
  steps: readonly WalkStep[],
  decide: Decide,
): readonly WalkStep[] {
  const opening = walkReplay(config, steps, decide);
  if (opening.kind !== "finding") {
    throw new Error(
      "shrink: the trace does not fail, so there is nothing to shrink",
    );
  }
  let kept = steps.slice(0, opening.at);
  const passesMax = kept.length + 1;
  for (let pass = 0; pass < passesMax; pass++) {
    let deleted = false;
    let index = 0;
    while (index < kept.length) {
      const candidate = shrinkWithout(kept, index);
      const outcome = walkReplay(config, candidate, decide);
      if (outcome.kind === "finding") {
        kept = candidate.slice(0, outcome.at);
        deleted = true;
      } else {
        index++;
      }
    }
    if (!deleted) break;
  }
  return kept;
}
