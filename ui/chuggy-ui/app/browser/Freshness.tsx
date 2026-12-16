import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";

import { useCopyText } from "../copy/CopyProvider.tsx";
import { instantExactText } from "../core/figures.ts";
import { freshnessIsStale, freshnessLabel } from "../core/freshness.ts";
import { nowMs } from "./ports.ts";
import { Tooltip } from "./ui/Tooltip.tsx";
import "./Freshness.css";

export const freshnessTickMs = 5_000;

export function useNowMs(): number {
  const [observed, setObserved] = useState<number>(() => nowMs());
  useEffect(() => {
    const tick = setInterval(() => {
      setObserved(nowMs());
    }, freshnessTickMs);
    return () => {
      clearInterval(tick);
    };
  }, []);
  return observed;
}

const freshnessInstantsContext = createContext(false);

export function FreshnessInstants(props: {
  readonly children: ReactNode;
}): ReactNode {
  return (
    <freshnessInstantsContext.Provider value={true}>
      {props.children}
    </freshnessInstantsContext.Provider>
  );
}

export function Freshness(props: {
  readonly observedAtMs: number | undefined;
}): ReactNode {
  const text = useCopyText();
  const now = useNowMs();
  const hovered = useContext(freshnessInstantsContext);
  const stale = freshnessIsStale(now, props.observedAtMs);
  const label = (
    <span className={stale ? "freshness freshness-stale" : "freshness"}>
      {text(freshnessLabel(now, props.observedAtMs))}
    </span>
  );
  if (!hovered || props.observedAtMs === undefined) return label;
  return (
    <Tooltip
      trigger="abbreviation"
      text={instantExactText(new Date(props.observedAtMs))}
    >
      {label}
    </Tooltip>
  );
}
