import { textCodePointsCount, textUtf8Bytes, textWellFormed } from "./http.ts";
import {
  changeSummaryEffects,
  type ChangeSummaryEffect,
  type ChangeSummaryRule,
} from "./rosters.ts";

export const changeSummaryVersion = 1;

export const changeSummaryChangesMax = 1_024;

export const changeSummarySubjectCodePointsMax = 512;

export interface ChangeSummaryChange {
  readonly subject: string;
  readonly effect: ChangeSummaryEffect;
}

export interface ChangeSummary {
  readonly version: typeof changeSummaryVersion;
  readonly changes: readonly ChangeSummaryChange[];
}

export type ChangeSummaryRead =
  | { readonly read: "Read"; readonly summary: ChangeSummary }
  | { readonly read: "Unreadable"; readonly rule: ChangeSummaryRule };

const changeSummaryWidestCodePoint = "\u{10FFFF}";

const changeSummaryEffectWidest = changeSummaryEffects.reduce((widest, each) =>
  each.length > widest.length ? each : widest,
);

const changeSummaryChangeBytesMax = textUtf8Bytes(
  JSON.stringify({
    subject: changeSummaryWidestCodePoint.repeat(
      changeSummarySubjectCodePointsMax,
    ),
    effect: changeSummaryEffectWidest,
  }),
);

export const changeSummaryBytesMax =
  textUtf8Bytes(
    JSON.stringify({ version: changeSummaryVersion, changes: [] }),
  ) +
  changeSummaryChangesMax * changeSummaryChangeBytesMax +
  (changeSummaryChangesMax - 1);

const changeSummaryControlCharacter = /\p{Cc}/u;

function changeSummaryRecord(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function changeSummaryKeysKnown(
  record: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): boolean {
  return Object.keys(record).every((key) => keys.includes(key));
}

function changeSummarySubject(subject: unknown): subject is string {
  return (
    typeof subject === "string" &&
    subject.length > 0 &&
    textWellFormed(subject) &&
    textCodePointsCount(subject) <= changeSummarySubjectCodePointsMax &&
    !changeSummaryControlCharacter.test(subject)
  );
}

function changeSummaryEffect(effect: unknown): effect is ChangeSummaryEffect {
  return (
    typeof effect === "string" &&
    (changeSummaryEffects as readonly string[]).includes(effect)
  );
}

function changeSummaryChange(
  value: unknown,
): ChangeSummaryChange | ChangeSummaryRule {
  if (!changeSummaryRecord(value)) return "ShapeInvalid";
  if (!changeSummaryKeysKnown(value, ["subject", "effect"]))
    return "KeyUnknown";
  if (!("subject" in value) || !("effect" in value)) return "ShapeInvalid";
  const subject = value["subject"];
  const effect = value["effect"];
  if (!changeSummarySubject(subject)) return "SubjectInvalid";
  if (!changeSummaryEffect(effect)) return "EffectUnknown";
  return { subject, effect };
}

function changeSummaryChanges(
  value: unknown,
): readonly ChangeSummaryChange[] | ChangeSummaryRule {
  if (!changeSummaryRecord(value)) return "ShapeInvalid";
  if (!changeSummaryKeysKnown(value, ["version", "changes"]))
    return "KeyUnknown";
  if (value["version"] !== changeSummaryVersion) return "VersionUnknown";
  const listed = value["changes"];
  if (!Array.isArray(listed)) return "ShapeInvalid";
  if (listed.length > changeSummaryChangesMax) return "ChangesOverBound";
  const changes: ChangeSummaryChange[] = [];
  const pairs = new Set<string>();
  for (const each of listed as readonly unknown[]) {
    const change = changeSummaryChange(each);
    if (typeof change === "string") return change;
    const pair = JSON.stringify([change.subject, change.effect]);
    if (pairs.has(pair)) return "ChangeRepeated";
    pairs.add(pair);
    changes.push(change);
  }
  return changes;
}

function changeSummaryParsed(
  bytes: Uint8Array,
): { value: unknown } | undefined {
  try {
    return {
      value: JSON.parse(
        new TextDecoder("utf-8", { fatal: true }).decode(bytes),
      ) as unknown,
    };
  } catch {
    return undefined;
  }
}

export function changeSummaryRead(bytes: Uint8Array): ChangeSummaryRead {
  if (bytes.byteLength > changeSummaryBytesMax)
    return { read: "Unreadable", rule: "BytesOverBound" };
  const parsed = changeSummaryParsed(bytes);
  if (parsed === undefined) return { read: "Unreadable", rule: "NotJson" };
  const changes = changeSummaryChanges(parsed.value);
  if (typeof changes === "string") return { read: "Unreadable", rule: changes };
  if (changes.length > changeSummaryChangesMax)
    throw new Error("change summary: a read summary is past its bound");
  return { read: "Read", summary: { version: changeSummaryVersion, changes } };
}

function changeSummaryEffectDestructive(effect: ChangeSummaryEffect): boolean {
  return effect === "Delete" || effect === "Replace";
}

export function changeSummaryDestructiveChanges(
  summary: ChangeSummary,
): readonly ChangeSummaryChange[] {
  return summary.changes.filter((change) =>
    changeSummaryEffectDestructive(change.effect),
  );
}

export function changeSummaryDestructive(summary: ChangeSummary): boolean {
  return summary.changes.some((change) =>
    changeSummaryEffectDestructive(change.effect),
  );
}
