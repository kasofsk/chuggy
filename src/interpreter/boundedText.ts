import { boundedTextRefusal } from "../contract/http.ts";

export function asBoundedText(
  value: string,
  what: string,
  charsMax: number,
): string {
  const refusal = boundedTextRefusal(value, charsMax);
  if (refusal === undefined) return value;
  switch (refusal.refused) {
    case "Empty":
      throw new RangeError(`${what}: a value is empty`);
    case "Unpaired":
      throw new RangeError(
        `${what}: an unpaired surrogate is not a value a digest can separate`,
      );
    case "Nul":
      throw new RangeError(`${what}: a NUL is not a value a stored row holds`);
    case "TooLong":
      throw new RangeError(
        `${what}: ${String(refusal.chars)} characters is past the ${String(charsMax)} a stored row holds`,
      );
  }
}
