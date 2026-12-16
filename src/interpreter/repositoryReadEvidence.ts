export type CredentialMintCause =
  | "Address"
  | "NoInstallation"
  | "Status"
  | "Throttle"
  | "Key"
  | "Request"
  | "Body"
  | "Expiry"
  | "StoreRaised"
  | "MintRaised";

export const allCredentialMintCauses: readonly CredentialMintCause[] = [
  "Address",
  "NoInstallation",
  "Status",
  "Throttle",
  "Key",
  "Request",
  "Body",
  "Expiry",
  "StoreRaised",
  "MintRaised",
];

export interface CredentialMintEvidence {
  readonly mint: CredentialMintCause;
  readonly status?: number;
}

export type RepositoryCredentialRefusal = "Denied" | "Unavailable";

export const allRepositoryCredentialRefusals: readonly RepositoryCredentialRefusal[] =
  ["Denied", "Unavailable"];

export interface RepositoryCredentialEvidence {
  readonly credential: RepositoryCredentialRefusal;
  readonly mint?: CredentialMintCause;
  readonly status?: number;
}

export type RepositoryGitCommand = "ls-remote";

export const allRepositoryGitCommands: readonly RepositoryGitCommand[] = [
  "ls-remote",
];

export type RepositoryGitStop = "Timeout" | "OutputCeiling" | "Killed";

export const allRepositoryGitStops: readonly RepositoryGitStop[] = [
  "Timeout",
  "OutputCeiling",
  "Killed",
];

export type RepositoryGitEvidence =
  | { readonly git: RepositoryGitCommand; readonly exited?: number }
  | { readonly git: RepositoryGitCommand; readonly stopped: RepositoryGitStop };

export type RepositoryReadEvidence =
  | RepositoryCredentialEvidence
  | RepositoryGitEvidence
  | (RepositoryCredentialEvidence & RepositoryGitEvidence);

export const repositoryEvidenceStatusMin = 100;
export const repositoryEvidenceStatusMax = 599;

export const repositoryEvidenceExitCodeMin = 1;
export const repositoryEvidenceExitCodeMax = 255;

const repositoryEvidenceIntegerRanges: Readonly<
  Record<string, readonly [number, number]>
> = {
  status: [repositoryEvidenceStatusMin, repositoryEvidenceStatusMax],
  exited: [repositoryEvidenceExitCodeMin, repositoryEvidenceExitCodeMax],
};

function repositoryReadEvidenceTermHeld(key: string, value: unknown): boolean {
  if (typeof value !== "number") return true;
  const range = repositoryEvidenceIntegerRanges[key];
  return (
    range !== undefined &&
    Number.isSafeInteger(value) &&
    value >= range[0] &&
    value <= range[1]
  );
}

export function repositoryReadEvidenceHeld(
  evidence: RepositoryReadEvidence,
): RepositoryReadEvidence {
  return Object.fromEntries(
    Object.entries(evidence).filter(([key, value]) =>
      repositoryReadEvidenceTermHeld(key, value),
    ),
  ) as RepositoryReadEvidence;
}
