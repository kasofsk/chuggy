import { repositoryConfigurationRoot } from "../../../../src/contract/configurationDocument.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { ConfigurationSummary } from "../../../../src/contract/responses.ts";

import type { ApiPorts, ApiResult } from "./apiRequest.ts";
import { apiConfigurations, configurationPagesMax } from "./apiRoutes.ts";
import { configurationLabel, workerLabel } from "./labels.ts";
import type { Label } from "./labels.ts";
import type { Copy, CopyOrData } from "./copy.ts";

export interface RepositoryConfigurationCell {
  readonly text: CopyOrData;
  readonly title: string;
}

export const repositoryConfigurationsDirectory =
  repositoryConfigurationRoot.replace(/\/$/u, "");

export interface RepositoryConfigurationFacts {
  readonly worker: RepositoryConfigurationCell;
  readonly stages: string;
}

export interface RepositoryConfigurationRow {
  readonly revision: string;
  readonly configuration: Label;
  readonly facts: RepositoryConfigurationFacts | undefined;
}

export function repositoryConfigurations(
  configurations: readonly ConfigurationSummary[],
  repository: string,
): readonly ConfigurationSummary[] {
  let newest: string | undefined;
  const held: ConfigurationSummary[] = [];
  for (const summary of configurations) {
    const provenance = summary.provenance;
    if (provenance.source !== "Repository") continue;
    if (provenance.repository !== repository) continue;
    newest ??= provenance.commit;
    if (provenance.commit === newest) held.push(summary);
  }
  return held;
}

function repositoryCatalogLabel(
  catalog: NonNullable<
    Extract<ConfigurationSummary, { readiness: "Ready" }>["catalog"]
  >,
): RepositoryConfigurationCell {
  return {
    text: {
      id: "repositories-catalog-work",
      args: { work: catalog.defaults.work, count: catalog.workloads.length },
    },
    title: catalog.workloads.join(", "),
  };
}

export function repositoryConfigurationRow(
  summary: ConfigurationSummary,
): RepositoryConfigurationRow {
  return {
    revision: summary.revision,
    configuration: configurationLabel(summary.revision, summary.version),
    facts:
      summary.readiness === "Incomplete"
        ? undefined
        : {
            worker:
              summary.catalog === undefined
                ? workerLabel(summary.worker, summary.image)
                : repositoryCatalogLabel(summary.catalog),
            stages: String(summary.evaluationStagesCount),
          },
  };
}

export const configurationsPartialLabel: Copy = {
  id: "repositories-configurations-partial",
};

export interface ProjectConfigurationsRead {
  readonly configurations: readonly ConfigurationSummary[];
  readonly partial: boolean;
}

export async function readProjectConfigurations(
  ports: ApiPorts,
  partition: PartitionIdentity,
  latest: boolean,
  enough: (held: readonly ConfigurationSummary[]) => boolean = () => false,
): Promise<ApiResult<ProjectConfigurationsRead>> {
  const held: ConfigurationSummary[] = [];
  let cursor: string | undefined;
  for (let page = 0; page < configurationPagesMax; page += 1) {
    const answered = await apiConfigurations(ports, partition, {
      cursor,
      latest: latest ? true : undefined,
    });
    if (answered.outcome !== "Ok") return answered;
    held.push(...answered.value.configurations);
    cursor = answered.value.nextCursor;
    if (cursor === undefined || enough(held))
      return { outcome: "Ok", value: { configurations: held, partial: false } };
  }
  return { outcome: "Ok", value: { configurations: held, partial: true } };
}

export async function readProjectConfigurationsVersions(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<ApiResult<ProjectConfigurationsRead>> {
  const newest = await readProjectConfigurations(ports, partition, true);
  if (newest.outcome !== "Ok") return newest;
  const walked = await readProjectConfigurations(ports, partition, false);
  if (walked.outcome !== "Ok") return walked;
  const reached = new Set(
    walked.value.configurations.map((summary) => summary.revision),
  );
  return {
    outcome: "Ok",
    value: {
      configurations: [
        ...walked.value.configurations,
        ...newest.value.configurations.filter(
          (summary) => !reached.has(summary.revision),
        ),
      ],
      partial: newest.value.partial,
    },
  };
}
