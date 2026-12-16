import { afterAll } from "vitest";

const turn = globalThis.setTimeout;

afterAll(
  () =>
    new Promise<void>((resolve) => {
      turn(resolve, 0);
    }),
);
