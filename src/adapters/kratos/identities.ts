import { z } from "zod";

import {
  accessEmailSchema,
  accessGithubLoginSchema,
} from "../../contract/accessPlane.ts";
import {
  AccessDirectoryUnavailable,
  accessDirectorySubject,
  accessDirectorySubjectsMax,
  type AccessAccount,
  type AccessAccountCreated,
  type AccessDirectory,
  type AccessDirectorySettings,
  type AccessGithubAccount,
} from "../../interpreter/accessDirectory.ts";
import { kratosAdminUrl, kratosAsked, kratosRead } from "./adminRequest.ts";

const kratosIdentitiesPath = "admin/identities";

export const kratosSchemaId = "default";

export const kratosGithubProvider = "github";

const kratosHoldersMax = 16;

const kratosHoldersSchema = z
  .array(
    z.object({
      id: z.string(),
      credentials: z
        .object({
          oidc: z.object({ identifiers: z.array(z.string()) }).optional(),
        })
        .optional(),
    }),
  )
  .max(kratosHoldersMax);

const kratosCreatedSchema = z.object({ id: z.string() });

const kratosAccountsSchema = z
  .array(
    z.object({
      id: z.string(),
      traits: z.object({ email: z.unknown() }).nullable().optional(),
      metadata_admin: z
        .object({ github_login: z.unknown() })
        .nullable()
        .optional(),
    }),
  )
  .max(accessDirectorySubjectsMax);

export function kratosGithubIdentifier(github: AccessGithubAccount): string {
  return `${kratosGithubProvider}:${github.id}`;
}

function kratosIdentitiesUrl(
  settings: AccessDirectorySettings,
  query: readonly (readonly [string, string])[],
): URL {
  return kratosAdminUrl(settings, kratosIdentitiesPath, query);
}

async function kratosHolders(
  settings: AccessDirectorySettings,
  fetcher: typeof fetch,
  identifier: string,
): Promise<z.infer<typeof kratosHoldersSchema>> {
  return kratosRead(
    await kratosAsked(
      settings,
      fetcher,
      kratosIdentitiesUrl(settings, [["credentials_identifier", identifier]]),
    ),
    200,
    kratosHoldersSchema,
    "a credential finding",
  );
}

function kratosCreation(
  account: Parameters<AccessDirectory["create"]>[0],
): unknown {
  return {
    schema_id: kratosSchemaId,
    traits: { email: account.email },
    credentials: {
      oidc: {
        config: {
          providers: [
            { provider: kratosGithubProvider, subject: account.github.id },
          ],
        },
      },
    },
    metadata_admin: {
      invited_by: account.invitedBy,
      tenant: account.tenant,
      github_login: account.github.login,
      github_id: account.github.id,
    },
  };
}

async function kratosCreated(
  settings: AccessDirectorySettings,
  fetcher: typeof fetch,
  account: Parameters<AccessDirectory["create"]>[0],
): Promise<AccessAccountCreated> {
  const answer = await kratosAsked(
    settings,
    fetcher,
    kratosIdentitiesUrl(settings, []),
    kratosCreation(account),
  );
  if (answer.status === 409) return { created: "Conflict" };
  if (answer.status === 400) return { created: "EmailRefused" };
  const { id } = kratosRead(answer, 201, kratosCreatedSchema, "a creation");
  if (!accessDirectorySubject(id))
    throw new AccessDirectoryUnavailable("a creation answered no account id");
  return { created: "Created", subject: id };
}

function kratosAccount(
  identity: z.infer<typeof kratosAccountsSchema>[number],
): AccessAccount {
  const email = accessEmailSchema.safeParse(identity.traits?.email);
  const login = accessGithubLoginSchema.safeParse(
    identity.metadata_admin?.github_login,
  );
  return {
    subject: identity.id,
    ...(email.success ? { email: email.data } : {}),
    ...(login.success ? { githubLogin: login.data } : {}),
  };
}

async function kratosAccounts(
  settings: AccessDirectorySettings,
  fetcher: typeof fetch,
  subjects: readonly string[],
): Promise<readonly AccessAccount[]> {
  if (
    subjects.length > accessDirectorySubjectsMax ||
    !subjects.every((subject) => accessDirectorySubject(subject))
  )
    throw new RangeError(
      "access directory: a page of subjects is past its bound or names one that is no account",
    );
  if (subjects.length === 0) return [];
  const identities = kratosRead(
    await kratosAsked(
      settings,
      fetcher,
      kratosIdentitiesUrl(settings, [
        ...subjects.map((subject) => ["ids", subject] as const),
        ["page_size", String(subjects.length)],
      ]),
    ),
    200,
    kratosAccountsSchema,
    "a page of subjects",
  );
  return identities
    .filter((identity) => accessDirectorySubject(identity.id))
    .map(kratosAccount);
}

export function kratosAccessDirectory(
  settings: AccessDirectorySettings,
  fetcher: typeof fetch = fetch,
): AccessDirectory {
  return {
    githubHolder: async (github) => {
      const identifier = kratosGithubIdentifier(github);
      const holder = (await kratosHolders(settings, fetcher, identifier)).find(
        (identity) =>
          accessDirectorySubject(identity.id) &&
          (identity.credentials?.oidc?.identifiers ?? []).includes(identifier),
      );
      return holder?.id;
    },
    emailHeld: async (email) =>
      (await kratosHolders(settings, fetcher, email)).length > 0,
    create: (account) => kratosCreated(settings, fetcher, account),
    accounts: (subjects) => kratosAccounts(settings, fetcher, subjects),
  };
}
