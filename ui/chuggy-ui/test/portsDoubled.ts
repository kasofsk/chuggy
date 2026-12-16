/**
 * The browser's ports as a suite mocks them: the real ones, with the sleep
 * answered as the suite needs and, where a page reads a clock, the time. A
 * `vi.mock` factory takes one through a dynamic import and hands it its
 * `importOriginal`.
 */

import type * as BrowserPorts from "../app/browser/ports.ts";
import { streamReopenDelayMsMin } from "../app/core/streamConnection.ts";

type PortsOriginal = <T>() => Promise<T>;

/** Every sleep ended at once, and the time `nowMs` names where one is given. */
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

/** The time a page reads, which a case sets and {@link portsClocked} answers,
 * and the system's while it is unset. */
export const portsClock: { atMs: number | undefined } = { atMs: undefined };

/** Every sleep ended at once, and the time {@link portsClock} says. */
export function portsClocked(
  importOriginal: PortsOriginal,
): Promise<typeof BrowserPorts> {
  return portsSettled(importOriginal, () => portsClock.atMs ?? Date.now());
}

/** Every sleep left pending while `held` answers yes, and ended at once after. */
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

/** The stream's reopen ended at once, and every other sleep held until its
 * signal is aborted. */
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

/** The console's site, and every text put on the clipboard, in order. */
export const portsSite = {
  origin: "https://chuggy.test",
  copied: [] as string[],
};

/** Every sleep ended at once, the console's site at `portsSite.origin`, and
 * each text put on the clipboard kept in `portsSite.copied`. */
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
