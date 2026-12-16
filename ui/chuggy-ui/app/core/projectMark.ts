export const projectMarkTints = 6;

export const projectMarkSizes = ["sm", "md"] as const;
export type ProjectMarkSize = (typeof projectMarkSizes)[number];

export function projectMarkInitial(name: string): string {
  const characters = [...name.trim()];
  const lettered = characters.find((character) =>
    /[\p{L}\p{N}]/u.test(character),
  );
  return (lettered ?? characters[0] ?? "").toLocaleUpperCase();
}

export function projectMarkTint(name: string): number {
  let hash = 0;
  for (const character of name)
    hash = (hash * 31 + (character.codePointAt(0) ?? 0)) % 2_147_483_647;
  return (hash % projectMarkTints) + 1;
}
