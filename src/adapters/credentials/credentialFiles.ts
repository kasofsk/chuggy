import { open } from "node:fs/promises";

import {
  asForgeCredential,
  type ForgeCredential,
  type ForgeCredentialPort,
} from "../../interpreter/changeProposal.ts";
import {
  asRepositoryCredential,
  type CredentialResolved,
  type RepositoryCredential,
  type RepositoryCredentialPort,
} from "../../interpreter/finalizer.ts";
import type {
  ForgeBindingFile,
  RepositoryCredentialFile,
} from "../../interpreter/finalizerSettings.ts";
import {
  runtimePreconditionAnswer,
  type RuntimePrecondition,
} from "../../interpreter/serviceRuntime.ts";

export interface CredentialFilesOptions {
  readonly sources: readonly RepositoryCredentialFile[];
  readonly credentialBytesMax?: number;
}

export interface ForgeCredentialFilesOptions {
  readonly bindings: readonly ForgeBindingFile[];
  readonly credentialBytesMax?: number;
}

type CredentialFileResolved<Credential> =
  | { readonly resolved: "Credential"; readonly credential: Credential }
  | { readonly resolved: "Denied" }
  | { readonly resolved: "Unavailable" };

export const credentialFilesDefaults = { credentialBytesMax: 4_096 } as const;

interface CredentialFilesState<Credential> {
  readonly paths: ReadonlyMap<string, string>;
  readonly credentialBytesMax: number;
  readonly brand: (value: string) => Credential;
}

function credentialFilesIdentity(
  repository: string,
  credentialReference: string | undefined,
): string {
  return JSON.stringify([repository, credentialReference ?? repository]);
}

async function credentialFilesRead<Credential>(
  path: string,
  bytesMax: number,
  brand: (value: string) => Credential,
): Promise<CredentialFileResolved<Credential>> {
  const handle = await open(path, "r").catch(() => undefined);
  if (handle === undefined) return { resolved: "Unavailable" };
  try {
    const buffer = Buffer.alloc(bytesMax + 1);
    const read = await handle.read(buffer, 0, buffer.length, 0);
    if (read.bytesRead > bytesMax) return { resolved: "Unavailable" };
    const value = buffer.subarray(0, read.bytesRead).toString("utf8").trim();
    return { resolved: "Credential", credential: brand(value) };
  } catch {
    return { resolved: "Unavailable" };
  } finally {
    await handle.close().catch(() => undefined);
  }
}

function credentialFilesState(
  options: CredentialFilesOptions,
): CredentialFilesState<RepositoryCredential> {
  const paths = new Map<string, string>();
  for (const source of options.sources) {
    const identity = credentialFilesIdentity(
      source.repository,
      source.credentialReference,
    );
    if (paths.has(identity))
      throw new RangeError(
        source.credentialReference === undefined
          ? "repository credentials: a repository names two files"
          : "repository credentials: a credential names two files",
      );
    paths.set(identity, source.path);
  }
  return {
    paths,
    credentialBytesMax:
      options.credentialBytesMax ?? credentialFilesDefaults.credentialBytesMax,
    brand: asRepositoryCredential,
  };
}

export function credentialFiles(
  options: CredentialFilesOptions,
): RepositoryCredentialPort {
  const own = credentialFilesState(options);
  return {
    credential: (repository): Promise<CredentialResolved> => {
      const path = own.paths.get(
        credentialFilesIdentity(
          repository.repository,
          repository.credentialReference,
        ),
      );
      if (path === undefined) return Promise.resolve({ resolved: "Denied" });
      return credentialFilesRead(path, own.credentialBytesMax, own.brand);
    },
  };
}

function forgeCredentialFilesState(
  options: ForgeCredentialFilesOptions,
): CredentialFilesState<ForgeCredential> {
  const paths = new Map<string, string>();
  for (const binding of options.bindings) {
    if (binding.path === undefined) continue;
    const named = paths.get(binding.credentialReference);
    if (named !== undefined && named !== binding.path)
      throw new RangeError("forge credentials: a credential names two files");
    paths.set(binding.credentialReference, binding.path);
  }
  return {
    paths,
    credentialBytesMax:
      options.credentialBytesMax ?? credentialFilesDefaults.credentialBytesMax,
    brand: asForgeCredential,
  };
}

export function forgeCredentialFiles(
  options: ForgeCredentialFilesOptions,
): ForgeCredentialPort {
  const own = forgeCredentialFilesState(options);
  return {
    credential: (request) => {
      const path = own.paths.get(request.binding.credential);
      if (path === undefined) return Promise.resolve({ resolved: "Denied" });
      return credentialFilesRead(path, own.credentialBytesMax, own.brand);
    },
  };
}

async function credentialFilesReadable<Credential>(
  own: CredentialFilesState<Credential>,
  signal: AbortSignal,
): Promise<boolean> {
  for (const path of own.paths.values()) {
    signal.throwIfAborted();
    const resolved = await credentialFilesRead(
      path,
      own.credentialBytesMax,
      own.brand,
    );
    if (resolved.resolved !== "Credential") return false;
  }
  return true;
}

export function credentialFilesPrecondition(
  options: CredentialFilesOptions,
): RuntimePrecondition {
  const own = credentialFilesState(options);
  return {
    name: "repository-credentials-available",
    check: async (signal) =>
      runtimePreconditionAnswer(
        await credentialFilesReadable(own, signal),
        "a repository credential this deployment names is not readable",
      ),
  };
}

export function forgeCredentialFilesPrecondition(
  options: ForgeCredentialFilesOptions,
): RuntimePrecondition {
  const own = forgeCredentialFilesState(options);
  return {
    name: "forge-credentials-available",
    check: async (signal) =>
      runtimePreconditionAnswer(
        await credentialFilesReadable(own, signal),
        "a forge credential this deployment names is not readable",
      ),
  };
}
