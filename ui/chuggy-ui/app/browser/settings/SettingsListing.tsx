import { useId } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { PanelState } from "../../core/freshness.ts";
import { tenantPeopleTruncated } from "../../core/tenantPeople.ts";
import { PanelUnready } from "../DataPanel.tsx";
import { Notice } from "../ui/Notice.tsx";
import { Table } from "../ui/Table.tsx";
import type { TableColumn, TableRow } from "../ui/Table.tsx";

const cardClassName = "bg-surface-1 border-edge rounded-2 min-w-0 border";

export function SettingsListing(props: {
  readonly children: ReactNode;
}): ReactNode {
  return <div className="@container grid min-w-0 gap-5">{props.children}</div>;
}

export function SettingsListingSection(props: {
  readonly heading: string;
  readonly about?: string;
  readonly action?: ReactNode;
  readonly children: ReactNode;
}): ReactNode {
  const labelled = useId();
  return (
    <section aria-labelledby={labelled} className="grid min-w-0 gap-3">
      <div className="flex min-w-0 items-center justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <h2 id={labelled} className="text-md font-medium">
            {props.heading}
          </h2>
          {props.about === undefined ? null : (
            <p className="m-0 text-sm text-ink-3">{props.about}</p>
          )}
        </div>
        {props.action}
      </div>
      {props.children}
    </section>
  );
}

export function SettingsListingStacked<Key extends string>(props: {
  readonly caption: string;
  readonly columns: readonly TableColumn<Key>[];
  readonly rows: readonly TableRow<Key>[];
  readonly className?: string;
}): ReactNode {
  return (
    <div
      className={
        props.className === undefined
          ? cardClassName
          : `${props.className} ${cardClassName}`
      }
    >
      <Table
        caption={props.caption}
        stacked={{ columns: props.columns, rows: props.rows, framed: true }}
      />
    </div>
  );
}

export function SettingsListingNone(): ReactNode {
  const text = useCopyText();
  return (
    <span className="text-ink-3">
      <span aria-hidden="true">—</span>
      <span className="visually-hidden">{text({ id: "settings-none" })}</span>
    </span>
  );
}

export function SettingsListingCut(): ReactNode {
  const text = useCopyText();
  return <Notice tone="parked" inline detail={text(tenantPeopleTruncated)} />;
}

function SettingsListingLine(props: {
  readonly children: ReactNode;
}): ReactNode {
  return <div className={`${cardClassName} px-4 py-3`}>{props.children}</div>;
}

export function SettingsListingWithheld(props: {
  readonly line: string;
}): ReactNode {
  return (
    <SettingsListingLine>
      <Notice tone="parked" inline detail={props.line} />
    </SettingsListingLine>
  );
}

export function SettingsListingUnread<T>(props: {
  readonly state: PanelState<T>;
  readonly withheld: string;
}): ReactNode {
  if (props.state.state === "Absent")
    return <SettingsListingWithheld line={props.withheld} />;
  return (
    <SettingsListingLine>
      <PanelUnready state={props.state} />
    </SettingsListingLine>
  );
}
