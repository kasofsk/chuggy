import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { sessionPodDocuments } from "./sessionPodDocumentFixture.ts";

const goldenPath = new URL(
  "./kubernetesSessionPodDocument.golden.json",
  import.meta.url,
);

test("every combination of a session's two optional fields renders the documents the golden pins, byte for byte", () => {
  assert.equal(
    JSON.stringify(sessionPodDocuments()),
    JSON.stringify(JSON.parse(readFileSync(goldenPath, "utf8"))),
  );
});
