import { Dialog, Popover } from "radix-ui";
import { useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import { buttonLookClassName } from "./Button.tsx";
import { CountBadge } from "./CountBadge.tsx";
import { listFilterGlyph } from "./ListControls.tsx";

import "./ListFilter.css";

export interface ListFilterMark {
  readonly key: string;
  readonly field: string;
  readonly value: string;
  readonly onRemove: () => void;
}

function ListFilterCross(): ReactNode {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className="list-filter-cross">
      <path
        d="M3 3 L9 9 M9 3 L3 9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ListFilterBody(props: {
  readonly title: ReactNode;
  readonly close: ReactNode;
  readonly setCount: number;
  readonly onClear: () => void;
  readonly children: ReactNode;
}): ReactNode {
  const text = useCopyText();
  return (
    <>
      {props.title}
      <div className="list-filter-fields">{props.children}</div>
      <div className="list-filter-foot">
        <button
          type="button"
          className={buttonLookClassName({ variant: "quiet", size: "sm" })}
          disabled={props.setCount === 0}
          onClick={props.onClear}
        >
          {text({ id: "ui-filter-clear-all" })}
        </button>
        {props.close}
      </div>
    </>
  );
}

function ListFilterFace(props: {
  readonly label: string;
  readonly setCount: number;
}): ReactNode {
  const text = useCopyText();
  return (
    <>
      <span className="visually-hidden">{props.label}</span>
      {listFilterGlyph}
      {props.setCount === 0 ? null : (
        <CountBadge
          count={props.setCount}
          name={text({ id: "ui-filter-set", args: { count: props.setCount } })}
        />
      )}
    </>
  );
}

const listFilterTriggerClassName = `${buttonLookClassName({ size: "sm" })} list-filter-toggle`;

const listFilterCloseClassName = buttonLookClassName({ size: "sm" });

interface ListFilterFrame {
  readonly label: string;
  readonly setCount: number;
  readonly trigger: ReactNode;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onClear: () => void;
  readonly children: ReactNode;
}

function ListFilterPopover(props: ListFilterFrame): ReactNode {
  const text = useCopyText();
  return (
    <Popover.Root open={props.open} onOpenChange={props.onOpenChange}>
      <Popover.Trigger asChild>{props.trigger}</Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          className="list-filter-panel"
          align="end"
          sideOffset={4}
          aria-label={props.label}
        >
          <ListFilterBody
            title={<h2 className="list-filter-title">{props.label}</h2>}
            close={
              <Popover.Close className={listFilterCloseClassName}>
                {text({ id: "ui-close" })}
              </Popover.Close>
            }
            setCount={props.setCount}
            onClear={props.onClear}
          >
            {props.children}
          </ListFilterBody>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

function ListFilterSheet(props: ListFilterFrame): ReactNode {
  const text = useCopyText();
  return (
    <Dialog.Root open={props.open} onOpenChange={props.onOpenChange}>
      <Dialog.Trigger asChild>{props.trigger}</Dialog.Trigger>
      <Dialog.Portal>
        <div aria-hidden="true" className="list-filter-scrim" />
        <Dialog.Content
          className="list-filter-panel list-filter-sheet"
          aria-describedby={undefined}
        >
          <ListFilterBody
            title={
              <Dialog.Title className="list-filter-title">
                {props.label}
              </Dialog.Title>
            }
            close={
              <Dialog.Close className={listFilterCloseClassName}>
                {text({ id: "ui-close" })}
              </Dialog.Close>
            }
            setCount={props.setCount}
            onClear={props.onClear}
          >
            {props.children}
          </ListFilterBody>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function ListFilter(props: {
  readonly label: string;
  readonly wide: boolean;
  readonly marks: readonly ListFilterMark[];
  readonly onClear: () => void;
  readonly children: ReactNode;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const Frame = props.wide ? ListFilterPopover : ListFilterSheet;
  const setCount = props.marks.length;
  return (
    <Frame
      label={props.label}
      setCount={setCount}
      trigger={
        <button
          type="button"
          className={listFilterTriggerClassName}
          data-active={setCount === 0 ? undefined : ""}
        >
          <ListFilterFace label={props.label} setCount={setCount} />
        </button>
      }
      open={open}
      onOpenChange={setOpen}
      onClear={props.onClear}
    >
      {props.children}
    </Frame>
  );
}

export function ListFilterMarks(props: {
  readonly label: string;
  readonly marks: readonly ListFilterMark[];
}): ReactNode {
  const text = useCopyText();
  if (props.marks.length === 0) return null;
  return (
    <ul className="list-filter-marks" aria-label={props.label}>
      {props.marks.map((mark) => {
        const named = text({
          id: "ui-filter-mark",
          args: { field: mark.field, value: mark.value },
        });
        return (
          <li key={mark.key}>
            <button
              type="button"
              className={`${buttonLookClassName({ size: "sm" })} list-filter-mark`}
              aria-label={text({
                id: "ui-filter-remove",
                args: { filter: named },
              })}
              onClick={mark.onRemove}
            >
              <span className="list-filter-mark-text">{named}</span>
              <ListFilterCross />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
