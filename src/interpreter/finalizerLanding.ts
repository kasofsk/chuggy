import { briefFinalizationOpensProposal } from "../contract/brief.ts";
import {
  repositoryBindingNarrowed,
  repositoryBindingWidened,
  type GitRefName,
  type RepositoryBinding,
} from "./finalizer.ts";
import {
  briefFinalizationTarget,
  briefLandsOn,
  type DraftBrief,
} from "./ticketBrief.ts";

export interface FinalizerBranches {
  readonly work?: GitRefName;
  readonly target?: GitRefName;
  readonly brief?: DraftBrief;
}

export function finalizerBranchesOf(
  brief: DraftBrief | undefined,
): FinalizerBranches | undefined {
  if (brief === undefined) return {};
  const proposing = briefFinalizationOpensProposal(brief.finalization);
  if (proposing && brief.branch === undefined) return undefined;
  const target = briefLandsOn(brief);
  return {
    brief,
    ...(brief.branch === undefined ? {} : { work: brief.branch }),
    ...(target === undefined ? {} : { target }),
  };
}

export type FinalizerLanding =
  | { readonly landing: "None" }
  | { readonly landing: "Unbound" }
  | { readonly landing: "Unbranched" }
  | {
      readonly landing: "Lands";
      readonly branches: FinalizerBranches;
      readonly binding: RepositoryBinding;
      readonly repository: RepositoryBinding;
    };

export function finalizerLandingOf(
  brief: DraftBrief | undefined,
  binding: RepositoryBinding | undefined,
): FinalizerLanding {
  if (brief?.finalization?.kind === "None") return { landing: "None" };
  if (binding === undefined) return { landing: "Unbound" };
  const branches = finalizerBranchesOf(brief);
  if (branches === undefined) return { landing: "Unbranched" };
  return {
    landing: "Lands",
    branches,
    binding,
    repository: repositoryBindingNarrowed(binding, branches.target),
  };
}

export function finalizerProposalBaseBinding(
  binding: RepositoryBinding,
  named: GitRefName | undefined,
): RepositoryBinding {
  return repositoryBindingNarrowed(repositoryBindingWidened(binding), named);
}

export const finalizerRemoteDefaultRef = "HEAD";

export function finalizerLandingBaseRef(
  brief: DraftBrief | undefined,
  binding: RepositoryBinding | undefined,
): string | undefined {
  const landing = finalizerLandingOf(brief, binding);
  if (landing.landing !== "Lands") return undefined;
  const finalization = landing.branches.brief?.finalization;
  if (!briefFinalizationOpensProposal(finalization))
    return landing.repository.targetRef ?? finalizerRemoteDefaultRef;
  return (
    finalizerProposalBaseBinding(
      landing.binding,
      briefFinalizationTarget(finalization),
    ).targetRef ?? finalizerRemoteDefaultRef
  );
}
