import {
  connectorChangesPageMax,
  type Connector,
} from "../contract/connectors.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { Authority } from "./operationInbox.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";
import {
  repositoryReaderAuthority,
  repositorySettingsAuthority,
} from "./repositoryOnboarding.ts";

export interface ProjectConnectorStanding {
  readonly connector: Connector;
  readonly revision: number;
}

export interface ProjectConnectorRead {
  connector(
    partition: Partition,
    name: string,
  ): Promise<ProjectConnectorStanding | undefined>;
}

export interface ProjectConnectorWriteCommand {
  readonly partition: Partition;
  readonly connector: Connector;
  readonly expectedRevision?: number;
  readonly authority: Authority;
}

export type ProjectConnectorWriteOutcome =
  | { readonly outcome: "Created"; readonly revision: number }
  | { readonly outcome: "Changed"; readonly revision: number }
  | { readonly outcome: "Stale"; readonly standing?: number }
  | { readonly outcome: "LimitReached" }
  | { readonly outcome: "ProjectAbsent" };

export interface ProjectConnectorRemoveCommand {
  readonly partition: Partition;
  readonly name: string;
  readonly expectedRevision?: number;
  readonly authority: Authority;
}

export type ProjectConnectorRemoveOutcome =
  | { readonly outcome: "Removed"; readonly revision: number }
  | { readonly outcome: "Stale"; readonly standing?: number };

export type ProjectConnectorChange =
  | {
      readonly change: number;
      readonly changedAt: string;
      readonly authority: Authority;
      readonly action: "Created" | "Changed";
      readonly connector: Connector;
    }
  | {
      readonly change: number;
      readonly changedAt: string;
      readonly authority: Authority;
      readonly action: "Removed";
      readonly name: string;
    };

export interface ProjectConnectorStore extends ProjectConnectorRead {
  connectors(
    partition: Partition,
  ): Promise<readonly ProjectConnectorStanding[]>;

  write(
    command: ProjectConnectorWriteCommand,
  ): Promise<ProjectConnectorWriteOutcome>;

  remove(
    command: ProjectConnectorRemoveCommand,
  ): Promise<ProjectConnectorRemoveOutcome>;

  changes(
    partition: Partition,
    before?: number,
  ): Promise<readonly ProjectConnectorChange[]>;
}

export type ProjectConnectorsListed =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Found";
      readonly connectors: readonly ProjectConnectorStanding[];
    };

export type ProjectConnectorWritten =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Created" | "Changed";
      readonly standing: ProjectConnectorStanding;
    }
  | { readonly result: "Stale"; readonly standing?: number }
  | { readonly result: "LimitReached" };

export type ProjectConnectorRemoved =
  | { readonly result: "NotFound" | "Removed" | "Absent" }
  | { readonly result: "Stale"; readonly standing: number };

export type ProjectConnectorHistoryRead =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Found";
      readonly changes: readonly ProjectConnectorChange[];
      readonly next?: number;
    };

export interface ProjectConnectorAdministration {
  listed(
    principal: Principal,
    partition: Partition,
  ): Promise<ProjectConnectorsListed>;
  written(
    principal: Principal,
    partition: Partition,
    write: {
      readonly connector: Connector;
      readonly expectedRevision?: number;
    },
  ): Promise<ProjectConnectorWritten>;
  removed(
    principal: Principal,
    partition: Partition,
    remove: { readonly name: string; readonly expectedRevision?: number },
  ): Promise<ProjectConnectorRemoved>;
  history(
    principal: Principal,
    partition: Partition,
    before?: number,
  ): Promise<ProjectConnectorHistoryRead>;
}

async function projectConnectorAdministrationWritten(
  input: ProjectConnectorAdministrationPorts,
  principal: Principal,
  partition: Partition,
  write: { readonly connector: Connector; readonly expectedRevision?: number },
): Promise<ProjectConnectorWritten> {
  const authority = await repositorySettingsAuthority(
    input.access,
    principal,
    partition,
  );
  if (authority === undefined) return { result: "NotFound" };
  const written = await input.store.write({ ...write, partition, authority });
  switch (written.outcome) {
    case "Created":
    case "Changed":
      return {
        result: written.outcome,
        standing: { connector: write.connector, revision: written.revision },
      };
    case "Stale":
      return written.standing === undefined
        ? { result: "Stale" }
        : { result: "Stale", standing: written.standing };
    case "LimitReached":
      return { result: "LimitReached" };
    case "ProjectAbsent":
      return { result: "NotFound" };
    default:
      return assertNever(written);
  }
}

async function projectConnectorAdministrationRemoved(
  input: ProjectConnectorAdministrationPorts,
  principal: Principal,
  partition: Partition,
  remove: { readonly name: string; readonly expectedRevision?: number },
): Promise<ProjectConnectorRemoved> {
  const authority = await repositorySettingsAuthority(
    input.access,
    principal,
    partition,
  );
  if (authority === undefined) return { result: "NotFound" };
  const removed = await input.store.remove({
    ...remove,
    partition,
    authority,
  });
  switch (removed.outcome) {
    case "Removed":
      return { result: "Removed" };
    case "Stale":
      return removed.standing === undefined
        ? { result: "Absent" }
        : { result: "Stale", standing: removed.standing };
    default:
      return assertNever(removed);
  }
}

async function projectConnectorAdministrationHistory(
  input: ProjectConnectorAdministrationPorts,
  principal: Principal,
  partition: Partition,
  before?: number,
): Promise<ProjectConnectorHistoryRead> {
  if (
    (await repositoryReaderAuthority(input.access, principal, partition)) ===
    undefined
  )
    return { result: "NotFound" };
  const changes = await input.store.changes(partition, before);
  const last = changes.at(-1);
  return changes.length < connectorChangesPageMax || last === undefined
    ? { result: "Found", changes }
    : { result: "Found", changes, next: last.change };
}

interface ProjectConnectorAdministrationPorts {
  readonly access: ProjectAccess;
  readonly store: ProjectConnectorStore;
}

export function projectConnectorAdministration(
  input: ProjectConnectorAdministrationPorts,
): ProjectConnectorAdministration {
  return {
    listed: async (principal, partition) =>
      (await repositoryReaderAuthority(input.access, principal, partition)) ===
      undefined
        ? { result: "NotFound" }
        : {
            result: "Found",
            connectors: await input.store.connectors(partition),
          },
    written: (principal, partition, write) =>
      projectConnectorAdministrationWritten(input, principal, partition, write),
    removed: (principal, partition, remove) =>
      projectConnectorAdministrationRemoved(
        input,
        principal,
        partition,
        remove,
      ),
    history: (principal, partition, before) =>
      projectConnectorAdministrationHistory(
        input,
        principal,
        partition,
        before,
      ),
  };
}
