import type { ReactNode } from "react";

import type { Label } from "../../core/labels.ts";
import { Tooltip } from "./Tooltip.tsx";

import "./Identity.css";

export const identityForms = ["inline", "block"] as const;

export function Identity(props: {
  readonly label: Label;
  readonly block?: boolean;
}): ReactNode {
  const form = props.block === true ? "identity identity-block" : "identity";
  return (
    <Tooltip trigger="abbreviation" text={props.label.title}>
      <code className={form}>{props.label.text}</code>
    </Tooltip>
  );
}
