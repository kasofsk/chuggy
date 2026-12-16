import { expect } from "vitest";

export function styleless(): void {
  expect(document.querySelectorAll("style")).toHaveLength(0);
}
