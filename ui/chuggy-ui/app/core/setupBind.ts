import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { nativeHttpRoutes } from "../../../../src/contract/http.ts";

import type { ApiPorts } from "./apiRequest.ts";
import { apiBindProjectRepository } from "./apiRoutes.ts";
import {
  repositoryBindNote,
  repositoryBindOutcome,
} from "./projectRepositories.ts";
import type { SetupBindAnswered } from "./setupReport.ts";

export const setupBindPollMs = 3_000;

export function setupBindWrites(
  partition: PartitionIdentity,
): readonly string[] {
  const route = nativeHttpRoutes.projectRepositories
    .replace(":tenant", encodeURIComponent(partition.tenant))
    .replace(":project", encodeURIComponent(partition.project));
  return [`POST ${route}`];
}

export async function setupBindAsked(
  ports: ApiPorts,
  partition: PartitionIdentity,
  url: string,
  operation: string,
): Promise<SetupBindAnswered> {
  const outcome = repositoryBindOutcome(
    await apiBindProjectRepository(
      ports,
      partition,
      { repository: url },
      operation,
    ),
  );
  const said = repositoryBindNote(outcome).status;
  return outcome.outcome === "Refused"
    ? { answered: "Refused", refusal: said }
    : { answered: "Bound", said, project: partition.project };
}
