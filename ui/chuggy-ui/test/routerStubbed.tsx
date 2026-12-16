import type { ReactNode, Ref } from "react";
import type * as RouterModule from "@tanstack/react-router";

import { projectPartition } from "./projectFixture.ts";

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

export function routerTicketStubbed(ticket: string) {
  return routerParamsStubbed(() => ({ ...projectPartition, ticket }));
}

export async function routerTicketLinked(
  ticket: string,
  partition: () => object = () => projectPartition,
) {
  return {
    ...routerParamsStubbed(() => ({ ...partition(), ticket })),
    createLink: (await import("./routerLinkStubbed.tsx")).createLink,
  };
}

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

export function routerStateStubbed(
  pathname: () => string = () => "/acme/atlas",
) {
  return (options: RouterStateRead) =>
    options.select({
      location: { pathname: pathname(), search: {} },
      matches: [{ routeId: "/$tenant/$project/", params: projectPartition }],
    });
}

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
