import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";
import { z } from "zod";

import { sessionLiveEventsMax } from "../../contract/http.ts";
import { threadLiveEventDataSchema } from "../../contract/threadLive.ts";
import {
  asSessionId,
  asSessionTurnId,
} from "../../interpreter/agentSession.ts";
import { asProjectId, asTenantId } from "../../interpreter/projectStore.ts";
import type { SessionLivePublishPort } from "../../interpreter/sessionPlane.ts";
import type {
  ThreadLiveCarried,
  ThreadLiveLane,
} from "../../interpreter/threadLive.ts";
import {
  postgresListener,
  postgresListenerLimitsDefault,
  type PostgresListenerLimits,
} from "./listener.ts";

export const sessionLivePayloadBytesMax = 7_999;

const sessionLivePayloadSchema = z.strictObject({
  tenant: z.string(),
  project: z.string(),
  session: z.string(),
  turn: threadLiveEventDataSchema.shape.turn,
  ordinal: z.number().int().nonnegative().lt(sessionLiveEventsMax),
  event: threadLiveEventDataSchema.shape.event,
});

export function sessionLiveCarried(
  payload: string,
): ThreadLiveCarried | undefined {
  try {
    const read = sessionLivePayloadSchema.parse(JSON.parse(payload));
    return {
      partition: {
        tenant: asTenantId(read.tenant),
        project: asProjectId(read.project),
      },
      session: asSessionId(read.session),
      turn: asSessionTurnId(read.turn),
      event: read.event,
    };
  } catch {
    return undefined;
  }
}

export interface SessionLivePublishReport {
  dropped(droppedTotal: number): void;
}

export function postgresSessionLivePublisher(
  pool: pg.Pool,
  report: SessionLivePublishReport,
): SessionLivePublishPort {
  let droppedTotal = 0;
  const dropped = (): void => {
    droppedTotal += 1;
    if ((droppedTotal & (droppedTotal - 1)) === 0) report.dropped(droppedTotal);
  };
  return {
    publish: async ({ partition, session, turn, events }) => {
      const payloads: string[] = [];
      for (const [ordinal, event] of events.entries()) {
        const payload = JSON.stringify({
          tenant: partition.tenant,
          project: partition.project,
          session,
          turn,
          ordinal,
          event,
        });
        if (Buffer.byteLength(payload, "utf8") > sessionLivePayloadBytesMax)
          dropped();
        else payloads.push(payload);
      }
      if (payloads.length === 0) return "Published";
      try {
        const { rows } = await pool.query<{ published: boolean | null }>(
          sql`SELECT publish_session_live(${partition.tenant},${partition.project},
                ${session},${turn},${payloads}::text[])::boolean AS published`,
        );
        return rows[0]?.published === false ? "Unheld" : "Published";
      } catch {
        return "Unavailable";
      }
    },
  };
}

export function postgresSessionLiveLane(
  url: string,
  limits: PostgresListenerLimits = postgresListenerLimitsDefault,
): ThreadLiveLane {
  const listener = postgresListener(url, limits, (client) =>
    client.query(sql`LISTEN chuggy_session_live`),
  );
  return {
    open: (watcher) => {
      listener.open({
        connected: () => {
          watcher.sourced("Live");
        },
        lost: () => {
          watcher.sourced("Lost");
        },
        notified: (payload) => {
          if (!watcher.arrived()) return;
          const carried = sessionLiveCarried(payload);
          if (carried === undefined) watcher.unread();
          else watcher.heard(carried);
        },
      });
    },
    close: () => listener.close(),
  };
}
