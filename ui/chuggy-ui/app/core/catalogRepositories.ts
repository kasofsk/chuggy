import type { ConfigurationSummary } from "../../../../src/contract/responses.ts";
import type {
  CatalogEntries,
  CatalogEntry,
  CatalogEntryKind,
  CatalogGroup,
} from "./catalogEntries.ts";
import type { Copy } from "./copy.ts";
import { repositoryConfigurations } from "./repositoryConfigurations.ts";

export interface CatalogRepository {
  readonly repository: string;
  readonly commit: string;
  readonly importedAt: ConfigurationSummary["createdAt"];
  readonly declared: readonly ConfigurationSummary[];
}

export function catalogRepositoriesOf(
  summaries: readonly ConfigurationSummary[],
): readonly CatalogRepository[] {
  const held = new Map<string, CatalogRepository>();
  for (const summary of summaries) {
    const { provenance } = summary;
    if (provenance.source !== "Repository") continue;
    if (held.has(provenance.repository)) continue;
    held.set(provenance.repository, {
      repository: provenance.repository,
      commit: provenance.commit,
      importedAt: summary.createdAt,
      declared: repositoryConfigurations(summaries, provenance.repository),
    });
  }
  return [...held.values()];
}

export function catalogRepositoryHolding(
  summaries: readonly ConfigurationSummary[],
  revision: string,
): string | undefined {
  const provenance = summaries.find(
    (summary) => summary.revision === revision,
  )?.provenance;
  return provenance?.source === "Repository"
    ? provenance.repository
    : undefined;
}

export interface CatalogDeclared {
  readonly name: string;
  readonly revision: string;
  readonly path: string;
  readonly entries: CatalogEntries | undefined;
}

export interface CatalogFragmentHolder {
  readonly name: string;
  readonly revision: string;
  readonly path: string;
  readonly key: string;
}

export interface CatalogFragment {
  readonly id: string;
  readonly entry: CatalogEntry;
  readonly file: string | undefined;
  readonly holders: readonly CatalogFragmentHolder[];
}

export interface CatalogFragmentGroup {
  readonly kind: CatalogEntryKind;
  readonly title: Copy;
  readonly fragments: readonly CatalogFragment[];
}

function catalogFragmentFile(entry: CatalogEntry): string | undefined {
  const { detail } = entry;
  return detail.kind === "Workload" || detail.kind === "Prompt"
    ? detail.path
    : undefined;
}

function catalogFragmentSaid(entry: CatalogEntry): unknown {
  const { detail } = entry;
  switch (detail.kind) {
    case "Workload":
      return detail.workload.definition;
    case "Plan":
      return detail.stages;
    case "Finalizer":
      return detail.finalizer;
    case "Prompt":
      return detail.text;
  }
}

function catalogFragmentId(entry: CatalogEntry): string {
  return JSON.stringify([
    entry.key,
    catalogFragmentFile(entry) ?? null,
    catalogFragmentSaid(entry),
  ]);
}

export function catalogFragmentsOf(
  declared: readonly CatalogDeclared[],
): readonly CatalogFragmentGroup[] {
  const groups = new Map<
    CatalogEntryKind,
    { readonly title: Copy; readonly fragments: Map<string, CatalogFragment> }
  >();
  const groupOf = (group: CatalogGroup) => {
    const held = groups.get(group.kind) ?? {
      title: group.title,
      fragments: new Map<string, CatalogFragment>(),
    };
    groups.set(group.kind, held);
    return held;
  };
  for (const configuration of declared)
    for (const group of configuration.entries?.groups ?? []) {
      const { fragments } = groupOf(group);
      for (const entry of group.entries) {
        const id = catalogFragmentId(entry);
        const holder: CatalogFragmentHolder = {
          name: configuration.name,
          revision: configuration.revision,
          path: configuration.path,
          key: entry.key,
        };
        const held = fragments.get(id);
        fragments.set(id, {
          id,
          entry,
          file: catalogFragmentFile(entry),
          holders: [...(held?.holders ?? []), holder],
        });
      }
    }
  const order: readonly CatalogEntryKind[] = [
    "Workload",
    "Plan",
    "Finalizer",
    "Prompt",
  ];
  return order.flatMap((kind) => {
    const held = groups.get(kind);
    return held === undefined
      ? []
      : [{ kind, title: held.title, fragments: [...held.fragments.values()] }];
  });
}
