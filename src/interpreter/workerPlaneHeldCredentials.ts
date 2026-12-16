import { z } from "zod";

import { identitySchema, textCodePointsCount } from "../contract/http.ts";
import { heldCredentialSecretCharsMax } from "../contract/workerPlane.ts";
import {
  isHeldCredentialVariable,
  isIssuedCredential,
  issuedCredentialPrefix,
} from "../contract/workerEnvironment.ts";
import type { CredentialIssuer } from "./credentialIssuers.ts";
import { asProjectId, asTenantId, type Partition } from "./projectStore.ts";

export const heldCredentialsMax = 256;

export const heldCredentialFileCharsMax = 4_096;

export interface HeldCredential {
  readonly credential: string;
  readonly partition: Partition;
  readonly variable: string;
  readonly file: string;
}

export type HeldCredentialRosterRead =
  | { readonly read: "Roster"; readonly held: readonly HeldCredential[] }
  | { readonly read: "Refused"; readonly why: string };

export type HeldCredentialFileRead = (
  file: string,
) => Promise<string | undefined>;

const heldCredentialRosterSchema = z
  .array(
    z.strictObject({
      credential: identitySchema,
      tenant: identitySchema,
      project: identitySchema,
      variable: identitySchema,
      file: z.string().min(1).max(heldCredentialFileCharsMax),
    }),
  )
  .max(heldCredentialsMax);

function heldCredentialRosterRefused(why: string): HeldCredentialRosterRead {
  return { read: "Refused", why };
}

function heldCredentialKey(credential: string, partition: Partition): string {
  return JSON.stringify([partition.tenant, partition.project, credential]);
}

export function heldCredentialRoster(
  encoded: string,
): HeldCredentialRosterRead {
  let decoded: unknown;
  try {
    decoded = JSON.parse(encoded);
  } catch {
    return heldCredentialRosterRefused("is not JSON");
  }
  const parsed = heldCredentialRosterSchema.safeParse(decoded);
  if (!parsed.success)
    return heldCredentialRosterRefused(
      `is not a roster of held credentials at ${JSON.stringify(parsed.error.issues[0]?.path ?? [])}`,
    );
  const keys = new Set<string>();
  const held: HeldCredential[] = [];
  for (const entry of parsed.data) {
    if (isIssuedCredential(entry.credential))
      return heldCredentialRosterRefused(
        `names ${entry.credential}, which is in the prefix ${issuedCredentialPrefix} reserved to the credentials chuggy issues`,
      );
    if (!isHeldCredentialVariable(entry.variable))
      return heldCredentialRosterRefused(
        `names ${entry.variable}, which is not a variable ending _FILE outside CHUG_, CLAUDE_ and GIT_`,
      );
    const partition = {
      tenant: asTenantId(entry.tenant),
      project: asProjectId(entry.project),
    };
    const key = heldCredentialKey(entry.credential, partition);
    if (keys.has(key))
      return heldCredentialRosterRefused(
        `holds ${entry.credential} for ${entry.tenant}/${entry.project} twice`,
      );
    keys.add(key);
    held.push({
      credential: entry.credential,
      partition,
      variable: entry.variable,
      file: entry.file,
    });
  }
  return { read: "Roster", held };
}

export function heldCredentialSecret(
  text: string | undefined,
): string | undefined {
  const secret = text?.trim();
  return secret === undefined ||
    secret.length === 0 ||
    textCodePointsCount(secret) > heldCredentialSecretCharsMax
    ? undefined
    : secret;
}

async function heldCredentialFileSecret(
  entry: HeldCredential,
  read: HeldCredentialFileRead,
): Promise<string | undefined> {
  return heldCredentialSecret(await read(entry.file).catch(() => undefined));
}

export const heldCredentialBundleFile = "secret";

export function heldCredentialIssuer(
  held: readonly HeldCredential[],
  read: HeldCredentialFileRead,
): CredentialIssuer {
  const keyed = new Map(
    held.map((entry) => [
      heldCredentialKey(entry.credential, entry.partition),
      entry,
    ]),
  );
  return {
    issue: async (requester, credential) => {
      const entry = keyed.get(
        heldCredentialKey(credential, requester.partition),
      );
      if (entry === undefined) return { issued: "NotServed" };
      const secret = await heldCredentialFileSecret(entry, read);
      if (secret === undefined) return { issued: "Unavailable" };
      return {
        issued: "Bundle",
        bundle: {
          credential,
          files: [
            {
              file: heldCredentialBundleFile,
              content: { kind: "Secret", secret },
            },
          ],
          variables: [
            {
              kind: "Path",
              variable: entry.variable,
              file: heldCredentialBundleFile,
            },
          ],
        },
      };
    },
  };
}
