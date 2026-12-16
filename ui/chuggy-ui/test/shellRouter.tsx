/**
 * The double the shell's cases mock the router with, taken by a `vi.mock`
 * factory through a dynamic import: a factory that imported a module
 * drawing the shell would wait on the mock it is building.
 */

import type { ComponentProps, ReactNode } from "react";
import type * as RouterModule from "@tanstack/react-router";
import type { PartitionIdentity } from "../../../src/contract/http.ts";
import { routerStateStubbed } from "./routerStubbed.tsx";

export const atlas: PartitionIdentity = { tenant: "acme", project: "atlas" };

/** The router with the route taken from a case: `outlet` draws the page,
 * `params` names the route's parameters, and `pathname`, where a case moves
 * between pages, is the address the router is at. */
export function routerDouble(
  original: typeof RouterModule,
  route: {
    readonly outlet: () => ReactNode;
    readonly params: () => PartitionIdentity & { readonly session?: string };
    readonly pathname?: () => string;
  },
) {
  return {
    ...original,
    /** A menu item draws its link through `asChild`, so the double keeps the
     * role, focus and handlers the item hands it, and only the route is
     * dropped. */
    Link: (
      props: ComponentProps<"a"> & {
        readonly to?: unknown;
        readonly params?: unknown;
        readonly activeOptions?: unknown;
      },
    ) => (
      <a
        {...Object.fromEntries(
          Object.entries(props).filter(
            ([key]) => !["to", "params", "activeOptions"].includes(key),
          ),
        )}
        href="/"
      />
    ),
    Outlet: () => route.outlet(),
    useNavigate: () => () => undefined,
    useParams: () => route.params(),
    /** Copy link asks the router for the address, which these cases do not read. */
    useRouter: () => ({ buildLocation: () => ({ href: "/" }) }),
    useRouterState: routerStateStubbed(route.pathname),
  };
}

/** The route the shell's cases are at, which a case moves and puts back. */
export const shellRouteHeld: {
  params: PartitionIdentity & { readonly session?: string };
} = { params: atlas };

/** The router a walk's file is mocked with: no page, at the walk's route. */
export async function routerWalked(importOriginal: <T>() => Promise<T>) {
  return routerDouble(await importOriginal<typeof RouterModule>(), {
    outlet: () => null,
    params: () => shellRouteHeld.params,
  });
}

/** The router a frame's file is mocked with: a page drawn, at the project's
 * route, and at `pathname` where a case moves between pages. */
export async function routerPaged(
  importOriginal: <T>() => Promise<T>,
  pathname?: () => string,
) {
  return routerDouble(await importOriginal<typeof RouterModule>(), {
    outlet: () => <h1>Page</h1>,
    params: () => atlas,
    ...(pathname === undefined ? {} : { pathname }),
  });
}
