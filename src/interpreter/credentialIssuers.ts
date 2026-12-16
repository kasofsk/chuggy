import type {
  WorkerHeldCredentialAbsent,
  WorkerHeldCredentialBundle,
} from "../contract/workerPlane.ts";
import {
  connectorCredentialPrefix,
  connectorNameOf,
} from "../contract/workerEnvironment.ts";
import type { TaskId, TicketId } from "../domain/ids.ts";
import type { RepositoryId } from "./finalizer.ts";
import type { ProjectConnectorRead } from "./projectConnectors.ts";
import type { Partition } from "./projectStore.ts";
import type { WorkerTaskWorkload } from "./workerPlane.ts";

export type CredentialRequester = {
  readonly partition: Partition;
  readonly ticket: TicketId;
  readonly task: TaskId;
  readonly repository?: RepositoryId;
} & WorkerTaskWorkload;

export type CredentialIssuerAbsence = Exclude<
  WorkerHeldCredentialAbsent["reason"],
  "NotGranted" | "WorkerTooOld"
>;

export type CredentialIssued =
  | { readonly issued: "Bundle"; readonly bundle: WorkerHeldCredentialBundle }
  | { readonly issued: "Absent"; readonly reason: CredentialIssuerAbsence }
  | { readonly issued: "Unavailable" }
  | { readonly issued: "NotServed" };

export interface CredentialIssuer {
  issue(
    requester: CredentialRequester,
    credential: string,
  ): Promise<CredentialIssued>;
}

export interface CredentialsAsk {
  readonly requester: CredentialRequester;
  readonly listed: readonly string[];
  readonly granted: readonly string[];
  readonly asked: readonly string[];
}

export type CredentialsResolved =
  | {
      readonly resolved: "Credentials";
      readonly credentials: readonly WorkerHeldCredentialBundle[];
      readonly absent: readonly WorkerHeldCredentialAbsent[];
    }
  | { readonly resolved: "Unavailable" };

export interface CredentialResolver {
  resolve(ask: CredentialsAsk): Promise<CredentialsResolved>;
}

async function credentialResolverIssued(
  issuers: readonly CredentialIssuer[],
  requester: CredentialRequester,
  credential: string,
): Promise<CredentialIssued> {
  for (const issuer of issuers) {
    const issued = await issuer
      .issue(requester, credential)
      .catch((): CredentialIssued => ({ issued: "Unavailable" }));
    if (issued.issued !== "NotServed") return issued;
  }
  return { issued: "NotServed" };
}

async function credentialResolverCeiling(
  connectors: ProjectConnectorRead | undefined,
  ask: CredentialsAsk,
  granted: ReadonlySet<string>,
  credential: string,
): Promise<
  | { readonly ceiling: "Within" }
  | {
      readonly ceiling: "Absent";
      readonly reason: "NotGranted" | "NotEnabled" | "NotHeld";
    }
  | { readonly ceiling: "Unavailable" }
> {
  if (!credential.startsWith(connectorCredentialPrefix))
    return granted.has(credential)
      ? { ceiling: "Within" }
      : { ceiling: "Absent", reason: "NotGranted" };
  if (!ask.requester.personal || ask.requester.overridden)
    return { ceiling: "Absent", reason: "NotHeld" };
  const name = connectorNameOf(credential);
  if (name === undefined || connectors === undefined)
    return { ceiling: "Absent", reason: "NotEnabled" };
  try {
    return (await connectors.connector(ask.requester.partition, name)) ===
      undefined
      ? { ceiling: "Absent", reason: "NotEnabled" }
      : { ceiling: "Within" };
  } catch {
    return { ceiling: "Unavailable" };
  }
}

export function credentialResolver(
  issuers: readonly CredentialIssuer[],
  connectors?: ProjectConnectorRead,
): CredentialResolver {
  return {
    resolve: async (ask) => {
      const listed = new Set(ask.listed);
      const granted = new Set(ask.granted);
      const credentials: WorkerHeldCredentialBundle[] = [];
      const absent: WorkerHeldCredentialAbsent[] = [];
      for (const credential of new Set(ask.asked)) {
        if (!listed.has(credential)) continue;
        const ceiling = await credentialResolverCeiling(
          connectors,
          ask,
          granted,
          credential,
        );
        if (ceiling.ceiling === "Unavailable")
          return { resolved: "Unavailable" };
        if (ceiling.ceiling === "Absent") {
          absent.push({ credential, reason: ceiling.reason });
          continue;
        }
        const issued = await credentialResolverIssued(
          issuers,
          ask.requester,
          credential,
        );
        switch (issued.issued) {
          case "Unavailable":
            return { resolved: "Unavailable" };
          case "Bundle":
            credentials.push(issued.bundle);
            break;
          case "Absent":
            absent.push({ credential, reason: issued.reason });
            break;
          case "NotServed":
            absent.push({ credential, reason: "NotHeld" });
            break;
        }
      }
      return { resolved: "Credentials", credentials, absent };
    },
  };
}
