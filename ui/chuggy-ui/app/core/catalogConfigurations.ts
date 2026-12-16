import type { ConfigurationSummary } from "../../../../src/contract/responses.ts";

export interface CatalogConfiguration {
  readonly name: string;
  readonly versions: readonly ConfigurationSummary[];
  readonly revisions: readonly ConfigurationSummary[];
}

function catalogConfigurationsVersions(
  revisions: readonly ConfigurationSummary[],
): readonly ConfigurationSummary[] {
  const seen = new Set<string>();
  return revisions.filter((summary) => {
    if (seen.has(summary.digest)) return false;
    seen.add(summary.digest);
    return true;
  });
}

export function catalogConfigurationsOf(
  summaries: readonly ConfigurationSummary[],
): readonly CatalogConfiguration[] {
  const held = new Map<string, ConfigurationSummary[]>();
  for (const summary of summaries) {
    if (summary.provenance.source !== "Repository") continue;
    const name = summary.version?.name ?? summary.provenance.name;
    const revisions = held.get(name) ?? [];
    revisions.push(summary);
    held.set(name, revisions);
  }
  return [...held].map(([name, revisions]) => ({
    name,
    versions: catalogConfigurationsVersions(revisions),
    revisions,
  }));
}

export function catalogConfigurationHolding(
  configurations: readonly CatalogConfiguration[],
  revision: string,
): CatalogConfiguration | undefined {
  return configurations.find((configuration) =>
    configuration.revisions.some((summary) => summary.revision === revision),
  );
}

export function catalogConfigurationNewestFrom(
  configuration: CatalogConfiguration,
  repository: string,
): ConfigurationSummary | undefined {
  return configuration.revisions.find(
    (summary) =>
      summary.provenance.source === "Repository" &&
      summary.provenance.repository === repository,
  );
}

export function catalogConfigurationVersionOf(
  configuration: CatalogConfiguration,
  revision: string,
): ConfigurationSummary | undefined {
  const digest = configuration.revisions.find(
    (summary) => summary.revision === revision,
  )?.digest;
  return configuration.versions.find((summary) => summary.digest === digest);
}

export interface CatalogQuery {
  readonly repository?: string;
  readonly configuration?: string;
  readonly entry?: string;
  readonly source?: "head";
}

export function catalogQueryImported(query: CatalogQuery): CatalogQuery {
  return {
    ...(query.configuration === undefined
      ? {}
      : { configuration: query.configuration }),
    ...(query.entry === undefined ? {} : { entry: query.entry }),
  };
}

function catalogQueryText(value: unknown): string | undefined {
  return typeof value === "string" && value !== "" ? value : undefined;
}

export function catalogQueryOf(
  search: Readonly<Record<string, unknown>>,
): CatalogQuery {
  const repository = catalogQueryText(search["repository"]);
  const configuration = catalogQueryText(search["configuration"]);
  const entry = catalogQueryText(search["entry"]);
  return {
    ...(repository === undefined ? {} : { repository }),
    ...(configuration === undefined ? {} : { configuration }),
    ...(entry === undefined ? {} : { entry }),
    ...(search["source"] === "head" ? { source: "head" } : {}),
  };
}
