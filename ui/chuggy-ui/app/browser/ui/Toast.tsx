import { Toast as RadixToast } from "radix-ui";
import { useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { CopyOrData } from "../../core/copy.ts";
import { buttonLookClassName } from "./Button.tsx";
import { StatusBadge } from "./StatusBadge.tsx";
import { WordDetail } from "./WordDetail.tsx";
import "./Toast.css";

const toastHotkeyPlaceholder = "{hotkey}";

export const toastTones = ["Failure", "Success"] as const;
export type ToastTone = (typeof toastTones)[number];

export interface ToastLine {
  readonly id: number;
  readonly tone: ToastTone;
  readonly line: string;
  readonly detail?: CopyOrData | undefined;
}

export const toastReadToken = "--duration-toast-read";

export function toastReadMsOf(time: string): number {
  const read = /^\s*(\d+(?:\.\d+)?)(ms|s)\s*$/.exec(time);
  if (read === null) return Number.POSITIVE_INFINITY;
  const amount = Number(read[1]);
  return read[2] === "s" ? amount * 1000 : amount;
}

function useToastReadMs(): number {
  const [readMs] = useState(() =>
    toastReadMsOf(
      getComputedStyle(document.documentElement).getPropertyValue(
        toastReadToken,
      ),
    ),
  );
  return readMs;
}

function ToastWord(props: { readonly tone: ToastTone }): ReactNode {
  const text = useCopyText();
  return props.tone === "Failure" ? (
    <StatusBadge tone="fail" size="small">
      {text({ id: "ui-toast-failure" })}
    </StatusBadge>
  ) : (
    <StatusBadge tone="pass" size="small">
      {text({ id: "ui-toast-success" })}
    </StatusBadge>
  );
}

export function Toasts(props: {
  readonly toasts: readonly ToastLine[];
  readonly onDismiss: (id: number) => void;
}): ReactNode {
  const text = useCopyText();
  const readMs = useToastReadMs();
  return (
    <RadixToast.Provider label={text({ id: "ui-toasts" })}>
      {props.toasts.map((toast) => (
        <RadixToast.Root
          key={toast.id}
          className="toast"
          data-tone={toast.tone}
          type={toast.tone === "Failure" ? "foreground" : "background"}
          duration={
            toast.tone === "Failure" ? Number.POSITIVE_INFINITY : readMs
          }
          onOpenChange={(open) => {
            if (!open) props.onDismiss(toast.id);
          }}
        >
          <RadixToast.Description className="toast-said">
            <ToastWord tone={toast.tone} />
            <span className="toast-line">
              <WordDetail word={toast.line} detail={toast.detail} />
            </span>
          </RadixToast.Description>
          <RadixToast.Close
            className={buttonLookClassName({ variant: "quiet", size: "sm" })}
          >
            {text({ id: "ui-dismiss" })}
          </RadixToast.Close>
        </RadixToast.Root>
      ))}
      <RadixToast.Viewport
        className="toast-viewport"
        label={text({
          id: "ui-toasts-held",
          args: { hotkey: toastHotkeyPlaceholder },
        })}
      />
    </RadixToast.Provider>
  );
}
