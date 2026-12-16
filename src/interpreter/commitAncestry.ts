import type { GitObjectId, RepositoryBinding } from "./finalizer.ts";

export interface CommitAncestryQuestion {
  readonly repository: RepositoryBinding;
  readonly candidate: GitObjectId;
  readonly tip: GitObjectId;
}

export type CommitAncestry = "Ancestor" | "NotAncestor" | "Unknown";

export interface CommitAncestryPort {
  ancestry(question: CommitAncestryQuestion): Promise<CommitAncestry>;
}
