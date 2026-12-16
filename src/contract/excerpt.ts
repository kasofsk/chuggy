export const excerptRedacted = "[redacted]";

export const excerptCharsMax = 200;

const excerptSecretShaped = /[A-Za-z0-9_-]{24,}/gu;

const excerptUnprinted = /[\p{Cc}\p{Cf}\s]+/gu;

function excerptSecretParts(secrets: readonly string[]): readonly string[] {
  const parts = new Set(
    secrets.flatMap((secret) => [secret, ...secret.split(/\r\n|[\r\n]/u)]),
  );
  return [...parts]
    .filter((part) => part.trim() !== "")
    .sort((one, other) => other.length - one.length);
}

export function excerptFlat(text: string): string {
  return text.replace(excerptUnprinted, " ").trim();
}

export function excerptRedact(
  text: string,
  secrets: readonly string[],
): string {
  return excerptSecretParts(secrets)
    .reduce((kept, part) => kept.split(part).join(excerptRedacted), text)
    .replace(excerptSecretShaped, excerptRedacted);
}

function excerptCodePointsCount(text: string): number {
  return [...text].length;
}

export function excerptBounded(line: string): string {
  return excerptCodePointsCount(line) <= excerptCharsMax
    ? line
    : `${[...line].slice(0, excerptCharsMax).join("")}…`;
}
