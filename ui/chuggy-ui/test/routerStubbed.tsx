/**
 * The router as a page reads it with no router around it: a link drawn as an
 * anchor and the route's parameters taken from the suite. A `vi.mock` factory
 * takes one through a dynamic import.
 */

import type { ReactNode, Ref } from "react";
import type * as RouterModule from "@tanstack/react-router";

import { projectPartition } from "./projectFixture.ts";

/** Every link to `/`, and the parameters `params` answers, the suites'
 * project's where it is not given. */
export function routerParamsStubbed(
  params: () => object = () => projectPartition,
) {
  return {
    createLink: (component: unknown) => component,
    Link: (props: {
      readonly ref?: Ref<HTMLAnchorElement>;
      readonly children?: ReactNode;
    }) => (
      <a href="/" ref={props.ref}>
        {props.children}
      </a>
    ),
    useParams: params,
  };
}

/** Every link to `/`, and the route of one ticket of the suites' project. */
export function routerTicketStubbed(ticket: string) {
  return routerParamsStubbed(() => ({ ...projectPartition, ticket }));
}

/** A primitive's links to their own routes, every other link to `/`, and the
 * route of one ticket at `partition`. */
export async function routerTicketLinked(
  ticket: string,
  partition: () => object = () => projectPartition,
) {
  return {
    ...routerParamsStubbed(() => ({ ...partition(), ticket })),
    createLink: (await import("./routerLinkStubbed.tsx")).createLink,
  };
}

/** Every link to its own route, a navigation that settles, and the
 * parameters `params` answers. */
export function routerNavigatedStubbed(params: () => object) {
  return {
    createLink: (component: unknown) => component,
    Link: (props: { readonly to?: string; readonly children?: ReactNode }) => (
      <a href={props.to}>{props.children}</a>
    ),
    useNavigate: () => (to: unknown) => Promise.resolve(to),
    useParams: params,
  };
}

/** Every link to its own route, a navigation that settles, and the route of
 * the workspace `tenant` names. */
export function routerTenantStubbed(tenant: () => string) {
  return routerNavigatedStubbed(() => ({ tenant: tenant() }));
}

interface RouterStateRead {
  readonly select: (state: {
    readonly location: {
      readonly pathname: string;
      readonly search: object;
    };
    readonly matches: readonly {
      readonly routeId: string;
      readonly params: object;
    }[];
  }) => unknown;
}

/** The router's state at `pathname`, matched to the suites' project's root. */
export function routerStateStubbed(
  pathname: () => string = () => "/acme/atlas",
) {
  return (options: RouterStateRead) =>
    options.select({
      location: { pathname: pathname(), search: {} },
      matches: [{ routeId: "/$tenant/$project/", params: projectPartition }],
    });
}

/** The shell's router at the suites' project's root, with `outlet` drawn as
 * the page: every link to `/`, keeping its label and naming its route. */
export function routerShellStubbed(outlet: () => ReactNode) {
  return {
    createLink: (component: unknown) => component,
    Link: (props: {
      readonly children?: ReactNode;
      readonly "aria-label"?: string;
      readonly to?: string;
      readonly params?: { readonly ticket?: string };
    }) => (
      <a
        href="/"
        aria-label={props["aria-label"]}
        data-to={props.to}
        data-ticket={props.params?.ticket}
      >
        {props.children}
      </a>
    ),
    Outlet: outlet,
    useNavigate: () => () => undefined,
    useParams: () => projectPartition,
    useRouterState: routerStateStubbed(),
  };
}

/** The router itself, with every link to `/` and a navigation that settles. */
export async function routerNavigationSettled(
  importOriginal: <T>() => Promise<T>,
) {
  return {
    ...(await importOriginal<typeof RouterModule>()),
    Link: (props: { readonly children?: ReactNode }) => (
      <a href="/">{props.children}</a>
    ),
    useNavigate: () => () => Promise.resolve(),
  };
}

/** Links to their own routes, the search the forge returned with as `held`
 * says, and each navigation recorded in it. */
export async function routerSearchHeld(held: {
  readonly arrived: Record<string, unknown>;
  readonly navigated: unknown[];
}) {
  return {
    ...(await import("./routerLinkStubbed.tsx")),
    useSearch: () => held.arrived,
    useNavigate: () => (to: unknown) => {
      held.navigated.push(to);
      return Promise.resolve();
    },
  };
}

/** The router itself, with a link's path filled from its params, so a link
 * into the wrong project is a wrong href rather than the same one. */
export async function routerParamsFilled(importOriginal: <T>() => Promise<T>) {
  return {
    ...(await importOriginal<typeof RouterModule>()),
    Link: (props: {
      readonly to?: string;
      readonly params?: Readonly<Record<string, string>>;
      readonly children?: ReactNode;
    }) => (
      <a
        href={(props.to ?? "/").replace(
          /\$(\w+)/gu,
          (named: string, key: string) => props.params?.[key] ?? named,
        )}
      >
        {props.children}
      </a>
    ),
  };
}
