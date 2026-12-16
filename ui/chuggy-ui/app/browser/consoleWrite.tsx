import {
  hashKey,
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import type {
  MutationKey,
  MutationStatus,
  UseMutateFunction,
} from "@tanstack/react-query";
import {
  useEffect,
  useEffectEvent,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ReactNode } from "react";

import {
  consoleWriteAnswered,
  consoleWriteRefusedDetail,
  consoleWriteRefusedOf,
  consoleWriteWatchOf,
} from "../core/consoleWrite.ts";
import type {
  ConsoleWrite,
  ConsoleWriteProgress,
  ConsoleWriteRefused,
} from "../core/consoleWrite.ts";
import { copyOrDataText } from "../core/copy.ts";
import { useCopyText } from "../copy/CopyProvider.tsx";
import { useApiPorts } from "./api.ts";
import {
  consoleWriteLandedOf,
  consoleWriteUnseenLetGo,
  consoleWriteUnseenOf,
} from "./consoleWriteUnseen.ts";
import { useConsoleDispatch, useConsoleSelector } from "./store.ts";
import { Toasts } from "./ui/Toast.tsx";
import type { ToastLine } from "./ui/Toast.tsx";
import { WordDetail } from "./ui/WordDetail.tsx";

export interface ConsoleWriting<V, T> {
  readonly isPending: boolean;
  readonly isSuccess: boolean;
  readonly error: ConsoleWriteRefused | null;
  readonly data: T | undefined;
  readonly variables: V | undefined;
  readonly takenUp: boolean;
  readonly mutate: UseMutateFunction<T, ConsoleWriteRefused, V>;
  readonly reset: () => void;
}

interface ConsoleWriteStanding<V, T> {
  readonly id: number;
  readonly status: MutationStatus;
  readonly error: ConsoleWriteRefused | null;
  readonly data: T | undefined;
  readonly variables: V | undefined;
}

function useConsoleWriteTakenUp<V, T>(
  write: ConsoleWrite<V, T>,
  idle: boolean,
): {
  readonly standing: ConsoleWriteStanding<V, T> | undefined;
  readonly dropped: () => void;
} {
  const standings = useMutationState({
    filters: { mutationKey: write.mutationKey, exact: true },
    select: (mutation): ConsoleWriteStanding<V, T> => ({
      id: mutation.mutationId,
      status: mutation.state.status,
      error: mutation.state.error as ConsoleWriteRefused | null,
      data: mutation.state.data as T | undefined,
      variables: mutation.state.variables as V | undefined,
    }),
  });
  const latest = standings.at(-1);
  const [taken, setTaken] = useState<number | undefined>(undefined);
  if (idle && latest?.status === "pending" && taken !== latest.id)
    setTaken(latest.id);
  return {
    standing: idle && latest?.id === taken ? latest : undefined,
    dropped: () => {
      setTaken(undefined);
    },
  };
}

export interface ConsoleWriteShown<V> {
  readonly drawn:
    boolean | ((refused: ConsoleWriteRefused, variables: V) => boolean);
}

function useConsoleWriteWatched<V>(
  key: MutationKey,
  drawn: ConsoleWriteShown<V>["drawn"],
): void {
  const client = useQueryClient();
  const keyed = hashKey(key);
  const keyWatched = useEffectEvent(() => key);
  const latest = useRef(drawn);
  useEffect(() => {
    latest.current = drawn;
  });
  useEffect(
    () =>
      consoleWriteWatchOf(client).watched(
        keyWatched(),
        (refused, variables) => {
          const standing = latest.current;
          return typeof standing === "boolean"
            ? standing
            : standing(refused, variables as V);
        },
      ),
    [client, keyed],
  );
}

export function useConsoleWrite<V, T>(
  write: ConsoleWrite<V, T>,
  shown: ConsoleWriteShown<V>,
): ConsoleWriting<V, T> {
  const ports = useApiPorts();
  const client = useQueryClient();
  const text = useCopyText();
  useConsoleWriteWatched(write.mutationKey, shown.drawn);
  const own = useMutation<T, ConsoleWriteRefused, V>({
    mutationKey: write.mutationKey,
    ...(write.gcTime === undefined ? {} : { gcTime: write.gcTime }),
    mutationFn: async (variables) => {
      try {
        return consoleWriteAnswered(
          await write.write(ports, variables, client),
          write.refusal,
          text,
        );
      } catch (thrown: unknown) {
        throw consoleWriteRefusedOf(thrown, text);
      }
    },
    onSuccess: async (value, variables) => {
      await write.landed?.(client, value, variables);
      if (write.landedUnseen !== undefined)
        consoleWriteWatchOf(client).landed(
          copyOrDataText(text, write.landedUnseen(value, variables)),
        );
    },
    onError: (error, variables) => {
      write.refused?.(error, variables);
    },
  });
  const takenUp = useConsoleWriteTakenUp(write, own.isIdle);
  const reset = (): void => {
    own.reset();
    takenUp.dropped();
  };
  const standing = takenUp.standing;
  if (standing === undefined)
    return {
      isPending: own.isPending,
      isSuccess: own.isSuccess,
      error: own.error,
      data: own.data,
      variables: own.variables,
      takenUp: false,
      mutate: own.mutate,
      reset,
    };
  return {
    isPending: standing.status === "pending",
    isSuccess: standing.status === "success",
    error: standing.error,
    data: standing.data,
    variables: standing.variables,
    takenUp: true,
    mutate: own.mutate,
    reset,
  };
}

export function useConsoleWriteProgress<S>(
  progress: ConsoleWriteProgress<S> | undefined,
): S | undefined {
  return useSyncExternalStore(
    (changed) => progress?.subscribe(changed) ?? (() => undefined),
    () => progress?.step,
  );
}

export function ConsoleWriteToasts(): ReactNode {
  const dispatch = useConsoleDispatch();
  const unseen = useConsoleSelector(consoleWriteUnseenOf);
  const landed = useConsoleSelector(consoleWriteLandedOf);
  const refusals = unseen.map((refused): ToastLine => ({
    id: refused.id,
    tone: "Failure",
    line: refused.sentence,
    detail: refused.detail,
  }));
  return (
    <Toasts
      toasts={
        landed === undefined
          ? refusals
          : [
              ...refusals,
              { id: landed.id, tone: "Success", line: landed.sentence },
            ]
      }
      onDismiss={(id) => {
        dispatch(consoleWriteUnseenLetGo(id));
      }}
    />
  );
}

export function ConsoleWriteRefusedWords(props: {
  readonly refused: ConsoleWriteRefused;
  readonly className?: string;
}): ReactNode {
  return (
    <span className={props.className}>
      <WordDetail
        word={props.refused.message}
        detail={consoleWriteRefusedDetail(props.refused)}
      />
    </span>
  );
}
