import type { RunCompactionTrigger } from "../contract/rosters.ts";

export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

export interface SessionStoreEntry {
  readonly uuid?: string;
  readonly parentUuid?: string;
  readonly logicalParentUuid?: string;
  readonly type: string;
  readonly subtype?: string;
  readonly timestamp?: string;
  readonly message?: JsonValue;
  readonly compactMetadata?: JsonValue;
  readonly isMeta?: boolean;
}

export interface SessionTranscriptCompaction {
  readonly boundary: SessionStoreEntry;
  readonly preserved: readonly string[];
  readonly anchor?: string;
}

export interface SessionTranscriptBoundary {
  readonly boundary: string;
  readonly at?: string;
  readonly trigger?: RunCompactionTrigger;
  readonly tokensBefore?: number;
  readonly tokensAfter?: number;
}

const transcriptTypes = ["user", "assistant"];

const compactionSubtype = "compact_boundary";

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function entryOf(value: unknown): SessionStoreEntry | undefined {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return undefined;
  const fields = value as Record<string, unknown>;
  const type = optionalText(fields["type"]);
  if (type === undefined) return undefined;
  const uuid = optionalText(fields["uuid"]);
  const parentUuid = optionalText(fields["parentUuid"]);
  const logicalParentUuid = optionalText(fields["logicalParentUuid"]);
  const subtype = optionalText(fields["subtype"]);
  const timestamp = optionalText(fields["timestamp"]);
  return {
    type,
    ...(uuid === undefined ? {} : { uuid }),
    ...(parentUuid === undefined ? {} : { parentUuid }),
    ...(logicalParentUuid === undefined ? {} : { logicalParentUuid }),
    ...(subtype === undefined ? {} : { subtype }),
    ...(timestamp === undefined ? {} : { timestamp }),
    ...(fields["message"] === undefined
      ? {}
      : { message: fields["message"] as JsonValue }),
    ...(fields["compactMetadata"] === undefined
      ? {}
      : { compactMetadata: fields["compactMetadata"] as JsonValue }),
    ...(typeof fields["isMeta"] === "boolean"
      ? { isMeta: fields["isMeta"] }
      : {}),
  };
}

export function sessionStoreEntries(
  text: string,
): readonly SessionStoreEntry[] {
  const entries: SessionStoreEntry[] = [];
  for (const line of text.split("\n")) {
    if (line.trim().length === 0) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      continue;
    }
    const entry = entryOf(parsed);
    if (entry !== undefined) entries.push(entry);
  }
  return entries;
}

function entriesByUuid(
  entries: readonly SessionStoreEntry[],
): ReadonlyMap<string, SessionStoreEntry> {
  const byUuid = new Map<string, SessionStoreEntry>();
  for (const entry of entries)
    if (entry.uuid !== undefined && !byUuid.has(entry.uuid))
      byUuid.set(entry.uuid, entry);
  return byUuid;
}

function walkAncestry(
  from: SessionStoreEntry | undefined,
  byUuid: ReadonlyMap<string, SessionStoreEntry>,
  walked: Set<SessionStoreEntry>,
  seen: Set<string>,
): void {
  let current = from;
  while (current?.uuid !== undefined && !seen.has(current.uuid)) {
    seen.add(current.uuid);
    walked.add(current);
    const link = current.parentUuid ?? current.logicalParentUuid;
    current = link === undefined ? undefined : byUuid.get(link);
  }
}

export function sessionTranscriptChain(
  entries: readonly SessionStoreEntry[],
): readonly SessionStoreEntry[] {
  const byUuid = entriesByUuid(entries);
  let leaf: SessionStoreEntry | undefined;
  for (const entry of entries) if (entry.uuid !== undefined) leaf = entry;
  const walked = new Set<SessionStoreEntry>();
  const seen = new Set<string>();
  walkAncestry(leaf, byUuid, walked, seen);
  const anchor = sessionTranscriptCompaction(entries)?.anchor;
  if (anchor !== undefined)
    walkAncestry(byUuid.get(anchor), byUuid, walked, seen);
  return entries.filter(
    (entry) =>
      walked.has(entry) &&
      transcriptTypes.includes(entry.type) &&
      entry.isMeta !== true,
  );
}

function preservedMessages(
  metadata: JsonValue | undefined,
): Record<string, JsonValue> | undefined {
  if (typeof metadata !== "object" || metadata === null) return undefined;
  const preserved = (metadata as Record<string, JsonValue>)[
    "preservedMessages"
  ];
  return typeof preserved === "object" &&
    preserved !== null &&
    !Array.isArray(preserved)
    ? (preserved as Record<string, JsonValue>)
    : undefined;
}

function preservedUuids(metadata: JsonValue | undefined): readonly string[] {
  const named = preservedMessages(metadata)?.["uuids"];
  const listed: readonly JsonValue[] = Array.isArray(named) ? named : [];
  return listed.filter((uuid): uuid is string => typeof uuid === "string");
}

function anchorUuid(metadata: JsonValue | undefined): string | undefined {
  const named = preservedMessages(metadata)?.["anchorUuid"];
  return typeof named === "string" && named.length > 0 ? named : undefined;
}

export function sessionTranscriptCompaction(
  entries: readonly SessionStoreEntry[],
): SessionTranscriptCompaction | undefined {
  let boundary: SessionStoreEntry | undefined;
  for (const entry of entries)
    if (entry.type === "system" && entry.subtype === compactionSubtype)
      boundary = entry;
  if (boundary === undefined) return undefined;
  const anchor = anchorUuid(boundary.compactMetadata);
  return {
    boundary,
    preserved: preservedUuids(boundary.compactMetadata),
    ...(anchor === undefined ? {} : { anchor }),
  };
}

export function sessionTranscriptHeld(
  entries: readonly SessionStoreEntry[],
): readonly SessionStoreEntry[] {
  const chain = sessionTranscriptChain(entries);
  const compaction = sessionTranscriptCompaction(entries);
  if (compaction === undefined) return chain;
  const appendedAt = new Map<SessionStoreEntry, number>();
  entries.forEach((entry, index) => appendedAt.set(entry, index));
  const cut = appendedAt.get(compaction.boundary) ?? entries.length;
  const preserved = new Set(compaction.preserved);
  return chain.filter(
    (entry) =>
      (entry.uuid !== undefined && preserved.has(entry.uuid)) ||
      (appendedAt.get(entry) ?? -1) > cut,
  );
}

const compactionTriggers: Readonly<Record<string, RunCompactionTrigger>> = {
  auto: "Auto",
  manual: "Manual",
};

function metadataCount(
  metadata: JsonValue | undefined,
  field: string,
): number | undefined {
  if (typeof metadata !== "object" || metadata === null) return undefined;
  const value = (metadata as Record<string, JsonValue>)[field];
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
    ? value
    : undefined;
}

function metadataTrigger(
  metadata: JsonValue | undefined,
): RunCompactionTrigger | undefined {
  if (typeof metadata !== "object" || metadata === null) return undefined;
  const value = (metadata as Record<string, JsonValue>)["trigger"];
  return typeof value === "string" && Object.hasOwn(compactionTriggers, value)
    ? compactionTriggers[value]
    : undefined;
}

export function sessionTranscriptBoundaries(
  entries: readonly SessionStoreEntry[],
): readonly SessionTranscriptBoundary[] {
  return entries.flatMap((entry) => {
    if (
      entry.type !== "system" ||
      entry.subtype !== compactionSubtype ||
      entry.uuid === undefined
    )
      return [];
    const metadata = entry.compactMetadata;
    const trigger = metadataTrigger(metadata);
    const tokensBefore = metadataCount(metadata, "preTokens");
    const tokensAfter = metadataCount(metadata, "postTokens");
    return [
      {
        boundary: entry.uuid,
        ...(entry.timestamp === undefined ? {} : { at: entry.timestamp }),
        ...(trigger === undefined ? {} : { trigger }),
        ...(tokensBefore === undefined ? {} : { tokensBefore }),
        ...(tokensAfter === undefined ? {} : { tokensAfter }),
      },
    ];
  });
}
