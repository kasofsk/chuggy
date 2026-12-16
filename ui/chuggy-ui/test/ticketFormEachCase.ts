/** Each case of a ticket form's screen, over the doubles `ticketFormDoubled.tsx`
 * holds. Apart from them because a `vi.mock` factory imports those, and a
 * factory that reached the screen harness would import the module it mocks. */

import { beforeEach } from "vitest";

import { resizeObserverStubbed } from "./resizeObserver.ts";
import { screenCleanedEach } from "./screenHarness.tsx";
import { formHeld } from "./ticketFormDoubled.tsx";

/** Each case over a stubbed observer and clear storage, its waits held and
 * nothing left for, with nothing it drew or stubbed left after it. */
export function formEachCase(): void {
  beforeEach(() => {
    resizeObserverStubbed();
    window.localStorage.clear();
    formHeld.left = [];
    formHeld.waiting = true;
  });
  screenCleanedEach();
}
