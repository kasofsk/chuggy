import type { AccessTokenAccess } from "../contract/accessToken.ts";
import type { ProjectAbilitiesResponse } from "../contract/responses.ts";
import type { AuthorizedResult } from "./authorizedProject.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess, ProjectAccessKind } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";

export const projectAbilityKinds: Readonly<
  Record<
    Exclude<keyof ProjectAbilitiesResponse, "principal">,
    ProjectAccessKind
  >
> = {
  mutate: "Mutate",
  dispatch: "DispatchTicket",
  manageSelector: "ManageProjectSelector",
  overrideTicketConfig: "OverrideTicketConfig",
  skipPlannedEvaluations: "SkipPlannedEvaluations",
  mergeProposals: "MergeProposals",
  makeAccessTokens: "MakeAccessTokens",
  administer: "Administer",
  writeEpic: "Mutate",
};

export async function projectAbilities(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
  viaToken?: AccessTokenAccess,
): Promise<AuthorizedResult<ProjectAbilitiesResponse>> {
  const held = await projectAbilitiesHeld(access, principal, partition);
  if (held.result === "NotFound" || viaToken === undefined) return held;
  return {
    result: "Authorized",
    value: projectAbilitiesThroughToken(held.value, viaToken),
  };
}

function projectAbilitiesThroughToken(
  held: ProjectAbilitiesResponse,
  viaToken: AccessTokenAccess,
): ProjectAbilitiesResponse {
  const may = (value: boolean): boolean => viaToken === "Write" && value;
  return {
    principal: held.principal,
    mutate: may(held.mutate),
    dispatch: may(held.dispatch),
    manageSelector: may(held.manageSelector),
    overrideTicketConfig: may(held.overrideTicketConfig),
    skipPlannedEvaluations: may(held.skipPlannedEvaluations),
    mergeProposals: false,
    makeAccessTokens: false,
    administer: may(held.administer),
    writeEpic: may(held.writeEpic),
  };
}

async function projectAbilitiesHeld(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
): Promise<AuthorizedResult<ProjectAbilitiesResponse>> {
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return { result: "NotFound" };
  const held = async (kind: ProjectAccessKind) =>
    (await access.authorize(principal, partition, kind)) !== undefined;
  const [
    mutate,
    dispatch,
    manageSelector,
    overrideTicketConfig,
    skipPlannedEvaluations,
    mergeProposals,
    makeAccessTokens,
    administer,
    writeEpic,
  ] = await Promise.all([
    held(projectAbilityKinds.mutate),
    held(projectAbilityKinds.dispatch),
    held(projectAbilityKinds.manageSelector),
    held(projectAbilityKinds.overrideTicketConfig),
    held(projectAbilityKinds.skipPlannedEvaluations),
    held(projectAbilityKinds.mergeProposals),
    held(projectAbilityKinds.makeAccessTokens),
    held(projectAbilityKinds.administer),
    held(projectAbilityKinds.writeEpic),
  ]);
  return {
    result: "Authorized",
    value: {
      principal,
      mutate,
      dispatch,
      manageSelector,
      overrideTicketConfig,
      skipPlannedEvaluations,
      mergeProposals,
      makeAccessTokens,
      administer,
      writeEpic,
    },
  };
}
