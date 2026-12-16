import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import { forgeInstallationsAnsweredMax } from "../../contract/http.ts";
import {
  asForgeAccount,
  asForgeAccountKind,
  asForgeApp,
  asForgeId,
  asForgeInstallationId,
  type ForgeInstallation,
  type ForgeInstallationId,
  type ForgeInstallationStore,
} from "../../interpreter/forgeInstallation.ts";
import type {
  ForgeInstallationClaim,
  ForgeInstallationClaimed,
  ForgeInstallationClaims,
  ForgeInstallationClaimsPage,
  ForgeInstallationRecorded,
  ForgeInstallationRecording,
} from "../../interpreter/forgeInstallationClaim.ts";
import { allForgeInstallationRecorded } from "../../interpreter/forgeInstallationClaim.ts";
import type { TenantId } from "../../interpreter/projectStore.ts";
import { projectRowInstant } from "./rows.ts";

export function postgresForgeInstallations(
  pool: pg.Pool,
): ForgeInstallationStore {
  return {
    installation: async (query): Promise<ForgeInstallation | undefined> => {
      const found = await pool.query<{
        installation_id: string;
      }>(
        sql`SELECT installation_id
              FROM forge_installation
              WHERE forge = ${query.forge}
                AND app = ${query.app}
                AND account = ${query.account}
                AND tenant = ${query.tenant}`,
      );
      const row = found.rows[0];
      return row === undefined
        ? undefined
        : {
            forge: asForgeId(query.forge),
            app: asForgeApp(query.app),
            account: asForgeAccount(query.account),
            installationId: asForgeInstallationId(row.installation_id),
          };
    },
  };
}

interface ForgeInstallationRow {
  forge: string;
  app: string;
  account: string;
  account_kind: string;
  installation_id: string;
  claimed_at: string | null;
}

function forgeInstallationClaimed(
  row: ForgeInstallationRow,
): ForgeInstallationClaimed {
  return {
    forge: asForgeId(row.forge),
    app: asForgeApp(row.app),
    account: asForgeAccount(row.account),
    accountKind: asForgeAccountKind(row.account_kind),
    installationId: asForgeInstallationId(row.installation_id),
    claimedAt: projectRowInstant(row.claimed_at, "claim time"),
  };
}

async function forgeInstallationClaimsPage(
  pool: pg.Pool,
  tenant: TenantId,
): Promise<ForgeInstallationClaimsPage> {
  const found = await pool.query<ForgeInstallationRow>(
    sql`SELECT forge,app,account,account_kind,installation_id,
               to_char(claimed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS claimed_at
          FROM forge_installation
          WHERE tenant = ${tenant}
          ORDER BY forge_installation.claimed_at,forge,app,account
          LIMIT ${forgeInstallationsAnsweredMax + 1}`,
  );
  return {
    claims: found.rows
      .slice(0, forgeInstallationsAnsweredMax)
      .map(forgeInstallationClaimed),
    truncated: found.rows.length > forgeInstallationsAnsweredMax,
  };
}

async function forgeInstallationClaim(
  pool: pg.Pool,
  tenant: TenantId,
  installationId: ForgeInstallationId,
): Promise<ForgeInstallationClaimed | undefined> {
  const found = await pool.query<ForgeInstallationRow>(
    sql`SELECT forge,app,account,account_kind,installation_id,
               to_char(claimed_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"')::text AS claimed_at
          FROM forge_installation
          WHERE tenant = ${tenant} AND installation_id = ${installationId}
          ORDER BY forge,app,account
          LIMIT 1`,
  );
  const row = found.rows[0];
  return row === undefined ? undefined : forgeInstallationClaimed(row);
}

export function postgresForgeInstallationClaims(
  pool: pg.Pool,
): ForgeInstallationClaims {
  return {
    claims: (tenant) => forgeInstallationClaimsPage(pool, tenant),
    claim: (tenant, installationId) =>
      forgeInstallationClaim(pool, tenant, installationId),
  };
}

export function postgresForgeInstallationRecording(
  pool: pg.Pool,
): ForgeInstallationRecording {
  return {
    record: async (claim: ForgeInstallationClaim) => {
      const found = await pool.query<{ outcome: string | null }>(
        sql`SELECT record_forge_installation(
          ${claim.forge},${claim.app},${claim.account},${claim.accountKind},
          ${claim.installationId},${claim.tenant},
          ${claim.authority.kind},${claim.authority.subject})::text AS outcome`,
      );
      const outcome = found.rows[0]?.outcome;
      if (
        outcome === null ||
        outcome === undefined ||
        !allForgeInstallationRecorded.includes(
          outcome as ForgeInstallationRecorded,
        )
      )
        throw new Error(
          `forge installation: unknown outcome ${String(outcome)}`,
        );
      return outcome as ForgeInstallationRecorded;
    },
  };
}
