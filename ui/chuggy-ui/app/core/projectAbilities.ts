import type { ProjectAbilitiesResponse } from "../../../../src/contract/responses.ts";

export type ProjectAbility = keyof ProjectAbilitiesResponse;

export type ProjectAbilities = ProjectAbilitiesResponse | undefined;

export function projectAbilityRefused(
  abilities: ProjectAbilities,
  ability: ProjectAbility,
): boolean {
  return abilities?.[ability] === false;
}

export type ProjectAbilityRead = "Held" | "Refused" | "Asked";

export function projectAbilityRead(
  abilities: ProjectAbilities,
  settled: boolean,
  ability: ProjectAbility,
): ProjectAbilityRead {
  if (projectAbilityRefused(abilities, ability)) return "Refused";
  return settled ? "Asked" : "Held";
}
