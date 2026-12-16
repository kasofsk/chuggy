import { useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";

import {
  MarkdownBlockDrawn,
  MarkdownInlineRun,
  markdownMarkCarried,
  markdownMarkClassName,
} from "./MarkdownBlocks.tsx";
import { useMarkdownHeld } from "./markdownHeld.ts";
import {
  markdownReadingCurrent,
  markdownReadingNext,
} from "./markdownReading.ts";
import type { MarkdownReading } from "./markdownReading.ts";
import { markdownLineJoined, markdownLineRead } from "./markdownTree.ts";

import "./MarkdownReport.css";

interface MarkdownReportProps {
  readonly text: string;
  readonly bare?: boolean;
  readonly wrapped?: boolean;
  readonly writing?: boolean;
  readonly cut?: boolean;
}

export const markdownReportWaitMaxMs = 1_000;

function useMarkdownReading(text: string, writing: boolean): MarkdownReading {
  const clock = useMarkdownHeld().clock;
  const [held, setHeld] = useState(() =>
    markdownReadingNext(undefined, text, writing, clock),
  );
  const [woken, setWoken] = useState(0);
  const next = markdownReadingNext(held, text, writing, clock);
  if (next !== held) setHeld(next);
  const waits = !markdownReadingCurrent(next, text, writing);
  useEffect(() => {
    if (!waits || clock === undefined) return undefined;
    const wait = Math.min(
      Math.max(next.until - clock(), 0),
      markdownReportWaitMaxMs,
    );
    const timer = setTimeout(() => {
      setWoken((count) => count + 1);
    }, wait);
    return () => {
      clearTimeout(timer);
    };
  }, [waits, next, clock, woken]);
  return next;
}

function markdownReportClassName(
  bare: boolean,
  wrapped: boolean,
  mark: boolean,
): string {
  return [
    "run-report",
    ...(bare ? ["run-report-bare"] : []),
    ...(wrapped ? ["run-report-wrapped"] : []),
    ...(mark ? [markdownMarkClassName] : []),
  ].join(" ");
}

function MarkdownReportRead(props: MarkdownReportProps): ReactNode {
  const reading = useMarkdownReading(
    props.text,
    props.writing === true || props.cut === true,
  );
  const { settled, open } = reading;
  const writing = reading.writing && props.writing === true;
  const above = useMemo(
    () =>
      settled.map((block, at) => (
        <MarkdownBlockDrawn key={at} block={block} depth={0} mark={false} />
      )),
    [settled],
  );
  const last = open.at(-1);
  const carried = writing && last !== undefined && markdownMarkCarried(last);
  const below = open.map((block, at) => (
    <MarkdownBlockDrawn
      key={settled.length + at}
      block={block}
      depth={0}
      mark={carried && at === open.length - 1}
    />
  ));
  return (
    <div
      className={markdownReportClassName(
        props.bare === true,
        props.wrapped === true,
        writing && !carried,
      )}
    >
      {[...above, ...below]}
    </div>
  );
}

export function MarkdownReport(props: MarkdownReportProps): ReactNode {
  return <MarkdownReportRead {...props} />;
}

export function MarkdownLine(props: { readonly text: string }): ReactNode {
  const line = useMemo(() => markdownLineJoined(props.text), [props.text]);
  const read = useMemo(() => markdownLineRead(line), [line]);
  if (read === undefined) return line;
  return <MarkdownInlineRun nodes={read} depth={0} linked={false} />;
}
