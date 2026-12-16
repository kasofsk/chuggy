import { useEffect, useRef, useState } from "react";

import { sessionStorePageBatchesMax } from "../../../../../src/contract/http.ts";
import type { ThreadTranscriptResponse } from "../../../../../src/contract/responses.ts";
import type { ApiPorts, ApiResult } from "../../core/apiRequest.ts";
import {
  sessionTranscriptCursorsFrom,
  sessionTranscriptDrawn,
  sessionTranscriptNextAfter,
  sessionTranscriptPaneEmpty,
  sessionTranscriptStep,
} from "../../core/sessionTranscript.ts";
import type {
  SessionTranscriptEvent,
  SessionTranscriptHeld,
  SessionTranscriptPane,
} from "../../core/sessionTranscript.ts";
import { apiThreadTranscriptAt } from "../../core/threadHome.ts";
import type { ThreadHome } from "../../core/threadHome.ts";
import { useApiPorts } from "../api.ts";

export interface SessionTranscriptOf {
  readonly thread: string;
  readonly home: ThreadHome;
}

export interface SessionTranscriptRead {
  readonly of: SessionTranscriptOf;
  readonly stream: string | undefined;
  readonly highWaterBatch: number;
}

export interface SessionTranscriptWalk {
  readonly held: SessionTranscriptHeld;
  readonly reading: boolean;
}

interface SessionTranscriptDrawn {
  readonly held: SessionTranscriptHeld;
  readonly settled: { readonly stream: string | undefined } | undefined;
}

function sessionTranscriptSettledOn(
  drawn: SessionTranscriptDrawn,
  stream: string | undefined,
): boolean {
  return drawn.settled !== undefined && drawn.settled.stream === stream;
}

function sessionTranscriptReads(
  ports: ApiPorts,
  at: { readonly of: SessionTranscriptOf; readonly stream: string },
): {
  readonly asked: (
    after: number,
  ) => Promise<ApiResult<ThreadTranscriptResponse>>;
  readonly taken: (after: number) => void;
  readonly dropped: () => void;
} {
  const inFlight = new Map<
    number,
    Promise<ApiResult<ThreadTranscriptResponse>>
  >();
  return {
    asked: (after) => {
      const started = inFlight.get(after);
      if (started !== undefined) return started;
      const page = {
        stream: at.stream,
        after,
        limit: sessionStorePageBatchesMax,
      };
      const asking = apiThreadTranscriptAt(
        ports,
        at.of.home,
        at.of.thread,
        page,
      );
      inFlight.set(after, asking);
      return asking;
    },
    taken: (after) => {
      inFlight.delete(after);
    },
    dropped: () => {
      inFlight.clear();
    },
  };
}

function useSessionTranscriptUnmounted(): { readonly current: boolean } {
  const unmounted = useRef(false);
  useEffect(() => {
    unmounted.current = false;
    return () => {
      unmounted.current = true;
    };
  }, []);
  return unmounted;
}

export function useSessionTranscript(
  read: SessionTranscriptRead,
): SessionTranscriptWalk {
  const ports = useApiPorts();
  const pane = useRef<SessionTranscriptPane>(sessionTranscriptPaneEmpty);
  const unmounted = useSessionTranscriptUnmounted();
  const [drawn, setDrawn] = useState<SessionTranscriptDrawn>({
    held: sessionTranscriptDrawn(sessionTranscriptPaneEmpty),
    settled: undefined,
  });
  const { stream, highWaterBatch } = read;
  const of = JSON.stringify(read.of);
  useEffect(() => {
    let superseded = false;
    const settle = (): void => {
      if (superseded || unmounted.current) return;
      setDrawn({
        held: sessionTranscriptDrawn(pane.current),
        settled: { stream },
      });
    };
    const stepped = (event: SessionTranscriptEvent): void => {
      pane.current = sessionTranscriptStep(pane.current, event);
      if (unmounted.current) return;
      setDrawn((was) =>
        sessionTranscriptSettledOn(was, stream)
          ? { held: sessionTranscriptDrawn(pane.current), settled: was.settled }
          : was,
      );
    };
    const walk = async (): Promise<void> => {
      if (pane.current.stream !== undefined && pane.current.stream !== stream)
        stepped({ event: "StreamChange", stream });
      if (stream === undefined) return;
      const reads = sessionTranscriptReads(ports, {
        of: JSON.parse(of) as SessionTranscriptOf,
        stream,
      });
      for (let read = 0; read < highWaterBatch; read += 1) {
        const after = sessionTranscriptNextAfter(pane.current, highWaterBatch);
        if (after === undefined || superseded) return;
        for (const cursor of sessionTranscriptCursorsFrom(
          after,
          highWaterBatch,
        ))
          void reads.asked(cursor);
        const answered = await reads.asked(after);
        reads.taken(after);
        if (answered.outcome !== "Ok") {
          stepped({ event: "Failure", failure: answered });
          return;
        }
        stepped({ event: "Page", page: answered.value, highWaterBatch, after });
        if (pane.current.fold.readTo === undefined) reads.dropped();
        if (superseded) return;
      }
    };
    void walk().then(settle, settle);
    return () => {
      superseded = true;
    };
  }, [ports, of, stream, highWaterBatch, unmounted]);
  return {
    held: drawn.held,
    reading: !sessionTranscriptSettledOn(drawn, stream),
  };
}
