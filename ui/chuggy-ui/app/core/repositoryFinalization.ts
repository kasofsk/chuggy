import type { projectRepositoryLandingSchema } from "../../../../src/contract/requests.ts";
import { projectRepositoryLandingConflictSchema } from "../../../../src/contract/responses.ts";
import type {
  ProjectRepositoriesResponse,
  ProjectRepositoryListedResponse,
  ProjectRepositoryResponse,
} from "../../../../src/contract/responses.ts";
import type { z } from "zod";

import type { ApiFailure } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";
import { failureWords } from "./failureWords.ts";
import {
  finalizationChoiceKey,
  type FinalizationChoice,
} from "./finalizationChoice.ts";

export interface RepositoryFinalizationDraft {
  readonly finalization: FinalizationChoice;
  readonly read: FinalizationChoice;
  readonly pipelinesWritable: boolean;
  readonly pipelinesWritableRead: boolean;
  readonly pipelinesRunnable: boolean;
  readonly pipelinesRunnableRead: boolean;
}

export function repositoryFinalizationDraft(
  binding: ProjectRepositoryResponse,
): RepositoryFinalizationDraft {
  return {
    finalization: binding.finalization,
    read: binding.finalization,
    pipelinesWritable: binding.pipelinesWritable,
    pipelinesWritableRead: binding.pipelinesWritable,
    pipelinesRunnable: binding.pipelinesRunnable,
    pipelinesRunnableRead: binding.pipelinesRunnable,
  };
}

export function repositoryFinalizationChosen(
  draft: RepositoryFinalizationDraft,
  finalization: FinalizationChoice,
): RepositoryFinalizationDraft {
  return { ...draft, finalization };
}

export function repositoryFinalizationPipelinesChosen(
  draft: RepositoryFinalizationDraft,
  pipelinesWritable: boolean,
): RepositoryFinalizationDraft {
  return { ...draft, pipelinesWritable };
}

export function repositoryFinalizationRunsChosen(
  draft: RepositoryFinalizationDraft,
  pipelinesRunnable: boolean,
): RepositoryFinalizationDraft {
  return { ...draft, pipelinesRunnable };
}

export function repositoryFinalizationRestored(
  draft: RepositoryFinalizationDraft,
): RepositoryFinalizationDraft {
  return {
    ...draft,
    finalization: draft.read,
    pipelinesWritable: draft.pipelinesWritableRead,
    pipelinesRunnable: draft.pipelinesRunnableRead,
  };
}

export function repositoryFinalizationSavable(
  draft: RepositoryFinalizationDraft,
): boolean {
  return (
    finalizationChoiceKey(draft.finalization) !==
      finalizationChoiceKey(draft.read) ||
    draft.pipelinesWritable !== draft.pipelinesWritableRead ||
    draft.pipelinesRunnable !== draft.pipelinesRunnableRead
  );
}

export function repositoryFinalizationRebased(
  draft: RepositoryFinalizationDraft,
  binding: ProjectRepositoryResponse,
): RepositoryFinalizationDraft {
  const arriving = binding.finalization;
  const arrivingPipelines = binding.pipelinesWritable;
  const arrivingRuns = binding.pipelinesRunnable;
  const untouched =
    finalizationChoiceKey(draft.finalization) ===
    finalizationChoiceKey(draft.read);
  return {
    finalization: untouched ? arriving : draft.finalization,
    read: arriving,
    pipelinesWritable:
      draft.pipelinesWritable === draft.pipelinesWritableRead
        ? arrivingPipelines
        : draft.pipelinesWritable,
    pipelinesWritableRead: arrivingPipelines,
    pipelinesRunnable:
      draft.pipelinesRunnable === draft.pipelinesRunnableRead
        ? arrivingRuns
        : draft.pipelinesRunnable,
    pipelinesRunnableRead: arrivingRuns,
  };
}

export function repositoryFinalizationWrite(
  draft: RepositoryFinalizationDraft,
  repository: string,
): z.infer<typeof projectRepositoryLandingSchema> {
  return {
    repository,
    expected: draft.read,
    landing: draft.finalization,
    pipelinesWritable: {
      expected: draft.pipelinesWritableRead,
      wanted: draft.pipelinesWritable,
    },
    pipelinesRunnable: {
      expected: draft.pipelinesRunnableRead,
      wanted: draft.pipelinesRunnable,
    },
  };
}

const repositoryFinalizationMovedCode = "RepositoryLandingMoved";

export const repositoryFinalizationMovedLine: Copy = {
  id: "repository-finalization-moved",
};

export function repositoryFinalizationMoved(
  failure: ApiFailure | undefined,
): ProjectRepositoryResponse | undefined {
  if (
    failure?.outcome !== "Conflict" ||
    failure.code !== repositoryFinalizationMovedCode
  )
    return undefined;
  const read = projectRepositoryLandingConflictSchema.safeParse(failure.body);
  return read.success ? read.data.repository : undefined;
}

export function repositoryFinalizationRefusal(failure: ApiFailure): Copy {
  return repositoryFinalizationMoved(failure) === undefined
    ? failureWords(failure).word
    : repositoryFinalizationMovedLine;
}

function projectRepositoryHolding(
  row: ProjectRepositoryListedResponse,
): Pick<ProjectRepositoryListedResponse, "configured" | "configurationsHeld"> {
  const { configured, configurationsHeld } = row;
  return configurationsHeld === undefined
    ? { configured }
    : { configured, configurationsHeld };
}

export function projectRepositoriesWith(
  held: ProjectRepositoriesResponse,
  binding: ProjectRepositoryResponse,
): ProjectRepositoriesResponse {
  return {
    ...held,
    repositories: held.repositories.map((row) =>
      row.repository === binding.repository
        ? { ...binding, ...projectRepositoryHolding(row) }
        : row,
    ),
  };
}

export function projectRepositoryBound(
  held: ProjectRepositoriesResponse,
  repository: string,
): ProjectRepositoryListedResponse | undefined {
  return held.repositories.find((row) => row.repository === repository);
}
