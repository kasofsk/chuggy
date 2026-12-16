import {
  AccessDirectoryUnavailable,
  type AccessAccountCreation,
  type AccessDirectory,
} from "../../src/interpreter/accessDirectory.ts";
import {
  accessInvitations,
  type AccessGithubLookup,
  type AccessInvitations,
} from "../../src/interpreter/accessInvitation.ts";
import {
  accessOwnerInvitations,
  type AccessOwnerInvitations,
} from "../../src/interpreter/accessOwnerInvitation.ts";
import {
  projectAccessTenantNamespace,
  projectAccessTenantObject,
} from "../../src/interpreter/projectAccess.ts";
import type { TenantClaims } from "../../src/interpreter/projectCreation.ts";
import {
  accessFixtureIssuer,
  type AccessMemory,
} from "./accessPlaneFixture.ts";

export interface DirectoryAccount {
  readonly subject: string;
  readonly email: string;
  readonly githubId?: string;
  readonly githubLogin?: string;
}

export interface DirectoryMemory {
  readonly accounts: DirectoryAccount[];
  readonly asked: string[];
  readonly creations: AccessAccountCreation[];
  unavailable: boolean;
  creationAnswer?: "Conflict" | "EmailRefused" | undefined;
  beforeCreation?: (() => void) | undefined;
  readonly directory: AccessDirectory;
}

export function directorySubject(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

function directoryReachable(memory: DirectoryMemory): void {
  if (memory.unavailable)
    throw new AccessDirectoryUnavailable("the directory is not there");
}

function directoryCreate(
  memory: DirectoryMemory,
  account: AccessAccountCreation,
) {
  memory.beforeCreation?.();
  if (memory.creationAnswer !== undefined)
    return { created: memory.creationAnswer } as const;
  const held = memory.accounts.some(
    (one) =>
      one.email.toLowerCase() === account.email.toLowerCase() ||
      one.githubId === account.github.id,
  );
  if (held) return { created: "Conflict" } as const;
  const subject = directorySubject(memory.creations.length);
  memory.accounts.push({
    subject,
    email: account.email,
    githubId: account.github.id,
    githubLogin: account.github.login,
  });
  return { created: "Created", subject } as const;
}

export function directoryMemory(
  accounts: readonly DirectoryAccount[] = [],
): DirectoryMemory {
  const memory: Omit<DirectoryMemory, "directory"> = {
    accounts: [...accounts],
    asked: [],
    creations: [],
    unavailable: false,
  };
  const full = memory as DirectoryMemory;
  return Object.assign(full, {
    directory: {
      githubHolder: (github) => {
        memory.asked.push(`githubHolder:${github.id}`);
        directoryReachable(full);
        return Promise.resolve(
          memory.accounts.find((one) => one.githubId === github.id)?.subject,
        );
      },
      emailHeld: (email) => {
        memory.asked.push(`emailHeld:${email}`);
        directoryReachable(full);
        return Promise.resolve(
          memory.accounts.some(
            (one) => one.email.toLowerCase() === email.toLowerCase(),
          ),
        );
      },
      create: (account) => {
        memory.asked.push(`create:${account.email}`);
        directoryReachable(full);
        const created = directoryCreate(full, account);
        memory.creations.push(account);
        return Promise.resolve(created);
      },
      accounts: (subjects) => {
        memory.asked.push(`accounts:${subjects.join(",")}`);
        directoryReachable(full);
        return Promise.resolve(
          memory.accounts
            .filter((one) => subjects.includes(one.subject))
            .map((one) => ({
              subject: one.subject,
              email: one.email,
              githubLogin: one.githubLogin,
            })),
        );
      },
    } satisfies AccessDirectory,
  });
}

export interface GithubMemory {
  readonly looked: string[];
  readonly lookup: (login: string) => Promise<AccessGithubLookup>;
}

export function githubMemory(
  answers: Readonly<Record<string, AccessGithubLookup>>,
): GithubMemory {
  const looked: string[] = [];
  return {
    looked,
    lookup: (login) => {
      looked.push(login);
      return Promise.resolve(answers[login] ?? { looked: "Unknown" });
    },
  };
}

export function githubUser(
  id: string,
  login: string,
  kind = "User",
): AccessGithubLookup {
  return { looked: "Found", account: { id, login }, kind };
}

export function accessMemoryInvitations(
  memory: AccessMemory,
  directory: DirectoryMemory | undefined,
  github: GithubMemory | undefined,
): AccessInvitations {
  return accessInvitations(
    {
      access: memory.access,
      tuples: memory.reader,
      grants: memory.grants,
      directory: directory?.directory,
      github,
    },
    { issuer: accessFixtureIssuer },
  );
}

export function accessMemoryClaims(memory: AccessMemory): TenantClaims {
  return {
    claimed: async (tenant) =>
      (
        await memory.reader.page(
          {
            query: "Object",
            namespace: projectAccessTenantNamespace,
            object: projectAccessTenantObject(tenant),
          },
          undefined,
        )
      ).tuples.length > 0 ||
      (await memory.reader.page({ query: "TenantProjects", tenant }, undefined))
        .tuples.length > 0,
  };
}

export function accessMemoryOwnerInvitations(
  memory: AccessMemory,
  directory: DirectoryMemory | undefined,
  github: GithubMemory | undefined,
): AccessOwnerInvitations {
  return accessOwnerInvitations(
    {
      access: memory.access,
      claims: accessMemoryClaims(memory),
      grants: memory.grants,
      directory: directory?.directory,
      github,
    },
    { issuer: accessFixtureIssuer },
  );
}
