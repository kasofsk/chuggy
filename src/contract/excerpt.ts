/**
 * How another program's words are made fit for one printed line, which the
 * server's git adapter and the setup program both print: every secret the
 * caller knows and everything shaped like one redacted, flattened and bounded.
 *
 * This module imports nothing, because the setup program evaluates it before it
 * knows the Node under it can run anything else.
 */

/** What stands where a secret was. */
export const excerptRedacted = "[redacted]";

/** The most of another program's words one line carries. */
export const excerptCharsMax = 200;

/** A run of letters, digits, `-` and `_` too long to be a word, which is how a secret the caller was never told is written. */
const excerptSecretShaped = /[A-Za-z0-9_-]{24,}/gu;

/** Every control character, every character that only directs how others are drawn, and every space and line end of any kind. */
const excerptUnprinted = /[\p{Cc}\p{Cf}\s]+/gu;

/** Each secret named and each line of one, longest first, so a whole secret is replaced as one before its lines are. */
function excerptSecretParts(secrets: readonly string[]): readonly string[] {
  const parts = new Set(
    secrets.flatMap((secret) => [secret, ...secret.split(/\r\n|[\r\n]/u)]),
  );
  return [...parts]
    .filter((part) => part.trim() !== "")
    .sort((one, other) => other.length - one.length);
}

/** Text with each run of characters not printed as themselves made one plain space, and trimmed. */
export function excerptFlat(text: string): string {
  return text.replace(excerptUnprinted, " ").trim();
}

/** Text with each secret named, whole and line by line, and everything shaped like one redacted. */
export function excerptRedact(
  text: string,
  secrets: readonly string[],
): string {
  return excerptSecretParts(secrets)
    .reduce((kept, part) => kept.split(part).join(excerptRedacted), text)
    .replace(excerptSecretShaped, excerptRedacted);
}

/** How many characters a text holds, a character outside the basic plane being one. */
function excerptCodePointsCount(text: string): number {
  return [...text].length;
}

/** A line cut to the characters one line carries, and marked where it was cut. */
export function excerptBounded(line: string): string {
  return excerptCodePointsCount(line) <= excerptCharsMax
    ? line
    : `${[...line].slice(0, excerptCharsMax).join("")}…`;
}
