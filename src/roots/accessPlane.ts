import { createHash, randomBytes, randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";

import type { FastifyInstance } from "fastify";

import { createAccessPlaneApp } from "../adapters/http/accessPlaneServer.ts";
import {
  oidcAuthentication,
  type OidcAuthenticationConfig,
} from "../adapters/http/oidc.ts";
import type { PrincipalAuthentication } from "../adapters/http/server.ts";
import { githubUserLookup } from "../adapters/forge/githubUserLookup.ts";
import { kratosAccessCourier } from "../adapters/kratos/courier.ts";
import { kratosAccessDirectory } from "../adapters/kratos/identities.ts";
import { postgresInviteLinks } from "../adapters/postgres/inviteLinks.ts";
import { postgresPool } from "../adapters/postgres/pool.ts";
import { postgresTenantNames } from "../adapters/postgres/tenantNames.ts";
import { accessPlaneRole } from "../adapters/postgres/schema/shared.ts";
import {
  checkedAccessDirectorySettings,
  type AccessDirectorySettings,
} from "../interpreter/accessDirectory.ts";
import { accessAbilities } from "../interpreter/accessAbilities.ts";
import { accessAuthorities } from "../interpreter/accessAuthorities.ts";
import { accessAuthorityHolders } from "../interpreter/accessAuthorityHolders.ts";
import { accessCallerAccount } from "../interpreter/accessCallerAccount.ts";
import { accessCallerTenants } from "../interpreter/accessCallerTenants.ts";
import { accessCodeLimit } from "../interpreter/accessCodeLimit.ts";
import { accessInvitations } from "../interpreter/accessInvitation.ts";
import { accessInviteLinks } from "../interpreter/accessInviteLink.ts";
import { accessOwnerInvitations } from "../interpreter/accessOwnerInvitation.ts";
import { accessSiteTenants } from "../interpreter/accessSiteTenants.ts";
import { accessTenantNames } from "../interpreter/accessTenantNames.ts";
import {
  accessPlane,
  accessPlaneBoundsDefault,
} from "../interpreter/accessPlane.ts";
import { projectAccessTimeoutMsDefault } from "../interpreter/projectAccess.ts";
import {
  accessAuthorityComposed,
  accessAuthoritySettings,
  type AccessAuthoritySettings,
} from "./accessAuthority.ts";
import {
  planeEnvironmentPositive,
  planeEnvironmentRequired,
} from "./planeEnvironment.ts";
import { planeAuthorityClosing, planeStopping } from "./planeStopping.ts";

export interface AccessPlaneEnvironment {
  readonly oidc: OidcAuthenticationConfig;
  readonly authority: AccessAuthoritySettings<"Required", "Required">;
  readonly directory: AccessDirectorySettings | undefined;
  readonly databaseUrl: string | undefined;
  readonly host: string;
  readonly port: number;
}

function accessPlaneDirectory(): AccessDirectorySettings | undefined {
  const adminUrl = process.env["CHUG_ACCESS_PLANE_KRATOS_ADMIN_URL"];
  if (adminUrl === undefined || adminUrl.length === 0) return undefined;
  return checkedAccessDirectorySettings({
    adminUrl,
    requestTimeoutMs: planeEnvironmentPositive(
      "CHUG_ACCESS_PLANE_KRATOS_TIMEOUT_MS",
      projectAccessTimeoutMsDefault,
    ),
  });
}

function accessPlaneDatabaseUrl(): string | undefined {
  const url = process.env["CHUG_ACCESS_PLANE_DATABASE_URL"];
  return url === undefined || url.length === 0 ? undefined : url;
}

function accessPlaneLinks(url: string) {
  const pool = postgresPool(url);
  return {
    pool,
    store: postgresInviteLinks(pool),
    names: postgresTenantNames(pool),
    secrets: {
      draw: () => randomBytes(32).toString("base64url"),
      digest: (token: string) =>
        createHash("sha256").update(token).digest("hex"),
      workspace: () => randomUUID(),
    },
    ready: async () => {
      try {
        const found = await pool.query<{ current_role: string }>(
          "SELECT current_user AS current_role",
        );
        return found.rows[0]?.current_role === accessPlaneRole;
      } catch {
        return false;
      }
    },
  };
}

export function accessPlaneEnvironment(): AccessPlaneEnvironment {
  const authority = accessAuthoritySettings("CHUG_ACCESS_PLANE_", process.env, {
    read: "Required",
    write: "Required",
    timeout: "ReadAndWrite",
    bound: planeEnvironmentPositive,
  });
  return {
    oidc: {
      issuer: planeEnvironmentRequired("CHUG_ACCESS_PLANE_OIDC_ISSUER"),
      audience: planeEnvironmentRequired("CHUG_ACCESS_PLANE_OIDC_AUDIENCE"),
      algorithms: planeEnvironmentRequired("CHUG_ACCESS_PLANE_OIDC_ALGORITHMS")
        .split(",")
        .map((algorithm) => algorithm.trim()),
      discoveryTimeoutMs: planeEnvironmentPositive(
        "CHUG_ACCESS_PLANE_OIDC_DISCOVERY_TIMEOUT_MS",
        5_000,
      ),
      jwksTimeoutMs: planeEnvironmentPositive(
        "CHUG_ACCESS_PLANE_OIDC_JWKS_TIMEOUT_MS",
        5_000,
      ),
    },
    authority,
    directory: accessPlaneDirectory(),
    databaseUrl: accessPlaneDatabaseUrl(),
    host: process.env["CHUG_ACCESS_PLANE_HOST"] ?? "127.0.0.1",
    port: planeEnvironmentPositive("CHUG_ACCESS_PLANE_PORT", 3_003),
  };
}

export function accessPlaneComposed(
  environment: AccessPlaneEnvironment,
  authentication: PrincipalAuthentication,
): FastifyInstance {
  const authority = accessAuthorityComposed(environment.authority);
  const { readiness, claims } = authority.reading;
  const ports = {
    access: authority.reading.access,
    tuples: authority.reading.tuples,
    grants: authority.grants,
    directory:
      environment.directory === undefined
        ? undefined
        : kratosAccessDirectory(environment.directory),
  };
  const issuer = environment.oidc.issuer;
  const github =
    ports.directory === undefined ? undefined : githubUserLookup({ fetch });
  const links =
    environment.databaseUrl === undefined
      ? undefined
      : accessPlaneLinks(environment.databaseUrl);
  const names = links?.names;
  const app = createAccessPlaneApp({
    authentication,
    plane: accessPlane(ports, { issuer, bounds: accessPlaneBoundsDefault }),
    invitations: accessInvitations({ ...ports, github }, { issuer }),
    ownerInvitations: accessOwnerInvitations(
      { ...ports, github, claims },
      { issuer },
    ),
    abilities: accessAbilities(ports, { bounds: accessPlaneBoundsDefault }),
    authorities: accessAuthorities(ports, {
      issuer,
      bounds: accessPlaneBoundsDefault,
    }),
    holders: accessAuthorityHolders(ports, {
      issuer,
      bounds: accessPlaneBoundsDefault,
    }),
    siteTenants: accessSiteTenants(
      { ...ports, names },
      {
        issuer,
        bounds: accessPlaneBoundsDefault,
      },
    ),
    callerTenants: accessCallerTenants(
      { ...ports, names },
      { bounds: accessPlaneBoundsDefault },
    ),
    tenantNames: accessTenantNames({ ...ports, names }),
    callerAccount: accessCallerAccount(ports, { issuer }),
    inviteLinks: accessInviteLinks({ ...ports, claims, links }, { issuer }),
    codeLimit: accessCodeLimit({
      courier:
        environment.directory === undefined
          ? undefined
          : kratosAccessCourier(environment.directory),
      nowMs: () => Date.now(),
    }),
    ready: async () =>
      (await readiness.ready()) &&
      (links === undefined || (await links.ready())),
  });
  if (links !== undefined) app.addHook("onClose", () => links.pool.end());
  planeAuthorityClosing(app, authority);
  return app;
}

async function main(): Promise<void> {
  const environment = accessPlaneEnvironment();
  const app = accessPlaneComposed(
    environment,
    await oidcAuthentication(environment.oidc),
  );
  planeStopping(app, "access plane");
  await app.listen({ host: environment.host, port: environment.port });
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  await main().catch((failure: unknown) => {
    process.stderr.write(
      `access plane: ${failure instanceof Error ? failure.message : "startup failed"}\n`,
    );
    process.exitCode = 1;
  });
