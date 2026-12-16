import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import {
  storedJournalLegalOn,
  type Entry,
  type StoredEntry,
} from "../../actor/journal.ts";
import {
  decisionSemanticsVersionCurrent,
  isDecisionSemanticsVersion,
} from "../../actor/decisionSemantics.ts";
import { eventTicket } from "../../domain/evolve.ts";
import { asOperationId } from "../../interpreter/operationInbox.ts";
import type {
  ConfigurationPin,
  DecisionCause,
} from "../../interpreter/projectDecision.ts";
import {
  asProjectId,
  asTenantId,
  type Lease,
  type Partition,
  type ProjectStanding,
} from "../../interpreter/projectStore.ts";
import type { RuntimeStoredJournalSource } from "../../interpreter/serviceRuntime.ts";
import type { DispatchContractPin } from "../../interpreter/dispatchView.ts";
import {
  encodeEntry,
  parseEntry,
  type Parsed,
} from "../../interpreter/wire.ts";
import { configurationRevisionDigest } from "../../interpreter/configurationDigest.ts";
import {
  journalChainDigest,
  journalChainGenesis,
  journalEnvelopeDigest,
  type JournalIntegrityEnvelope,
} from "./digest.ts";
import {
  postgresOwnershipHonours,
  postgresOwnershipLockKnown,
} from "./ownership.ts";
import { postgresTransaction } from "./pool.ts";
import { projectRowStanding } from "./rows.ts";

interface StoredJournalRow {
  readonly seq: string;
  readonly entry: string;
  readonly entry_digest: string;
  readonly prev_digest: string;
  readonly integrity_version: number;
  readonly cause_kind: string;
  readonly cause_id: string;
  readonly configuration_revision: string | null;
  readonly configuration_digest: string | null;
  readonly event_schema_version: number;
  readonly decision_semantics_version: number;
}

type StoredJournalConfigurations = ReadonlyMap<
  string,
  { readonly digest: string; readonly canonical: string }
>;

function storedJournalConfigurationKey(
  revision: string,
  digest: string,
): string {
  return JSON.stringify([revision, digest]);
}

async function storedJournalConfigurations(
  client: pg.PoolClient,
  partition: Partition,
): Promise<StoredJournalConfigurations> {
  const { tenant, project } = partition;
  const found = await client.query<{
    revision: string;
    digest: string;
    canonical: string;
  }>(
    sql`SELECT c.revision,c.digest,c.canonical FROM configuration_revision c
       WHERE c.tenant = ${tenant} AND c.project = ${project}
         AND EXISTS (SELECT 1 FROM journal_entry j
                      WHERE j.tenant = c.tenant AND j.project = c.project
                        AND j.configuration_revision = c.revision
                        AND j.configuration_digest = c.digest)`,
  );
  return new Map(
    found.rows.map((row) => [
      storedJournalConfigurationKey(row.revision, row.digest),
      { digest: row.digest, canonical: row.canonical },
    ]),
  );
}

function storedJournalConfigurationsAttested(
  configurations: StoredJournalConfigurations,
): ReadonlySet<string> {
  const attested = new Set<string>();
  for (const [key, configuration] of configurations)
    if (
      configurationRevisionDigest(configuration.canonical) ===
      configuration.digest
    )
      attested.add(key);
  return attested;
}

function storedJournalRowVerified(
  row: StoredJournalRow,
  partition: Partition,
  previous: string,
  attested: ReadonlySet<string>,
): boolean {
  if (row.prev_digest !== previous) return false;
  if (row.integrity_version === 1) {
    return (
      journalChainDigest(partition, previous, row.entry) === row.entry_digest
    );
  }
  if (row.integrity_version !== 2) return false;
  if (row.event_schema_version !== 1) return false;
  const cause: DecisionCause | undefined =
    row.cause_kind === "Operation"
      ? { kind: "Operation", id: asOperationId(row.cause_id) }
      : undefined;
  const configuration =
    row.configuration_revision !== null && row.configuration_digest !== null
      ? {
          configurationRevision: row.configuration_revision,
          configurationDigest: row.configuration_digest,
        }
      : undefined;
  return (
    cause !== undefined &&
    configuration !== undefined &&
    attested.has(
      storedJournalConfigurationKey(
        configuration.configurationRevision,
        configuration.configurationDigest,
      ),
    ) &&
    journalEnvelopeDigest(partition, previous, {
      entryText: row.entry,
      cause,
      configuration,
      eventSchemaVersion: row.event_schema_version,
      decisionSemanticsVersion: row.decision_semantics_version,
    }) === row.entry_digest
  );
}

async function storedJournalRows(
  client: pg.PoolClient,
  partition: Partition,
): Promise<readonly StoredJournalRow[]> {
  const { tenant, project } = partition;
  return (
    await client.query<StoredJournalRow>(
      sql`SELECT j.seq,j.entry,j.entry_digest,j.prev_digest,j.integrity_version,j.cause_kind,j.cause_id,
       j.configuration_revision,j.configuration_digest,
       j.event_schema_version,j.decision_semantics_version
       FROM journal_entry j
       WHERE j.tenant = ${tenant} AND j.project = ${project} ORDER BY j.seq`,
    )
  ).rows;
}

export async function postgresJournalDispatchContracts(
  pool: pg.Pool,
  lease: Lease,
): Promise<ReadonlyMap<number, DispatchContractPin>> {
  return postgresTransaction(pool, async (client) => {
    const row = await postgresOwnershipLockKnown(client, lease.partition);
    if (!(await postgresOwnershipHonours(client, row, lease)))
      throw new Error(
        "postgres journal: dispatch contracts requested under a fenced lease",
      );
    const found = await client.query<{
      entry: string;
      integrity_version: number;
      decision_semantics_version: number;
      configuration_revision: string;
      configuration_digest: string;
    }>(
      sql`SELECT j.entry,j.integrity_version,j.decision_semantics_version,
              j.configuration_revision,j.configuration_digest
         FROM journal_entry j
        WHERE j.tenant=${lease.partition.tenant} AND j.project=${lease.partition.project}
          AND j.configuration_revision IS NOT NULL AND j.configuration_digest IS NOT NULL
        ORDER BY j.seq`,
    );
    const configurations = await storedJournalConfigurations(
      client,
      lease.partition,
    );
    const contracts = new Map<number, DispatchContractPin>();
    for (const stored of found.rows) {
      const configuration = configurations.get(
        storedJournalConfigurationKey(
          stored.configuration_revision,
          stored.configuration_digest,
        ),
      );
      if (configuration === undefined) continue;
      const semantics = storedJournalRowSemantics(stored);
      if (!isDecisionSemanticsVersion(semantics))
        throw new Error(
          `postgres journal: a dispatch contract entry declares decision semantics ${String(semantics)}, which this image has no deciders for`,
        );
      const parsed = parseEntry(JSON.parse(stored.entry) as unknown);
      if (parsed.parsed === "Refused")
        throw new Error(
          `postgres journal: dispatch contract entry is unreadable — ${parsed.why}`,
        );
      const event = parsed.value.event;
      if (event.type === "TicketCreated" || event.type === "TicketUpdated") {
        contracts.set(eventTicket(event), {
          configurationRevision: stored.configuration_revision,
          configurationDigest: stored.configuration_digest,
          configurationCanonical: configuration.canonical,
        });
      }
    }
    return contracts;
  });
}

async function postgresJournalPrevious(
  client: pg.PoolClient,
  partition: Partition,
  head: number,
): Promise<string> {
  if (head === 0) return journalChainGenesis(partition);
  const found = await client.query<{ entry_digest: string }>(
    sql`SELECT entry_digest FROM journal_entry WHERE tenant = ${partition.tenant} AND project = ${partition.project} AND seq = ${head}`,
  );
  const row = found.rows[0];
  if (row === undefined) {
    throw new Error(
      `postgres journal: ${partition.tenant}/${partition.project} claims head ${String(head)} with no entry there`,
    );
  }
  return row.entry_digest;
}

export async function postgresJournalWrite(
  client: pg.PoolClient,
  lease: Lease,
  entry: Entry,
  cause: DecisionCause,
  configuration: ConfigurationPin,
): Promise<void> {
  if (entry.seq !== lease.head + 1) {
    throw new Error(
      `postgres journal: entry ${String(entry.seq)} was offered against head ${String(lease.head)}`,
    );
  }
  const previous = await postgresJournalPrevious(
    client,
    lease.partition,
    lease.head,
  );
  const entryText = encodeEntry(entry);
  const envelope: JournalIntegrityEnvelope = {
    entryText,
    cause,
    configuration,
    eventSchemaVersion: 1,
    decisionSemanticsVersion: decisionSemanticsVersionCurrent,
  };
  await client.query(
    sql`INSERT INTO journal_entry
       (tenant, project, seq, entry, entry_digest, prev_digest, owner, fencing_epoch,
        recovery_epoch, cause_kind, cause_id, configuration_revision,
        configuration_digest, event_schema_version, decision_semantics_version,
        integrity_version)
     VALUES (${lease.partition.tenant}, ${lease.partition.project}, ${entry.seq},
             ${entryText},
             ${journalEnvelopeDigest(lease.partition, previous, envelope)},
             ${previous}, ${lease.owner}, ${lease.fencingEpoch},
             ${lease.recoveryEpoch}, ${cause.kind}, ${cause.id},
             ${configuration.configurationRevision},
             ${configuration.configurationDigest},
             ${envelope.eventSchemaVersion},
             ${envelope.decisionSemanticsVersion}, 2)`,
  );
  await client.query(
    sql`UPDATE project SET head = ${entry.seq} WHERE tenant = ${lease.partition.tenant} AND project = ${lease.partition.project}`,
  );
}

function storedJournalRowSemantics(row: {
  readonly integrity_version: number;
  readonly decision_semantics_version: number;
}): number {
  return row.integrity_version === 1 ? 1 : row.decision_semantics_version;
}

function postgresJournalStored(
  partition: Partition,
  rows: readonly StoredJournalRow[],
  configurations: StoredJournalConfigurations,
): Parsed<readonly StoredEntry[]> {
  const stored: StoredEntry[] = [];
  const attested = storedJournalConfigurationsAttested(configurations);
  let previous = journalChainGenesis(partition);
  for (const row of rows) {
    if (!storedJournalRowVerified(row, partition, previous, attested)) {
      return {
        parsed: "Refused",
        why: `the stored envelope of row ${row.seq} failed integrity verification`,
      };
    }
    const semantics = storedJournalRowSemantics(row);
    if (!isDecisionSemanticsVersion(semantics)) {
      return {
        parsed: "Refused",
        why: `stored row ${row.seq} declares decision semantics ${String(semantics)}, which this image has no deciders for`,
      };
    }
    let parsed: Parsed<Entry>;
    try {
      parsed = parseEntry(JSON.parse(row.entry) as unknown);
    } catch {
      return {
        parsed: "Refused",
        why: `stored row ${row.seq} is not JSON: ${row.entry}`,
      };
    }
    if (parsed.parsed === "Refused")
      return {
        parsed: "Refused",
        why: `stored row ${row.seq}: ${parsed.why}`,
      };
    stored.push({ entry: parsed.value, semantics });
    previous = row.entry_digest;
  }
  return { parsed: "Ok", value: stored };
}

async function postgresJournalEntries(
  client: pg.PoolClient,
  standing: ProjectStanding,
): Promise<Parsed<readonly StoredEntry[]>> {
  const { tenant, project } = standing.partition;
  const rows = await storedJournalRows(client, standing.partition);
  if (rows.length !== standing.head) {
    throw new Error(
      `postgres journal: ${tenant}/${project} claims head ${String(standing.head)} over ${String(rows.length)} stored entries`,
    );
  }
  return postgresJournalStored(
    standing.partition,
    rows,
    await storedJournalConfigurations(client, standing.partition),
  );
}

export async function postgresJournalLoad(
  pool: pg.Pool,
  lease: Lease,
): Promise<Parsed<readonly StoredEntry[]>> {
  return postgresTransaction(pool, async (client) => {
    const row = await postgresOwnershipLockKnown(client, lease.partition);
    if (!(await postgresOwnershipHonours(client, row, lease))) {
      const { tenant, project } = lease.partition;
      return {
        parsed: "Refused",
        why: `the lease on ${tenant}/${project} is no longer honoured, so a replay under it would begin outside its tenure`,
      };
    }
    return postgresJournalEntries(client, projectRowStanding(row));
  });
}

const journalLegalityPartitionsMax = 1024;

type PostgresJournalPartitions =
  | { readonly listed: "Listed"; readonly partitions: readonly Partition[] }
  | { readonly listed: "Incomplete"; readonly why: string };

async function postgresJournalPartitions(
  pool: pg.Pool,
): Promise<PostgresJournalPartitions> {
  const found = await pool.query<{ tenant: string; project: string }>(
    sql`SELECT DISTINCT tenant,project FROM journal_entry
        ORDER BY tenant,project LIMIT ${journalLegalityPartitionsMax}`,
  );
  if (found.rows.length === journalLegalityPartitionsMax) {
    return {
      listed: "Incomplete",
      why: `more journaled partitions than the ${String(journalLegalityPartitionsMax)} one legality scan reads`,
    };
  }
  return {
    listed: "Listed",
    partitions: found.rows.map((row) => ({
      tenant: asTenantId(row.tenant),
      project: asProjectId(row.project),
    })),
  };
}

export function postgresJournalLegality(
  pool: pg.Pool,
): RuntimeStoredJournalSource {
  return {
    scan: async (signal) => {
      const listed = await postgresJournalPartitions(pool);
      if (listed.listed === "Incomplete")
        return { scanned: "Incomplete", why: listed.why };
      const unreplayable: string[] = [];
      for (const partition of listed.partitions) {
        signal.throwIfAborted();
        const stored = await postgresTransaction(pool, (client) =>
          storedJournalRows(client, partition).then(async (rows) =>
            postgresJournalStored(
              partition,
              rows,
              await storedJournalConfigurations(client, partition),
            ),
          ),
        );
        const why =
          stored.parsed === "Refused"
            ? stored.why
            : storedJournalLegalOn(stored.value)
              ? undefined
              : "the stored history is not one this image could have decided";
        if (why !== undefined)
          unreplayable.push(`${partition.tenant}/${partition.project}: ${why}`);
      }
      return { scanned: "Scanned", unreplayable };
    },
  };
}
