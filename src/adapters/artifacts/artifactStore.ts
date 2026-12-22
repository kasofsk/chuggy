import { createHash, randomUUID } from "node:crypto";
import { constants } from "node:fs";
import {
  chmod,
  lstat,
  link,
  mkdir,
  open,
  realpath,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { dirname } from "node:path";

import {
  candidateBytesMax,
  candidateFilesMax,
  type CandidateFile,
} from "../../interpreter/finalizer.ts";
import type {
  HandoffContentPort,
  HandoffRead,
  HandoffRequest,
  ProjectArtifactPort,
  ProjectArtifactRead,
  ProjectArtifactReadRequest,
  ProjectArtifactWrite,
  ProjectArtifactWritten,
} from "../../interpreter/finalizerPreparation.ts";
import { outputPreviewBytesMax } from "../../contract/http.ts";
import type {
  OutputContentPort,
  OutputContentRead,
} from "../../interpreter/operationsView.ts";
import {
  asArtifactDigest,
  asArtifactPath,
  artifactPathRejection,
  type ArtifactFailure,
  type ArtifactRole,
  type ArtifactRow,
  type ArtifactSite,
  type ArtifactVerificationPort,
  type ArtifactsVerified,
  type ResultManifest,
} from "../../interpreter/resultManifest.ts";
import type {
  RunEvidenceContentPort,
  RunEvidenceContentRead,
  RunEvidenceObject,
} from "../../interpreter/runEvidence.ts";
import type {
  SessionStoreObject,
  SessionStoreRead,
  SessionStoreReadPort,
  SessionStoreStored,
  SessionStoreWritePort,
} from "../../interpreter/sessionStore.ts";
import type {
  WorkerArtifactStored,
  WorkerArtifactUploadPort,
} from "../../interpreter/workerPlane.ts";
import {
  artifactAttemptFile,
  artifactAttemptRoot,
  artifactOwnedFile,
  artifactProjectDirectory,
  artifactSessionFile,
  artifactSessionRoot,
  artifactWithinProject,
} from "./artifactKey.ts";

export interface ArtifactStoreOptions {
  readonly root: string;
  readonly readArtifactsMax?: number;
  readonly readBytesMax?: number;
  readonly writeBytesMax?: number;
  readonly unavailableRetrySecs?: number;
  readonly storedFileMode?: number;
}

export const artifactStoreDefaults = {
  readArtifactsMax: candidateFilesMax,
  readBytesMax: candidateBytesMax,
  writeBytesMax: 4_194_304,
  unavailableRetrySecs: 30,
  storedFileMode: 0o440,
} as const;

export type ArtifactStore = ArtifactVerificationPort &
  HandoffContentPort &
  ProjectArtifactPort &
  OutputContentPort &
  RunEvidenceContentPort &
  WorkerArtifactUploadPort &
  SessionStoreWritePort &
  SessionStoreReadPort;

const artifactStoreChunkBytes = 65_536;

const artifactStoreWritableBits = 0o222;

const artifactStoreReadFlags = constants.O_RDONLY | constants.O_NOFOLLOW;

interface ArtifactStoreState {
  readonly root: string;
  readonly readArtifactsMax: number;
  readonly readBytesMax: number;
  readonly writeBytesMax: number;
  readonly unavailableRetrySecs: number;
  readonly storedFileMode: number;
}

type ArtifactStoreEntry =
  | { readonly entry: "Object"; readonly bytes: number; readonly mode: number }
  | { readonly entry: "Rejected"; readonly failure: ArtifactFailure }
  | { readonly entry: "Unavailable" };

type ArtifactStoreConfirmed =
  | { readonly confirmed: "Object"; readonly content?: Uint8Array }
  | { readonly confirmed: "Rejected"; readonly failure: ArtifactFailure }
  | { readonly confirmed: "Unavailable" };

function artifactStoreMissing(refused: unknown): boolean {
  if (typeof refused !== "object" || refused === null) return false;
  const code = (refused as { code?: unknown }).code;
  return code === "ENOENT" || code === "ENOTDIR" || code === "ELOOP";
}

async function artifactStoreDirectoryRejection(
  projectDirectory: string,
  file: string,
): Promise<ArtifactStoreEntry | undefined> {
  try {
    const project = await realpath(projectDirectory);
    const directory = await realpath(dirname(file));
    return artifactWithinProject(project, directory)
      ? undefined
      : { entry: "Rejected", failure: "ForeignProject" };
  } catch (refused: unknown) {
    return artifactStoreMissing(refused)
      ? { entry: "Rejected", failure: "Missing" }
      : { entry: "Unavailable" };
  }
}

async function artifactStoreEntryOf(
  projectDirectory: string,
  file: string,
): Promise<ArtifactStoreEntry> {
  const outside = await artifactStoreDirectoryRejection(projectDirectory, file);
  if (outside !== undefined) return outside;
  try {
    const found = await lstat(file);
    if (!found.isFile()) {
      return { entry: "Rejected", failure: "NotDurable" };
    }
    return { entry: "Object", bytes: found.size, mode: found.mode };
  } catch (refused: unknown) {
    return artifactStoreMissing(refused)
      ? { entry: "Rejected", failure: "Missing" }
      : { entry: "Unavailable" };
  }
}

async function artifactStoreDigestOf(
  file: string,
  bytes: number,
): Promise<string | undefined> {
  const hash = createHash("sha256");
  const chunk = Buffer.allocUnsafe(artifactStoreChunkBytes);
  let handle;
  try {
    handle = await open(file, artifactStoreReadFlags);
    for (let read = 0; read < bytes;) {
      const drawn = await handle.read(chunk, 0, chunk.byteLength, read);
      if (drawn.bytesRead === 0) return undefined;
      hash.update(chunk.subarray(0, drawn.bytesRead));
      read += drawn.bytesRead;
    }
  } catch {
    return undefined;
  } finally {
    await handle?.close();
  }
  return hash.digest("hex");
}

async function artifactStoreBytesOf(file: string): Promise<Buffer | undefined> {
  let handle;
  try {
    handle = await open(file, artifactStoreReadFlags);
    return await handle.readFile();
  } catch {
    return undefined;
  } finally {
    await handle?.close();
  }
}

async function artifactStoreConfirm(
  projectDirectory: string,
  file: string | undefined,
  row: ArtifactRow,
  wanted: boolean,
): Promise<ArtifactStoreConfirmed> {
  if (file === undefined) {
    return { confirmed: "Rejected", failure: "ForeignProject" };
  }
  const entry = await artifactStoreEntryOf(projectDirectory, file);
  if (entry.entry === "Unavailable") return { confirmed: "Unavailable" };
  if (entry.entry === "Rejected") {
    return { confirmed: "Rejected", failure: entry.failure };
  }
  if (entry.bytes !== row.bytes) {
    return { confirmed: "Rejected", failure: "ByteCountMismatch" };
  }
  if ((entry.mode & artifactStoreWritableBits) !== 0) {
    return { confirmed: "Rejected", failure: "Mutable" };
  }
  if (!wanted) {
    const digest = await artifactStoreDigestOf(file, entry.bytes);
    if (digest === undefined) return { confirmed: "Unavailable" };
    return digest === row.digest
      ? { confirmed: "Object" }
      : { confirmed: "Rejected", failure: "DigestMismatch" };
  }
  const content = await artifactStoreBytesOf(file);
  if (content === undefined) return { confirmed: "Unavailable" };
  const digest = createHash("sha256").update(content).digest("hex");
  return digest === row.digest
    ? { confirmed: "Object", content }
    : { confirmed: "Rejected", failure: "DigestMismatch" };
}

async function artifactStoreVerify(
  own: ArtifactStoreState,
  manifest: ResultManifest,
): Promise<ArtifactsVerified> {
  const directory = artifactProjectDirectory(
    own.root,
    manifest.binding.partition.tenant,
    manifest.binding.partition.project,
  );
  const roles: readonly (readonly [ArtifactRole, readonly ArtifactRow[]])[] = [
    ["Handoff", manifest.handoffs],
    ["Diagnostic", manifest.diagnostics],
  ];
  for (const [role, rows] of roles) {
    for (const [index, row] of rows.entries()) {
      const at: ArtifactSite = { role, index };
      const confirmed = await artifactStoreConfirm(
        directory,
        artifactAttemptFile(
          directory,
          manifest.binding.execution,
          manifest.binding.attempt,
          row.path,
        ),
        row,
        false,
      );
      if (confirmed.confirmed === "Unavailable") {
        return {
          verified: "Unavailable",
          retryAfterSeconds: own.unavailableRetrySecs,
        };
      }
      if (confirmed.confirmed === "Rejected") {
        return { verified: "Rejected", failure: confirmed.failure, at };
      }
    }
  }
  return { verified: "Verified" };
}

function artifactStoreAssertRead(
  own: ArtifactStoreState,
  request: HandoffRequest,
): void {
  const artifacts = request.artifacts;
  if (artifacts.length > own.readArtifactsMax) {
    throw new RangeError(
      `artifact store: ${String(artifacts.length)} artifacts is past the most one read returns`,
    );
  }
  const bytes = artifacts.reduce((total, each) => total + each.bytes, 0);
  if (bytes > own.readBytesMax) {
    throw new RangeError(
      `artifact store: ${String(bytes)} bytes is past the most one read returns`,
    );
  }
}

async function artifactStoreRead(
  own: ArtifactStoreState,
  request: HandoffRequest,
): Promise<HandoffRead> {
  artifactStoreAssertRead(own, request);
  const directory = artifactProjectDirectory(
    own.root,
    request.partition.tenant,
    request.partition.project,
  );
  const files: CandidateFile[] = [];
  for (const [index, artifact] of request.artifacts.entries()) {
    const confirmed = await artifactStoreConfirm(
      directory,
      artifactAttemptFile(
        directory,
        artifact.execution,
        artifact.attempt,
        artifact.path,
      ),
      artifact,
      true,
    );
    if (confirmed.confirmed === "Unavailable") {
      return {
        read: "Unavailable",
        retryAfterSeconds: own.unavailableRetrySecs,
      };
    }
    if (confirmed.confirmed === "Rejected") {
      return {
        read: "Rejected",
        failure: confirmed.failure,
        at: { role: "Handoff", index },
      };
    }
    if (confirmed.content === undefined) {
      throw new Error("artifact store: a confirmed read carried no bytes");
    }
    files.push({ path: artifact.path, content: confirmed.content });
  }
  return { read: "Files", files };
}

async function artifactStoreDiscard(pending: string): Promise<void> {
  try {
    await rm(pending, { force: true });
  } catch {
    return;
  }
}

type ArtifactStoreCommitted =
  | { readonly stored: "Stored" }
  | { readonly stored: "Conflict" }
  | { readonly stored: "Unavailable"; readonly retryAfterSeconds: number };

async function artifactStoreCommitObject(
  own: ArtifactStoreState,
  directory: string,
  file: string,
  pending: string,
  content: Uint8Array,
): Promise<ArtifactStoreCommitted> {
  const existing = await artifactStoreEntryOf(directory, file);
  if (existing.entry === "Object") {
    if (existing.bytes !== content.byteLength) return { stored: "Conflict" };
    const expected = createHash("sha256").update(content).digest("hex");
    const digest = await artifactStoreDigestOf(file, existing.bytes);
    return digest === expected ? { stored: "Stored" } : { stored: "Conflict" };
  }
  if (existing.entry === "Rejected" && existing.failure !== "Missing")
    return { stored: "Conflict" };
  if (existing.entry === "Unavailable")
    return {
      stored: "Unavailable",
      retryAfterSeconds: own.unavailableRetrySecs,
    };
  await link(pending, file);
  return { stored: "Stored" };
}

async function artifactStoreWrite(
  own: ArtifactStoreState,
  write: ProjectArtifactWrite,
): Promise<ProjectArtifactWritten> {
  if (write.content.byteLength > own.writeBytesMax) {
    throw new RangeError(
      `artifact store: ${String(write.content.byteLength)} bytes is past the most one artifact is`,
    );
  }
  const directory = artifactProjectDirectory(
    own.root,
    write.partition.tenant,
    write.partition.project,
  );
  const file = artifactOwnedFile(directory, write.artifact);
  const pending = `${file}.${randomUUID()}`;
  const unavailable = {
    written: "Unavailable",
    retryAfterSeconds: own.unavailableRetrySecs,
  } as const;
  try {
    await mkdir(dirname(file), { recursive: true });
    if (
      (await artifactStoreDirectoryRejection(directory, file)) !== undefined
    ) {
      return unavailable;
    }
    await writeFile(pending, write.content, {
      mode: own.storedFileMode,
      flag: constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
    });
    await chmod(pending, own.storedFileMode);
    await rename(pending, file);
  } catch {
    await artifactStoreDiscard(pending);
    return unavailable;
  }
  return {
    written: "Artifact",
    digest: asArtifactDigest(
      createHash("sha256").update(write.content).digest("hex"),
    ),
  };
}

async function artifactStoreReadOwned(
  own: ArtifactStoreState,
  request: ProjectArtifactReadRequest,
): Promise<ProjectArtifactRead> {
  const directory = artifactProjectDirectory(
    own.root,
    request.partition.tenant,
    request.partition.project,
  );
  const file = artifactOwnedFile(directory, request.artifact);
  const entry = await artifactStoreEntryOf(directory, file);
  if (entry.entry === "Unavailable") {
    return { read: "Unavailable", retryAfterSeconds: own.unavailableRetrySecs };
  }
  if (entry.entry === "Rejected") return { read: "NotFound" };
  const content = await artifactStoreBytesOf(file);
  if (content === undefined) {
    return { read: "Unavailable", retryAfterSeconds: own.unavailableRetrySecs };
  }
  return { read: "Content", content };
}

async function artifactStoreLanded(
  own: ArtifactStoreState,
  directory: string,
  file: string,
  pendingDirectory: string,
  content: Uint8Array,
): Promise<ArtifactStoreCommitted> {
  const pending = `${pendingDirectory}/${randomUUID()}`;
  const unavailable = {
    stored: "Unavailable",
    retryAfterSeconds: own.unavailableRetrySecs,
  } as const;
  try {
    await mkdir(dirname(file), { recursive: true });
    await mkdir(pendingDirectory, { recursive: true });
    if ((await artifactStoreDirectoryRejection(directory, file)) !== undefined)
      return unavailable;
    await writeFile(pending, content, {
      mode: own.storedFileMode,
      flag: constants.O_WRONLY | constants.O_CREAT | constants.O_EXCL,
    });
    await chmod(pending, own.storedFileMode);
    return await artifactStoreCommitObject(
      own,
      directory,
      file,
      pending,
      content,
    );
  } catch (refused: unknown) {
    return typeof refused === "object" &&
      refused !== null &&
      (refused as { code?: unknown }).code === "EEXIST"
      ? artifactStoreCommitObject(own, directory, file, pending, content)
      : unavailable;
  } finally {
    await artifactStoreDiscard(pending);
  }
}

async function artifactStoreAttemptWrite(
  own: ArtifactStoreState,
  input: Parameters<WorkerArtifactUploadPort["store"]>[0],
): Promise<WorkerArtifactStored> {
  if (input.content.byteLength > own.writeBytesMax)
    return { stored: "Refused", reason: "QuotaExceeded" };
  const directory = artifactProjectDirectory(
    own.root,
    input.authority.partition.tenant,
    input.authority.partition.project,
  );
  if (artifactPathRejection(input.path) !== undefined)
    return { stored: "Refused", reason: "InvalidPath" };
  const path = asArtifactPath(input.path);
  const file = artifactAttemptFile(
    directory,
    input.authority.execution,
    input.authority.attempt,
    path,
  );
  if (file === undefined) return { stored: "Refused", reason: "InvalidPath" };
  const attemptDirectory = artifactAttemptRoot(
    directory,
    input.authority.execution,
    input.authority.attempt,
  );
  return artifactStoreLanded(
    own,
    directory,
    file,
    `${attemptDirectory}.upload-pending`,
    input.content,
  );
}

async function artifactStoreSessionWrite(
  own: ArtifactStoreState,
  input: SessionStoreObject & { readonly content: Uint8Array },
): Promise<SessionStoreStored> {
  if (input.content.byteLength > own.writeBytesMax)
    return { stored: "Refused", reason: "QuotaExceeded" };
  const directory = artifactProjectDirectory(
    own.root,
    input.partition.tenant,
    input.partition.project,
  );
  const file = artifactSessionFile(
    directory,
    input.session,
    input.stream,
    input.batch,
  );
  return artifactStoreLanded(
    own,
    directory,
    file,
    `${artifactSessionRoot(directory, input.session, input.stream)}.upload-pending`,
    input.content,
  );
}

async function artifactStoreSessionRead(
  own: ArtifactStoreState,
  object: SessionStoreObject,
): Promise<SessionStoreRead> {
  const directory = artifactProjectDirectory(
    own.root,
    object.partition.tenant,
    object.partition.project,
  );
  const file = artifactSessionFile(
    directory,
    object.session,
    object.stream,
    object.batch,
  );
  const entry = await artifactStoreEntryOf(directory, file);
  if (entry.entry === "Unavailable")
    return artifactStoreCharacters(own, { confirmed: "Unavailable" });
  if (entry.entry === "Rejected")
    return artifactStoreCharacters(own, {
      confirmed: "Rejected",
      failure: entry.failure,
    });
  const content = await artifactStoreBytesOf(file);
  return artifactStoreCharacters(
    own,
    content === undefined
      ? { confirmed: "Unavailable" }
      : { confirmed: "Object", content },
  );
}

async function artifactStoreOutput(
  own: ArtifactStoreState,
  input: Parameters<OutputContentPort["read"]>[0],
): Promise<OutputContentRead> {
  const output = input.artifact.output;
  if (output === undefined) return { read: "NotFound" };
  if (input.artifact.bytes > outputPreviewBytesMax)
    return { read: "TooLarge", bytes: input.artifact.bytes };
  const directory = artifactProjectDirectory(
    own.root,
    input.partition.tenant,
    input.partition.project,
  );
  const confirmed = await artifactStoreConfirm(
    directory,
    artifactAttemptFile(
      directory,
      input.execution,
      input.attempt,
      input.artifact.path,
    ),
    input.artifact,
    true,
  );
  if (output.renderer === "Image") {
    const drawn = artifactStoreBytesRead(own, confirmed);
    return drawn.read === "Content"
      ? {
          read: "Content",
          mediaType: output.mediaType,
          renderer: output.renderer,
          encoding: "Base64",
          content: Buffer.from(drawn.content).toString("base64"),
          ...(output.schema === undefined ? {} : { schema: output.schema }),
        }
      : drawn;
  }
  const drawn = artifactStoreCharacters(own, confirmed);
  return drawn.read === "Content"
    ? {
        read: "Content",
        mediaType: output.mediaType,
        renderer: output.renderer,
        encoding: "Utf8",
        content: drawn.content,
        ...(output.schema === undefined ? {} : { schema: output.schema }),
      }
    : drawn;
}

type ArtifactStoreBytesRead =
  | { readonly read: "Content"; readonly content: Uint8Array }
  | { readonly read: "NotFound" }
  | { readonly read: "Unavailable"; readonly retryAfterSeconds: number }
  | { readonly read: "Corrupt" };

function artifactStoreBytesRead(
  own: ArtifactStoreState,
  confirmed: ArtifactStoreConfirmed,
): ArtifactStoreBytesRead {
  if (confirmed.confirmed === "Unavailable")
    return { read: "Unavailable", retryAfterSeconds: own.unavailableRetrySecs };
  if (confirmed.confirmed === "Rejected")
    return confirmed.failure === "Missing" ||
      confirmed.failure === "ForeignProject"
      ? { read: "NotFound" }
      : { read: "Corrupt" };
  if (confirmed.content === undefined) return { read: "Corrupt" };
  return { read: "Content", content: confirmed.content };
}

function artifactStoreCharacters(
  own: ArtifactStoreState,
  confirmed: ArtifactStoreConfirmed,
): RunEvidenceContentRead {
  const drawn = artifactStoreBytesRead(own, confirmed);
  if (drawn.read !== "Content") return drawn;
  try {
    return {
      read: "Content",
      content: new TextDecoder("utf-8", { fatal: true }).decode(drawn.content),
    };
  } catch {
    return { read: "Corrupt" };
  }
}

async function artifactStoreEvidence(
  own: ArtifactStoreState,
  object: RunEvidenceObject,
): Promise<RunEvidenceContentRead> {
  const directory = artifactProjectDirectory(
    own.root,
    object.partition.tenant,
    object.partition.project,
  );
  return artifactStoreCharacters(
    own,
    await artifactStoreConfirm(
      directory,
      artifactAttemptFile(
        directory,
        object.execution,
        object.attempt,
        object.path,
      ),
      { path: object.path, digest: object.digest, bytes: object.bytes },
      true,
    ),
  );
}

export function artifactStore(options: ArtifactStoreOptions): ArtifactStore {
  const own: ArtifactStoreState = {
    root: options.root,
    readArtifactsMax:
      options.readArtifactsMax ?? artifactStoreDefaults.readArtifactsMax,
    readBytesMax: options.readBytesMax ?? artifactStoreDefaults.readBytesMax,
    writeBytesMax: options.writeBytesMax ?? artifactStoreDefaults.writeBytesMax,
    unavailableRetrySecs:
      options.unavailableRetrySecs ??
      artifactStoreDefaults.unavailableRetrySecs,
    storedFileMode:
      options.storedFileMode ?? artifactStoreDefaults.storedFileMode,
  };
  for (const [name, bound] of [
    ["readArtifactsMax", own.readArtifactsMax],
    ["readBytesMax", own.readBytesMax],
    ["writeBytesMax", own.writeBytesMax],
    ["unavailableRetrySecs", own.unavailableRetrySecs],
  ] as const) {
    if (!Number.isSafeInteger(bound) || bound <= 0) {
      throw new RangeError(
        `artifact store: ${name} must be a positive safe integer`,
      );
    }
  }
  if ((own.storedFileMode & artifactStoreWritableBits) !== 0) {
    throw new RangeError(
      "artifact store: a stored object may not be written after it is stored",
    );
  }
  return {
    verifyManifest: (manifest) => artifactStoreVerify(own, manifest),
    readHandoff: (request) => artifactStoreRead(own, request),
    writeArtifact: (write) => artifactStoreWrite(own, write),
    readArtifact: (request) => artifactStoreReadOwned(own, request),
    store: (input) => artifactStoreAttemptWrite(own, input),
    read: (input) => artifactStoreOutput(own, input),
    readEvidence: (object) => artifactStoreEvidence(own, object),
    storeBatch: (input) => artifactStoreSessionWrite(own, input),
    readBatch: (object) => artifactStoreSessionRead(own, object),
  };
}
