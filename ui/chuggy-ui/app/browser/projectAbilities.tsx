import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { useCopyText } from "../copy/CopyProvider.tsx";
import { projectAbilityRead } from "../core/projectAbilities.ts";
import type {
  ProjectAbilities,
  ProjectAbility,
  ProjectAbilityRead,
} from "../core/projectAbilities.ts";
import { projectAbilitiesQuery } from "../core/projectQueries.ts";
import { usePanelState } from "./api.ts";
import { Notice } from "./ui/Notice.tsx";

export function useProjectAbilities(
  partition: PartitionIdentity,
): ProjectAbilities {
  const state = usePanelState(projectAbilitiesQuery(partition));
  return state.state === "Ready" ? state.value : undefined;
}

export function useProjectAbilityRead(
  partition: PartitionIdentity,
  ability: ProjectAbility,
): ProjectAbilityRead {
  const { state, settled } = usePanelState(
    projectAbilitiesQuery(partition),
    (state, answer) => ({ state, settled: answer.isFetched }),
  );
  return projectAbilityRead(
    state.state === "Ready" ? state.value : undefined,
    settled,
    ability,
  );
}

export function ViewOnlyNotice(): ReactNode {
  const text = useCopyText();
  return <Notice tone="info" inline detail={text({ id: "shell-view-only" })} />;
}
