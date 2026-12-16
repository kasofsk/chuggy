import { constants } from "node:fs";
import { access, stat } from "node:fs/promises";

import type { RuntimePrecondition } from "../../interpreter/serviceRuntime.ts";

export function artifactRootPrecondition(root: string): RuntimePrecondition {
  return {
    name: "artifact-root-writable",
    check: async (signal) => {
      signal.throwIfAborted();
      const found = await stat(root);
      if (!found.isDirectory())
        return { met: "Refused", why: `${root} is not a directory` };
      signal.throwIfAborted();
      await access(root, constants.W_OK | constants.X_OK);
      return { met: "Met" };
    },
  };
}
