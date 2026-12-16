import { createLink } from "@tanstack/react-router";
import type { LinkOptions } from "@tanstack/react-router";
import type { ComponentPropsWithoutRef, ReactNode } from "react";

import { Button } from "./Button.tsx";

import "./RecordList.css";

export const recordRowLevels = [2, 3, 4, 5, 6] as const;

export type RecordRowLevel = (typeof recordRowLevels)[number];

export interface RecordListMore {
  readonly label: string;
  readonly onMore: () => void;
  readonly busy?: boolean;
}

export function RecordList(props: {
  readonly label: string;
  readonly children: ReactNode;
  readonly more?: RecordListMore | undefined;
  readonly compact?: boolean;
}): ReactNode {
  const more = props.more;
  return (
    <div
      className="record-list-frame"
      data-compact={props.compact === true ? "" : undefined}
    >
      <ul className="record-list" aria-label={props.label}>
        {props.children}
      </ul>
      {more === undefined ? null : (
        <div className="record-list-more">
          <Button onClick={more.onMore} busy={more.busy ?? false}>
            {more.label}
          </Button>
        </div>
      )}
    </div>
  );
}

function RecordRowAnchor(props: ComponentPropsWithoutRef<"a">): ReactNode {
  return <a {...props} />;
}

const RecordRowLink = createLink(RecordRowAnchor);

export function RecordRow(props: {
  readonly title: string;
  readonly link: LinkOptions;
  readonly level: RecordRowLevel;
  readonly meta?: ReactNode;
  readonly trailing?: ReactNode;
  readonly foot?: ReactNode;
}): ReactNode {
  const Heading = `h${props.level}` as const;
  return (
    <li className="record-list-item">
      <article className="record-row">
        <div className="record-row-head">
          <Heading className="record-row-title">
            <RecordRowLink {...props.link}>
              <span className="record-row-title-words">{props.title}</span>
            </RecordRowLink>
          </Heading>
          <div className="record-row-line">
            <span className="record-row-meta">{props.meta}</span>
            {props.trailing === undefined ? null : (
              <span className="record-row-trailing">{props.trailing}</span>
            )}
          </div>
        </div>
        <div className="record-row-foot">{props.foot}</div>
      </article>
    </li>
  );
}

export function RecordRowSkeleton(): ReactNode {
  return (
    <li className="record-list-item" aria-hidden="true">
      <div className="record-row" data-skeleton="">
        <div className="record-row-head">
          <div className="record-row-title">
            <span className="record-row-bone" />
          </div>
          <div className="record-row-line">
            <span className="record-row-meta">
              <span className="record-row-bone" />
            </span>
          </div>
        </div>
        <div className="record-row-foot" />
      </div>
    </li>
  );
}
