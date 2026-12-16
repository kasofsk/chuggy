import type { ReactNode } from "react";

import "./Skeleton.css";

export const skeletonShapes = ["line", "row", "card"] as const;

export type SkeletonShape = (typeof skeletonShapes)[number];

function SkeletonBlocks(props: { readonly shape: SkeletonShape }): ReactNode {
  switch (props.shape) {
    case "line":
      return <span className="skeleton-block skeleton-line" />;
    case "row":
      return <span className="skeleton-block skeleton-row" />;
    case "card":
      return (
        <span className="skeleton-card">
          <span className="skeleton-block skeleton-line" />
          <span className="skeleton-block skeleton-row" />
        </span>
      );
  }
}

export function Skeleton(props: {
  readonly shape: SkeletonShape;
  readonly label: string;
}): ReactNode {
  return (
    <div className="skeleton" aria-busy="true">
      <span className="visually-hidden">{props.label}</span>
      <span className="skeleton-shape" aria-hidden="true">
        <SkeletonBlocks shape={props.shape} />
      </span>
    </div>
  );
}
