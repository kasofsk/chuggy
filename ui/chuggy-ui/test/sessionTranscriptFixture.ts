import type { SessionTranscriptResponse } from "../../../src/contract/responses.ts";

export const transcriptStream = "1a2b3c";

export const transcriptBoundaryUuid = "uuid-c";

function sessionTranscriptEntry(
  uuid: string,
  type: string,
  text: string,
): SessionTranscriptResponse["entries"][number] {
  return {
    uuid,
    type,
    timestamp: "2026-09-01T10:00:00Z",
    message: { content: [{ type: "text", text }] },
  };
}

const sessionTranscriptBatchEntries: readonly (readonly SessionTranscriptResponse["entries"][number][])[] =
  [
    [
      sessionTranscriptEntry("uuid-p", "user", "observation-1-before-cut"),
      sessionTranscriptEntry("uuid-q", "assistant", "decision-1-before-cut"),
    ],
    [
      sessionTranscriptEntry("uuid-a", "user", "first observation"),
      sessionTranscriptEntry("uuid-b", "assistant", "first decision"),
      sessionTranscriptEntry(
        transcriptBoundaryUuid,
        "user",
        "compaction summary",
      ),
    ],
    [sessionTranscriptEntry("uuid-d", "assistant", "second decision")],
    [sessionTranscriptEntry("uuid-e", "assistant", "third decision")],
  ];

export const transcriptCutBatch = 2;

function sessionTranscriptHeldOf(
  after: number,
  entries: readonly SessionTranscriptResponse["entries"][number][],
): readonly string[] {
  if (after < transcriptCutBatch - 1) return [];
  const at = entries.findIndex(
    (entry) => entry.uuid === transcriptBoundaryUuid,
  );
  return entries
    .slice(at < 0 ? 0 : at)
    .flatMap((entry) => (entry.uuid === undefined ? [] : [entry.uuid]));
}

export function sessionTranscriptPage(
  after: number,
  batches: number,
): SessionTranscriptResponse {
  const entries =
    after < batches ? (sessionTranscriptBatchEntries[after] ?? []) : [];
  const at = entries.findIndex(
    (entry) => entry.uuid === transcriptBoundaryUuid,
  );
  return {
    stream: transcriptStream,
    entries: [...entries],
    held: [...sessionTranscriptHeldOf(after, entries)],
    cut: transcriptCutBatch,
    ...(at < 0
      ? {}
      : {
          compaction: {
            boundary: transcriptBoundaryUuid,
            at: "2026-09-01T10:00:00Z",
          },
        }),
    elided: 0,
    truncated: false,
    ...(entries.length === 0 ? {} : { nextAfter: after + 1 }),
  };
}

export function sessionChangeResource(
  session: string,
  turn: string,
  kind = "Thread",
): string {
  return JSON.stringify({ session, kind, turn });
}
