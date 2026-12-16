import { useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import type { Copy } from "../../core/copy.ts";
import type { PanelState } from "../../core/freshness.ts";
import {
  permissionHolderRemovable,
  permissionPersonMarks,
  permissionRemovalAsks,
  permissionRemovalQuestion,
  permissionsNobody,
  type PermissionAuthority,
  type PermissionHolder,
  type PermissionRow,
} from "../../core/permissions.ts";
import { tenantPeopleTruncated } from "../../core/tenantPeople.ts";
import { useConsoleWrite } from "../consoleWrite.tsx";
import { PanelUnready } from "../DataPanel.tsx";
import { Chip } from "../ui/Chip.tsx";
import { Confirm } from "../ui/Confirm.tsx";
import { Notice } from "../ui/Notice.tsx";
import { Table } from "../ui/Table.tsx";
import {
  PermissionAddition,
  PermissionPersonName,
  type PermissionHolderPressed,
  type PermissionsAddition,
} from "./PermissionAddition.tsx";

import "./permissions.css";

export interface PermissionsRemoval<Authority extends PermissionAuthority> {
  readonly removable: (row: PermissionRow<Authority>) => boolean;
  readonly write: ConsoleWrite<PermissionHolderPressed<Authority>, undefined>;
}

interface PermissionsRemovalState<Authority extends PermissionAuthority> {
  readonly busy: boolean;
  readonly note:
    { readonly authority: Authority; readonly words: string } | undefined;
  readonly asking: PermissionHolderPressed<Authority> | undefined;
  readonly press: (pressed: PermissionHolderPressed<Authority>) => void;
  readonly send: (pressed: PermissionHolderPressed<Authority>) => void;
  readonly cancel: () => void;
}

function usePermissionsSectionRemoval<Authority extends PermissionAuthority>(
  removal: PermissionsRemoval<Authority>,
  rows: readonly PermissionRow<Authority>[],
): PermissionsRemovalState<Authority> {
  const removing = useConsoleWrite(removal.write, {
    drawn: (_, sent) =>
      rows.some((row) => row.authority === sent.row.authority),
  });
  const [asking, setAsking] = useState<
    PermissionHolderPressed<Authority> | undefined
  >(undefined);
  const refused = removing.error;
  const pressed = removing.variables;
  const send = (sent: PermissionHolderPressed<Authority>): void => {
    removing.mutate(sent, {
      onSettled: () => {
        setAsking(undefined);
      },
    });
  };
  return {
    busy: removing.isPending,
    note:
      refused === null || pressed === undefined
        ? undefined
        : { authority: pressed.row.authority, words: refused.message },
    asking,
    send,
    press: (sent) => {
      if (permissionRemovalAsks(sent.row)) setAsking(sent);
      else send(sent);
    },
    cancel: () => {
      setAsking(undefined);
    },
  };
}

function permissionHolderKey(holder: PermissionHolder): string {
  switch (holder.kind) {
    case "Person":
      return `Person:${holder.person.subject}`;
    case "SiteStanding":
    case "Group":
    case "TenantAdmins":
    case "Unnamed":
      return `${holder.kind}:${JSON.stringify(holder.words)}`;
  }
}

function PermissionHolderWords(props: {
  readonly holder: PermissionHolder;
}): ReactNode {
  const text = useCopyText();
  const holder = props.holder;
  if (holder.kind !== "Person") return text(holder.words);
  return (
    <>
      <PermissionPersonName person={holder.person} />
      {permissionPersonMarks(holder.person).map((mark) => (
        <span key={mark.id} className="text-ink-3">
          {` ${text(mark)}`}
        </span>
      ))}
    </>
  );
}

function PermissionHolderItem(props: {
  readonly holder: PermissionHolder;
  readonly permission: Copy;
  readonly removable: boolean;
  readonly busy: boolean;
  readonly onRemove: () => void;
}): ReactNode {
  const text = useCopyText();
  const holder = props.holder;
  return (
    <li className="flex max-w-full min-w-0">
      <Chip
        removal={
          props.removable
            ? {
                name: text({
                  id: "settings-permissions-remove-holder",
                  args: { holder: holder.words, permission: props.permission },
                }),
                disabled: props.busy,
                onRemove: props.onRemove,
              }
            : undefined
        }
      >
        <PermissionHolderWords holder={holder} />
      </Chip>
    </li>
  );
}

function PermissionRowAsked<Authority extends PermissionAuthority>(props: {
  readonly row: PermissionRow<Authority>;
  readonly removing: PermissionsRemovalState<Authority>;
}): ReactNode {
  const text = useCopyText();
  const removing = props.removing;
  const asking = removing.asking;
  const note = removing.note;
  return (
    <>
      {note === undefined || note.authority !== props.row.authority ? null : (
        <Notice tone="danger" inline role="status" detail={note.words} />
      )}
      {asking?.row.authority !== props.row.authority ? null : (
        <div className="max-w-aside">
          <Confirm
            question={text(permissionRemovalQuestion.question)}
            confirm={text({ id: "settings-remove" })}
            busy={removing.busy}
            onConfirm={() => {
              removing.send(asking);
            }}
            onCancel={removing.cancel}
          >
            {text(permissionRemovalQuestion.line)}
          </Confirm>
        </div>
      )}
    </>
  );
}

function PermissionHolders<Authority extends PermissionAuthority>(props: {
  readonly row: PermissionRow<Authority>;
  readonly removable: boolean;
  readonly removing: PermissionsRemovalState<Authority>;
  readonly addition: PermissionsAddition<Authority>;
}): ReactNode {
  const text = useCopyText();
  const row = props.row;
  const removing = props.removing;
  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {row.holders.length === 0 ? (
          <span className="text-ink-3">{text(permissionsNobody)}</span>
        ) : (
          <ul className="contents">
            {row.holders.map((holder) => (
              <PermissionHolderItem
                key={permissionHolderKey(holder)}
                holder={holder}
                permission={row.name}
                removable={
                  props.removable && permissionHolderRemovable(row, holder)
                }
                busy={removing.busy || removing.asking !== undefined}
                onRemove={() => {
                  removing.press({ row, holder });
                }}
              />
            ))}
          </ul>
        )}
        {props.addition.addable(row) ? (
          <span className="permissions-add">
            <PermissionAddition row={row} addition={props.addition} />
          </span>
        ) : null}
      </div>
      <PermissionRowAsked row={row} removing={removing} />
    </div>
  );
}

function PermissionsTable<Authority extends PermissionAuthority>(props: {
  readonly label: string;
  readonly rows: readonly PermissionRow<Authority>[];
  readonly removal: PermissionsRemoval<Authority>;
  readonly removing: PermissionsRemovalState<Authority>;
  readonly addition: PermissionsAddition<Authority>;
}): ReactNode {
  const text = useCopyText();
  return (
    <Table
      caption={props.label}
      stacked={{
        framed: true,
        columns: [
          {
            key: "permission",
            label: text({ id: "settings-permissions-permission" }),
            rowHeader: true,
            headClassName: "permissions-name",
          },
          {
            key: "holders",
            label: text({ id: "settings-permissions-held-by" }),
          },
        ],
        rows: props.rows.map((row) => ({
          key: row.authority,
          cells: {
            permission: text(row.name),
            holders: (
              <PermissionHolders
                row={row}
                removable={props.removal.removable(row)}
                removing={props.removing}
                addition={props.addition}
              />
            ),
          },
        })),
      }}
    />
  );
}

function permissionsLine(
  read: PanelState<{ readonly truncated: boolean }>,
  withheld: string,
  truncated: string,
): ReactNode {
  switch (read.state) {
    case "Ready":
      return read.value.truncated ? (
        <Notice tone="parked" inline detail={truncated} />
      ) : undefined;
    case "Absent":
      return <Notice tone="parked" inline detail={withheld} />;
    case "Pending":
    case "Failed":
      return <PanelUnready state={read} />;
  }
}

export function PermissionsSection<
  Authority extends PermissionAuthority,
  Answer extends { readonly truncated: boolean },
>(props: {
  readonly label: Copy;
  readonly read: PanelState<Answer>;
  readonly rows: (answer: Answer) => readonly PermissionRow<Authority>[];
  readonly withheld: Copy;
  readonly removal: PermissionsRemoval<Authority>;
  readonly addition: PermissionsAddition<Authority>;
}): ReactNode {
  const text = useCopyText();
  const read = props.read;
  const rows = read.state === "Ready" ? props.rows(read.value) : [];
  const removing = usePermissionsSectionRemoval(props.removal, rows);
  const line = permissionsLine(
    read,
    text(props.withheld),
    text(tenantPeopleTruncated),
  );
  return (
    <section
      aria-label={text(props.label)}
      className="permissions bg-surface-1 border-edge rounded-2 min-w-0 border"
    >
      {read.state === "Ready" ? (
        <PermissionsTable
          label={text(props.label)}
          rows={rows}
          removal={props.removal}
          removing={removing}
          addition={props.addition}
        />
      ) : null}
      {line === undefined ? null : (
        <div className="permissions-line">{line}</div>
      )}
    </section>
  );
}
