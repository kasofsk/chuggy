import type { ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";
import { Button } from "./Button.tsx";
import { Dialog } from "./Dialog.tsx";

export interface ConfirmDialogProps {
  readonly title: string;
  readonly confirm: string;
  readonly danger?: boolean;
  readonly confirmOffered?: boolean;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onConfirm: () => void;
  readonly children: ReactNode;
}

export function ConfirmDialog(props: ConfirmDialogProps): ReactNode {
  const text = useCopyText();
  return (
    <Dialog
      title={props.title}
      open={props.open}
      onOpenChange={props.onOpenChange}
      foot={
        <>
          <Button
            variant="quiet"
            size="sm"
            onClick={() => {
              props.onOpenChange(false);
            }}
          >
            {text({ id: "ui-cancel" })}
          </Button>
          <Button
            variant={props.danger === true ? "danger" : "primary"}
            size="sm"
            disabled={props.confirmOffered === false}
            onClick={() => {
              props.onOpenChange(false);
              props.onConfirm();
            }}
          >
            {props.confirm}
          </Button>
        </>
      }
    >
      <p className="text-ink-2 m-0 text-sm">{props.children}</p>
    </Dialog>
  );
}
