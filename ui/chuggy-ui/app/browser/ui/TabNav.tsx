import { createLink } from "@tanstack/react-router";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { CountBadge, countBadgeFigure } from "./CountBadge.tsx";
import { useScrollSides } from "./useScrollSides.ts";

import "./ScrollSides.css";
import "./TabNav.css";

export function TabNav(props: {
  readonly label: string;
  readonly children: ReactNode;
}): ReactNode {
  const { scroller, more } = useScrollSides<HTMLElement>();
  return (
    <nav
      ref={scroller}
      aria-label={props.label}
      className="tab-nav scroll-sides"
      data-more-start={more.start ? "" : undefined}
      data-more-end={more.end ? "" : undefined}
    >
      <ul>{props.children}</ul>
    </nav>
  );
}

function TabNavAnchor(
  props: ComponentPropsWithoutRef<"a"> & {
    readonly count?: number | undefined;
    readonly countCut?: boolean | undefined;
  },
): ReactNode {
  const { count, countCut, children, ...anchor } = props;
  return (
    <li>
      <a {...anchor} className="tab-nav-tab">
        {children}
        {count === undefined ? null : (
          <>
            {" "}
            <CountBadge
              count={count}
              cut={countCut}
              name={countBadgeFigure(count, countCut)}
            />
          </>
        )}
      </a>
    </li>
  );
}

export const TabNavLink = createLink(TabNavAnchor);
