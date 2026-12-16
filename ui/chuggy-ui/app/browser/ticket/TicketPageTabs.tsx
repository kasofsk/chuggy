import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { TicketConfiguration } from "../TicketProvenance.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { TabNav, TabNavLink } from "../ui/TabNav.tsx";
import { TicketOverview } from "./TicketOverview.tsx";
import { TicketRunsList } from "./TicketRuns.tsx";
import { useTicketPageHeld } from "./TicketPageHeld.tsx";
import { readValue } from "../../core/freshness.ts";
import { TicketUsage } from "./TicketUsage.tsx";
import { useCopyText } from "../../copy/CopyProvider.tsx";

export function TicketTabs(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly runCount: number | undefined;
  readonly runCountCut: boolean;
  readonly runsWithin: boolean;
}): ReactNode {
  const params = { ...props.partition, ticket: String(props.ticket) };
  const runCount = props.runCount ?? 0;
  const exact = { exact: true, includeSearch: false };
  const text = useCopyText();
  return (
    <TabNav label={text({ id: "ticket-tabs-nav-label" })}>
      <TabNavLink
        to="/$tenant/$project/tickets/$ticket"
        params={params}
        activeOptions={exact}
      >
        {text({ id: "ticket-tab-overview" })}
      </TabNavLink>
      <TabNavLink
        to="/$tenant/$project/tickets/$ticket/runs"
        params={params}
        activeOptions={{ exact: !props.runsWithin, includeSearch: false }}
        aria-current={props.runsWithin ? "page" : undefined}
        count={runCount === 0 ? undefined : runCount}
        countCut={props.runCountCut}
      >
        {text({ id: "ticket-tab-runs" })}
      </TabNavLink>
      <TabNavLink
        to="/$tenant/$project/tickets/$ticket/configuration"
        params={params}
        activeOptions={exact}
      >
        {text({ id: "ticket-tab-configuration" })}
      </TabNavLink>
      <TabNavLink
        to="/$tenant/$project/tickets/$ticket/usage"
        params={params}
        activeOptions={exact}
      >
        {text({ id: "ticket-tab-usage" })}
      </TabNavLink>
    </TabNav>
  );
}

export function TicketTabHeading(props: {
  readonly tab:
    | "ticket-tab-overview"
    | "ticket-tab-runs"
    | "ticket-tab-configuration"
    | "ticket-tab-usage";
}): ReactNode {
  const text = useCopyText();
  return <h2 className="visually-hidden">{text({ id: props.tab })}</h2>;
}

export function TicketOverviewTab(): ReactNode {
  return (
    <>
      <TicketTabHeading tab="ticket-tab-overview" />
      <TicketOverview />
    </>
  );
}

export function TicketRunsTab(): ReactNode {
  const held = useTicketPageHeld();
  const text = useCopyText();
  return (
    <>
      <TicketTabHeading tab="ticket-tab-runs" />
      {held.draft !== undefined ? (
        <EmptyState label={text({ id: "ticket-nothing-has-run" })} />
      ) : (
        <TicketRunsList held={held} />
      )}
    </>
  );
}

export function TicketConfigurationTab(): ReactNode {
  return (
    <>
      <TicketTabHeading tab="ticket-tab-configuration" />
      <TicketConfigurationTabBody />
    </>
  );
}

function TicketConfigurationTabBody(): ReactNode {
  const held = useTicketPageHeld();
  const text = useCopyText();
  if (held.draft !== undefined)
    return (
      <TicketConfiguration partition={held.partition} ticket={held.draft} />
    );
  const ticket = readValue(held.reads.ticketState);
  if (ticket !== undefined && ticket.configurationRevision === undefined)
    return <EmptyState label={text({ id: "ticket-page-no-configuration" })} />;
  return <TicketConfiguration partition={held.partition} ticket={ticket} />;
}

export function TicketUsageTab(): ReactNode {
  const held = useTicketPageHeld();
  const text = useCopyText();
  return (
    <>
      <TicketTabHeading tab="ticket-tab-usage" />
      {held.draft !== undefined ? (
        <EmptyState label={text({ id: "ticket-usage-no-figures" })} />
      ) : (
        <TicketUsage held={held} />
      )}
    </>
  );
}
