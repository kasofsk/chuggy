import { expect, test } from "vitest";

import { outputRenderers } from "../../../src/contract/rosters.ts";
import { copyTextEn } from "../app/copy/catalog.ts";
import { artifactPreviewOffer } from "../app/core/artifactPreview.ts";

test("an artifact no output declares is not offered a preview", () => {
  const offer = artifactPreviewOffer({ ordinal: 0, bytes: 12 });
  expect(offer.offer).toBe("Unpreviewable");
  if (offer.offer === "Unpreviewable")
    expect(copyTextEn(offer.note)).toBe("No preview");
});

test("an artifact whose output is undefined is treated the same way", () => {
  expect(
    artifactPreviewOffer({ ordinal: 1, bytes: 0, output: undefined }).offer,
  ).toBe("Unpreviewable");
});

test("every renderer the wire has is offered, carrying its own name", () => {
  for (const renderer of outputRenderers)
    expect(
      artifactPreviewOffer({ ordinal: 2, bytes: 4, output: { renderer } }),
    ).toEqual({ offer: "Previewable", renderer });
});
