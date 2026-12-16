import type { ReactNode } from "react";

import "./TextLink.css";

export function ExternalLink(props: {
  readonly href: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <a
      href={props.href}
      target="_blank"
      rel="noopener noreferrer"
      className="text-link"
    >
      {props.children}
    </a>
  );
}
