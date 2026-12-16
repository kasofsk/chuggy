import { useEffect } from "react";
import type { ReactNode } from "react";

import { projectPartition } from "./projectFixture.ts";

export const epicRouted = { epic: "7" };

export const epicNavigated: string[] = [];

const epicBlockers = new Set<() => boolean>();

function epicAddress(
  to: string | undefined,
  params: Readonly<Record<string, string>> | undefined,
  search: Readonly<Record<string, unknown>> | undefined,
): string {
  const path = (to ?? "/").replace(
    /\$(\w+)/gu,
    (named: string, key: string) => params?.[key] ?? named,
  );
  const query = new URLSearchParams(
    Object.entries(search ?? {}).map(([key, value]) => [key, String(value)]),
  ).toString();
  return query === "" ? path : `${path}?${query}`;
}

function EpicLink(
  props: Readonly<Record<string, unknown>> & {
    readonly to?: string;
    readonly params?: Readonly<Record<string, string>>;
    readonly search?: Readonly<Record<string, unknown>>;
    readonly children?: ReactNode;
    readonly className?: string;
    readonly title?: string;
    readonly "aria-label"?: string;
  },
): ReactNode {
  return (
    <a
      className={props.className}
      title={props.title}
      aria-label={props["aria-label"]}
      href={epicAddress(props.to, props.params, props.search)}
    >
      {props.children}
    </a>
  );
}

function epicCreateLink(
  component: (props: Readonly<Record<string, unknown>>) => ReactNode,
) {
  return function EpicCreatedLink(
    props: Readonly<Record<string, unknown>> & {
      readonly to?: string;
      readonly params?: Readonly<Record<string, string>>;
      readonly search?: Readonly<Record<string, unknown>>;
    },
  ): ReactNode {
    const { to, params, search, ...rest } = props;
    const anchor = Object.fromEntries(
      Object.entries(rest).filter(([key]) => key !== "activeOptions"),
    );
    return component({ ...anchor, href: epicAddress(to, params, search) });
  };
}

export const epicRouterDouble = {
  createLink: epicCreateLink,
  Link: EpicLink,
  useParams: () => ({ ...projectPartition, epic: epicRouted.epic }),
  useBlocker: (options: { readonly shouldBlockFn: () => boolean }) => {
    useEffect(() => {
      epicBlockers.add(options.shouldBlockFn);
      return () => {
        epicBlockers.delete(options.shouldBlockFn);
      };
    }, [options.shouldBlockFn]);
  },
  useNavigate:
    () =>
    (options: {
      readonly to?: string;
      readonly params?: Readonly<Record<string, string>>;
      readonly search?: Readonly<Record<string, unknown>>;
    }) => {
      if ([...epicBlockers].some((blocked) => blocked()))
        return Promise.resolve();
      epicNavigated.push(
        epicAddress(options.to, options.params, options.search),
      );
      return Promise.resolve();
    },
};
