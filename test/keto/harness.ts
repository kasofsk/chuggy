import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";

import {
  ketoProjectAccess,
  ketoReadiness,
  ketoTenantClaims,
} from "../../src/adapters/keto/projectAccess.ts";
import { ketoProjectGrants } from "../../src/adapters/keto/projectGrants.ts";
import { ketoAccessErasure } from "../../src/adapters/keto/accessErasure.ts";
import type { AccessErasure } from "../../src/interpreter/unrunDeletion.ts";
import { ketoAccessTuples } from "../../src/adapters/keto/accessTuples.ts";
import type { AccessTupleReader } from "../../src/interpreter/accessPlane.ts";
import {
  allProjectAccessKinds,
  allSiteAccessKinds,
  allTenantAccessKinds,
  checkedProjectAccessSettings,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  type ProjectAccess,
  type ProjectAccessKind,
  type SiteAccessKind,
  type TenantAccessKind,
} from "../../src/interpreter/projectAccess.ts";
import {
  oidcPrincipal,
  type Principal,
} from "../../src/interpreter/principal.ts";
import type { TenantClaims } from "../../src/interpreter/projectCreation.ts";
import {
  checkedProjectGrantSettings,
  siteAuthorityDefaults,
  type ProjectGrant,
  type ProjectGrantWriter,
} from "../../src/interpreter/projectGrant.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";

export const ketoHarnessReadUrlVar = "CHUG_KETO_READ_URL";
export const ketoHarnessWriteUrlVar = "CHUG_KETO_WRITE_URL";

export const ketoHarnessIssuer = "https://accounts.keto.test";

function ketoHarnessUrl(variable: string): string {
  const url = process.env[variable];
  if (url === undefined || url === "")
    throw new Error(
      `${variable} is unset; this suite is run by .chug/tasks/check-keto.sh, which starts an authority and sets it`,
    );
  return url;
}

export function ketoHarnessReadUrl(): string {
  return ketoHarnessUrl(ketoHarnessReadUrlVar);
}

export function ketoHarnessWriteUrl(): string {
  return ketoHarnessUrl(ketoHarnessWriteUrlVar);
}

export function ketoHarnessAccess(): ProjectAccess {
  return ketoHarnessAccessAt(ketoHarnessReadUrl());
}

export function ketoHarnessAccessAt(readUrl: string): ProjectAccess {
  return ketoProjectAccess(
    checkedProjectAccessSettings({ readUrl, requestTimeoutMs: 2_000 }),
  );
}

export function ketoHarnessClaims(): TenantClaims {
  return ketoTenantClaims(
    checkedProjectAccessSettings({
      readUrl: ketoHarnessReadUrl(),
      requestTimeoutMs: 2_000,
    }),
  );
}

export function ketoHarnessTuples(): AccessTupleReader {
  return ketoAccessTuples(
    checkedProjectAccessSettings({
      readUrl: ketoHarnessReadUrl(),
      requestTimeoutMs: 2_000,
    }),
  );
}

export function ketoHarnessReadinessAt(readUrl: string): {
  ready(): Promise<boolean>;
} {
  return ketoReadiness(
    checkedProjectAccessSettings({ readUrl, requestTimeoutMs: 2_000 }),
  );
}

export function ketoHarnessGrants(): ProjectGrantWriter {
  return ketoProjectGrants(
    checkedProjectGrantSettings({ writeUrl: ketoHarnessWriteUrl() }),
  );
}

export function ketoHarnessErasure(): AccessErasure {
  return ketoAccessErasure(
    checkedProjectAccessSettings({
      readUrl: ketoHarnessReadUrl(),
      requestTimeoutMs: 2_000,
    }),
    checkedProjectGrantSettings({ writeUrl: ketoHarnessWriteUrl() }),
  );
}

export function ketoHarnessPartition(label: string): Partition {
  const suffix = randomUUID();
  return {
    tenant: asTenantId(`keto/${label}-${suffix}`),
    project: asProjectId(`web/${label}-${suffix}`),
  };
}

export const ketoHarnessRoleKinds: readonly ProjectAccessKind[] = [
  "Read",
  "Mutate",
  "DispatchTicket",
  "ManageProjectSelector",
  "OverrideTicketConfig",
  "SkipPlannedEvaluations",
  "MergeProposals",
  "MakeAccessTokens",
  "ChatMetadata",
  "Execute",
  "Administer",
];

async function ketoHarnessHeld(grant: ProjectGrant): Promise<boolean> {
  const url = new URL("relation-tuples", ketoHarnessReadUrl());
  url.searchParams.set("namespace", grant.namespace);
  url.searchParams.set("object", grant.object);
  url.searchParams.set("relation", grant.relation);
  if (grant.holder.subject === "Principal")
    url.searchParams.set("subject_id", grant.holder.principal);
  else {
    url.searchParams.set("subject_set.namespace", grant.holder.namespace);
    url.searchParams.set("subject_set.object", grant.holder.object);
    url.searchParams.set(
      "subject_set.relation",
      grant.holder.subject === "Holders" ? grant.holder.relation : "",
    );
  }
  url.searchParams.set("page_size", "1");
  const answered = await fetch(url);
  if (!answered.ok)
    throw new Error(
      `the listing of ${url.toString()} answered ${String(answered.status)}`,
    );
  const listed = (await answered.json()) as { relation_tuples: unknown[] };
  return listed.relation_tuples.length > 0;
}

export async function ketoHarnessSiteDefaults(): Promise<void> {
  const grants = ketoHarnessGrants();
  for (const grant of siteAuthorityDefaults())
    if (!(await ketoHarnessHeld(grant))) await grants.write(grant);
}

export function ketoHarnessSomeone(label: string): Principal {
  return oidcPrincipal(ketoHarnessIssuer, `${label}-${randomUUID()}`);
}

const ketoHarnessTenantRoleKinds: readonly TenantAccessKind[] = [
  "AdministerTenant",
  "ExecuteHosted",
  "RegisterPersonalRunner",
  "OpenUnscopedChat",
];

export interface KetoHarnessAuthority {
  readonly site: readonly SiteAccessKind[];
  readonly tenant: readonly TenantAccessKind[];
  readonly project: readonly ProjectAccessKind[];
}

export const ketoHarnessHeldNothing: KetoHarnessAuthority = {
  site: [],
  tenant: [],
  project: [],
};

export const ketoHarnessProjectAuthorities: readonly ProjectAccessKind[] = [
  "GrantProjectAdmin",
  "GrantDeveloper",
  "GrantDispatcher",
  "GrantViewer",
  "ManageProjectAuthorities",
];

export async function ketoHarnessAuthorityHeld(
  principal: Principal,
  partition: Partition,
): Promise<KetoHarnessAuthority> {
  const access = ketoHarnessAccess();
  const site: SiteAccessKind[] = [];
  for (const kind of allSiteAccessKinds)
    if ((await access.authorizeSite(principal, kind)) !== undefined)
      site.push(kind);
  const tenant: TenantAccessKind[] = [];
  for (const kind of allTenantAccessKinds)
    if (
      !ketoHarnessTenantRoleKinds.includes(kind) &&
      (await access.authorizeTenant(principal, partition.tenant, kind)) !==
        undefined
    )
      tenant.push(kind);
  const project: ProjectAccessKind[] = [];
  for (const kind of allProjectAccessKinds)
    if (
      !ketoHarnessRoleKinds.includes(kind) &&
      (await access.authorize(principal, partition, kind)) !== undefined
    )
      project.push(kind);
  return { site, tenant, project };
}

export function ketoHarnessSiteAdministratorGrant(
  principal: Principal,
): ProjectGrant {
  return {
    namespace: projectAccessSiteNamespace,
    object: projectAccessSiteObject,
    relation: "admins",
    holder: { subject: "Principal", principal },
  };
}

export async function ketoHarnessWithSiteAdministrator(
  run: (administrator: Principal) => Promise<void>,
): Promise<void> {
  const grants = ketoHarnessGrants();
  const administrator = ketoHarnessSomeone("site-admin");
  await grants.write(ketoHarnessSiteAdministratorGrant(administrator));
  try {
    await run(administrator);
  } finally {
    await grants.remove(ketoHarnessSiteAdministratorGrant(administrator));
  }
}

export function ketoHarnessTenantCreatorGrant(
  principal: Principal,
): ProjectGrant {
  return {
    namespace: projectAccessSiteNamespace,
    object: projectAccessSiteObject,
    relation: "tenant_creators",
    holder: { subject: "Principal", principal },
  };
}

export async function ketoHarnessAsTenantCreator<Answer>(
  principal: Principal,
  run: () => Promise<Answer>,
): Promise<Answer> {
  const grants = ketoHarnessGrants();
  await grants.write(ketoHarnessTenantCreatorGrant(principal));
  try {
    return await run();
  } finally {
    await grants.remove(ketoHarnessTenantCreatorGrant(principal));
  }
}

const ketoHarnessExecute = promisify(execFile);

export interface KetoHarnessCommandRun {
  readonly code: number;
  readonly output: string;
}

export async function ketoHarnessCommand(
  root: string,
  environment: Readonly<Record<string, string>>,
): Promise<KetoHarnessCommandRun> {
  try {
    const ran = await ketoHarnessExecute(
      process.execPath,
      ["--experimental-strip-types", root],
      {
        cwd: process.cwd(),
        env: {
          ...process.env,
          CHUG_PROVISION_KETO_READ_URL: ketoHarnessReadUrl(),
          CHUG_PROVISION_KETO_WRITE_URL: ketoHarnessWriteUrl(),
          CHUG_API_OIDC_ISSUER: ketoHarnessIssuer,
          ...environment,
        },
      },
    );
    return { code: 0, output: ran.stdout };
  } catch (failure) {
    const ran = failure as { code?: number; stderr?: string };
    return { code: ran.code ?? 1, output: ran.stderr ?? "" };
  }
}
