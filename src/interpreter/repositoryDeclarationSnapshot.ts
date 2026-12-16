import type { GitObjectId, RepositoryBinding } from "./finalizer.ts";
import type { RepositoryDeclarationFile } from "../contract/repositoryDeclaration.ts";
import type { RepositoryReadEvidence } from "./repositoryReadEvidence.ts";

export interface RepositoryDeclarationSnapshotRequest {
  readonly repository: RepositoryBinding;
  readonly commit: GitObjectId;
}

export type RepositoryDeclarationSnapshotRead =
  | {
      readonly read: "Snapshot";
      readonly files: readonly RepositoryDeclarationFile[];
    }
  | { readonly read: "Absent" }
  | ({ readonly read: "Unavailable" } & RepositoryDeclarationUnavailable)
  | { readonly read: "Refused" };

export interface RepositoryDeclarationUnavailable {
  readonly unavailable: "Credential" | "Repository";
  readonly evidence?: RepositoryReadEvidence;
}

export function repositoryDeclarationUnavailableOutcome(
  read: RepositoryDeclarationUnavailable,
): { readonly result: "Unavailable" } & RepositoryDeclarationUnavailable {
  return {
    result: "Unavailable",
    unavailable: read.unavailable,
    ...(read.evidence === undefined ? {} : { evidence: read.evidence }),
  };
}
