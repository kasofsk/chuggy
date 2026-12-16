import { z } from "zod";

import { isConnectorName } from "./connectors.ts";

export const workerTaskVariable = "CHUG_WORKER_TASK";
export const sessionTaskVariable = "CHUG_SESSION_TASK";

export const workerCredentialFilesVariable = "CHUG_WORKER_CREDENTIAL_FILES";

export const workerClaudeCredentialVariable = "CHUG_WORKER_CLAUDE_CREDENTIAL";

export const heldCredentialVariablePattern = /^[A-Z][A-Z0-9_]*_FILE$/u;
export const heldCredentialVariablePrefixesReserved = [
  "CHUG_",
  "CLAUDE_",
  "GIT_",
] as const;

export function isHeldCredentialVariable(variable: string): boolean {
  return (
    heldCredentialVariablePattern.test(variable) &&
    !heldCredentialVariablePrefixesReserved.some((prefix) =>
      variable.startsWith(prefix),
    )
  );
}

export function isHeldCredentialValueVariable(variable: string): boolean {
  return (
    /^[A-Z][A-Z0-9_]*$/u.test(variable) &&
    !variable.endsWith("_FILE") &&
    !heldCredentialVariablePrefixesReserved.some((prefix) =>
      variable.startsWith(prefix),
    )
  );
}

export const issuedCredentialPrefix = "chuggy.";

export function isIssuedCredential(credential: string): boolean {
  return credential.startsWith(issuedCredentialPrefix);
}

export const connectorCredentialPrefix = `${issuedCredentialPrefix}connector.`;

export function connectorCredentialOf(name: string): string {
  if (!isConnectorName(name))
    throw new Error(`connector credential: ${name} is not a connector name`);
  return `${connectorCredentialPrefix}${name}`;
}

export function connectorNameOf(credential: string): string | undefined {
  if (!credential.startsWith(connectorCredentialPrefix)) return undefined;
  const name = credential.slice(connectorCredentialPrefix.length);
  return isConnectorName(name) ? name : undefined;
}

export const workerWorkspaceVariable = "CHUG_WORKER_WORKSPACE";

export const workerRepositoriesVariable = "CHUG_WORKER_REPOSITORIES";

export function workerCredentialFilesSchema(credentials: readonly string[]) {
  return z.strictObject(
    Object.fromEntries(
      credentials.map((credential) => [credential, z.string().startsWith("/")]),
    ),
  );
}

export const workerRepositoriesSchema = z.record(
  z.string(),
  z.strictObject({
    url: z.string().min(1).exactOptional(),
    credential: z.string().min(1).exactOptional(),
    credentialUsername: z.string().min(1).exactOptional(),
  }),
);

export const sessionModelVariable = "CHUG_SESSION_MODEL";

export const sessionApiOriginVariable = "CHUG_SESSION_API_ORIGIN";
export const sessionBearerVariable = "CHUG_SESSION_BEARER";
export const sessionTenantVariable = "CHUG_SESSION_TENANT";
export const sessionProjectVariable = "CHUG_SESSION_PROJECT";

export const sessionConfigDirectoryVariable = "CLAUDE_CONFIG_DIR";

export const mintedCredentialDirectory = "/var/run/chuggy/minted";

export const workerRuntimeDirectory = "/opt/chuggy";

export const workerWorkspaceDirectory = "/workspace";
export const workerRepositoryDirectory =
  `${workerWorkspaceDirectory}/repository` as const;

export const workerJobCommand = [
  "/bin/sh",
  `${workerRuntimeDirectory}/check.sh`,
] as const;

export const workerImageFaults = [
  "ImageUnpullable",
  "ImageLacksShell",
  "ImageLibcUnsupported",
  "ImageLacksGit",
  "ImageHomeUnwritable",
  "ImageWorkspaceUnwritable",
  "ImageTmpUnwritable",
] as const;
export type WorkerImageFault = (typeof workerImageFaults)[number];

export const workerImageFaultStatuses = {
  ImageLibcUnsupported: 81,
  ImageLacksGit: 82,
  ImageHomeUnwritable: 83,
  ImageWorkspaceUnwritable: 84,
  ImageTmpUnwritable: 85,
} as const satisfies Readonly<Partial<Record<WorkerImageFault, number>>>;
