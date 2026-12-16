import { Dialog as RadixDialog } from "radix-ui";
import { useLayoutEffect, useRef } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import { buttonLookClassName } from "./Button.tsx";
import "./Dialog.css";
import { Notice } from "./Notice.tsx";
import type { ButtonSize, ButtonVariant } from "./Button.tsx";

export type DialogSize = "roster" | "form" | "image";

const dialogSizeClassNames: Record<DialogSize, string> = {
  roster: "max-w-aside",
  form: "max-w-measure",
  image: "w-fit max-w-full",
};

function DialogFoot(props: {
  readonly foot: ReactNode;
  readonly note: string | undefined;
}): ReactNode {
  const text = useCopyText();
  if (props.foot === undefined)
    return (
      <RadixDialog.Close
        className={buttonLookClassName({ variant: "quiet", size: "sm" })}
      >
        {text({ id: "ui-close" })}
      </RadixDialog.Close>
    );
  return (
    <div className="flex flex-wrap items-center justify-end gap-2">
      {props.note === undefined ? null : (
        <div className="me-auto min-w-0">
          <Notice tone="danger" inline role="status" detail={props.note} />
        </div>
      )}
      <div className="flex items-center gap-2">{props.foot}</div>
    </div>
  );
}

function dialogFocusReturnedController(
  element: HTMLElement,
): HTMLElement | undefined {
  const controls = [...document.querySelectorAll("[aria-controls]")];
  for (
    let node: Element | null = element;
    node !== null;
    node = node.parentElement
  ) {
    const id = node.id;
    if (id === "") continue;
    const found = controls.find((control) =>
      (control.getAttribute("aria-controls") ?? "").split(" ").includes(id),
    );
    if (found instanceof HTMLElement) return found;
  }
  return undefined;
}

function useDialogFocusReturned(props: {
  readonly open: boolean;
  readonly trigger?: ReactNode;
}): (event: Event) => void {
  const open = props.open && props.trigger === undefined;
  const opener = useRef<{
    readonly focused: HTMLElement;
    readonly controller: HTMLElement | undefined;
  }>(undefined);
  useLayoutEffect(() => {
    if (!open) return;
    const focused = document.activeElement;
    opener.current =
      focused instanceof HTMLElement && focused !== document.body
        ? { focused, controller: dialogFocusReturnedController(focused) }
        : undefined;
  }, [open]);
  return (event) => {
    const held = opener.current;
    if (held === undefined) return;
    event.preventDefault();
    if (held.focused.isConnected) held.focused.focus();
    else if (held.controller?.isConnected === true) held.controller.focus();
  };
}

interface DialogProps {
  readonly title: string;
  readonly trigger?: ReactNode;
  readonly triggerVariant?: ButtonVariant;
  readonly triggerSize?: ButtonSize;
  readonly triggerDisabled?: boolean;
  readonly triggerBusy?: boolean;
  readonly triggerNamed?: string;
  readonly triggerBare?: boolean;
  readonly size?: DialogSize;
  readonly foot?: ReactNode;
  readonly note?: string | undefined;
  readonly busy?: boolean;
  readonly kept?: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly children: ReactNode;
}

function DialogTrigger(props: DialogProps): ReactNode {
  if (props.trigger === undefined) return null;
  return (
    <RadixDialog.Trigger
      disabled={props.triggerDisabled ?? false}
      aria-busy={props.triggerBusy}
      aria-label={props.triggerNamed}
      className={
        props.triggerBare === true
          ? "dialog-trigger-bare block max-w-full"
          : buttonLookClassName({
              variant: props.triggerVariant,
              size: props.triggerSize ?? "sm",
            })
      }
    >
      {props.trigger}
    </RadixDialog.Trigger>
  );
}

export function Dialog(props: DialogProps): ReactNode {
  const width = dialogSizeClassNames[props.size ?? "roster"];
  const returned = useDialogFocusReturned(props);
  const busy = props.busy === true;
  return (
    <RadixDialog.Root
      open={props.open}
      onOpenChange={(open) => {
        if (open || !busy) props.onOpenChange(open);
      }}
    >
      <DialogTrigger {...props} />
      <RadixDialog.Portal>
        <div
          aria-hidden="true"
          className="fixed inset-0 z-[calc(var(--z-overlay)+20)] bg-scrim"
        />
        <div className="pointer-events-none fixed inset-x-4 inset-y-6 z-[calc(var(--z-overlay)+30)]">
          <RadixDialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={returned}
            onInteractOutside={(event) => {
              if (busy || props.kept === true) event.preventDefault();
            }}
            className={`pointer-events-auto mx-auto flex max-h-full ${width} flex-col gap-4 rounded-3 border border-edge bg-surface-1 p-5 outline-none`}
          >
            <RadixDialog.Title className="text-md font-strong text-ink-1 wrap-anywhere">
              {props.title}
            </RadixDialog.Title>
            <div className="dialog-body -m-1 flex min-h-0 flex-col gap-4 overflow-y-auto p-1">
              {props.children}
            </div>
            <DialogFoot foot={props.foot} note={props.note} />
          </RadixDialog.Content>
        </div>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
