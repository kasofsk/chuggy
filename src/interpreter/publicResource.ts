declare const instantBrand: unique symbol;

export type PublicInstant = string & { readonly [instantBrand]: true };

export function asPublicInstant(value: string): PublicInstant {
  if (value.length === 0)
    throw new RangeError("public instant: a value is empty");
  return value as PublicInstant;
}
