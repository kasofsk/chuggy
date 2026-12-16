import type { ReactNode } from "react";

import "./CountBadge.css";

export function countBadgeFigure(count: number, cut?: boolean): string {
  return cut === true ? `${String(count)}+` : String(count);
}

export function CountBadge(props: {
  readonly count: number;
  readonly cut?: boolean | undefined;
  readonly name: string;
}): ReactNode {
  return (
    <span className="count-badge">
      <span aria-hidden="true">{countBadgeFigure(props.count, props.cut)}</span>
      <span className="visually-hidden">{props.name}</span>
    </span>
  );
}
