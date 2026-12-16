import {
  createContext,
  useContext,
  useEffect,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";

import {
  createSessionHolder,
  sessionCallbackPath,
} from "../core/sessionHolder.ts";
import type { SessionHolder, SessionSnapshot } from "../core/sessionHolder.ts";
import {
  currentLocation,
  digest,
  drawBytes,
  exclusively,
  fetchJson,
  nowMs,
  pageRestoredHeard,
  persistentChangeHeard,
  persistentStore,
  redirect,
  replacePath,
  sleepMs,
  transientStore,
} from "./ports.ts";

export function sessionHolderOpened(): SessionHolder {
  return createSessionHolder({
    nowMs,
    sleepMs,
    fetchJson,
    persistent: persistentStore,
    transient: transientStore,
    digest,
    drawBytes,
    redirect,
    exclusive: exclusively,
    storedHeard: (heard) => {
      persistentChangeHeard(heard);
      pageRestoredHeard(heard);
    },
  });
}

const SessionContext = createContext<SessionHolder | undefined>(undefined);

export function SessionProvider(props: {
  readonly holder: SessionHolder;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <SessionContext.Provider value={props.holder}>
      {props.children}
    </SessionContext.Provider>
  );
}

export async function sessionBegin(holder: SessionHolder): Promise<void> {
  const location = currentLocation();
  await holder.load(location);
  const callback = await holder.completeCallback(location);
  if (callback.result === "None") return;
  if (callback.result === "Denied") holder.refuse(callback.reason);
  replacePath(sessionCallbackPath(callback));
}

export function useSessionHolder(): SessionHolder {
  const holder = useContext(SessionContext);
  if (holder === undefined)
    throw new Error("a session was read outside the provider that holds it");
  return holder;
}

export function useSessionSnapshot(): SessionSnapshot {
  const holder = useSessionHolder();
  return useSyncExternalStore(holder.subscribe, holder.snapshot);
}

export function useSessionGeneration(): number {
  const holder = useSessionHolder();
  return useSyncExternalStore(holder.subscribe, holder.generation);
}

export function useSilentRefresh(): void {
  const holder = useSessionHolder();
  const generation = useSessionGeneration();
  useEffect(() => {
    const dueAtMs = holder.refreshDueAtMs();
    if (dueAtMs === undefined) return;
    const controller = new AbortController();
    void sleepMs(Math.max(dueAtMs - nowMs(), 0), controller.signal).then(
      () => holder.refresh(),
      () => undefined,
    );
    return () => {
      controller.abort();
    };
  }, [holder, generation]);
}
