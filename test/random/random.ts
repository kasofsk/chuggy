export interface Random {
  below(bound: number): number;
  coin(): boolean;
}

export function randomOf(seed: number): Random {
  if (!Number.isSafeInteger(seed) || seed < 0) {
    throw new RangeError(`random: ${String(seed)} is not a usable seed`);
  }
  let state = seed >>> 0;
  const next = (): number => {
    state = (state + 0x6d2b79f5) >>> 0;
    let word = state;
    word = Math.imul(word ^ (word >>> 15), word | 1);
    word ^= word + Math.imul(word ^ (word >>> 7), word | 61);
    return (word ^ (word >>> 14)) >>> 0;
  };
  return {
    below(bound: number): number {
      if (!Number.isSafeInteger(bound) || bound < 1) {
        throw new RangeError(`random: an empty draw set has no pick to make`);
      }
      return Math.floor((next() / 2 ** 32) * bound);
    },
    coin(): boolean {
      return (next() & 1) === 1;
    },
  };
}

export function pickFrom<T>(random: Random, items: readonly T[]): T {
  const picked = items[random.below(items.length)];
  if (picked === undefined) {
    throw new RangeError("random: the pick fell outside its own set");
  }
  return picked;
}

export function subsetFrom<T>(random: Random, items: readonly T[]): T[] {
  return items.filter(() => random.coin());
}
