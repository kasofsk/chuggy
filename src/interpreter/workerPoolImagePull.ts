import { textCodePointsCount } from "../contract/http.ts";
import { workerImageCharsMax } from "../contract/workerPool.ts";

export type WorkerPoolImageHosts = ReadonlyMap<string, string>;

export type WorkerPoolImagePull =
  | { readonly pull: "Base" }
  | {
      readonly pull: "Manifest" | "Blob";
      readonly repository: string;
      readonly digest: string;
    };

const workerPoolImageRepository =
  "[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*(?:/[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*)*";

const workerPoolImageDigest = "sha256:[0-9a-f]{64}";

const workerPoolImagePullAddress = new RegExp(
  `^/v2/(?:(?<repository>${workerPoolImageRepository})/(?<kind>manifests|blobs)/(?<digest>${workerPoolImageDigest}))?$`,
  "u",
);

const workerPoolImageReference = new RegExp(
  `^(?<host>[^/]+)/(?<repository>${workerPoolImageRepository})(?::[A-Za-z0-9_][A-Za-z0-9_.-]{0,127})?@(?<digest>${workerPoolImageDigest})$`,
  "u",
);

export function workerPoolImagePinned(image: string): boolean {
  return workerPoolImageReference.test(image);
}

const workerPoolImageHost =
  /^(?=[^.:]*[.:]|localhost(?::|$))[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*(?::[0-9]+)?$/u;

export function workerPoolImagePullRequested(
  method: string | undefined,
  address: string | undefined,
): WorkerPoolImagePull | undefined {
  if (method !== "GET" && method !== "HEAD") return undefined;
  const named = workerPoolImagePullAddress.exec(address ?? "")?.groups;
  if (named === undefined) return undefined;
  const { repository, kind, digest } = named;
  if (repository === undefined || digest === undefined) return { pull: "Base" };
  return {
    pull: kind === "manifests" ? "Manifest" : "Blob",
    repository,
    digest,
  };
}

export function workerPoolImagePullAllowed(
  pull: WorkerPoolImagePull,
  held: readonly string[],
  hosts: WorkerPoolImageHosts,
): boolean {
  if (pull.pull === "Base") return true;
  return held.some((image) => {
    const pinned = workerPoolImageReference.exec(image)?.groups;
    if (pinned?.["host"] === undefined || !hosts.has(pinned["host"]))
      return false;
    return pinned["repository"] === pull.repository;
  });
}

export function workerPoolImageHosted(
  image: string,
  hosts: WorkerPoolImageHosts,
): string {
  const slash = image.indexOf("/");
  const published = slash > 0 ? hosts.get(image.slice(0, slash)) : undefined;
  if (published === undefined) return image;
  const hosted = `${published}${image.slice(slash)}`;
  return textCodePointsCount(hosted) > workerImageCharsMax ? image : hosted;
}

export type WorkerPoolChatImageRead =
  | { readonly read: "Image"; readonly image: string | undefined }
  | { readonly read: "Refused"; readonly why: string };

export function workerPoolChatImageRead(
  text: string | undefined,
): WorkerPoolChatImageRead {
  if (text === undefined || text.length === 0)
    return { read: "Image", image: undefined };
  if (textCodePointsCount(text) > workerImageCharsMax)
    return {
      read: "Refused",
      why: `is longer than ${String(workerImageCharsMax)} characters`,
    };
  if (!workerPoolImagePinned(text))
    return {
      read: "Refused",
      why: "is not an image reference pinned by digest",
    };
  return { read: "Image", image: text };
}

export type WorkerPoolImageHostsRead =
  | { readonly read: "Hosts"; readonly hosts: WorkerPoolImageHosts }
  | { readonly read: "Refused"; readonly why: string };

export function workerPoolImageHostsRead(
  text: string | undefined,
): WorkerPoolImageHostsRead {
  if (text === undefined) return { read: "Hosts", hosts: new Map() };
  let document: unknown;
  try {
    document = JSON.parse(text);
  } catch {
    return { read: "Refused", why: "is not JSON" };
  }
  if (
    typeof document !== "object" ||
    document === null ||
    Array.isArray(document)
  )
    return { read: "Refused", why: "is not an object" };
  const hosts = new Map<string, string>();
  for (const [internal, published] of Object.entries(document)) {
    if (!workerPoolImageHost.test(internal))
      return { read: "Refused", why: `names ${internal}, which is no host` };
    if (typeof published !== "string" || !workerPoolImageHost.test(published))
      return { read: "Refused", why: `publishes ${internal} as no host` };
    hosts.set(internal, published);
  }
  return { read: "Hosts", hosts };
}
