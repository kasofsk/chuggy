import {
  MutationCache,
  QueryClient,
  hashKey,
  notifyManager,
} from "@tanstack/query-core";
import type { MutationKey } from "@tanstack/query-core";

import type { ApiFailure, ApiPorts, ApiResult } from "./apiRequest.ts";
import { copyOrDataText } from "./copy.ts";
import type { CopyOrData, CopyText } from "./copy.ts";
import { failureWords } from "./failureWords.ts";
import { panelQueryDefaults } from "./panelQueryDefaults.ts";

export class ConsoleWriteRefused extends Error {
  readonly failure: ApiFailure | undefined;

  constructor(sentence: string, failure?: ApiFailure) {
    super(sentence);
    this.name = "ConsoleWriteRefused";
    this.failure = failure;
  }
}

export function consoleWriteRefusedDetail(
  refused: ConsoleWriteRefused,
): CopyOrData | undefined {
  return refused.failure === undefined
    ? undefined
    : failureWords(refused.failure).detail;
}

export function consoleWriteAnswered<T>(
  result: ApiResult<T>,
  refusal: (failure: ApiFailure) => CopyOrData,
  text: CopyText,
): T {
  if (result.outcome === "Ok") return result.value;
  throw new ConsoleWriteRefused(copyOrDataText(text, refusal(result)), result);
}

export function consoleWriteRefusedOf(
  thrown: unknown,
  text: CopyText,
): ConsoleWriteRefused {
  if (thrown instanceof ConsoleWriteRefused) return thrown;
  return new ConsoleWriteRefused(
    thrown instanceof Error
      ? thrown.message
      : text({ id: "api-reason-failed" }),
  );
}

export function consoleWriteKey(
  ...named: readonly (string | number)[]
): MutationKey {
  return ["write", ...named];
}

export interface ConsoleWrite<V, T> {
  readonly mutationKey: MutationKey;
  readonly write: (
    ports: ApiPorts,
    variables: V,
    client: QueryClient,
  ) => Promise<ApiResult<T>>;
  readonly refusal: (failure: ApiFailure) => CopyOrData;
  readonly landed?: (
    client: QueryClient,
    value: T,
    variables: V,
  ) => Promise<unknown>;
  readonly refused?: (error: ConsoleWriteRefused, variables: V) => void;
  readonly landedUnseen?: (value: T, variables: V) => CopyOrData;
  readonly gcTime?: number;
}

export const consoleMutationDefaults = { retry: 0 } as const;

export class ConsoleWriteProgress<S> {
  #step: S | undefined = undefined;
  readonly #listeners = new Set<() => void>();

  get step(): S | undefined {
    return this.#step;
  }

  report(step: S): void {
    this.#step = step;
    for (const listener of this.#listeners) listener();
  }

  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  }
}

export interface ConsoleWriteUnseen {
  readonly id: number;
  readonly sentence: string;
  readonly detail: CopyOrData | undefined;
}

export interface ConsoleWriteLanded {
  readonly id: number;
  readonly sentence: string;
}

export interface ConsoleWriteUnseenHeld {
  readonly kept: number;
  readonly unseen: readonly ConsoleWriteUnseen[];
  readonly landed: ConsoleWriteLanded | undefined;
}

export const consoleWriteUnseenMax = 3;

export const consoleWriteUnseenHeldEmpty: ConsoleWriteUnseenHeld = {
  kept: 0,
  unseen: [],
  landed: undefined,
};

export type ConsoleWriteUnseenSaid = Omit<ConsoleWriteUnseen, "id">;

export function consoleWriteUnseenSaidOf(
  refused: ConsoleWriteRefused,
): ConsoleWriteUnseenSaid {
  return {
    sentence: refused.message,
    detail: consoleWriteRefusedDetail(refused),
  };
}

export function consoleWriteUnseenKept(
  held: ConsoleWriteUnseenHeld,
  said: ConsoleWriteUnseenSaid,
): ConsoleWriteUnseenHeld {
  const kept = held.kept + 1;
  return {
    ...held,
    kept,
    unseen: [...held.unseen, { id: kept, ...said }].slice(
      -consoleWriteUnseenMax,
    ),
  };
}

export function consoleWriteLandedKept(
  held: ConsoleWriteUnseenHeld,
  sentence: string,
): ConsoleWriteUnseenHeld {
  const kept = held.kept + 1;
  return { ...held, kept, landed: { id: kept, sentence } };
}

export function consoleWriteUnseenDismissed(
  held: ConsoleWriteUnseenHeld,
  id: number,
): ConsoleWriteUnseenHeld {
  return {
    ...held,
    unseen: held.unseen.filter((unseen) => unseen.id !== id),
    landed: held.landed?.id === id ? undefined : held.landed,
  };
}

export type ConsoleWriteDrawn = (
  refused: ConsoleWriteRefused,
  variables: unknown,
) => boolean;

export class ConsoleWriteWatch {
  readonly #watching = new Map<string, Set<ConsoleWriteDrawn>>();
  #onUnseen: ((refused: ConsoleWriteRefused) => void) | undefined = undefined;
  #onLanded: ((sentence: string) => void) | undefined = undefined;

  watched(key: MutationKey, drawn: ConsoleWriteDrawn): () => void {
    const hashed = hashKey(key);
    const watchers = this.#watching.get(hashed) ?? new Set();
    const watcher: ConsoleWriteDrawn = (refused, variables) =>
      drawn(refused, variables);
    watchers.add(watcher);
    this.#watching.set(hashed, watchers);
    return () => {
      watchers.delete(watcher);
      if (watchers.size === 0) this.#watching.delete(hashed);
    };
  }

  unseenHeard(heard: (refused: ConsoleWriteRefused) => void): void {
    this.#onUnseen = heard;
  }

  landedHeard(heard: (sentence: string) => void): void {
    this.#onLanded = heard;
  }

  landed(sentence: string): void {
    this.#onLanded?.(sentence);
  }

  refused(
    key: MutationKey | undefined,
    refused: ConsoleWriteRefused,
    variables: unknown,
  ): void {
    const watchers =
      key === undefined ? undefined : this.#watching.get(hashKey(key));
    if ([...(watchers ?? [])].some((drawn) => drawn(refused, variables)))
      return;
    this.#onUnseen?.(refused);
  }
}

const consoleWriteWatches = new WeakMap<QueryClient, ConsoleWriteWatch>();

export function consoleWriteWatchOf(client: QueryClient): ConsoleWriteWatch {
  const standing = consoleWriteWatches.get(client);
  if (standing !== undefined) return standing;
  const watch = new ConsoleWriteWatch();
  consoleWriteWatches.set(client, watch);
  return watch;
}

export function consoleQueryClient(): QueryClient {
  return new QueryClient({
    mutationCache: new MutationCache({
      onError: (error, variables, _context, mutation, { client }) => {
        notifyManager.schedule(() => {
          consoleWriteWatchOf(client).refused(
            mutation.options.mutationKey,
            error instanceof ConsoleWriteRefused
              ? error
              : new ConsoleWriteRefused(error.message),
            variables,
          );
        });
      },
    }),
    defaultOptions: {
      queries: panelQueryDefaults,
      mutations: consoleMutationDefaults,
    },
  });
}
