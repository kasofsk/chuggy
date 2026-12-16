import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { test } from "node:test";

import * as schema from "../../src/adapters/postgres/schema.ts";

const { migrations, workerPlaneRole } = schema;
const rolesFilePath = "deploy/rig/postgres/postgres-roles.sql";
const rolesFile = readFileSync(rolesFilePath, "utf8")
  .replaceAll(/--.*$/gmu, " ")
  .replaceAll(/\s+/gu, " ");
const rootsDirectory = "src/roots";
const schemaExports: Readonly<Record<string, unknown>> = schema;

const migrationStatements: readonly string[] = migrations.flatMap(
  ({ statements }) =>
    statements.map((statement) => statement.replaceAll(/--.*$/gmu, " ")),
);

function migrationGroupRoles(): ReadonlySet<string> {
  const found = new Set<string>();
  for (const statement of migrationStatements)
    for (const [, role] of statement.matchAll(/CREATE ROLE (chuggy_\w+)/gu))
      if (role !== undefined) found.add(role);
  return found;
}

function migrationReceivingRoles(): ReadonlySet<string> {
  const found = new Set<string>();
  for (const statement of migrationStatements)
    for (const [, role] of statement.matchAll(/OWNER TO (chuggy_\w+)/gu))
      if (role !== undefined) found.add(role);
  return found;
}

function migrationLedgerReaders(): ReadonlySet<string> {
  const found = new Set<string>();
  for (const statement of migrationStatements)
    for (const [, verb, roles] of statement.matchAll(
      /(GRANT|REVOKE) (?:SELECT|ALL) ON (?:(?:TABLE public\.)?schema_migration|ALL TABLES IN SCHEMA public) (?:TO|FROM) ((?:\s*chuggy_\w+\s*,?)+)/gu,
    ))
      for (const [role] of String(roles).matchAll(/chuggy_\w+/gu))
        if (verb === "GRANT") found.add(role);
        else found.delete(role);
  return found;
}

function rootAssertedRoles(): ReadonlySet<string> {
  const found = new Set<string>();
  for (const entry of readdirSync(rootsDirectory).filter((name) =>
    name.endsWith(".ts"),
  )) {
    const source = readFileSync(
      `${rootsDirectory}/${entry}`,
      "utf8",
    ).replaceAll(/\/\*[\s\S]*?\*\//gu, " ");
    for (const [, name] of source.matchAll(/\b(\w+Role)\b/gu)) {
      const role = name === undefined ? undefined : schemaExports[name];
      if (typeof role === "string" && role.startsWith("chuggy_"))
        found.add(role);
    }
  }
  return found;
}

function rolesFileRepeated(pattern: RegExp): ReadonlySet<string> {
  const found = new Set<string>();
  for (const [, role] of rolesFile.matchAll(pattern))
    if (role !== undefined) found.add(role);
  assert.notEqual(found.size, 0, `${rolesFilePath} has no ${pattern.source}`);
  return found;
}

function rolesFileNames(pattern: RegExp): ReadonlySet<string> {
  const found = pattern.exec(rolesFile);
  assert.notEqual(found, null, `${rolesFilePath} has no ${pattern.source}`);
  return new Set(
    Array.from(found?.[1]?.matchAll(/chuggy_\w+/gu) ?? [], ([role]) => role),
  );
}

function loginRoles(): ReadonlySet<string> {
  return rolesFileNames(
    /CREATE ROLE %I LOGIN', role_name\) FROM unnest\(ARRAY\[([^\]]*)\]/u,
  );
}

const declared = migrationGroupRoles();

test("the deployment file creates every group role a migration creates", () => {
  assert.deepEqual(
    rolesFileNames(
      /CREATE ROLE %I NOLOGIN', role_name\) FROM unnest\(ARRAY\[([^\]]*)\]/u,
    ),
    declared,
  );
});

test("it restates the attributes of every one of them", () => {
  const attributed = new Set(
    Array.from(
      rolesFile.matchAll(/ALTER ROLE (chuggy_\w+) WITH NOLOGIN/gu),
      ([, role]) => role,
    ),
  );
  assert.deepEqual(attributed, declared);
});

test("the baseline leaves worker role attributes to the deployment", () => {
  const migration = migrations[0];
  assert.notEqual(migration, undefined);
  assert.ok(
    migration?.statements.some((statement) =>
      statement.includes(`CREATE ROLE ${workerPlaneRole} NOLOGIN`),
    ),
  );
  assert.ok(
    migration?.statements.every(
      (statement) => !statement.includes(`ALTER ROLE ${workerPlaneRole}`),
    ),
  );
});

test("the migrating identity is a member of every one of them", () => {
  assert.deepEqual(
    rolesFileNames(/GRANT ((?:chuggy_\w+,? )+)TO chuggy_owner;/u),
    declared,
  );
});

test("every one of them is granted usage on the schema they live in", () => {
  assert.deepEqual(
    rolesFileNames(/GRANT USAGE ON SCHEMA public TO ((?:chuggy_\w+,? ?)+);/u),
    declared,
  );
});

test("a role a migration makes an owner may create in the schema it owns in", () => {
  const creators = new Set<string>();
  for (const [, list] of rolesFile.matchAll(
    /GRANT (?:[A-Z]+, )*CREATE ON SCHEMA public TO ((?:chuggy_\w+,? ?)+);/gu,
  ))
    for (const [role] of String(list).matchAll(/chuggy_\w+/gu))
      creators.add(role);
  const receiving = migrationReceivingRoles();
  assert.notEqual(receiving.size, 0, "no migration hands an object to a role");
  for (const role of receiving)
    assert.ok(
      creators.has(role),
      `${rolesFilePath} leaves ${role} without CREATE on schema public, and PostgreSQL refuses ALTER ... OWNER TO a role that cannot create there`,
    );
});

test("every group role a serving command asserts is granted to a login role", () => {
  assert.deepEqual(
    rolesFileRepeated(/GRANT (chuggy_\w+) TO chuggy_\w+_login;/gu),
    rootAssertedRoles(),
  );
});

test("only serving groups with the schema-readiness contract read the ledger", () => {
  const expected = new Set(rootAssertedRoles());
  expected.delete(workerPlaneRole);
  assert.deepEqual(
    migrationLedgerReaders(),
    expected,
    "the worker plane proves readiness through its EXECUTE-only functions; other serving groups read schema_migration before serving",
  );
});

test("each login role is granted the group its own name is made of", () => {
  let paired = 0;
  for (const login of loginRoles()) {
    const group = /^(chuggy_\w+)_login$/u.exec(login)?.[1];
    if (group === undefined) continue;
    assert.match(
      rolesFile,
      new RegExp(`GRANT ${group} TO ${login};`, "u"),
      `${rolesFilePath} never grants ${group} to ${login}, so that process authenticates and then refuses to serve as the group it is not`,
    );
    paired += 1;
  }
  assert.notEqual(
    paired,
    0,
    `${rolesFilePath} creates no login role named for a group`,
  );
});

test("every login role is created, attributed, passworded and connected alike", () => {
  const created = loginRoles();
  const connected = rolesFileNames(
    /GRANT CONNECT ON DATABASE %I TO %I', current_database\(\), role_name\) FROM unnest\(ARRAY\[([^\]]*)\]\) AS role_name \\gexec/u,
  );
  const attributed = rolesFileRepeated(/ALTER ROLE (chuggy_\w+) WITH LOGIN/gu);
  const passworded = rolesFileRepeated(/ALTER ROLE (chuggy_\w+) PASSWORD /gu);
  assert.deepEqual(connected, created);
  assert.deepEqual(attributed, created);
  assert.deepEqual(passworded, created);
  for (const role of rolesFileRepeated(/GRANT chuggy_\w+ TO (chuggy_\w+);/gu))
    assert.ok(
      created.has(role),
      `${rolesFilePath} grants a group to ${role}, which it does not create`,
    );
});

test("the database takes CONNECT from PUBLIC before it gives it by name", () => {
  assert.match(
    rolesFile,
    /REVOKE CONNECT ON DATABASE %I FROM PUBLIC', current_database\(\)\) \\gexec/u,
    `${rolesFilePath} leaves PUBLIC holding CONNECT, so every role on the server reaches this database`,
  );
});

test("no login role is left locked out by an attribute a rotation does not touch", () => {
  const restated = Array.from(
    rolesFile.matchAll(/ALTER ROLE (chuggy_\w+) WITH LOGIN ([^;]*);/gu),
  );
  assert.notEqual(
    restated.length,
    0,
    `${rolesFilePath} restates no login role`,
  );
  for (const [, role, attributes] of restated) {
    assert.match(
      String(attributes),
      /CONNECTION LIMIT -1/u,
      `${role} is refused every connection`,
    );
    assert.match(
      String(attributes),
      /VALID UNTIL 'infinity'/u,
      `${role} is refused every password`,
    );
  }
});

test("every login role's password is the distinct variable its own name names", () => {
  const read = new Map(
    Array.from(
      rolesFile.matchAll(/\\getenv (\w+) (\w+)/gu),
      ([, variable, name]) => [String(variable), String(name)] as const,
    ),
  );
  assert.notEqual(read.size, 0, `${rolesFilePath} reads no environment name`);
  const used = Array.from(
    rolesFile.matchAll(/ALTER ROLE (chuggy_\w+) PASSWORD :'(\w+)';/gu),
    ([, role, variable]) => [String(role), String(variable)] as const,
  );
  assert.notEqual(used.length, 0, `${rolesFilePath} sets no password`);
  assert.equal(
    new Set(used.map(([, variable]) => variable)).size,
    used.length,
    `${rolesFilePath} gives two roles one password`,
  );
  for (const [role, variable] of used) {
    const stem = role.replace(/^chuggy_/u, "").replace(/_login$/u, "");
    assert.equal(
      variable,
      `${stem}_password`,
      `${rolesFilePath} gives ${role} a password from ${variable}, which is another role's`,
    );
    assert.equal(
      read.get(variable),
      `CHUG_PG_${stem.toUpperCase()}_PASSWORD`,
      `${rolesFilePath} fills ${variable} from an environment name that is not ${role}'s`,
    );
  }
});

test("every environment name the file reads sets a login role's password", () => {
  const used = new Set(
    Array.from(
      rolesFile.matchAll(/ALTER ROLE chuggy_\w+ PASSWORD :'(\w+)';/gu),
      ([, variable]) => String(variable),
    ),
  );
  for (const [, variable, name] of rolesFile.matchAll(/\\getenv (\w+) (\w+)/gu))
    assert.ok(
      used.has(String(variable)),
      `${rolesFilePath} reads ${name} and sets no password from it, so a deployment must issue a credential nothing uses`,
    );
});
