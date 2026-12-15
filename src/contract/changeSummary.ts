/**
 * The change summary: a small document the job that plans a change hands back
 * beside the plan, saying what the change would create, update, delete or
 * replace. Nothing in it belongs to one tool; a subject is whatever names the
 * thing changed, written by a helper outside this tree.
 *
 * THE READER IS TOTAL AND ANSWERS ALL OR NOTHING. Bytes are a summary or
 * `Unreadable` with the first rule they fail, never part of a document.
 *
 * THE SIZE IS REFUSED BEFORE THE PARSE. `changeSummaryBytesMax` is the largest
 * summary the other bounds admit, written as compact JSON, which is what the
 * published prose tells a helper to write; it is derived from those bounds, so
 * moving one moves it.
 */

import { textCodePointsCount, textUtf8Bytes, textWellFormed } from "./http.ts";
import {
  changeSummaryEffects,
  type ChangeSummaryEffect,
  type ChangeSummaryRule,
} from "./rosters.ts";

/** The one document version this tree reads. */
export const changeSummaryVersion = 1;

/** The most changes one summary holds. */
export const changeSummaryChangesMax = 1_024;

/** The most code points one subject holds. */
export const changeSummarySubjectCodePointsMax = 512;

/** One thing a change does: its subject, and what it does to it. */
export interface ChangeSummaryChange {
  readonly subject: string;
  readonly effect: ChangeSummaryEffect;
}

/** A summary as it was read, its changes in document order. */
export interface ChangeSummary {
  readonly version: typeof changeSummaryVersion;
  readonly changes: readonly ChangeSummaryChange[];
}

/** What reading one summary's bytes found. */
export type ChangeSummaryRead =
  | { readonly read: "Read"; readonly summary: ChangeSummary }
  | { readonly read: "Unreadable"; readonly rule: ChangeSummaryRule };

/**
 * A code point compact JSON writes at its widest: four bytes of UTF-8 outside
 * the basic plane, where a quote or a backslash escapes to two and a control
 * character, which escapes wider, is refused.
 */
const changeSummaryWidestCodePoint = "\u{10FFFF}";

/** The longest effect, written as a summary writes it. */
const changeSummaryEffectWidest = changeSummaryEffects.reduce((widest, each) =>
  each.length > widest.length ? each : widest,
);

/** What the largest change weighs as compact JSON. */
const changeSummaryChangeBytesMax = textUtf8Bytes(
  JSON.stringify({
    subject: changeSummaryWidestCodePoint.repeat(
      changeSummarySubjectCodePointsMax,
    ),
    effect: changeSummaryEffectWidest,
  }),
);

/** The largest summary the bounds admit, as compact JSON: its envelope, every change at its largest, and the commas between them. */
export const changeSummaryBytesMax =
  textUtf8Bytes(
    JSON.stringify({ version: changeSummaryVersion, changes: [] }),
  ) +
  changeSummaryChangesMax * changeSummaryChangeBytesMax +
  (changeSummaryChangesMax - 1);

/** A character no subject carries. */
const changeSummaryControlCharacter = /\p{Cc}/u;

/** A JSON object, as opposed to an array, a scalar or null. */
function changeSummaryRecord(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Whether `record` holds no key outside `keys`. */
function changeSummaryKeysKnown(
  record: Readonly<Record<string, unknown>>,
  keys: readonly string[],
): boolean {
  return Object.keys(record).every((key) => keys.includes(key));
}

/** Whether a subject is well formed, 1 to its bound in code points, and free of control characters. */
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

/** One change, or the rule it fails. */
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

/** The changes a parsed document holds, or the first rule it fails. */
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

/** The bytes as JSON, or nothing where they are not UTF-8 or not JSON. */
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

/** Reads one summary's bytes, refusing on their size before parsing them. */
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

/** Whether an effect destroys what its subject was: a `Delete` or a `Replace`. */
function changeSummaryEffectDestructive(effect: ChangeSummaryEffect): boolean {
  return effect === "Delete" || effect === "Replace";
}

/** The changes of `summary` that delete or replace their subject, in document order. */
export function changeSummaryDestructiveChanges(
  summary: ChangeSummary,
): readonly ChangeSummaryChange[] {
  return summary.changes.filter((change) =>
    changeSummaryEffectDestructive(change.effect),
  );
}

/** Whether `summary` holds a `Delete` or a `Replace`. */
export function changeSummaryDestructive(summary: ChangeSummary): boolean {
  return summary.changes.some((change) =>
    changeSummaryEffectDestructive(change.effect),
  );
}
