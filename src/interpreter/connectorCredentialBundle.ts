import type { Connector } from "../contract/connectors.ts";
import { connectorCredentialOf } from "../contract/workerEnvironment.ts";
import type {
  HeldCredentialBundleVariable,
  WorkerHeldCredentialBundle,
} from "../contract/workerPlane.ts";

export const connectorTokenFile = "token";

type ConnectorBundleFile = WorkerHeldCredentialBundle["files"][number];

export interface ConnectorCredentialDelivery {
  readonly files: readonly ConnectorBundleFile[];
  readonly variables: readonly HeldCredentialBundleVariable[];
}

export function connectorCredentialBundle(
  connector: Connector,
  token: string,
  expiresAtMs: number,
  delivery: ConnectorCredentialDelivery,
): WorkerHeldCredentialBundle {
  if (token === "")
    throw new RangeError("connector bundle: the token is empty");
  if (!Number.isSafeInteger(expiresAtMs) || expiresAtMs < 0)
    throw new RangeError("connector bundle: the expiry is no instant");
  return {
    credential: connectorCredentialOf(connector.name),
    files: [
      {
        file: connectorTokenFile,
        content: { kind: "Secret", secret: token },
      },
      ...delivery.files,
    ],
    variables: [...delivery.variables],
    expiresAtMs,
  };
}
