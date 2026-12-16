import type { Connector } from "../contract/connectors.ts";
import type { WorkerHeldCredentialBundle } from "../contract/workerPlane.ts";
import {
  connectorCredentialBundle,
  connectorTokenFile,
} from "./connectorCredentialBundle.ts";
import type { JobIdentityTarget } from "./jobIdentityToken.ts";

export type AzureConnector = Extract<Connector, { readonly kind: "Azure" }>;

export const azureTokenAudience = "api://AzureADTokenExchange";

export const azureSubjectBytesMax = 600;

export const azureAuthorityHost = "https://login.microsoftonline.com/";

export function azureTokenTarget(): JobIdentityTarget {
  return {
    audience: azureTokenAudience,
    subjectBytesMax: azureSubjectBytesMax,
    claims: {},
  };
}

export function azureCredentialBundle(
  connector: AzureConnector,
  token: string,
  expiresAtMs: number,
): WorkerHeldCredentialBundle {
  return connectorCredentialBundle(connector, token, expiresAtMs, {
    files: [],
    variables: [
      {
        kind: "Path",
        variable: "AZURE_FEDERATED_TOKEN_FILE",
        file: connectorTokenFile,
      },
      {
        kind: "Value",
        variable: "AZURE_CLIENT_ID",
        value: connector.settings.clientId,
      },
      {
        kind: "Value",
        variable: "AZURE_TENANT_ID",
        value: connector.settings.tenantId,
      },
      {
        kind: "Value",
        variable: "AZURE_AUTHORITY_HOST",
        value: azureAuthorityHost,
      },
    ],
  });
}
