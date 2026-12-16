import { createLink } from "@tanstack/react-router";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import "./TextLink.css";

function TextAnchor(
  props: Omit<ComponentPropsWithoutRef<"a">, "style" | "className">,
): ReactNode {
  return <a {...props} className="text-link" />;
}

export const TextLink = createLink(TextAnchor);
