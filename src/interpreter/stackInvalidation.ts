import type { EvaluatingStack } from "./evaluationStack.ts";
import { stackStands, type StackEntry } from "./stackChoice.ts";

export function stackInvalidations(
  evaluating: readonly EvaluatingStack[],
  queue: readonly StackEntry[],
): readonly EvaluatingStack[] {
  return evaluating.filter((each) => !stackStands(each.standing, queue));
}
