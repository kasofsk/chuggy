import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { after, test } from "node:test";
import { promisify } from "node:util";

import type pg from "pg";

import {
  postgresMigrate,
  postgresPool,
} from "../../src/adapters/postgres/pool.ts";
import { migrations } from "../../src/adapters/postgres/schema.ts";
import { postgresHarnessUrl } from "./harness.ts";
import { migrationDatabase } from "./migrationHarness.ts";

const execute = promisify(execFile);

const rolesFilePath = "deploy/rig/postgres/postgres-roles.sql";
const rolesFileText = readFileSync(rolesFilePath, "utf8");

const rolesFileRunPrefix = `rolesfile_${randomUUID().replaceAll("-", "").slice(0, 12)}_`;

const rolesFileAdminPrefix = `${rolesFileRunPrefix}admin_`;

function rolesFilePrefix(label: string): string {
  return `${rolesFileRunPrefix}${label}_`;
}

const rolesFileEnvironment: Readonly<Record<string, string>> =
  Object.fromEntries(
    Array.from(
      rolesFileText.matchAll(/^\\getenv \w+ (\w+)$/gmu),
      ([, name]) => [String(name), randomUUID()],
    ),
  );

async function rolesFileRun(url: string, prefix: string): Promise<void> {
  const environment: Record<string, string | undefined> = {
    ...process.env,
    ...rolesFileEnvironment,
  };
  for (const name of Object.keys(environment))
    if (/^CHUG_PG_\w+_PASSWORD$/u.test(name) && !(name in rolesFileEnvironment))
      delete environment[name];
  const child = execute("psql", ["-X", "-q", "-d", url, "-f", "-"], {
    env: environment,
  });
  child.child.stdin?.end(rolesFileText.replaceAll(/\bchuggy_/gu, prefix));
  await child.catch((failure: unknown) => {
    throw new Error(
      `psql did not run ${rolesFilePath} to completion: ${String(failure)}`,
    );
  });
}

const rolesFileGrantsQuery = `
  SELECT 'database' AS object, pg_get_userbyid(acl.grantor) AS grantor,
         CASE acl.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(acl.grantee) END AS grantee,
         acl.privilege_type AS privilege, acl.is_grantable AS grantable
    FROM pg_database, aclexplode(datacl) AS acl
   WHERE datname = current_database()
  UNION ALL
  SELECT 'schema', pg_get_userbyid(acl.grantor),
         CASE acl.grantee WHEN 0 THEN 'PUBLIC' ELSE pg_get_userbyid(acl.grantee) END,
         acl.privilege_type, acl.is_grantable
    FROM pg_namespace, aclexplode(nspacl) AS acl
   WHERE nspname = 'public'`;

async function rolesFileState(
  subject: pg.Pool,
  prefix: string,
  runner: string,
): Promise<unknown> {
  const named = (name: string): string =>
    name === runner
      ? "runner"
      : name.startsWith(prefix)
        ? `chuggy_${name.slice(prefix.length)}`
        : name;
  const roles = await subject.query<{ rolname: string }>(
    `SELECT rolname, rolcanlogin, rolsuper, rolinherit, rolcreaterole,
            rolcreatedb, rolreplication, rolbypassrls, rolconnlimit,
            rolvaliduntil::text AS valid_until
       FROM pg_roles WHERE starts_with(rolname, $1) ORDER BY rolname`,
    [prefix],
  );
  const memberships = await subject.query<{
    granted: string;
    member: string;
    grantor: string;
  }>(
    `SELECT g.rolname AS granted, m.rolname AS member,
            pg_get_userbyid(a.grantor) AS grantor,
            a.admin_option, a.inherit_option, a.set_option
       FROM pg_auth_members a
       JOIN pg_roles g ON g.oid = a.roleid
       JOIN pg_roles m ON m.oid = a.member
      WHERE starts_with(m.rolname, $1) ORDER BY granted, member`,
    [prefix],
  );
  const grants = await subject.query<{
    object: string;
    grantor: string;
    grantee: string;
    privilege: string;
    grantable: boolean;
  }>(rolesFileGrantsQuery);
  return {
    roles: roles.rows.map((row) => ({ ...row, rolname: named(row.rolname) })),
    memberships: memberships.rows
      .map((row) => ({
        ...row,
        granted: named(row.granted),
        member: named(row.member),
        grantor: named(row.grantor),
      }))
      .sort((one, other) =>
        `${one.granted} ${one.member}`.localeCompare(
          `${other.granted} ${other.member}`,
        ),
      ),
    grants: grants.rows
      .map((row) => ({
        ...row,
        grantor: named(row.grantor),
        grantee: named(row.grantee),
      }))
      .map((row) => JSON.stringify(row))
      .sort(),
  };
}

async function rolesFileHolds(
  subject: pg.Pool,
  role: string,
): Promise<boolean> {
  const found = await subject.query<{ held: number }>(
    "SELECT count(*)::int AS held FROM pg_roles WHERE rolname = $1",
    [role],
  );
  return found.rows[0]?.held === 1;
}

async function rolesFileRetiredSeeded(
  runner: pg.Pool,
  prefix: string,
): Promise<string> {
  const retired = `${prefix}selector_service_login`;
  await runner.query(`CREATE ROLE "${retired}" LOGIN`);
  const grant = await runner.query<{ statement: string }>(
    "SELECT format('GRANT CONNECT ON DATABASE %I TO %I', current_database(), $1::text) AS statement",
    [retired],
  );
  await runner.query(String(grant.rows[0]?.statement));
  return retired;
}

async function rolesFileSuperuser(subject: pg.Pool): Promise<string> {
  const found = await subject.query<{ name: string }>(
    "SELECT current_user AS name",
  );
  return String(found.rows[0]?.name);
}

function rolesFileUrl(
  database: string,
  login?: { readonly name: string; readonly password: string },
): string {
  const url = new URL(postgresHarnessUrl());
  if (database !== "") url.pathname = `/${database}`;
  if (login !== undefined) {
    url.username = login.name;
    url.password = login.password;
  }
  return url.toString();
}

async function rolesFileAdminDatabase(
  label: string,
  body: (opened: {
    url: string;
    runner: pg.Pool;
    subject: pg.Pool;
    admin: string;
  }) => Promise<void>,
): Promise<void> {
  const login = {
    name: `${rolesFileAdminPrefix}${label}`,
    password: randomUUID(),
  };
  const database = `chuggy_rolesadmin_${randomUUID().replaceAll("-", "")}`;
  const superuser = postgresPool(postgresHarnessUrl());
  await superuser.query(
    `CREATE ROLE "${login.name}" LOGIN CREATEROLE CREATEDB PASSWORD '${login.password}'`,
  );
  const creator = postgresPool(rolesFileUrl("", login));
  try {
    await creator.query(`CREATE DATABASE ${database}`);
  } finally {
    await creator.end();
  }
  const url = rolesFileUrl(database, login);
  const runner = postgresPool(url);
  const subject = postgresPool(rolesFileUrl(database));
  try {
    await body({ url, runner, subject, admin: login.name });
  } finally {
    await runner.end();
    await subject.end();
    await superuser.query(`DROP DATABASE ${database} WITH (FORCE)`);
    await superuser.end();
  }
}

after(async () => {
  const admin = postgresPool(postgresHarnessUrl());
  try {
    const made = await admin.query<{ rolname: string }>(
      `SELECT rolname FROM pg_roles WHERE starts_with(rolname, $1)
        ORDER BY starts_with(rolname, $2)`,
      [rolesFileRunPrefix, rolesFileAdminPrefix],
    );
    for (const { rolname } of made.rows)
      await admin.query(`DROP ROLE IF EXISTS "${rolname}"`);
  } finally {
    await admin.end();
  }
});

test("the file runs on the variables it reads, drops the retired login, and a re-run changes nothing", async () => {
  assert.equal(
    "CHUG_PG_SELECTOR_SERVICE_PASSWORD" in rolesFileEnvironment,
    false,
  );
  const prefix = rolesFilePrefix("superuser");
  await migrationDatabase("roles", async (subject, url) => {
    const superuser = await rolesFileSuperuser(subject);
    const retired = await rolesFileRetiredSeeded(subject, prefix);

    await rolesFileRun(url, prefix);
    assert.equal(await rolesFileHolds(subject, `${prefix}owner`), true);
    assert.equal(await rolesFileHolds(subject, retired), false);
    const converged = await rolesFileState(subject, prefix, superuser);

    await rolesFileRun(url, prefix);
    assert.equal(await rolesFileHolds(subject, retired), false);
    assert.deepEqual(
      await rolesFileState(subject, prefix, superuser),
      converged,
    );

    assert.deepEqual(
      await postgresMigrate(subject),
      migrations.map(({ version }) => version),
    );
  });
});

test("an admin's run drops the retired login, a re-run changes nothing, and it leaves what a superuser's leaves", async () => {
  const superuserPrefix = rolesFilePrefix("compared");
  let expected: unknown;
  await migrationDatabase("roles", async (subject, url) => {
    await rolesFileRun(url, superuserPrefix);
    expected = await rolesFileState(
      subject,
      superuserPrefix,
      await rolesFileSuperuser(subject),
    );
  });

  const prefix = rolesFilePrefix("managed");
  await rolesFileAdminDatabase(
    "converged",
    async ({ url, runner, subject, admin }) => {
      const retired = await rolesFileRetiredSeeded(runner, prefix);

      await rolesFileRun(url, prefix);
      assert.equal(await rolesFileHolds(subject, `${prefix}owner`), true);
      assert.equal(await rolesFileHolds(subject, retired), false);
      const converged = await rolesFileState(subject, prefix, admin);

      await rolesFileRun(url, prefix);
      assert.deepEqual(await rolesFileState(subject, prefix, admin), converged);
      assert.deepEqual(converged, expected);
    },
  );
});

test("a superuser's re-run takes back a SUPERUSER, a REPLICATION and a BYPASSRLS granted by hand", async () => {
  const prefix = rolesFilePrefix("taken");
  await migrationDatabase("roles", async (subject, url) => {
    const superuser = await rolesFileSuperuser(subject);
    await rolesFileRun(url, prefix);
    const converged = await rolesFileState(subject, prefix, superuser);

    await subject.query(`ALTER ROLE "${prefix}boundary_owner" SUPERUSER`);
    await subject.query(`ALTER ROLE "${prefix}api" REPLICATION`);
    await subject.query(`ALTER ROLE "${prefix}scheduler" BYPASSRLS`);
    await rolesFileRun(url, prefix);
    assert.deepEqual(
      await rolesFileState(subject, prefix, superuser),
      converged,
    );
  });
});

test("an admin's run over a REPLICATION or a BYPASSRLS it cannot take back fails naming it and changes nothing", async () => {
  const prefix = rolesFilePrefix("refused");
  await rolesFileAdminDatabase(
    "refused",
    async ({ url, runner, subject, admin }) => {
      await rolesFileRun(url, prefix);
      const retired = await rolesFileRetiredSeeded(runner, prefix);
      for (const attribute of ["REPLICATION", "BYPASSRLS"]) {
        await subject.query(`ALTER ROLE "${prefix}api" ${attribute}`);
        const held = await rolesFileState(subject, prefix, admin);

        await assert.rejects(
          rolesFileRun(url, prefix),
          new RegExp(
            `Only roles with the ${attribute} attribute may change the ${attribute} attribute`,
            "u",
          ),
        );
        assert.deepEqual(await rolesFileState(subject, prefix, admin), held);
        assert.equal(await rolesFileHolds(subject, retired), true);

        await subject.query(`ALTER ROLE "${prefix}api" NO${attribute}`);
      }
    },
  );
});
