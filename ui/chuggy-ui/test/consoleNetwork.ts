import type * as BrowserPorts from "../app/browser/ports.ts";

export interface ConsoleNetwork {
  readonly apiFetch: typeof BrowserPorts.apiFetch;
  readonly streamFetch: typeof BrowserPorts.streamFetch;
}

export const consoleNetworkHeld: { current: ConsoleNetwork | undefined } = {
  current: undefined,
};

function consoleNetworkCurrent(): ConsoleNetwork {
  if (consoleNetworkHeld.current === undefined)
    throw new Error("the console reached the network before a site was made");
  return consoleNetworkHeld.current;
}

export function consolePortsOver(
  original: typeof BrowserPorts,
): typeof BrowserPorts {
  return {
    ...original,
    apiFetch: (url, init) => consoleNetworkCurrent().apiFetch(url, init),
    streamFetch: (url, init) => consoleNetworkCurrent().streamFetch(url, init),
    syntaxWorkerOpened: (heard) => {
      heard({ failed: true });
      return { ask: () => undefined, end: () => undefined };
    },
  };
}
