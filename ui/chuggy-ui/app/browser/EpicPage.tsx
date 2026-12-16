import { useQueryClient } from "@tanstack/react-query";
import { useParams } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { EpicViewResponse } from "../../../../src/contract/responses.ts";
import { useCopyText } from "../copy/CopyProvider.tsx";
import { epicGraphQuery, epicHistoryQuery, epicQuery } from "../core/epics.ts";
import { projectAbilityRefused } from "../core/projectAbilities.ts";
import { epicMembersQuery } from "../core/epicTickets.ts";
import type { ProjectTicketRows } from "../core/projectTicketPages.ts";
import { usePanelState } from "./api.ts";
import { useCreatorNames } from "./creatorNames.ts";
import { useLandingQueues } from "./ticket/LandingQueueChip.tsx";
import { PanelUnready } from "./DataPanel.tsx";
import { EpicHeader } from "./epic/EpicHeader.tsx";
import { EpicPageHeldProvider } from "./epic/EpicPageHeld.tsx";
import type { EpicPageHeld } from "./epic/EpicPageHeld.tsx";
import { EpicTabs } from "./epic/EpicTabs.tsx";
import { FreshnessInstants, useNowMs } from "./Freshness.tsx";
import { useProjectAbilities } from "./projectAbilities.tsx";
import { ScreenTitle } from "./shell/slots.tsx";
import { readValue } from "../core/freshness.ts";
import { EmptyState } from "./ui/EmptyState.tsx";

function useEpicGraphLive(
  partition: PartitionIdentity,
  epic: number,
  revision: number | undefined,
  rows: ProjectTicketRows | undefined,
): void {
  const client = useQueryClient();
  const seen = useRef({ revision, rows });
  useEffect(() => {
    const before = seen.current;
    seen.current = { revision, rows };
    const moved =
      (before.revision !== undefined && before.revision !== revision) ||
      (before.rows !== undefined && before.rows !== rows);
    if (moved)
      void client.invalidateQueries({
        queryKey: epicGraphQuery(partition, epic).queryKey,
        exact: true,
      });
  }, [client, partition, epic, revision, rows]);
}

function EpicPageHead(props: {
  readonly held: EpicPageHeld;
  readonly view: EpicViewResponse | undefined;
}): ReactNode {
  const text = useCopyText();
  if (props.view === undefined)
    return (
      <>
        <ScreenTitle>{text({ id: "epics-page-title" })}</ScreenTitle>
        <PanelUnready state={props.held.epicState} />
      </>
    );
  return <EpicHeader held={props.held} view={props.view} />;
}

function EpicPageOf(props: {
  readonly partition: PartitionIdentity;
  readonly epic: number;
  readonly children: ReactNode;
}): ReactNode {
  const { partition, epic } = props;
  const text = useCopyText();
  const nowMs = useNowMs();
  const epicState = usePanelState(epicQuery(partition, epic));
  const graphState = usePanelState(epicGraphQuery(partition, epic));
  const historyState = usePanelState(
    epicHistoryQuery(partition, epic, undefined),
  );
  const rowsState = usePanelState(epicMembersQuery(partition, epic));
  const creatorNames = useCreatorNames(partition);
  const queues = useLandingQueues(partition);
  const writing = !projectAbilityRefused(
    useProjectAbilities(partition),
    "writeEpic",
  );
  useEpicGraphLive(
    partition,
    epic,
    readValue(epicState)?.revision,
    readValue(rowsState),
  );
  if (!Number.isSafeInteger(epic) || epic <= 0)
    return (
      <EmptyState
        label={text({ id: "epics-not-found" })}
        variant="page"
        level={1}
      />
    );
  const held: EpicPageHeld = {
    partition,
    epic,
    epicState,
    graphState,
    historyState,
    rowsState,
    creatorNames,
    queues,
    writing,
    nowMs,
  };
  const view = readValue(epicState);
  return (
    <FreshnessInstants>
      <div className="grid min-w-0 gap-4" data-fills-width>
        <EpicPageHead held={held} view={view} />
        <EpicTabs
          partition={partition}
          epic={epic}
          memberCount={view?.tickets.length}
          revisionCount={view?.revision}
        />
        <EpicPageHeldProvider value={held}>
          {props.children}
        </EpicPageHeldProvider>
      </div>
    </FreshnessInstants>
  );
}

export function EpicPage(props: { readonly children: ReactNode }): ReactNode {
  const params = useParams({ from: "/$tenant/$project/epics/$epic" });
  return (
    <EpicPageOf
      key={`${params.tenant}/${params.project}/${params.epic}`}
      partition={{ tenant: params.tenant, project: params.project }}
      epic={Number(params.epic)}
    >
      {props.children}
    </EpicPageOf>
  );
}
