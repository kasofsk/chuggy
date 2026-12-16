import type { ReactNode } from "react";

import "./Fields.css";

export const fieldsVariants = ["stacked", "inline"] as const;

export type FieldsVariant = (typeof fieldsVariants)[number];

export function Fields(props: {
  readonly variant?: FieldsVariant;
  readonly children: ReactNode;
}): ReactNode {
  const inline = props.variant === "inline" ? " fields-inline" : "";
  return <dl className={`fields${inline}`}>{props.children}</dl>;
}

export function Field(props: {
  readonly name: string;
  readonly absent?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <div className="field">
      <dt>{props.name}</dt>
      <dd className={props.absent === true ? "field-absent" : undefined}>
        {props.children}
      </dd>
    </div>
  );
}
