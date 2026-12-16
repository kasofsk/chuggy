import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { workerPodDocuments } from "./workerPodDocumentFixture.ts";

const goldenPath = new URL(
  "./kubernetesWorkerPodDocument.golden.json",
  import.meta.url,
);

test("one worker placement renders the document the golden pins, byte for byte", () => {
  assert.equal(
    JSON.stringify(workerPodDocuments()),
    JSON.stringify(JSON.parse(readFileSync(goldenPath, "utf8"))),
  );
});
