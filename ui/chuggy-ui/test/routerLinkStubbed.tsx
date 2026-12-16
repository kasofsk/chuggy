import type { ReactNode } from "react";

interface RouterLinkStub {
  readonly to?: string;
  readonly href?: string | undefined;
  readonly children?: ReactNode;
}

export function createLink(
  component: (props: RouterLinkStub) => ReactNode,
): (props: RouterLinkStub) => ReactNode {
  return (props) => component({ ...props, href: props.to });
}
