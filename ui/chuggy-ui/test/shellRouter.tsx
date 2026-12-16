import type { ComponentProps, ReactNode } from "react";
import type * as RouterModule from "@tanstack/react-router";
import type { PartitionIdentity } from "../../../src/contract/http.ts";
import { routerStateStubbed } from "./routerStubbed.tsx";

export const atlas: PartitionIdentity = { tenant: "acme", project: "atlas" };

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
    useRouter: () => ({ buildLocation: () => ({ href: "/" }) }),
    useRouterState: routerStateStubbed(route.pathname),
  };
}

export const shellRouteHeld: {
  params: PartitionIdentity & { readonly session?: string };
} = { params: atlas };

export async function routerWalked(importOriginal: <T>() => Promise<T>) {
  return routerDouble(await importOriginal<typeof RouterModule>(), {
    outlet: () => null,
    params: () => shellRouteHeld.params,
  });
}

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
