import { useId } from "react";
import type { ReactNode } from "react";

import { Button } from "./Button.tsx";

import "./OfferedAction.css";

export const actionStates = ["ready", "busy", "refused", "absent"] as const;

export type ActionState = (typeof actionStates)[number];

export const actionForms = ["full", "compact"] as const;

export type ActionForm = (typeof actionForms)[number];

export interface OfferedActionProps {
  readonly action: string;
  readonly effect: string;
  readonly more?: string;
  readonly busy?: boolean;
  readonly refusedBecause?: string;
  readonly offered?: boolean;
  readonly danger?: boolean;
  readonly primary?: boolean;
  readonly variant?: ActionForm;
  readonly expanded?: boolean;
  readonly onChoose: () => void;
  readonly children?: ReactNode;
}

export function actionStateOf(props: OfferedActionProps): ActionState {
  if (props.offered === false) return "absent";
  if (props.refusedBecause !== undefined) return "refused";
  return props.busy === true ? "busy" : "ready";
}

function ActionLines(props: {
  readonly effect: string;
  readonly more: string | undefined;
  readonly refusedBecause: string | undefined;
  readonly describedBy: string;
  readonly hidden: boolean;
}): ReactNode {
  return (
    <>
      <p
        className={props.hidden ? "act-effect visually-hidden" : "act-effect"}
        id={props.describedBy}
      >
        {props.effect}
      </p>
      {props.more === undefined || props.hidden ? null : (
        <p className="act-more">{props.more}</p>
      )}
      {props.refusedBecause === undefined ? null : (
        <p className="act-refused">{props.refusedBecause}</p>
      )}
    </>
  );
}

function ActionAbsent(props: {
  readonly effect: string;
  readonly more: string | undefined;
  readonly compact: boolean;
}): ReactNode {
  return (
    <div className={props.compact ? "act act-compact" : "act"}>
      <p className="act-more">
        {props.more === undefined
          ? props.effect
          : `${props.effect} · ${props.more}`}
      </p>
    </div>
  );
}

export function OfferedAction(props: OfferedActionProps): ReactNode {
  const describedBy = useId();
  const state = actionStateOf(props);
  const compact = props.variant === "compact";
  if (state === "absent")
    return (
      <ActionAbsent effect={props.effect} more={props.more} compact={compact} />
    );
  return (
    <div className={compact ? "act act-compact" : "act"}>
      <div className="act-head">
        <Button
          variant={
            props.danger === true
              ? "danger"
              : props.primary === true
                ? "primary"
                : "default"
          }
          size={compact ? "sm" : "md"}
          disabled={state !== "ready"}
          busy={state === "busy"}
          describedBy={describedBy}
          {...(props.expanded === undefined
            ? {}
            : { expanded: props.expanded })}
          onClick={props.onChoose}
        >
          {props.action}
        </Button>
      </div>
      <ActionLines
        effect={props.effect}
        more={props.more}
        refusedBecause={props.refusedBecause}
        describedBy={describedBy}
        hidden={compact}
      />
      {props.children}
    </div>
  );
}
