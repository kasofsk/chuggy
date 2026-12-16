import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import { TabNav, TabNavLink } from "../ui/TabNav.tsx";

export function EpicTabs(props: {
  readonly partition: PartitionIdentity;
  readonly epic: number;
  readonly memberCount: number | undefined;
  readonly revisionCount: number | undefined;
}): ReactNode {
  const text = useCopyText();
  const params = { ...props.partition, epic: String(props.epic) };
  const exact = { exact: true, includeSearch: false };
  return (
    <TabNav label={text({ id: "epics-tabs-label" })}>
      <TabNavLink
        to="/$tenant/$project/epics/$epic"
        params={params}
        activeOptions={exact}
      >
        {text({ id: "epics-tab-overview" })}
      </TabNavLink>
      <TabNavLink
        to="/$tenant/$project/epics/$epic/tickets"
        params={params}
        activeOptions={exact}
        count={props.memberCount}
      >
        {text({ id: "epics-tab-tickets" })}
      </TabNavLink>
      <TabNavLink
        to="/$tenant/$project/epics/$epic/graph"
        params={params}
        activeOptions={exact}
      >
        {text({ id: "epics-tab-graph" })}
      </TabNavLink>
      <TabNavLink
        to="/$tenant/$project/epics/$epic/history"
        params={params}
        activeOptions={exact}
        count={props.revisionCount}
      >
        {text({ id: "epics-tab-history" })}
      </TabNavLink>
    </TabNav>
  );
}

export function EpicTabHeading(props: {
  readonly tab:
    | "epics-tab-overview"
    | "epics-tab-tickets"
    | "epics-tab-graph"
    | "epics-tab-history";
}): ReactNode {
  const text = useCopyText();
  return <h2 className="visually-hidden">{text({ id: props.tab })}</h2>;
}
