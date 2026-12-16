import type * as BrowserPorts from "../app/browser/ports.ts";
import { streamReopenDelayMsMin } from "../app/core/streamConnection.ts";

type PortsOriginal = <T>() => Promise<T>;

export async function portsSettled(
  importOriginal: PortsOriginal,
  nowMs?: () => number,
): Promise<typeof BrowserPorts> {
  const original = await importOriginal<typeof BrowserPorts>();
  return {
    ...original,
    sleepMs: () => Promise.resolve(),
    nowMs: nowMs ?? original.nowMs,
  };
}

export const portsClock: { atMs: number | undefined } = { atMs: undefined };

export function portsClocked(
  importOriginal: PortsOriginal,
): Promise<typeof BrowserPorts> {
  return portsSettled(importOriginal, () => portsClock.atMs ?? Date.now());
}

export async function portsHeld(
  importOriginal: PortsOriginal,
  held: () => boolean = () => true,
): Promise<typeof BrowserPorts> {
  return {
    ...(await importOriginal<typeof BrowserPorts>()),
    sleepMs: () =>
      held() ? new Promise<void>(() => undefined) : Promise.resolve(),
  };
}

export async function portsReopened(
  importOriginal: PortsOriginal,
): Promise<typeof BrowserPorts> {
  return {
    ...(await importOriginal<typeof BrowserPorts>()),
    sleepMs: (ms: number, signal?: AbortSignal) => {
      if (ms === streamReopenDelayMsMin) return Promise.resolve();
      return new Promise<void>((_resolve, reject) => {
        signal?.addEventListener(
          "abort",
          () => {
            reject(new Error("abandoned"));
          },
          { once: true },
        );
      });
    },
  };
}

export const portsSite = {
  origin: "https://chuggy.test",
  copied: [] as string[],
};

export async function portsClipboarded(
  importOriginal: PortsOriginal,
): Promise<typeof BrowserPorts> {
  return {
    ...(await portsSettled(importOriginal)),
    currentOrigin: () => portsSite.origin,
    clipboardWritten: (text: string) => {
      portsSite.copied.push(text);
      return Promise.resolve(true);
    },
  };
}
