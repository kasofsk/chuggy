import type { EpicHistoryQuery, EpicListQuery } from "../contract/epics.ts";
import type { EpicCommand, EpicOutcome } from "../domain/epics.ts";
import type {
  EpicGraph,
  EpicHistoryPage,
  EpicListPage,
  EpicStore,
  EpicView,
} from "./epicStore.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";

export type EpicRead<Value> =
  | { readonly result: "NotFound" }
  | { readonly result: "Found"; readonly value: Value };

export type EpicWritten =
  | { readonly result: "NotFound" }
  | { readonly result: "Forbidden" }
  | { readonly result: "Decided"; readonly outcome: EpicOutcome };

export interface NativeEpics {
  epics(
    principal: Principal,
    partition: Partition,
    query: EpicListQuery,
  ): Promise<EpicRead<EpicListPage>>;
  epic(
    principal: Principal,
    partition: Partition,
    epic: number,
  ): Promise<EpicRead<EpicView>>;
  epicHistory(
    principal: Principal,
    partition: Partition,
    epic: number,
    query: EpicHistoryQuery,
  ): Promise<EpicRead<EpicHistoryPage>>;
  epicGraph(
    principal: Principal,
    partition: Partition,
    epic: number,
  ): Promise<EpicRead<EpicGraph>>;
  writeEpic(
    principal: Principal,
    partition: Partition,
    command: EpicCommand,
  ): Promise<EpicWritten>;
}

function composedEpics(store?: EpicStore): EpicStore {
  if (store === undefined)
    throw new Error("native web: no epic store was composed");
  return store;
}

function epicReader<Arguments extends unknown[], Value>(
  access: ProjectAccess,
  read: (
    partition: Partition,
    ...args: Arguments
  ) => Promise<Value | undefined>,
) {
  return async (
    principal: Principal,
    partition: Partition,
    ...args: Arguments
  ): Promise<EpicRead<Value>> => {
    if ((await access.authorize(principal, partition, "Read")) === undefined)
      return { result: "NotFound" };
    const value = await read(partition, ...args);
    return value === undefined
      ? { result: "NotFound" }
      : { result: "Found", value };
  };
}

export function nativeEpicMethods(
  access: ProjectAccess,
  store?: EpicStore,
): NativeEpics {
  return {
    epics: epicReader(access, (partition, query: EpicListQuery) =>
      composedEpics(store).list(partition, query),
    ),
    epic: epicReader(access, (partition, epic: number) =>
      composedEpics(store).view(partition, epic),
    ),
    epicHistory: epicReader(
      access,
      (partition, epic: number, query: EpicHistoryQuery) =>
        composedEpics(store).history(partition, epic, query),
    ),
    epicGraph: epicReader(access, (partition, epic: number) =>
      composedEpics(store).graph(partition, epic),
    ),
    writeEpic: async (principal, partition, command) => {
      if ((await access.authorize(principal, partition, "Read")) === undefined)
        return { result: "NotFound" };
      const authority = await access.authorize(principal, partition, "Mutate");
      if (authority === undefined) return { result: "Forbidden" };
      return {
        result: "Decided",
        outcome: await composedEpics(store).save(partition, command, authority),
      };
    },
  };
}
