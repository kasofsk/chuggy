/**
 * What a ticket form's screen is drawn over: waits held while the screen is
 * drawn and let go for a submit, and a router that records where a send
 * leaves for and blocks nothing. A `vi.mock` factory takes the doubles through
 * a dynamic import.
 */

import type { ReactNode } from "react";

import type * as BrowserPorts from "../app/browser/ports.ts";
import { portsHeld } from "./portsDoubled.ts";

/**
 * Whether a wait ever ends, and the routes the screen left for, in order. Held
 * while the screen is drawn, so the fallback a stream not yet open starts never
 * reaches a refetch and what is counted is what the screen itself read; let go
 * for a submit, whose follow waits too.
 */
export const formHeld = { waiting: true, left: [] as string[] };

/** Every sleep pending while {@link formHeld} holds waits. */
export function formPortsHeld(
  importOriginal: <T>() => Promise<T>,
): Promise<typeof BrowserPorts> {
  return portsHeld(importOriginal, () => formHeld.waiting);
}

/** The router at `params`, every navigation recorded in {@link formHeld} and
 * every link to `/`, or to its ticket where `ticketLinked`. */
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
