import { beforeEach } from "vitest";

import { resizeObserverStubbed } from "./resizeObserver.ts";
import { screenCleanedEach } from "./screenHarness.tsx";
import { formHeld } from "./ticketFormDoubled.tsx";

export function formEachCase(): void {
  beforeEach(() => {
    resizeObserverStubbed();
    window.localStorage.clear();
    formHeld.left = [];
    formHeld.waiting = true;
  });
  screenCleanedEach();
}
