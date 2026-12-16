import { useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

export function useScrollSides<Scroller extends HTMLElement>(): {
  readonly scroller: RefObject<Scroller | null>;
  readonly more: { readonly start: boolean; readonly end: boolean };
} {
  const scroller = useRef<Scroller>(null);
  const [more, setMore] = useState({ start: false, end: false });
  useEffect(() => {
    const element = scroller.current;
    if (element === null) return undefined;
    const measure = (): void => {
      const before = Math.abs(element.scrollLeft);
      const start = before > 0;
      const end = before + element.clientWidth < element.scrollWidth - 1;
      setMore((held) =>
        held.start === start && held.end === end ? held : { start, end },
      );
    };
    measure();
    element.addEventListener("scroll", measure, { passive: true });
    const observer =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure);
    observer?.observe(element);
    if (element.firstElementChild !== null)
      observer?.observe(element.firstElementChild);
    return () => {
      element.removeEventListener("scroll", measure);
      observer?.disconnect();
    };
  }, []);
  return { scroller, more };
}
