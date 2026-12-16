export function seededRandom(seed: number): () => number {
  let held = (seed + 0x6d_2b_79_f5) >>> 0;
  return () => {
    held = (held + 0x6d_2b_79_f5) >>> 0;
    let mixed = Math.imul(held ^ (held >>> 15), held | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 0x1_0000_0000;
  };
}
