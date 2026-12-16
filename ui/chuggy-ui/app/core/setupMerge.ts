import { nativeHttpRoutes } from "../../../../src/contract/http.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { ticketProposalMergeRefusedResponseSchema } from "../../../../src/contract/responses.ts";
import type { RepositoryConfigurationImportAttemptResponse } from "../../../../src/contract/responses.ts";
import { proposalMergeForbiddenCode } from "../../../../src/contract/rosters.ts";

import type { ApiPorts } from "./apiRequest.ts";
import { apiMergeTicketProposal } from "./apiRoutes.ts";
import { failureWords } from "./failureWords.ts";
import type { SetupProcessPort } from "./setupPorts.ts";
import type { SetupMergeAnswered } from "./setupReport.ts";

export const setupMergePollMs = 3_000;

export const setupHistoryNewCommitsMax = 20;

export const setupHistoryBytesMax = 64;

export const setupHistoryCommand: readonly string[] = [
  "git",
  "rev-list",
  "--count",
  `--max-count=${String(setupHistoryNewCommitsMax + 1)}`,
  "HEAD",
];

export type SetupHistory = "Long" | "Short" | "Unread";

export async function setupHistoryRead(
  process: SetupProcessPort,
  waitMs: number,
): Promise<SetupHistory> {
  const printed = (
    await process.read(setupHistoryCommand, waitMs, setupHistoryBytesMax)
  )?.trim();
  if (printed === undefined || !/^\d{1,6}$/u.test(printed)) return "Unread";
  return Number(printed) > setupHistoryNewCommitsMax ? "Long" : "Short";
}

export function setupMergeWrites(
  partition: PartitionIdentity,
  ticket: number,
): readonly string[] {
  const route = nativeHttpRoutes.ticketProposalMerge
    .replace(":tenant", encodeURIComponent(partition.tenant))
    .replace(":project", encodeURIComponent(partition.project))
    .replace(":ticket", String(ticket));
  return [`POST ${route}`];
}

export async function setupMergeAsked(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
): Promise<SetupMergeAnswered> {
  const result = await apiMergeTicketProposal(ports, partition, ticket);
  if (result.outcome === "Ok")
    return { answered: "Merged", mergeCommit: result.value.mergeCommit };
  const refused =
    result.outcome === "Conflict"
      ? ticketProposalMergeRefusedResponseSchema.safeParse(result.body)
      : undefined;
  if (refused?.success === true)
    return { answered: "Refused", refusal: refused.data.refused };
  const forbidden =
    result.outcome === "Rejected" &&
    result.status === 403 &&
    result.code === proposalMergeForbiddenCode;
  return forbidden
    ? { answered: "Refused", refusal: "Forbidden" }
    : { answered: "Failed", failure: failureWords(result).word };
}

export interface SetupMergeSince {
  readonly before: RepositoryConfigurationImportAttemptResponse | undefined;
  readonly mergeCommit: string | undefined;
}

export function setupMergeImportFailed(
  since: SetupMergeSince,
  last: RepositoryConfigurationImportAttemptResponse | undefined,
): boolean {
  if (last === undefined || last.outcome.result === "Imported") return false;
  const other =
    since.before === undefined ||
    since.before.attemptedAt !== last.attemptedAt ||
    since.before.commit !== last.commit;
  return (
    other ||
    (since.mergeCommit !== undefined && last.commit === since.mergeCommit)
  );
}
