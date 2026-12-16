import type { BriefFinalizationOf } from "../../../../src/contract/brief.ts";
import type { RepositoryFinalizationBody } from "../../../../src/contract/requests.ts";
import type {
  BriefFinalizationKind,
  BriefGitMergeMode,
  BriefGitMergePolicy,
} from "../../../../src/contract/rosters.ts";

export type FinalizationChoice = RepositoryFinalizationBody;

const finalizationChoiceGitMerge: FinalizationChoice = {
  kind: "GitMerge",
  mode: "Push",
  policy: "Direct",
};

export function finalizationKindChosen(
  choice: FinalizationChoice,
  kind: BriefFinalizationKind,
): FinalizationChoice {
  if (choice.kind === kind) return choice;
  return kind === "GitMerge" ? finalizationChoiceGitMerge : { kind };
}

export function finalizationModeChosen(
  choice: FinalizationChoice,
  mode: BriefGitMergeMode,
): FinalizationChoice {
  return choice.kind === "GitMerge" ? { ...choice, mode } : choice;
}

export function finalizationPolicyChosen(
  choice: FinalizationChoice,
  policy: BriefGitMergePolicy,
): FinalizationChoice {
  return choice.kind === "GitMerge" ? { ...choice, policy } : choice;
}

export function finalizationChoiceOf(
  finalization: BriefFinalizationOf<string | undefined>,
): FinalizationChoice {
  switch (finalization.kind) {
    case "GitMerge":
      return {
        kind: "GitMerge",
        mode: finalization.mode,
        policy: finalization.policy,
      };
    case "PullRequest":
    case "None":
      return { kind: finalization.kind };
  }
}

export function finalizationTargetOf(
  finalization: BriefFinalizationOf<string | undefined>,
): string | undefined {
  return finalization.kind === "None" ? undefined : finalization.target;
}

export function finalizationChoiceKey(choice: FinalizationChoice): string {
  return choice.kind === "GitMerge"
    ? `${choice.kind}/${choice.mode}/${choice.policy}`
    : choice.kind;
}
