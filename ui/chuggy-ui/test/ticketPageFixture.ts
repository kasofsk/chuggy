import type { PartitionIdentity } from "../../../src/contract/http.ts";
import { answer } from "./screenHarness.tsx";
import { ticketInstants } from "./ticketInstants.ts";

export const ticketPageTicket = {
  ticket: 11,
  creator: "23:https://issuer.example/alice",
  phase: "Pending",
  sequence: 7,
  ...ticketInstants,
};

export const ticketPageDependency = {
  ticket: 10,
  phase: "Done",
  sequence: 8,
  ...ticketInstants,
};

export const ticketPageCandidate = {
  ticket: 11,
  ticketVersion: 4,
  dependencies: [],
  program: [],
  configurationRevision: "r1",
  configurationDigest: "b".repeat(64),
  configurationCanonical: "{}",
};

export function ticketDispatchViewOf(
  partition: PartitionIdentity,
  candidates: readonly unknown[],
): unknown {
  return {
    result: "Page",
    token: {
      tenant: partition.tenant,
      project: partition.project,
      recoveryEpoch: "epoch",
      schemaVersion: 1,
      watermark: 7,
      digest: "a".repeat(64),
    },
    candidates,
    notificationCursor: 2,
  };
}

export function ticketPageRoutes(
  partition: PartitionIdentity,
  dispatch: () => unknown,
  ticket: unknown = ticketPageTicket,
): (url: string) => Response {
  return (url) => {
    if (url.includes("/dispatch-view")) return answer(dispatch());
    if (url.includes("/native-actions")) return answer({ actions: [] });
    if (url.includes("/executions")) return answer({ executions: [] });
    if (url.includes("/drafts/")) return answer({}, 404);
    if (url.includes("/tickets/")) return answer(ticket);
    return answer({
      partition,
      sequence: 8,
      tickets: [ticket],
    });
  };
}
