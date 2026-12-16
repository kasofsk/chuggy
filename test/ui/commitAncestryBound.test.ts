import assert from "node:assert/strict";
import test from "node:test";

import { gitCommitAncestryDefaults } from "../../src/adapters/git/gitCommitAncestry.ts";
import { apiTimeoutMsDefault } from "../../ui/chuggy-ui/app/core/apiRequest.ts";

test("the ancestry adapter answers an asker before the console gives up on the read", () => {
  assert.ok(
    gitCommitAncestryDefaults.answerTimeoutSecsMax * 1000 < apiTimeoutMsDefault,
  );
});
