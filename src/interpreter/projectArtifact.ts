import type { ArtifactDigest } from "./resultManifest.ts";
import { imageMediaTypes, type ImageMediaType } from "../contract/http.ts";
import type {
  ProjectArtifactId,
  ProjectArtifactPort,
} from "./finalizerPreparation.ts";
import type { Partition } from "./projectStore.ts";

const projectArtifactIdentitySeparator = ":";

export function projectArtifactIdentityText(
  mediaType: ImageMediaType,
  token: string,
): string {
  return `${mediaType}${projectArtifactIdentitySeparator}${token}`;
}

export function projectArtifactMediaTypeOf(
  artifact: ProjectArtifactId,
): ImageMediaType | undefined {
  const at = artifact.indexOf(projectArtifactIdentitySeparator);
  if (at === -1) return undefined;
  const candidate = artifact.slice(0, at);
  return imageMediaTypes.find((known) => known === candidate);
}

export interface ProjectArtifactMinting {
  mint(mediaType: ImageMediaType): ProjectArtifactId;
}

export type ProjectArtifactUploaded =
  | {
      readonly uploaded: "Artifact";
      readonly artifact: ProjectArtifactId;
      readonly digest: ArtifactDigest;
    }
  | { readonly uploaded: "NotAnImage" }
  | { readonly uploaded: "Unavailable"; readonly retryAfterSeconds: number };

export async function projectArtifactUploaded(
  minting: ProjectArtifactMinting,
  store: ProjectArtifactPort,
  partition: Partition,
  mediaType: string,
  content: Uint8Array,
): Promise<ProjectArtifactUploaded> {
  const admitted = imageMediaTypes.find((known) => known === mediaType);
  if (admitted === undefined) return { uploaded: "NotAnImage" };
  const artifact = minting.mint(admitted);
  const written = await store.writeArtifact({ partition, artifact, content });
  return written.written === "Artifact"
    ? { uploaded: "Artifact", artifact, digest: written.digest }
    : { uploaded: "Unavailable", retryAfterSeconds: written.retryAfterSeconds };
}

export type ProjectArtifactFetched =
  | {
      readonly fetched: "Content";
      readonly content: Uint8Array;
      readonly mediaType: ImageMediaType;
    }
  | { readonly fetched: "NotFound" }
  | { readonly fetched: "Unavailable"; readonly retryAfterSeconds: number };

export async function projectArtifactFetched(
  store: ProjectArtifactPort,
  partition: Partition,
  artifact: ProjectArtifactId,
): Promise<ProjectArtifactFetched> {
  const mediaType = projectArtifactMediaTypeOf(artifact);
  if (mediaType === undefined) return { fetched: "NotFound" };
  const read = await store.readArtifact({ partition, artifact });
  if (read.read === "Content") {
    return { fetched: "Content", content: read.content, mediaType };
  }
  return read.read === "Unavailable"
    ? { fetched: "Unavailable", retryAfterSeconds: read.retryAfterSeconds }
    : { fetched: "NotFound" };
}
