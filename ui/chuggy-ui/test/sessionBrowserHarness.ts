import { createSessionHolder } from "../app/core/sessionHolder.ts";
import type {
  KeyValuePort,
  SessionHolder,
  SessionHolderPorts,
  SessionLocation,
} from "../app/core/sessionHolder.ts";
import type { FormRequest } from "../app/core/authorization.ts";
import { keyValueDouble } from "./keyValueDouble.ts";
import type { HeldStore } from "./keyValueDouble.ts";
import { sessionHarness } from "./sessionHolderHarness.ts";

export interface SharedDocument {
  readonly holder: SessionHolder;
  readonly clock: { nowMs: number };
  readonly redirects: string[];
  readonly shown: () => void;
}

export interface SharedOpening {
  readonly told?: boolean;
  readonly turn?: boolean;
  readonly transient?: HeldStore;
  readonly at?: SessionLocation;
}

export interface SharedBrowser {
  readonly store: HeldStore;
  readonly stored: string[];
  readonly turns: { readonly name: string; readonly waitMs: number }[];
  beforeRead: (key: string) => void;
  readonly open: (options?: SharedOpening) => Promise<SharedDocument>;
}

export async function settled(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 0));
}

type Turn = NonNullable<SessionHolderPorts["exclusive"]>;

function turnTaken(turns: SharedBrowser["turns"]): Turn {
  let queue: Promise<void> = Promise.resolve();
  return (name, waitMs, body) => {
    turns.push({ name, waitMs });
    const taken = queue.then(body);
    queue = taken.then(
      () => undefined,
      () => undefined,
    );
    return taken;
  };
}

function storeWritten(
  store: HeldStore,
  reading: (key: string) => void,
  changed: (key: string) => void,
): KeyValuePort {
  return {
    read: (key) => {
      reading(key);
      return store.read(key);
    },
    write: (key, value) => {
      if (store.read(key) === value) return;
      store.write(key, value);
      changed(key);
    },
    remove: (key) => {
      if (store.read(key) === null) return;
      store.remove(key);
      changed(key);
    },
  };
}

export function sharedBrowser(
  answer: (request: FormRequest | string) => unknown,
): SharedBrowser {
  const store = keyValueDouble();
  const stored: string[] = [];
  const turns: SharedBrowser["turns"] = [];
  const hearing = new Map<number, () => void>();
  const exclusive = turnTaken(turns);
  let draws = 0;
  const storeOf = (document: number): KeyValuePort =>
    storeWritten(
      store,
      (key) => {
        browser.beforeRead(key);
      },
      (key) => {
        stored.push(key);
        for (const [other, heard] of hearing) if (other !== document) heard();
      },
    );
  const browser: SharedBrowser = {
    store,
    stored,
    turns,
    beforeRead: () => undefined,
    open: async (options = {}) => {
      const document = hearing.size;
      const harness = sessionHarness();
      harness.answer = answer;
      let shown = (): void => undefined;
      const holder = createSessionHolder({
        ...harness.ports,
        persistent: storeOf(document),
        ...(options.transient === undefined
          ? {}
          : { transient: options.transient }),
        drawBytes: (count) => {
          draws += 1;
          return new Uint8Array(count).fill(draws);
        },
        ...(options.turn === false ? {} : { exclusive }),
        storedHeard: (heard) => {
          shown = heard;
          hearing.set(
            document,
            options.told === false ? () => undefined : heard,
          );
        },
      });
      await holder.load(options.at);
      return {
        holder,
        clock: harness,
        redirects: harness.redirects,
        shown: () => {
          shown();
        },
      };
    },
  };
  return browser;
}
