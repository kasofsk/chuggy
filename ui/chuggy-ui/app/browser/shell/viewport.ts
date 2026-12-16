import {
  createContext,
  useCallback,
  useContext,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
} from "react";

export const viewportNarrowEm = 40;
export const viewportTwoColumnEm = 60;

export const viewportAsideEm = 22;

export const viewportColumnAsideEm = viewportNarrowEm + viewportAsideEm;

export function useViewportAtLeastEm(em: number): boolean {
  return useViewportMatches(`(min-width: ${String(em)}em)`);
}

export function useViewportAtMostEm(em: number): boolean {
  return useViewportMatches(`(max-width: ${String(em)}em)`);
}

export function useViewportMotion(): boolean {
  return useViewportMatches("(prefers-reduced-motion: no-preference)");
}

function useViewportMatches(query: string): boolean {
  const subscribe = useCallback(
    (changed: () => void) => {
      const held = window.matchMedia(query);
      held.addEventListener("change", changed);
      return () => {
        held.removeEventListener("change", changed);
      };
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
  );
}

function viewportRootEmPixels(page: Document): number {
  return Number.parseFloat(getComputedStyle(page.documentElement).fontSize);
}

export function useElementAtLeastEm(
  em: number,
): readonly [(element: HTMLElement | null) => void, boolean | undefined] {
  const [element, hold] = useState<HTMLElement | null>(null);
  const [atLeast, measured] = useState<boolean>();
  useLayoutEffect(() => {
    if (element === null) return undefined;
    const pixels = viewportRootEmPixels(element.ownerDocument);
    const widthRead = (width: number): void => {
      measured(pixels > 0 && width >= em * pixels);
    };
    widthRead(element.getBoundingClientRect().width);
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) widthRead(entry.contentRect.width);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
    };
  }, [element, em]);
  return [hold, element === null ? undefined : atLeast];
}

const viewportColumnAsideContext = createContext<boolean | undefined>(false);

export const ViewportColumnAsideProvider = viewportColumnAsideContext.Provider;

export function useViewportColumnAside(): boolean | undefined {
  return useContext(viewportColumnAsideContext);
}
