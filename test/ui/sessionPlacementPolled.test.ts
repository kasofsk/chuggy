import assert from "node:assert/strict";
import test from "node:test";

import { sessionRunnerPolledSecsMax } from "../../src/interpreter/sessionPlacement.ts";
import { sessionPlacementPolledMs } from "../../ui/chuggy-ui/app/core/sessionRunners.ts";

const sessionPlacementReadsPerWindowMin = 4;

test("the console reads a project's session placement several times inside a runner's liveness window", () => {
  assert.ok(sessionPlacementPolledMs > 0);
  assert.ok(
    sessionPlacementPolledMs * sessionPlacementReadsPerWindowMin <=
      sessionRunnerPolledSecsMax * 1000,
  );
});
