import type { GitObjectId, RepositoryBinding } from "./finalizer.ts";

export interface CommitTreeQuestion {
  readonly repository: RepositoryBinding;
  readonly commit: GitObjectId;
}

export interface CommitTreePort {
  tree(question: CommitTreeQuestion): Promise<GitObjectId | undefined>;
}
