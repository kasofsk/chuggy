import { createLink } from "@tanstack/react-router";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { useCopyText } from "../../copy/CopyProvider.tsx";

import "./Breadcrumb.css";

function BreadcrumbAnchor(props: ComponentPropsWithoutRef<"a">): ReactNode {
  return <a {...props} className="breadcrumb-link" />;
}

export const BreadcrumbLink = createLink(BreadcrumbAnchor);

export function Breadcrumb(props: { readonly children: ReactNode }): ReactNode {
  const text = useCopyText();
  return (
    <nav
      aria-label={text({ id: "ui-crumbs" })}
      className="flex items-center gap-2 text-sm text-ink-3"
    >
      {props.children}
      <span aria-hidden="true">/</span>
    </nav>
  );
}
