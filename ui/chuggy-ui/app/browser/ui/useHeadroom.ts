import { useEffect, useState } from "react";
import type { RefObject } from "react";

const downBeforeHidden = 240;
const upBeforeShown = 24;
const nearTop = 120;

function scrollerOf(element: HTMLElement): HTMLElement | undefined {
  for (
    let parent = element.parentElement;
    parent !== null;
    parent = parent.parentElement
  ) {
    const overflow = getComputedStyle(parent).overflowY;
    if (overflow === "auto" || overflow === "scroll") return parent;
  }
  return undefined;
}

function scrolledOf(element: HTMLElement): {
  readonly target: HTMLElement | Window;
  readonly top: () => number;
  readonly edge: () => number;
} {
  const scroller = scrollerOf(element);
  return scroller === undefined
    ? { target: window, top: () => window.scrollY, edge: () => 0 }
    : {
        target: scroller,
        top: () => scroller.scrollTop,
        edge: () => scroller.getBoundingClientRect().top,
      };
}

export function useHeadroomGone(ref: RefObject<HTMLElement | null>): boolean {
  const [gone, setGone] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    const { target, top, edge } = scrolledOf(element);
    const onScroll = (): void => {
      if (top() <= 0) setGone(false);
      else if (element.getBoundingClientRect().bottom <= edge()) setGone(true);
    };
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      target.removeEventListener("scroll", onScroll);
    };
  }, [ref]);
  return gone;
}

export function useHeadroom(ref: RefObject<HTMLElement | null>): boolean {
  const [hidden, setHidden] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (element === null) return undefined;
    const { target, top } = scrolledOf(element);
    let last = top();
    let down = 0;
    let up = 0;
    const onScroll = (): void => {
      const at = top();
      const moved = at - last;
      last = at;
      if (at < nearTop) {
        down = 0;
        up = 0;
        setHidden(false);
        return;
      }
      if (moved > 0) {
        up = 0;
        down += moved;
        if (down > downBeforeHidden) setHidden(true);
      } else {
        down = 0;
        up -= moved;
        if (up > upBeforeShown) setHidden(false);
      }
    };
    target.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      target.removeEventListener("scroll", onScroll);
    };
  }, [ref]);
  return hidden;
}
