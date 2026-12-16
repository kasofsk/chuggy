import { createHash } from "node:crypto";
import { resolve, sep } from "node:path";

import { sessionStoreBatchesMax } from "../../contract/http.ts";
import {
  artifactPathRejection,
  type ArtifactPath,
} from "../../interpreter/resultManifest.ts";

const artifactAttemptDirectory = "attempt";

const artifactOwnedDirectory = "artifact";

const artifactSessionDirectory = "session";

export function artifactKeyOf(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

export function artifactProjectDirectory(
  root: string,
  tenant: string,
  project: string,
): string {
  return resolve(root, artifactKeyOf(tenant), artifactKeyOf(project));
}

export function artifactOwnedFile(
  projectDirectory: string,
  artifact: string,
): string {
  return resolve(
    projectDirectory,
    artifactOwnedDirectory,
    artifactKeyOf(artifact),
  );
}

export function artifactWithinProject(
  projectDirectory: string,
  file: string,
): boolean {
  return file.startsWith(`${projectDirectory}${sep}`);
}

export function artifactAttemptFile(
  projectDirectory: string,
  execution: string,
  attempt: string,
  path: ArtifactPath,
): string | undefined {
  if (artifactPathRejection(path) !== undefined) return undefined;
  const file = resolve(
    projectDirectory,
    artifactAttemptDirectory,
    artifactKeyOf(execution),
    artifactKeyOf(attempt),
    path,
  );
  return artifactWithinProject(projectDirectory, file) ? file : undefined;
}

export function artifactSessionRoot(
  projectDirectory: string,
  session: string,
  stream: string,
): string {
  return resolve(
    projectDirectory,
    artifactSessionDirectory,
    artifactKeyOf(session),
    artifactKeyOf(stream),
  );
}

export function artifactSessionFile(
  projectDirectory: string,
  session: string,
  stream: string,
  batch: number,
): string {
  if (
    !Number.isSafeInteger(batch) ||
    batch < 1 ||
    batch > sessionStoreBatchesMax
  )
    throw new RangeError("a store batch is outside the session's bound");
  return resolve(
    artifactSessionRoot(projectDirectory, session, stream),
    `${String(batch)}.jsonl`,
  );
}

export function artifactAttemptRoot(
  projectDirectory: string,
  execution: string,
  attempt: string,
): string {
  return resolve(
    projectDirectory,
    artifactAttemptDirectory,
    artifactKeyOf(execution),
    artifactKeyOf(attempt),
  );
}
