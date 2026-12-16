import type { QueryClient } from "@tanstack/query-core";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { apiProjectAuthorities, apiProjectPeople } from "./accessRoutes.ts";
import {
  apiAccessTokens,
  apiConnectorHistory,
  apiConnectors,
  apiExecutionPlacement,
  apiForgeApps,
  apiHostedRuns,
  apiProjectAbilities,
  apiProjectArtifact,
  apiProjectDeletion,
  apiProjectImages,
  apiProjectRepositories,
  apiSelectorSettings,
  apiSelectorSettingsHistory,
  apiSessionPlacement,
} from "./apiRoutes.ts";
import { consolePartitionQuery } from "./consoleQuery.ts";
import { sessionPlacementPolledMs } from "./sessionRunners.ts";

export function projectAbilitiesQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "abilities", (ports) =>
    apiProjectAbilities(ports, partition),
  );
}

export function accessTokensQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "access-tokens", (ports) =>
    apiAccessTokens(ports, partition),
  );
}

export function projectDeletionQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "deletion", (ports) =>
    apiProjectDeletion(ports, partition),
  );
}

export function executionPlacementQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "execution-placement", (ports) =>
    apiExecutionPlacement(ports, partition),
  );
}

export function sessionPlacementQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(
    partition,
    "session-placement",
    (ports) => apiSessionPlacement(ports, partition),
    sessionPlacementPolledMs,
  );
}

export function selectorSettingsQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "selector-settings", (ports) =>
    apiSelectorSettings(ports, partition),
  );
}

export function selectorSettingsHistoryQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(
    partition,
    "selector-settings-history",
    (ports) => apiSelectorSettingsHistory(ports, partition),
  );
}

export function connectorsQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "connectors", (ports) =>
    apiConnectors(ports, partition),
  );
}

export function connectorHistoryQuery(
  partition: PartitionIdentity,
  before?: number,
) {
  return consolePartitionQuery(
    partition,
    before === undefined
      ? "connector-history"
      : `connector-history/${String(before)}`,
    (ports) => apiConnectorHistory(ports, partition, before),
  );
}

export async function connectorsReread(
  client: QueryClient,
  partition: PartitionIdentity,
): Promise<void> {
  await Promise.all([
    client.invalidateQueries({
      queryKey: connectorsQuery(partition).queryKey,
    }),
    client.invalidateQueries({
      queryKey: connectorHistoryQuery(partition).queryKey,
      exact: true,
    }),
  ]);
}

export function hostedRunsQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "hosted-runs", (ports) =>
    apiHostedRuns(ports, partition),
  );
}

export function projectForgeAppsQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "forge-apps", (ports) =>
    apiForgeApps(ports),
  );
}

export function projectRepositoriesQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "project-repositories", (ports) =>
    apiProjectRepositories(ports, partition, { reach: true }),
  );
}

export function projectRepositoriesReachUnaskedQuery(
  partition: PartitionIdentity,
) {
  return consolePartitionQuery(
    partition,
    "project-repositories-reach-unasked",
    (ports) => apiProjectRepositories(ports, partition, { reach: false }),
  );
}

export async function projectRepositoriesInvalidated(
  client: QueryClient,
  partition: PartitionIdentity,
): Promise<void> {
  await Promise.all(
    [
      projectRepositoriesQuery(partition),
      projectRepositoriesReachUnaskedQuery(partition),
    ].map((query) => client.invalidateQueries({ queryKey: query.queryKey })),
  );
}

export function projectPermissionsQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "access-authorities", (ports) =>
    apiProjectAuthorities(ports, partition.tenant, partition.project),
  );
}

export function projectPeopleQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "access-people", (ports) =>
    apiProjectPeople(ports, partition.tenant, partition.project),
  );
}

export function projectImagesQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(
    partition,
    "appearance-images",
    (ports, signal) => apiProjectImages(ports, partition, signal),
  );
}

export function projectImageQuery(
  partition: PartitionIdentity,
  artifact: string,
) {
  return consolePartitionQuery(
    partition,
    `artifacts/${artifact}`,
    (ports, signal) => apiProjectArtifact(ports, partition, artifact, signal),
  );
}
