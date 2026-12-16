import { useEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";
import type { LinkOptions } from "@tanstack/react-router";

import { Breadcrumb, BreadcrumbLink } from "./Breadcrumb.tsx";
import { Button, ButtonLink } from "./Button.tsx";
import type { ButtonSize, ButtonVariant } from "./Button.tsx";

import "./PageHeader.css";

export type PageHeaderAction =
  | {
      readonly label: string;
      readonly onPress: () => void;
      readonly busy?: boolean;
      readonly disabled?: boolean;
    }
  | { readonly label: string; readonly link: LinkOptions };

export interface PageHeaderBack {
  readonly label: string;
  readonly link: LinkOptions;
}

function usePageHeaderScrolledAway(
  ref: RefObject<HTMLElement | null>,
): boolean {
  const [away, setAway] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (element === null || typeof IntersectionObserver === "undefined")
      return undefined;
    const observer = new IntersectionObserver((entries) => {
      const entry = entries.at(-1);
      if (entry !== undefined) setAway(!entry.isIntersecting);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [ref]);
  return away;
}

function PageHeaderActionDrawn(props: {
  readonly action: PageHeaderAction;
  readonly variant: ButtonVariant;
  readonly size: ButtonSize;
}): ReactNode {
  const action = props.action;
  if ("link" in action)
    return (
      <ButtonLink {...action.link} variant={props.variant} size={props.size}>
        {action.label}
      </ButtonLink>
    );
  return (
    <Button
      variant={props.variant}
      size={props.size}
      onClick={action.onPress}
      busy={action.busy ?? false}
      disabled={action.disabled ?? false}
    >
      {action.label}
    </Button>
  );
}

function PageHeaderTitle(props: {
  readonly title: string;
  readonly number?: number | undefined;
}): ReactNode {
  return (
    <h1 className="page-header-title">
      {props.title}
      {props.number === undefined ? null : (
        <>
          {" "}
          <span className="page-header-number">{`#${String(props.number)}`}</span>
        </>
      )}
    </h1>
  );
}

interface PageHeaderOffered {
  readonly primary?: PageHeaderAction | undefined;
  readonly secondary?: readonly PageHeaderAction[] | undefined;
  readonly overflow?: ReactNode;
}

function pageHeaderActionsAny(props: PageHeaderOffered): boolean {
  return (
    props.primary !== undefined ||
    (props.secondary ?? []).length > 0 ||
    props.overflow !== undefined
  );
}

function PageHeaderActions(props: PageHeaderOffered): ReactNode {
  const secondary = props.secondary ?? [];
  return (
    <div className="page-header-actions">
      {secondary.map((action) => (
        <PageHeaderActionDrawn
          key={action.label}
          action={action}
          variant="default"
          size="sm"
        />
      ))}
      {props.primary === undefined ? null : (
        <PageHeaderActionDrawn
          action={props.primary}
          variant="primary"
          size="sm"
        />
      )}
      {props.overflow}
    </div>
  );
}

function PageHeaderStanding(
  props: PageHeaderOffered & { readonly status?: ReactNode },
): ReactNode {
  const actions = pageHeaderActionsAny(props);
  if (props.status === undefined && !actions) return null;
  return (
    <div className="page-header-standing">
      {props.status === undefined ? null : (
        <div className="page-header-status">{props.status}</div>
      )}
      {actions ? <PageHeaderActions {...props} /> : null}
    </div>
  );
}

function PageHeaderBar(props: {
  readonly away: boolean;
  readonly title: string;
  readonly status?: ReactNode;
  readonly primary?: PageHeaderAction | undefined;
}): ReactNode {
  return (
    <div className="page-header-sticky">
      <div className="page-header-sticky-bar" hidden={!props.away}>
        {props.status}
        <span className="page-header-sticky-title">{props.title}</span>
        {props.primary === undefined ? null : (
          <span className="page-header-sticky-action">
            <PageHeaderActionDrawn
              action={props.primary}
              variant="primary"
              size="sm"
            />
          </span>
        )}
      </div>
    </div>
  );
}

export function PageHeader(
  props: PageHeaderOffered & {
    readonly title: string;
    readonly number?: number;
    readonly back?: PageHeaderBack;
    readonly status?: ReactNode;
    readonly statusCondensed?: ReactNode;
    readonly description?: string;
    readonly meta?: ReactNode;
    readonly controls?: ReactNode;
    readonly children?: ReactNode;
  },
): ReactNode {
  const header = useRef<HTMLElement>(null);
  const away = usePageHeaderScrolledAway(header);
  return (
    <>
      {props.controls === undefined ? (
        <PageHeaderBar
          away={away}
          title={props.title}
          status={props.statusCondensed ?? props.status}
          primary={props.primary}
        />
      ) : null}
      <header ref={header} className="page-header">
        {props.back === undefined ? null : (
          <Breadcrumb>
            <BreadcrumbLink {...props.back.link}>
              {props.back.label}
            </BreadcrumbLink>
          </Breadcrumb>
        )}
        <PageHeaderTitle title={props.title} number={props.number} />
        {props.description === undefined ? null : (
          <p className="page-header-description">{props.description}</p>
        )}
        {props.meta === undefined ? null : (
          <p className="page-header-meta">{props.meta}</p>
        )}
        <PageHeaderStanding
          status={props.status}
          primary={props.primary}
          secondary={props.secondary}
          overflow={props.overflow}
        />
        {props.children}
      </header>
      {props.controls}
    </>
  );
}
