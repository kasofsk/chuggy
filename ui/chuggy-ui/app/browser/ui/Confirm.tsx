import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import { Button } from "./Button.tsx";

export interface ConfirmProps {
  readonly question: string;
  readonly confirm: string;
  readonly busy: boolean;
  readonly ready?: boolean;
  readonly onConfirm: () => void;
  readonly onCancel: () => void;
  readonly children: ReactNode;
}

export function Confirm(props: ConfirmProps): ReactNode {
  const text = useCopyText();
  return (
    <div
      role="group"
      aria-label={props.question}
      className="border-edge grid gap-2 rounded-2 border p-3 text-left text-sm whitespace-normal"
    >
      <p className="text-ink-2 m-0">{props.children}</p>
      <div className="flex justify-end gap-2">
        {props.busy ? null : (
          <Button variant="quiet" size="sm" onClick={props.onCancel}>
            {text({ id: "ui-cancel" })}
          </Button>
        )}
        <Button
          variant="danger"
          size="sm"
          busy={props.busy}
          disabled={props.busy || props.ready === false}
          onClick={props.onConfirm}
        >
          {props.confirm}
        </Button>
      </div>
    </div>
  );
}
