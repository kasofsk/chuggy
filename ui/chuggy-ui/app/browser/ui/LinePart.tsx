import type { ReactNode } from "react";

export function LinePart(props: {
  readonly first?: boolean;
  readonly children: ReactNode;
}): ReactNode {
  if (props.first === true)
    return <span className="whitespace-nowrap">{props.children}</span>;
  return (
    <>
      {" "}
      <span className="whitespace-nowrap">
        {"· "}
        {props.children}
      </span>
    </>
  );
}
