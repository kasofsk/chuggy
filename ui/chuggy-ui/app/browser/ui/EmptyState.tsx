import type { ReactNode } from "react";

import "./EmptyState.css";

export const emptyVariants = ["inline", "page"] as const;

export type EmptyVariant = (typeof emptyVariants)[number];

export const emptyHeadingLevels = [1, 2, 3] as const;

export type EmptyHeadingLevel = (typeof emptyHeadingLevels)[number];

function EmptyStateTitle(props: {
  readonly label: string;
  readonly level: EmptyHeadingLevel | undefined;
}): ReactNode {
  switch (props.level) {
    case undefined:
      return <p className="empty-title">{props.label}</p>;
    case 1:
      return <h1 className="empty-title">{props.label}</h1>;
    case 2:
      return <h2 className="empty-title">{props.label}</h2>;
    case 3:
      return <h3 className="empty-title">{props.label}</h3>;
  }
}

export function EmptyState(props: {
  readonly label: string;
  readonly variant?: EmptyVariant;
  readonly level?: EmptyHeadingLevel;
  readonly detail?: string;
  readonly action?: ReactNode;
}): ReactNode {
  if (props.variant !== "page") return <p className="empty">{props.label}</p>;
  return (
    <div className="empty grid place-content-center gap-3 text-center">
      <EmptyStateTitle label={props.label} level={props.level} />
      {props.detail === undefined ? null : <p>{props.detail}</p>}
      {props.action === undefined ? null : <div>{props.action}</div>}
    </div>
  );
}
