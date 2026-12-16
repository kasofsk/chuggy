import type { FormRequest } from "../core/authorization.ts";
import type { ApiFetchInit } from "../core/apiRequest.ts";
import type { StreamResponse } from "../core/streamConnection.ts";
import { fetchJsonThrough } from "../core/sessionHolder.ts";
import type { KeyValuePort, SessionLocation } from "../core/sessionHolder.ts";
import type { MarkdownSyntaxWorker } from "./ui/markdownSyntax.ts";

export function nowMs(): number {
  return Date.now();
}

export function elapsedMs(): number {
  return performance.now();
}

export function drawBytes(count: number): Uint8Array<ArrayBuffer> {
  return crypto.getRandomValues(new Uint8Array(count));
}

export async function digest(
  message: Uint8Array<ArrayBuffer>,
): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", message));
}

export function sleepMs(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted === true) {
      reject(new Error("the wait was abandoned before it began"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abandon);
      resolve();
    }, ms);
    function abandon(): void {
      clearTimeout(timer);
      reject(new Error("the wait was abandoned"));
    }
    signal?.addEventListener("abort", abandon, { once: true });
  });
}

export function deadlineMs(ms: number, signal: AbortSignal): Promise<void> {
  return sleepMs(ms, signal);
}

export function apiFetch(url: string, init: ApiFetchInit): Promise<Response> {
  return fetch(url, {
    method: init.method,
    headers: init.headers,
    ...(init.body === undefined ? {} : { body: init.body }),
    signal: init.signal,
    credentials: "omit",
    redirect: "error",
  });
}

export async function streamFetch(
  url: string,
  init: {
    readonly headers: Record<string, string>;
    readonly signal: AbortSignal;
  },
): Promise<StreamResponse> {
  const response = await fetch(url, {
    method: "GET",
    headers: init.headers,
    signal: init.signal,
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
  });
  const body = response.body;
  return {
    status: response.status,
    body: body === null ? null : { getReader: () => body.getReader() },
    retryAfter: response.headers.get("retry-after") ?? undefined,
  };
}

export const fetchJsonWaitMs = 20_000;

export function fetchJson(request: FormRequest | string): Promise<unknown> {
  const waited = new AbortController();
  const timer = setTimeout(() => {
    waited.abort();
  }, fetchJsonWaitMs);
  return fetchJsonThrough(
    (url, init) => fetch(url, { ...init, signal: waited.signal }),
    request,
  ).finally(() => {
    clearTimeout(timer);
  });
}

function keyValuePort(store: () => Storage): KeyValuePort {
  return {
    read: (key: string) => {
      try {
        return store().getItem(key);
      } catch {
        return null;
      }
    },
    write: (key: string, value: string) => {
      try {
        store().setItem(key, value);
      } catch {
        return;
      }
    },
    remove: (key: string) => {
      try {
        store().removeItem(key);
      } catch {
        return;
      }
    },
  };
}

export const persistentStore = keyValuePort(() => localStorage);
export const transientStore = keyValuePort(() => sessionStorage);

export function persistentChangeHeard(heard: () => void): void {
  addEventListener("storage", heard);
}

export function exclusively<T>(
  name: string,
  waitMs: number,
  body: () => Promise<T>,
): Promise<T> {
  if (!("locks" in navigator)) return body();
  return new Promise<T>((resolve) => {
    let leave: (() => void) | undefined;
    const ended = (): void => {
      removeEventListener("pagehide", hidden);
      removeEventListener("pageshow", shown);
    };
    function ask(): void {
      const waited = new AbortController();
      const timer = setTimeout(() => {
        waited.abort();
      }, waitMs);
      let left = false;
      leave = () => {
        left = true;
        waited.abort();
      };
      const asked = navigator.locks.request(
        name,
        { signal: waited.signal },
        () => {
          clearTimeout(timer);
          ended();
          return body();
        },
      );
      const answered = (): void => {
        clearTimeout(timer);
        if (left) return;
        ended();
        resolve(asked);
      };
      asked.then(answered, answered);
    }
    function hidden(): void {
      leave?.();
      leave = undefined;
    }
    function shown(): void {
      if (leave === undefined) ask();
    }
    addEventListener("pagehide", hidden);
    addEventListener("pageshow", shown);
    ask();
  });
}

export function redirect(url: string): void {
  location.assign(url);
}

export function replaceLocation(url: string): void {
  location.replace(url);
}

export function reloadLocation(): void {
  location.reload();
}

export function logWarned(message: string): void {
  console.warn(message);
}

export function anchorHeard(heard: () => void): void {
  addEventListener("hashchange", heard);
}

export function pageRestoredHeard(heard: () => void): () => void {
  const shown = (event: PageTransitionEvent): void => {
    if (event.persisted) heard();
  };
  addEventListener("pageshow", shown);
  return () => {
    removeEventListener("pageshow", shown);
  };
}

export function cookiesRead(): string {
  try {
    return document.cookie;
  } catch {
    return "";
  }
}

export function cookieWritten(line: string): void {
  try {
    document.cookie = line;
  } catch {
    return;
  }
}

export function currentOrigin(): string {
  return location.origin;
}

export async function clipboardWritten(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function currentLocation(): SessionLocation {
  return { pathname: location.pathname, search: location.search };
}

export function replacePath(path: string): void {
  history.replaceState(null, "", path);
}

export function currentPath(): string {
  return `${location.pathname}${location.search}`;
}

export function currentAnchor(): string {
  return location.hash.slice(1);
}

export function syntaxWorkerOpened(
  heard: (message: unknown) => void,
): MarkdownSyntaxWorker {
  const worker = new Worker(
    new URL("./ui/markdownSyntaxWorker.ts", import.meta.url),
    { type: "module" },
  );
  worker.addEventListener("message", (event: MessageEvent<unknown>) => {
    heard(event.data);
  });
  worker.addEventListener("error", () => {
    heard({ failed: true });
  });
  return {
    ask: (asked) => {
      worker.postMessage(asked);
    },
    end: () => {
      worker.terminate();
    },
  };
}
