import type { ReactNode } from "react";

import type * as BrowserPorts from "../app/browser/ports.ts";
import { portsHeld } from "./portsDoubled.ts";

export const formHeld = { waiting: true, left: [] as string[] };

export function formPortsHeld(
  importOriginal: <T>() => Promise<T>,
): Promise<typeof BrowserPorts> {
  return portsHeld(importOriginal, () => formHeld.waiting);
}

export function formRouterStubbed(params: () => object, ticketLinked = false) {
  return {
    createLink: (component: unknown) => component,
    Link: (props: {
      readonly children?: ReactNode;
      readonly params?: { readonly ticket?: string };
    }) => (
      <a href={ticketLinked ? `/tickets/${props.params?.ticket ?? ""}` : "/"}>
        {props.children}
      </a>
    ),
    useBlocker: () => undefined,
    useNavigate: () => (target: { readonly to: string }) => {
      formHeld.left.push(target.to);
      return Promise.resolve();
    },
    useParams: params,
  };
}
