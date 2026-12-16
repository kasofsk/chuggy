import type { SessionId, SessionStoreStream } from "./agentSession.ts";
import type { Partition } from "./projectStore.ts";

export interface SessionStoreObject {
  readonly partition: Partition;
  readonly session: SessionId;
  readonly stream: SessionStoreStream;
  readonly batch: number;
}

export type SessionStoreStored =
  | { readonly stored: "Stored" }
  | { readonly stored: "Refused"; readonly reason: "QuotaExceeded" }
  | { readonly stored: "Conflict" }
  | { readonly stored: "Unavailable"; readonly retryAfterSeconds: number };

export interface SessionStoreWritePort {
  storeBatch(
    input: SessionStoreObject & { readonly content: Uint8Array },
  ): Promise<SessionStoreStored>;
}

export type SessionStoreRead =
  | { readonly read: "Content"; readonly content: string }
  | { readonly read: "NotFound" }
  | { readonly read: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly read: "Corrupt" };

export interface SessionStoreReadPort {
  readBatch(object: SessionStoreObject): Promise<SessionStoreRead>;
}

export type SessionStoreRecorded =
  | "Stored"
  | "AlreadyStored"
  | "OutOfOrder"
  | "Conflict"
  | "QuotaExceeded"
  | "Fenced";
