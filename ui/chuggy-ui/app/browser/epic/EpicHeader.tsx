import { Link } from "@tanstack/react-router";
import { useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type {
  EpicGraphResponse,
  EpicViewResponse,
} from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { CopyText } from "../../core/copy.ts";
import { consolePageHref } from "../../core/consolePage.ts";
import {
  epicFormFrom,
  epicVisibilityWrite,
  epicWriteFrom,
} from "../../core/epics.ts";
import { readValue } from "../../core/freshness.ts";
import { ConsoleWriteRefusedWords, useConsoleWrite } from "../consoleWrite.tsx";
import { currentOrigin } from "../ports.ts";
import { ConfirmDialog } from "../ui/ConfirmDialog.tsx";
import { CopySaid, useCopyPress } from "../ui/CopyButton.tsx";
import type { CopyPress } from "../ui/CopyButton.tsx";
import { MoreMenu } from "../ui/MoreMenu.tsx";
import type { MoreMenuItem } from "../ui/MoreMenu.tsx";
import { PageHeader } from "../ui/PageHeader.tsx";
import type { PageHeaderAction } from "../ui/PageHeader.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import type { EpicPageHeld } from "./EpicPageHeld.tsx";
import { EpicProgressPage, EpicStatusChip } from "./EpicProgress.tsx";

import "./epic.css";

function useEpicHeaderWriting(partition: PartitionIdentity) {
  return useConsoleWrite(epicVisibilityWrite(partition), { drawn: true });
}

type EpicHeaderWriting = ReturnType<typeof useEpicHeaderWriting>;

function EpicHeaderVisibilityConfirm(props: {
  readonly view: EpicViewResponse;
  readonly writing: EpicHeaderWriting;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}): ReactNode {
  const text = useCopyText();
  const { view } = props;
  const archived = view.visibility === "Archived";
  return (
    <ConfirmDialog
      title={text({
        id: archived ? "epics-reactivate-title" : "epics-archive-title",
      })}
      confirm={text({ id: archived ? "epics-reactivate" : "epics-archive" })}
      open={props.open}
      onOpenChange={props.onOpenChange}
      onConfirm={() => {
        const request = epicWriteFrom(
          {
            ...epicFormFrom(view),
            visibility: archived ? "Active" : "Archived",
          },
          { epic: view.number, revision: view.revision },
        );
        if (request !== undefined) props.writing.mutate(request);
      }}
    >
      {text({
        id: archived ? "epics-reactivate-body" : "epics-archive-body",
      })}
    </ConfirmDialog>
  );
}

function epicHeaderMenuCopyItem(
  held: EpicPageHeld,
  view: EpicViewResponse,
  copy: CopyPress,
  text: CopyText,
): MoreMenuItem {
  return {
    kind: "action",
    label: text({
      id: copy.copied ? "epics-copy-link-copied" : "epics-copy-link",
    }),
    onSelect: (event) => {
      event.preventDefault();
      copy.press(
        new URL(
          consolePageHref(held.partition, { page: "Epic", epic: view.number }),
          currentOrigin(),
        ).href,
      );
    },
  };
}

function EpicHeaderMenu(props: {
  readonly held: EpicPageHeld;
  readonly view: EpicViewResponse;
  readonly writing: EpicHeaderWriting;
}): ReactNode {
  const text = useCopyText();
  const copy = useCopyPress();
  const [asking, setAsking] = useState(false);
  const { held, view } = props;
  const items: readonly MoreMenuItem[] = [
    ...(held.writing
      ? [
          {
            kind: "action",
            label: text({
              id:
                view.visibility === "Archived"
                  ? "epics-reactivate"
                  : "epics-archive",
            }),
            disabled: props.writing.isPending,
            onSelect: () => {
              setAsking(true);
            },
          } satisfies MoreMenuItem,
        ]
      : []),
    ...(copy === undefined
      ? []
      : [epicHeaderMenuCopyItem(held, view, copy, text)]),
  ];
  if (items.length === 0) return null;
  return (
    <>
      <MoreMenu label={text({ id: "epics-menu-label" })} items={items} />
      {copy === undefined ? null : <CopySaid copied={copy.copied} />}
      <EpicHeaderVisibilityConfirm
        view={view}
        writing={props.writing}
        open={asking}
        onOpenChange={setAsking}
      />
    </>
  );
}

function epicHeaderActions(
  held: EpicPageHeld,
  view: EpicViewResponse,
  text: CopyText,
): readonly PageHeaderAction[] {
  return [
    ...(view.visibility === "Active"
      ? [
          {
            label: text({ id: "epics-new-ticket" }),
            link: {
              to: "/$tenant/$project/tickets/new",
              params: held.partition,
              search: { epic: view.number },
            },
          } satisfies PageHeaderAction,
        ]
      : []),
    ...(held.writing
      ? [
          {
            label: text({ id: "ui-edit" }),
            link: {
              to: "/$tenant/$project/epics/$epic/edit",
              params: { ...held.partition, epic: String(view.number) },
            },
          } satisfies PageHeaderAction,
        ]
      : []),
  ];
}

function EpicHeaderTicket(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: number;
  readonly graph: EpicGraphResponse | undefined;
}): ReactNode {
  const title = props.graph?.nodes.find(
    (node) => node.ticket === props.ticket,
  )?.title;
  return (
    <Link
      to="/$tenant/$project/tickets/$ticket"
      params={{ ...props.partition, ticket: String(props.ticket) }}
    >
      {title === undefined
        ? `#${String(props.ticket)}`
        : `#${String(props.ticket)} ${title}`}
    </Link>
  );
}

function EpicHeaderNotes(props: {
  readonly held: EpicPageHeld;
  readonly writing: EpicHeaderWriting;
}): ReactNode {
  const text = useCopyText();
  const { partition } = props.held;
  const graph = readValue(props.held.graphState);
  const escalated = (graph?.nodes ?? []).filter(
    (node) => node.member && node.phase === "Escalated",
  );
  return (
    <div className="epic-header-notes">
      {escalated.map((node) => (
        <p key={node.ticket} className="epic-header-note" data-note="attention">
          {text({ id: "epics-note-attention" })}{" "}
          <EpicHeaderTicket
            partition={partition}
            ticket={node.ticket}
            graph={graph}
          />{" "}
          {text({ id: "epics-note-attention-escalated" })}
        </p>
      ))}
      {props.writing.error === null ? null : (
        <p className="notice notice-danger notice-inline" role="alert">
          <ConsoleWriteRefusedWords refused={props.writing.error} />
        </p>
      )}
    </div>
  );
}

export function EpicHeader(props: {
  readonly held: EpicPageHeld;
  readonly view: EpicViewResponse;
}): ReactNode {
  const text = useCopyText();
  const { held, view } = props;
  const writing = useEpicHeaderWriting(held.partition);
  return (
    <PageHeader
      title={view.title}
      number={view.number}
      {...(view.summary === undefined ? {} : { description: view.summary })}
      status={
        <>
          <EpicStatusChip status={view.status} />
          {view.visibility === "Archived" ? (
            <StatusBadge tone="retired" size="small">
              {text({ id: "epics-visibility-archived" })}
            </StatusBadge>
          ) : null}
        </>
      }
      statusCondensed={<EpicStatusChip status={view.status} />}
      secondary={epicHeaderActions(held, view, text)}
      overflow={<EpicHeaderMenu held={held} view={view} writing={writing} />}
    >
      <EpicProgressPage progress={view.progress} />
      <EpicHeaderNotes held={held} writing={writing} />
    </PageHeader>
  );
}
