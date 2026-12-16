import type { GitObjectId, RepositoryBinding } from "./finalizer.ts";

export interface ChangeIdentityQuestion {
  readonly repository: RepositoryBinding;
  readonly work: GitObjectId;
  readonly target: GitObjectId;
}

export type ChangeIdentity = string;

export const emptyChangeIdentity: ChangeIdentity = "Empty";

export interface ChangeIdentityPort {
  changeIdentity(
    question: ChangeIdentityQuestion,
  ): Promise<ChangeIdentity | undefined>;
}
