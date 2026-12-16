import { phaseRoster } from "../../contract/rosters.ts";
import { asTicketId } from "../../domain/ids.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import type { SerializedCandidate } from "../../interpreter/serializedHolder.ts";
import { briefQueuesOn } from "../../interpreter/ticketBrief.ts";
import { finalizerRowPresent, finalizerRowValue } from "./finalizerRows.ts";
import { projectRowCounter } from "./rows.ts";
import { releasedBriefOf } from "./ticketBrief.ts";

export interface SerializedCandidateRow {
  readonly ticket: string | null;
  readonly phase: string | null;
  readonly brief: string | null;
  readonly rank: string | null;
}

export function serializedCandidateOfRow(
  partition: Partition,
  row: SerializedCandidateRow,
): SerializedCandidate {
  const brief = releasedBriefOf(row.brief);
  return {
    partition,
    ticket: asTicketId(
      projectRowCounter(
        finalizerRowPresent(row.ticket, "serialized ticket"),
        "serialized ticket",
      ),
    ),
    phase: finalizerRowValue(
      phaseRoster,
      finalizerRowPresent(row.phase, "ticket phase"),
      "ticket phase",
    ),
    finalization: brief?.finalization,
    repository: brief?.repository,
    target: brief === undefined ? undefined : briefQueuesOn(brief),
    rank:
      row.rank === null
        ? undefined
        : projectRowCounter(row.rank, "serialized rank"),
  };
}
