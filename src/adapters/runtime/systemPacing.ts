import { setTimeout } from "node:timers/promises";

import type { RuntimePacing } from "../../interpreter/serviceRuntime.ts";

export const systemPacing: RuntimePacing = {
  wait: async (milliseconds, signal) => {
    try {
      await setTimeout(milliseconds, undefined, { signal });
    } catch (error: unknown) {
      if (!signal.aborted) throw error;
    }
  },
};
