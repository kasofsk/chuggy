import { sql } from "@ts-safeql/sql-tag";
import { createHash } from "node:crypto";
import type pg from "pg";

import { personalRunnersMax } from "../../contract/http.ts";
import {
  workerRunnerCredentialAgents,
  type WorkerPoolCredentialPause,
  type WorkerRunner,
  type WorkerRunnerCredentials,
} from "../../contract/workerPool.ts";
import { asPrincipal, type Principal } from "../../interpreter/principal.ts";
import { asProjectId } from "../../interpreter/projectStore.ts";
import type {
  ChatHostIdentity,
  PersonalRunnerIdentity,
  PoolPlaneIdentity,
  WorkerPoolAssignments,
  WorkerPoolClaimTerms,
  WorkerPoolExecutionHolds,
  WorkerPoolRoster,
  WorkerPoolRunners,
} from "../../interpreter/workerPool.ts";
import {
  personalExecutionClaimed,
  personalExecutionCredentialOutcomes,
  personalExecutionWaiting,
  personalExecutionsAllowlisted,
  personalExecutionsPolled,
  postgresPersonalExecutionHolds,
} from "./personalExecutions.ts";
import { postgresTransaction } from "./pool.ts";

function workerPoolDigest(bearer: string): string {
  return createHash("sha256").update(bearer, "utf8").digest("hex");
}

export function workerPoolRunnerKept(row: {
  readonly runner_package: string | null;
  readonly runner_version: string | null;
}): { readonly runner?: WorkerRunner } {
  return row.runner_package === null || row.runner_version === null
    ? {}
    : {
        runner: { package: row.runner_package, version: row.runner_version },
      };
}

function workerPoolCeilingRead(kept: string | null): number | undefined {
  return kept === null ? undefined : Number(kept);
}

async function postgresChatHostNamed(
  pool: pg.Pool,
  identity: ChatHostIdentity,
  kept: {
    readonly named: string | null;
    readonly version: string | null;
    readonly credentialsNamed: string | null;
    readonly hosted: string[] | null;
    readonly ticketWakes: string | null;
  },
): Promise<void> {
  const { named, version, credentialsNamed, hosted, ticketWakes } = kept;
  await pool.query(sql`UPDATE chat_host h
    SET runner_package=${named},runner_version=${version},
        credentials_named=${credentialsNamed}::jsonb,
        session_capabilities=${hosted}::text[],
        ticket_wakes=${ticketWakes}::text
    WHERE h.tenant=${identity.tenant} AND h.owner=${identity.owner}
      AND h.principal=${identity.principal}
      AND (h.runner_package,h.runner_version,h.credentials_named,
           h.session_capabilities,h.ticket_wakes)
        IS DISTINCT FROM (${named}::text,${version}::text,
          ${credentialsNamed}::jsonb,${hosted}::text[],${ticketWakes}::text)`);
}

export function postgresWorkerPoolRunners(pool: pg.Pool): WorkerPoolRunners {
  return {
    named: async (
      identity,
      runner,
      capabilities,
      memoryCeilingMib,
      agentsAdvertised = false,
      credentials = {},
      sessionCapabilities,
      ticketWakes,
    ) => {
      const named = runner?.package ?? null;
      const version = runner?.version ?? null;
      const advertised = capabilities === undefined ? null : [...capabilities];
      const ceiling = memoryCeilingMib ?? null;
      const credentialsNamed =
        Object.keys(credentials).length === 0
          ? null
          : JSON.stringify(credentials);
      switch (identity.kind) {
        case "Personal":
          await pool.query(sql`UPDATE personal_runner r
            SET runner_package=${named},runner_version=${version},
                capabilities=COALESCE(${advertised}::text[],r.capabilities),
                memory_ceiling_mib=COALESCE(${ceiling}::bigint,r.memory_ceiling_mib),
                agents_advertised=${agentsAdvertised}::boolean,
                credentials_named=${credentialsNamed}::jsonb
            WHERE r.tenant=${identity.tenant} AND r.owner=${identity.owner}
              AND r.principal=${identity.principal}
              AND (r.runner_package,r.runner_version,r.capabilities,r.memory_ceiling_mib,
                   r.agents_advertised,r.credentials_named)
                IS DISTINCT FROM (${named}::text,${version}::text,
                  COALESCE(${advertised}::text[],r.capabilities),
                  COALESCE(${ceiling}::bigint,r.memory_ceiling_mib),
                  ${agentsAdvertised}::boolean,${credentialsNamed}::jsonb)`);
          return;
        case "ChatHost":
          await postgresChatHostNamed(pool, identity, {
            named,
            version,
            credentialsNamed,
            hosted:
              sessionCapabilities === undefined
                ? null
                : [...sessionCapabilities],
            ticketWakes: ticketWakes ?? null,
          });
          return;
      }
    },
  };
}

export function postgresWorkerPoolRoster(pool: pg.Pool): WorkerPoolRoster {
  return {
    personal: async (partition, owner) => {
      const found = await pool.query<{
        principal: string;
        capabilities: string[];
        memory_ceiling_mib: string | null;
        projects: string[] | null;
      }>(sql`SELECT r.principal,r.capabilities,r.memory_ceiling_mib,
          (SELECT array_agg(l.project ORDER BY l.project)
             FROM personal_runner_project l
            WHERE l.tenant=r.tenant AND l.owner=r.owner) AS projects
        FROM personal_runner r
        WHERE r.tenant=${partition.tenant} AND r.owner=${owner}
        ORDER BY r.principal LIMIT ${personalRunnersMax}`);
      return found.rows.map((row) => ({
        owner,
        principal: asPrincipal(row.principal),
        capabilities: row.capabilities,
        memoryCeilingMib: workerPoolCeilingRead(row.memory_ceiling_mib),
        allowlist: (row.projects ?? []).map((project) => ({
          tenant: partition.tenant,
          project: asProjectId(project),
        })),
      }));
    },
  };
}

function workerPoolClaimTermsChecked(terms: WorkerPoolClaimTerms): void {
  if (!Number.isSafeInteger(terms.leaseSecs) || terms.leaseSecs < 1)
    throw new RangeError("invalid worker pool lease");
  if (!Number.isSafeInteger(terms.heldMax) || terms.heldMax < 1)
    throw new RangeError("invalid worker pool held bound");
  if (
    !Number.isSafeInteger(terms.memoryMibDefault) ||
    terms.memoryMibDefault < 1
  )
    throw new RangeError("invalid worker pool memory default");
  if (
    terms.memoryRoomMib !== undefined &&
    (!Number.isSafeInteger(terms.memoryRoomMib) || terms.memoryRoomMib < 0)
  )
    throw new RangeError("invalid worker pool memory room");
  if (!Number.isSafeInteger(terms.jobsLeft) || terms.jobsLeft < 1)
    throw new RangeError("invalid worker pool jobs left");
}

const chatHostExecutionHolds: WorkerPoolExecutionHolds<ChatHostIdentity> = {
  renew: () => Promise.resolve(false),
  refuse: () => Promise.resolve(false),
  release: () => Promise.resolve(false),
  held: () => Promise.resolve(false),
  heldImages: () => Promise.resolve([]),
};

function executionHoldsRouted<Answer>(
  identity: PoolPlaneIdentity,
  sides: {
    readonly Personal: WorkerPoolExecutionHolds<PersonalRunnerIdentity>;
    readonly ChatHost: WorkerPoolExecutionHolds<ChatHostIdentity>;
  },
  call: <Identity>(
    side: WorkerPoolExecutionHolds<Identity>,
    held: Identity,
  ) => Answer,
): Answer {
  switch (identity.kind) {
    case "Personal":
      return call(sides.Personal, identity);
    case "ChatHost":
      return call(sides.ChatHost, identity);
  }
}

function postgresExecutionHoldsRouted(
  pool: pg.Pool,
): WorkerPoolExecutionHolds<PoolPlaneIdentity> {
  const sides = {
    Personal: postgresPersonalExecutionHolds(pool),
    ChatHost: chatHostExecutionHolds,
  };
  return {
    renew: (identity, assignment, leaseSecs) =>
      executionHoldsRouted(identity, sides, (side, held) =>
        side.renew(held, assignment, leaseSecs),
      ),
    refuse: (identity, assignment, evidence, fault) =>
      executionHoldsRouted(identity, sides, (side, held) =>
        side.refuse(held, assignment, evidence, fault),
      ),
    release: (identity, assignment) =>
      executionHoldsRouted(identity, sides, (side, held) =>
        side.release(held, assignment),
      ),
    held: (identity, assignment) =>
      executionHoldsRouted(identity, sides, (side, held) =>
        side.held(held, assignment),
      ),
    heldImages: (identity, heldMax) =>
      executionHoldsRouted(identity, sides, (side, held) =>
        side.heldImages(held, heldMax),
      ),
  };
}

async function workerPoolCredentialPauses(
  pool: pg.Pool,
  identity: PoolPlaneIdentity,
  credentials: WorkerRunnerCredentials,
): Promise<WorkerPoolCredentialPause[]> {
  if (Object.keys(credentials).length === 0) return [];
  return workerPoolCredentialPausesOf(pool, identity.owner, credentials);
}

async function workerPoolCredentialPausesOf(
  pool: pg.Pool,
  account: Principal,
  credentials: WorkerRunnerCredentials,
): Promise<WorkerPoolCredentialPause[]> {
  const found = await pool.query<{
    agent: string | null;
    credential: string | null;
    paused_until: string;
  }>(
    sql`SELECT n.agent,p.credential,
          ceil(extract(epoch FROM p.paused_until))::bigint::text AS paused_until
        FROM jsonb_each(${JSON.stringify(credentials)}::jsonb) n(agent,names)
        CROSS JOIN LATERAL agent_account_named_credential_pauses(${account},n.agent,
          ARRAY(SELECT jsonb_array_elements_text(n.names))) p
        ORDER BY n.agent,p.credential`,
  );
  return found.rows.map(workerPoolCredentialPauseRow);
}

function workerPoolCredentialPauseRow(row: {
  readonly agent: string | null;
  readonly credential: string | null;
  readonly paused_until: string;
}): WorkerPoolCredentialPause {
  if (row.credential === null)
    throw new Error("a credential pause names no credential");
  const agent = workerRunnerCredentialAgents.find(
    (known) => known === row.agent,
  );
  if (agent === undefined)
    throw new Error(
      `no credential pause is read of agent ${String(row.agent)}`,
    );
  return {
    agent,
    credential: row.credential,
    pausedUntil: Number(row.paused_until),
  };
}

export function postgresWorkerPoolAssignments(
  pool: pg.Pool,
): WorkerPoolAssignments {
  return {
    claimPersonal: async (identity, terms, assignment, bearer, projects) => {
      workerPoolClaimTermsChecked(terms);
      return postgresTransaction(pool, (client) =>
        personalExecutionClaimed(client, identity, terms, {
          assignment,
          digest: workerPoolDigest(bearer),
          projects,
        }),
      );
    },
    waitingPersonal: async (identity, terms, projects) => {
      workerPoolClaimTermsChecked(terms);
      return personalExecutionWaiting(pool, identity, terms, projects);
    },
    allowlisted: (identity) => personalExecutionsAllowlisted(pool, identity),
    credentialOutcomes: (identity, assignments) =>
      personalExecutionCredentialOutcomes(pool, identity, assignments),
    credentialPauses: (identity, credentials) =>
      workerPoolCredentialPauses(pool, identity, credentials),
    polled: (identity, executions, memoryRoomMib) =>
      personalExecutionsPolled(pool, identity, executions, memoryRoomMib),
    ...postgresExecutionHoldsRouted(pool),
  };
}
