import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import {
  apiConfiguration,
  apiDraftInitialization,
  apiRepositoryConfigurationHead,
} from "./apiRoutes.ts";
import { consoleListQuery, consoleProjectQuery } from "./consoleQuery.ts";
import type { ConsoleQueryKept } from "./consoleQuery.ts";
import {
  readProjectConfigurations,
  readProjectConfigurationsVersions,
} from "./repositoryConfigurations.ts";
import { projectListReread } from "./projectQueryKeys.ts";
import type { ProjectList } from "./projectQueryKeys.ts";
import { readCreationContext } from "./ticketCreationRun.ts";
import type { CreationContext } from "./ticketCreationRun.ts";

export const creationContextName = "creation";

export function creationContextList(
  partition: PartitionIdentity,
): ProjectList<CreationContext> {
  return projectListReread<CreationContext>(
    partition,
    "Configuration",
    creationContextName,
  );
}

export function configurationQuery(
  partition: PartitionIdentity,
  revision: string,
  kept: ConsoleQueryKept = "Read",
) {
  return consoleProjectQuery(
    partition,
    "Configuration",
    revision,
    (ports) => apiConfiguration(ports, partition, revision),
    undefined,
    kept,
  );
}

export function catalogConfigurationsQuery(partition: PartitionIdentity) {
  return consoleProjectQuery(
    partition,
    "Configuration",
    "catalog-configurations",
    (ports) => readProjectConfigurationsVersions(ports, partition),
  );
}

export function repositoryConfigurationsQuery(partition: PartitionIdentity) {
  return consoleProjectQuery(
    partition,
    "Configuration",
    "repository-configurations",
    (ports) => readProjectConfigurations(ports, partition, true),
  );
}

export function configurationHeadQuery(
  partition: PartitionIdentity,
  repository: string,
) {
  return consoleProjectQuery(
    partition,
    "Configuration",
    `head:${repository}`,
    (ports) => apiRepositoryConfigurationHead(ports, partition, repository),
  );
}

export function draftInitializationQuery(
  partition: PartitionIdentity,
  revision: string,
) {
  return consoleProjectQuery(
    partition,
    "Configuration",
    `${revision}/draft-initialization`,
    (ports) => apiDraftInitialization(ports, partition, revision),
  );
}

export function creationContextQuery(partition: PartitionIdentity) {
  return consoleListQuery(creationContextList(partition), (ports) =>
    readCreationContext(ports, partition),
  );
}
