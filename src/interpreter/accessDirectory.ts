import {
  checkedProjectAccessTimeoutMs,
  checkedProjectAccessUrl,
} from "./projectAccess.ts";

export interface AccessAccount {
  readonly subject: string;
  readonly email?: string | undefined;
  readonly githubLogin?: string | undefined;
}

export interface AccessGithubAccount {
  readonly id: string;
  readonly login: string;
}

export interface AccessAccountCreation {
  readonly email: string;
  readonly github: AccessGithubAccount;
  readonly invitedBy: string;
  readonly tenant: string;
}

export type AccessAccountCreated =
  | { readonly created: "Created"; readonly subject: string }
  | { readonly created: "Conflict" }
  | { readonly created: "EmailRefused" };

export interface AccessDirectory {
  githubHolder(github: AccessGithubAccount): Promise<string | undefined>;
  emailHeld(email: string): Promise<boolean>;
  create(account: AccessAccountCreation): Promise<AccessAccountCreated>;
  accounts(subjects: readonly string[]): Promise<readonly AccessAccount[]>;
}

export const accessDirectorySubjectsMax = 128;

const accessDirectoryUuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/iu;

export function accessDirectorySubject(subject: string): boolean {
  return accessDirectoryUuidPattern.test(subject);
}

export class AccessDirectoryUnavailable extends Error {
  constructor(why: string) {
    super(`access directory: ${why}`);
    this.name = "AccessDirectoryUnavailable";
  }
}

export interface AccessDirectorySettings {
  readonly adminUrl: string;
  readonly requestTimeoutMs: number;
}

export function checkedAccessDirectorySettings(input: {
  readonly adminUrl: string;
  readonly requestTimeoutMs?: number | undefined;
}): AccessDirectorySettings {
  return {
    adminUrl: checkedProjectAccessUrl(input.adminUrl, "directory admin URL"),
    requestTimeoutMs: checkedProjectAccessTimeoutMs(
      input.requestTimeoutMs,
      "directory timeout",
    ),
  };
}
