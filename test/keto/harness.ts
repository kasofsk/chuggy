import { randomUUID } from "node:crypto";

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
  checkedProjectAccessSettings,
  type ProjectAccess,
  type ProjectAccessSettings,
} from "../../src/interpreter/projectAccess.ts";
import {
  oidcPrincipal,
  type Principal,
} from "../../src/interpreter/principal.ts";
import type { TenantClaims } from "../../src/interpreter/projectCreation.ts";
import {
  checkedProjectGrantSettings,
  type ProjectGrantWriter,
} from "../../src/interpreter/projectGrant.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";

export const ketoHarnessIssuer = "https://accounts.keto.test";

function ketoHarnessUrl(variable: string): string {
  const url = process.env[variable];
  if (url === undefined || url === "")
    throw new Error(
      `${variable} is unset; this suite is run by .chug/tasks/check-spicedb.sh, which starts Keto and sets it`,
    );
  return url;
}

export function ketoHarnessReadUrl(): string {
  return ketoHarnessUrl("CHUG_KETO_READ_URL");
}

export function ketoHarnessWriteUrl(): string {
  return ketoHarnessUrl("CHUG_KETO_WRITE_URL");
}

function ketoHarnessReadSettings(): ProjectAccessSettings {
  return checkedProjectAccessSettings({
    readUrl: ketoHarnessReadUrl(),
    requestTimeoutMs: 2_000,
  });
}

export function ketoHarnessAccess(): ProjectAccess {
  return ketoProjectAccess(ketoHarnessReadSettings());
}

export function ketoHarnessClaims(): TenantClaims {
  return ketoTenantClaims(ketoHarnessReadSettings());
}

export function ketoHarnessTuples(): AccessTupleReader {
  return ketoAccessTuples(ketoHarnessReadSettings());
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
    ketoHarnessReadSettings(),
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

export function ketoHarnessSomeone(label: string): Principal {
  return oidcPrincipal(ketoHarnessIssuer, `${label}-${randomUUID()}`);
}
