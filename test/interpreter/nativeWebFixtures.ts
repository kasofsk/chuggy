import type { AuthoringStore } from "../../src/interpreter/authoring.ts";
import type { NativeReadStore } from "../../src/interpreter/nativeWeb.ts";
import type { NotificationStore } from "../../src/interpreter/notifications.ts";
import type { OperationInbox } from "../../src/interpreter/operationInbox.ts";
import { openExecutionBacklogGuard } from "../../src/interpreter/schedulerContext.ts";

const reads = {
  operation: () => Promise.resolve(undefined),
  project: () => Promise.resolve({ result: "NotFound" as const }),
  ticket: () => Promise.resolve(undefined),
  ticketNativeActions: () => Promise.resolve(undefined),
  nativeActions: () => Promise.resolve({ actions: [] }),
  nativeActionAsked: () => Promise.resolve(undefined),
  ticketNativeActionHistory: () => Promise.resolve(undefined),
} satisfies NativeReadStore;

const inbox = {
  accept: () => Promise.resolve({ accepted: "InvalidCommand" as const }),
  cancel: () => Promise.resolve({ cancelled: "Unknown" as const }),
  operation: () => Promise.resolve(undefined),
} satisfies OperationInbox;

const notifications = {
  read: () =>
    Promise.resolve({ result: "Events" as const, cursor: 0, events: [] }),
} satisfies NotificationStore;

export const unaskedNativeWebPorts = [
  reads,
  inbox,
  {} as AuthoringStore,
  notifications,
  openExecutionBacklogGuard,
] as const;
