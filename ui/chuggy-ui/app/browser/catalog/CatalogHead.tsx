import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { RepositoryConfigurationHeadResponse } from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { catalogQueryImported } from "../../core/catalogConfigurations.ts";
import type { CatalogQuery } from "../../core/catalogConfigurations.ts";
import { catalogEntriesOf } from "../../core/catalogEntries.ts";
import {
  catalogHeadDeclaration,
  catalogHeadFaultText,
  catalogHeadStandingOf,
  catalogHeadText,
} from "../../core/catalogHead.ts";
import { configurationCatalogOf } from "../../core/configurationCatalog.ts";
import { configurationHeadQuery } from "../../core/configurationQueries.ts";
import { usePanelState } from "../api.ts";
import type { PanelState } from "../../core/freshness.ts";
import { PanelUnready } from "../DataPanel.tsx";
import { ConfigurationBody } from "../TicketProvenance.tsx";
import { Panel } from "../ui/Panel.tsx";
import { CatalogLink, CatalogShown, CatalogSkeleton } from "./CatalogShown.tsx";

function useCatalogHead(
  partition: PartitionIdentity,
  repository: string,
): PanelState<RepositoryConfigurationHeadResponse> {
  return usePanelState(configurationHeadQuery(partition, repository));
}

export function CatalogHeadLine(props: {
  readonly partition: PartitionIdentity;
  readonly repository: string;
  readonly name: string;
  readonly newestDigest: string;
  readonly query: CatalogQuery;
}): ReactNode {
  const text = useCopyText();
  const state = useCatalogHead(props.partition, props.repository);
  if (state.state !== "Ready") return <PanelUnready state={state} />;
  const standing = catalogHeadStandingOf(
    state.value.head,
    props.name,
    props.newestDigest,
  );
  const imported = catalogQueryImported(props.query);
  return (
    <div className="catalog-head" role="status">
      <p>
        {text(catalogHeadText(standing, props.name))}{" "}
        <CatalogLink query={imported}>
          {text({ id: "configuration-catalog-show-import" })}
        </CatalogLink>
      </p>
      {standing.standing === "Refused" ? (
        <ul className="catalog-head-faults">
          {standing.faults.map((fault) => {
            const said = catalogHeadFaultText(fault);
            return (
              <li key={said}>
                <code>{said}</code>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function CatalogHeadRevision(props: {
  readonly partition: PartitionIdentity;
  readonly repository: string;
  readonly name: string;
  readonly query: CatalogQuery;
  readonly imported: ReactNode;
}): ReactNode {
  const text = useCopyText();
  const state = useCatalogHead(props.partition, props.repository);
  if (state.state === "Pending") return <CatalogSkeleton compact />;
  if (state.state !== "Ready") return <PanelUnready state={state} />;
  const declaration = catalogHeadDeclaration(state.value.head, props.name);
  if (declaration === undefined) return props.imported;
  const catalog = configurationCatalogOf(declaration.canonical);
  if (catalog === undefined)
    return (
      <Panel
        variant="section"
        title={text({ id: "configuration-catalog-version-one" })}
      >
        <ConfigurationBody
          configuration={{ partition: props.partition, ...declaration }}
          overrides={undefined}
          selection={undefined}
        />
      </Panel>
    );
  const { entry, ...base } = props.query;
  return (
    <CatalogShown
      base={base}
      canonical={declaration.canonical}
      entries={catalogEntriesOf(catalog, declaration.workloadPaths)}
      selected={entry}
    />
  );
}
