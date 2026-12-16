/** One seeded walk of the frame; the walk is in `shellWalk.tsx`. */

import { vi } from "vitest";

import { walkSeeded } from "./shellWalk.tsx";

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsSettled(importOriginal),
);

vi.mock("@tanstack/react-router", async (importOriginal) =>
  (await import("./shellRouter.tsx")).routerWalked(importOriginal),
);

walkSeeded(2);
