export type DecisionSemanticsVersion = 8;

export const decisionSemanticsVersionCurrent: DecisionSemanticsVersion = 8;

export function isDecisionSemanticsVersion(
  value: number,
): value is DecisionSemanticsVersion {
  return value === decisionSemanticsVersionCurrent;
}
