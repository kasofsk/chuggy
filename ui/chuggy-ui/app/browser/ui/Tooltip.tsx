import { useState } from "react";
import type { MouseEvent, ReactElement, ReactNode } from "react";
import { Tooltip as TooltipPrimitive } from "radix-ui";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy, CopyOrData } from "../../core/copy.ts";
import "./Tooltip.css";

export type TooltipTrigger = "control" | "abbreviation" | "decoration";

export function tooltipTriggerWrapping(disabled: boolean): TooltipTrigger {
  return disabled ? "abbreviation" : "control";
}

function TooltipCopy(props: { readonly copy: Copy }): ReactNode {
  return useCopyText()(props.copy);
}

function TooltipText(props: { readonly text: CopyOrData }): ReactNode {
  return typeof props.text === "string" ? (
    props.text
  ) : (
    <TooltipCopy copy={props.text} />
  );
}

function tooltipAbbreviationPressed(
  event: MouseEvent<HTMLElement>,
  onOpen: () => void,
): void {
  if (event.currentTarget.closest("a[href], button, summary, label") !== null)
    return;
  event.preventDefault();
  onOpen();
}

function TooltipShown(props: {
  readonly text: CopyOrData;
  readonly trigger: TooltipTrigger;
  readonly children: ReactElement;
  readonly sideOffset: number | undefined;
}): ReactElement {
  const [open, setOpen] = useState(false);
  return (
    <TooltipPrimitive.Provider>
      <TooltipPrimitive.Root
        disableHoverableContent={false}
        open={open}
        onOpenChange={setOpen}
      >
        <TooltipPrimitive.Trigger
          asChild
          {...(props.trigger === "abbreviation"
            ? {
                tabIndex: 0,
                onClick: (event: MouseEvent<HTMLElement>) => {
                  tooltipAbbreviationPressed(event, () => {
                    setOpen(true);
                  });
                },
              }
            : {})}
        >
          {props.children}
        </TooltipPrimitive.Trigger>
        {props.trigger === "decoration" ? (
          <span className="visually-hidden">
            <TooltipText text={props.text} />
          </span>
        ) : null}
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            className="tooltip"
            sideOffset={props.sideOffset ?? 6}
          >
            <TooltipText text={props.text} />
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

export function Tooltip(props: {
  readonly text: CopyOrData | undefined;
  readonly trigger: TooltipTrigger;
  readonly children: ReactElement;
  readonly sideOffset?: number;
}): ReactElement {
  if (props.text === undefined) return props.children;
  return (
    <TooltipShown
      text={props.text}
      trigger={props.trigger}
      sideOffset={props.sideOffset}
    >
      {props.children}
    </TooltipShown>
  );
}
