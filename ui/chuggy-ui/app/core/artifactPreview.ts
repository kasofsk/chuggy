import type { OutputRenderer } from "../../../../src/contract/rosters.ts";
import type { Copy } from "./copy.ts";

export interface PreviewableArtifact {
  readonly ordinal: number;
  readonly bytes: number;
  readonly output?: { readonly renderer: OutputRenderer } | undefined;
}

export type ArtifactPreviewOffer =
  | { readonly offer: "Previewable"; readonly renderer: OutputRenderer }
  | { readonly offer: "Unpreviewable"; readonly note: Copy };

export function artifactPreviewOffer(
  artifact: PreviewableArtifact,
): ArtifactPreviewOffer {
  const output = artifact.output;
  if (output === undefined)
    return {
      offer: "Unpreviewable",
      note: { id: "ticket-artifact-no-preview" },
    };
  return { offer: "Previewable", renderer: output.renderer };
}

export function artifactPreviewJson(content: string): string {
  try {
    return JSON.stringify(JSON.parse(content), null, 2);
  } catch {
    return content;
  }
}
