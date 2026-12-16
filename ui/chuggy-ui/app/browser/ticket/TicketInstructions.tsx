import { useLayoutEffect, useRef, useState } from "react";
import type { ReactNode, RefObject } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { TicketResponse } from "../../../../../src/contract/responses.ts";
import { TicketBriefImages } from "../TicketProvenance.tsx";
import { Button } from "../ui/Button.tsx";
import { MarkdownReport } from "../ui/MarkdownReport.tsx";
import { useCopyText } from "../../copy/CopyProvider.tsx";

import "./ticket.css";

export function instructionsOverflow(
  scrollHeight: number,
  clientHeight: number,
): boolean {
  return scrollHeight > clientHeight + 1;
}

export type InstructionsMeasure = (element: HTMLElement) => boolean;

const measured: InstructionsMeasure = (element) =>
  instructionsOverflow(element.scrollHeight, element.clientHeight);

function slide(element: HTMLElement, from: number, to: number): () => void {
  element.style.transition = "none";
  element.style.maxHeight = `${String(from)}px`;
  void element.offsetHeight;
  element.style.transition = "";
  element.classList.add("sliding");
  element.style.maxHeight = `${String(to)}px`;
  const settle = (): void => {
    element.classList.remove("sliding");
    element.style.maxHeight = "";
  };
  if (!(parseFloat(getComputedStyle(element).transitionDuration) > 0)) {
    settle();
    return () => undefined;
  }
  const ended = (event: TransitionEvent): void => {
    if (event.target === element && event.propertyName === "max-height")
      settle();
  };
  element.addEventListener("transitionend", ended);
  return () => {
    element.removeEventListener("transitionend", ended);
    settle();
  };
}

function useSlid(
  bodyRef: RefObject<HTMLDivElement | null>,
  fromRef: RefObject<number | undefined>,
  open: boolean,
): void {
  useLayoutEffect(() => {
    const element = bodyRef.current;
    const start = fromRef.current;
    fromRef.current = undefined;
    if (element === null || start === undefined) return;
    return slide(
      element,
      start,
      open ? element.scrollHeight : element.clientHeight,
    );
  }, [bodyRef, fromRef, open]);
}

export function IntentFolded(props: {
  readonly text: string;
  readonly bodyId: string;
  readonly measure?: InstructionsMeasure;
}): ReactNode {
  const { text, bodyId } = props;
  const measure = props.measure ?? measured;
  const body = useRef<HTMLDivElement>(null);
  const from = useRef<number | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [long, setLong] = useState(false);
  const copyText = useCopyText();
  useLayoutEffect(() => {
    const element = body.current;
    if (element === null || open) return;
    setLong(measure(element));
    if (typeof ResizeObserver === "undefined") return;
    const watch = new ResizeObserver(() => {
      setLong(measure(element));
    });
    watch.observe(element);
    return () => {
      watch.disconnect();
    };
  }, [text, measure, open]);
  useSlid(body, from, open);
  return (
    <>
      <div
        id={bodyId}
        ref={body}
        className="ticket-instructions-body"
        data-open={open}
        data-faded={long && !open}
      >
        <MarkdownReport text={text} bare />
      </div>
      {long || open ? (
        <Button
          size="sm"
          expanded={open}
          aria-controls={bodyId}
          onClick={() => {
            from.current = body.current?.getBoundingClientRect().height;
            setOpen(!open);
          }}
        >
          {copyText({
            id: open
              ? "ticket-instructions-show-less"
              : "ticket-instructions-show-all",
          })}
        </Button>
      ) : null}
    </>
  );
}

function InstructionsIntent(props: {
  readonly text: string | undefined;
  readonly measure: InstructionsMeasure;
  readonly aside: ReactNode;
}): ReactNode {
  const copyText = useCopyText();
  return (
    <>
      <div className="ticket-instructions-head">
        <h2
          className="ticket-instructions-title"
          id="ticket-instructions-title"
        >
          {copyText({ id: "ticket-instructions-title" })}
        </h2>
        {props.aside}
      </div>
      {props.text === undefined ? null : (
        <IntentFolded
          text={props.text}
          bodyId="ticket-instructions-body"
          measure={props.measure}
        />
      )}
    </>
  );
}

export function TicketInstructions(props: {
  readonly partition: PartitionIdentity;
  readonly brief: TicketResponse["brief"];
  readonly measure?: InstructionsMeasure;
  readonly aside?: ReactNode;
}): ReactNode {
  const intent = props.brief?.intent;
  return (
    <section
      id="ticket-instructions"
      className="ticket-instructions"
      aria-labelledby="ticket-instructions-title"
    >
      <InstructionsIntent
        key={intent}
        text={intent === undefined || intent === "" ? undefined : intent}
        measure={props.measure ?? measured}
        aside={props.aside}
      />
      <TicketBriefImages partition={props.partition} brief={props.brief} />
    </section>
  );
}
