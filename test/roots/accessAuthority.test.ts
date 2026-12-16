/**
 * The project authority each root composes, chosen by its selector: Keto from
 * the variables each root has always read where the selector is unset or
 * `keto`, SpiceDB from its own where it is `spicedb`, and a refusal naming the
 * selector otherwise.
 *
 * IT IS DRIVEN AS A PROCESS BECAUSE NOTHING MAY IMPORT ONE. The module is
 * imported inside a child program, which reads its environment through a
 * proxy so a case can say every variable the module asked for.
 *
 * NO CASE REACHES AN AUTHORITY. Every address is one nothing listens at, and
 * what a case asks of a port is whether it refuses.
 */

import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { promisify } from "node:util";

const executed = promisify(execFile);

const directory = mkdtempSync(join(tmpdir(), "access-authority-"));
after(() => {
  rmSync(directory, { recursive: true, force: true });
});

/** A key of this suite's choosing, which no refusal may quote. */
const key = `suite-key-${String(process.pid)}-kept-secret`;

function keyFileWritten(name: string, text: string): string {
  const path = join(directory, name);
  writeFileSync(path, text);
  return path;
}

const keyFile = keyFileWritten("key", `${key}\n`);

type Need = "Required" | "Optional" | "Unread";

/** One root's reads, as it hands them to the module. */
interface Root {
  readonly root: string;
  readonly prefix: string;
  readonly read: Need;
  readonly write: Need;
  readonly timeout: "ReadAndWrite" | "Read" | "Unread";
}

const roots: readonly Root[] = [
  {
    root: "nativeHttp",
    prefix: "CHUG_API_",
    read: "Required",
    write: "Optional",
    timeout: "Read",
  },
  {
    root: "accessPlane",
    prefix: "CHUG_ACCESS_PLANE_",
    read: "Required",
    write: "Required",
    timeout: "ReadAndWrite",
  },
  {
    root: "poolPlane",
    prefix: "CHUG_POOL_PLANE_",
    read: "Required",
    write: "Unread",
    timeout: "Read",
  },
  {
    root: "schedulerConfig",
    prefix: "CHUG_SCHEDULER_",
    read: "Required",
    write: "Unread",
    timeout: "Read",
  },
  {
    root: "workerPlane",
    prefix: "CHUG_WORKER_PLANE_",
    read: "Optional",
    write: "Unread",
    timeout: "Read",
  },
  {
    root: "provisionAccessDefaults",
    prefix: "CHUG_PROVISION_",
    read: "Required",
    write: "Required",
    timeout: "Unread",
  },
  {
    root: "provisionProjectAccess",
    prefix: "CHUG_PROVISION_",
    read: "Unread",
    write: "Required",
    timeout: "Unread",
  },
];

/** What one child reported: the settings and which ports were composed, or the refusal, and every variable asked for. */
interface Composed {
  readonly settings?: {
    readonly authority: string;
    readonly read?: Readonly<Record<string, unknown>>;
    readonly write?: Readonly<Record<string, unknown>>;
    readonly shadow?: Readonly<Record<string, unknown>>;
  };
  readonly composed?: {
    readonly reading: boolean;
    readonly grants: boolean;
    readonly erasure: boolean;
  };
  readonly refused?: string;
  readonly asked: readonly string[];
}

/** The module composing `root`'s reads from `named` alone, every variable it reads recorded. */
async function composed(
  root: Root,
  named: Readonly<Record<string, string>>,
): Promise<Composed> {
  const reads = { read: root.read, write: root.write, timeout: root.timeout };
  const program = `
    const { accessAuthoritySettings, accessAuthorityComposed } = await import('./src/roots/accessAuthority.ts');
    const named = ${JSON.stringify(named)};
    const asked = new Set();
    const environment = new Proxy(named, {
      get: (target, name) => { asked.add(String(name)); return target[name]; },
    });
    const bound = (name, fallback) => {
      asked.add(name);
      const value = named[name];
      if (value === undefined) return fallback;
      if (!/^[1-9][0-9]*$/u.test(value)) throw new Error(name + ' must be a positive integer');
      return Number(value);
    };
    let reported;
    try {
      const settings = accessAuthoritySettings(${JSON.stringify(root.prefix)}, environment, { ...${JSON.stringify(reads)}, bound });
      const authority = accessAuthorityComposed(settings, { observed: () => undefined, close: () => undefined });
      reported = {
        settings,
        composed: {
          reading: authority.reading !== undefined,
          grants: authority.grants !== undefined,
          erasure: authority.erasure !== undefined,
        },
      };
      authority.close();
    } catch (failure) {
      reported = { refused: failure.message };
    }
    process.stdout.write(JSON.stringify({ ...reported, asked: [...asked] }));
  `;
  const ran = await executed(
    process.execPath,
    ["--experimental-strip-types", "--input-type=module", "--eval", program],
    { cwd: process.cwd() },
  );
  return JSON.parse(ran.stdout) as Composed;
}

/** Every Keto variable `root` reads today, each holding a value it accepts. */
function ketoNamed(root: Root): Record<string, string> {
  return {
    ...(root.read === "Unread"
      ? {}
      : { [`${root.prefix}KETO_READ_URL`]: "http://127.0.0.1:1/" }),
    ...(root.write === "Unread"
      ? {}
      : { [`${root.prefix}KETO_WRITE_URL`]: "http://127.0.0.1:2/" }),
    ...(root.timeout === "Unread"
      ? {}
      : { [`${root.prefix}KETO_TIMEOUT_MS`]: "250" }),
  };
}

/** Every SpiceDB variable a root may read, each holding a value it accepts. */
function spicedbNamed(root: Root): Record<string, string> {
  return {
    [`${root.prefix}SPICEDB_ENDPOINT`]: "127.0.0.1:1",
    [`${root.prefix}SPICEDB_KEY_FILE`]: keyFile,
    [`${root.prefix}SPICEDB_TIMEOUT_MS`]: "350",
  };
}

/** Every Keto variable any root has ever read, each holding a value no root accepts. */
function ketoRefused(root: Root): Record<string, string> {
  return {
    [`${root.prefix}KETO_READ_URL`]: "ftp://keto.invalid",
    [`${root.prefix}KETO_WRITE_URL`]: "ftp://keto.invalid",
    [`${root.prefix}KETO_TIMEOUT_MS`]: "never",
  };
}

const timeoutMsDefault = 5_000;

/** `named` but the variable `name`. */
function without(
  named: Readonly<Record<string, string>>,
  name: string,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(named).filter(([each]) => each !== name),
  );
}

for (const root of roots)
  for (const selector of [undefined, "keto"] as const)
    test(`${root.root} composes Keto from today's variables alone, and no shadow, where its selector is ${selector ?? "unset"}`, async () => {
      const today = ketoNamed(root);
      const found = await composed(root, {
        ...today,
        ...spicedbNamed(root),
        ...(selector === undefined
          ? {}
          : { [`${root.prefix}ACCESS_AUTHORITY`]: selector }),
      });
      assert.equal(found.refused, undefined);
      const readTimeoutMs = root.timeout === "Unread" ? timeoutMsDefault : 250;
      const writeTimeoutMs =
        root.timeout === "ReadAndWrite" ? 250 : timeoutMsDefault;
      assert.deepEqual(found.settings, {
        authority: "Keto",
        ...(root.read === "Unread"
          ? {}
          : {
              read: {
                readUrl: "http://127.0.0.1:1/",
                requestTimeoutMs: readTimeoutMs,
              },
            }),
        ...(root.write === "Unread"
          ? {}
          : {
              write: {
                writeUrl: "http://127.0.0.1:2/",
                requestTimeoutMs: writeTimeoutMs,
              },
            }),
      });
      assert.deepEqual(
        [...found.asked].sort(),
        [
          `${root.prefix}ACCESS_AUTHORITY`,
          `${root.prefix}ACCESS_SHADOW`,
          ...Object.keys(today),
        ].sort(),
      );
    });

test("the API under Keto writes only where its write address is named, as it always has", async () => {
  const [api] = roots;
  assert.ok(api !== undefined);
  const named = ketoNamed(api);
  const found = await composed(api, without(named, "CHUG_API_KETO_WRITE_URL"));
  assert.deepEqual(found.composed, {
    reading: true,
    grants: false,
    erasure: false,
  });
  assert.deepEqual((await composed(api, named)).composed, {
    reading: true,
    grants: true,
    erasure: true,
  });
});

test("a worker plane naming no read address composes no authority, under either selector", async () => {
  const worker = roots.find((root) => root.root === "workerPlane");
  assert.ok(worker !== undefined);
  for (const selector of ["keto", "spicedb"])
    assert.deepEqual(
      (
        await composed(worker, {
          CHUG_WORKER_PLANE_ACCESS_AUTHORITY: selector,
          CHUG_WORKER_PLANE_SPICEDB_KEY_FILE: keyFile,
        })
      ).composed,
      { reading: false, grants: false, erasure: false },
      selector,
    );
});

for (const root of roots)
  test(`${root.root} under spicedb reads no Keto variable and composes every side it reads`, async () => {
    const found = await composed(root, {
      ...ketoRefused(root),
      ...spicedbNamed(root),
      [`${root.prefix}ACCESS_AUTHORITY`]: "spicedb",
    });
    assert.equal(found.refused, undefined);
    assert.deepEqual(
      found.asked.filter((name) => name.includes("KETO_")),
      [],
    );
    const named = {
      endpoint: "127.0.0.1:1",
      keyFile,
      keyFileVariable: `${root.prefix}SPICEDB_KEY_FILE`,
      requestTimeoutMs: root.timeout === "Unread" ? timeoutMsDefault : 350,
    };
    assert.deepEqual(found.settings, {
      authority: "Spicedb",
      ...(root.read === "Unread" ? {} : { read: named }),
      ...(root.write === "Unread" ? {} : { write: named }),
    });
    assert.deepEqual(found.composed, {
      reading: root.read !== "Unread",
      grants: root.write !== "Unread",
      erasure: root.read !== "Unread" && root.write !== "Unread",
    });
  });

for (const root of roots)
  test(`${root.root} under spicedb refuses to start without its endpoint or its key file, naming the one missing`, async () => {
    const selected = { [`${root.prefix}ACCESS_AUTHORITY`]: "spicedb" };
    const keyless = without(
      spicedbNamed(root),
      `${root.prefix}SPICEDB_KEY_FILE`,
    );
    assert.equal(
      (await composed(root, { ...selected, ...keyless })).refused,
      `${root.prefix}SPICEDB_KEY_FILE is required`,
    );
    if (root.read === "Optional") return;
    const unaddressed = without(
      spicedbNamed(root),
      `${root.prefix}SPICEDB_ENDPOINT`,
    );
    assert.equal(
      (await composed(root, { ...selected, ...unaddressed })).refused,
      `${root.prefix}SPICEDB_ENDPOINT is required`,
    );
  });

test("an empty key file, an unreadable one and an unknown selector each refuse by name, quoting no key", async () => {
  const pool = roots.find((root) => root.root === "poolPlane");
  assert.ok(pool !== undefined);
  const spicedb = {
    ...spicedbNamed(pool),
    CHUG_POOL_PLANE_ACCESS_AUTHORITY: "spicedb",
  };
  const cases: readonly (readonly [Record<string, string>, string])[] = [
    [
      {
        ...spicedb,
        CHUG_POOL_PLANE_SPICEDB_KEY_FILE: keyFileWritten("empty", ""),
      },
      "CHUG_POOL_PLANE_SPICEDB_KEY_FILE names an empty file",
    ],
    [
      {
        ...spicedb,
        CHUG_POOL_PLANE_SPICEDB_KEY_FILE: keyFileWritten("newline", "\n"),
      },
      "CHUG_POOL_PLANE_SPICEDB_KEY_FILE names an empty file",
    ],
    [
      {
        ...spicedb,
        CHUG_POOL_PLANE_SPICEDB_KEY_FILE: join(directory, "absent"),
      },
      "CHUG_POOL_PLANE_SPICEDB_KEY_FILE could not be read",
    ],
    [
      { ...spicedb, CHUG_POOL_PLANE_SPICEDB_KEY_FILE: directory },
      "CHUG_POOL_PLANE_SPICEDB_KEY_FILE could not be read",
    ],
    [
      { ...spicedb, CHUG_POOL_PLANE_ACCESS_AUTHORITY: key },
      "CHUG_POOL_PLANE_ACCESS_AUTHORITY must be keto or spicedb",
    ],
    [
      { ...spicedb, CHUG_POOL_PLANE_ACCESS_AUTHORITY: "SpiceDB" },
      "CHUG_POOL_PLANE_ACCESS_AUTHORITY must be keto or spicedb",
    ],
    [
      { ...spicedb, CHUG_POOL_PLANE_ACCESS_AUTHORITY: "" },
      "CHUG_POOL_PLANE_ACCESS_AUTHORITY must be keto or spicedb",
    ],
    [
      { ...spicedb, CHUG_POOL_PLANE_SPICEDB_TIMEOUT_MS: key },
      "CHUG_POOL_PLANE_SPICEDB_TIMEOUT_MS must be a positive integer",
    ],
  ];
  for (const [named, refused] of cases) {
    const found = await composed(pool, named);
    assert.equal(found.refused, refused);
    assert.ok(!refused.includes(key));
  }
});

/** A program composing `selector`'s authority for the API, closing it, then asking every port once. */
function closedProgram(selector: string): string {
  return `
    const { accessAuthority } = await import('./src/roots/accessAuthority.ts');
    const authority = accessAuthority('CHUG_API_', {
      CHUG_API_ACCESS_AUTHORITY: ${JSON.stringify(selector)},
      CHUG_API_KETO_READ_URL: 'http://127.0.0.1:1/',
      CHUG_API_KETO_WRITE_URL: 'http://127.0.0.1:1/',
      CHUG_API_SPICEDB_ENDPOINT: '127.0.0.1:1',
      CHUG_API_SPICEDB_KEY_FILE: ${JSON.stringify(keyFile)},
    }, { read: 'Required', write: 'Optional', timeout: 'Read', bound: (_, fallback) => fallback });
    authority.close();
    const partition = { tenant: 'acme', project: 'web' };
    const grant = { namespace: 'Project', object: 'acme/web', relation: 'readers', holder: { subject: 'Principal', principal: 'someone' } };
    const asked = {
      access: () => authority.reading.access.authorize('someone', partition, 'Read'),
      claims: () => authority.reading.claims.claimed('acme'),
      tuples: () => authority.reading.tuples.page({ query: 'Namespace', namespace: 'Project' }, undefined),
      grants: () => authority.grants.write(grant),
      erasure: () => authority.erasure.projectErased(partition),
    };
    const answered = {};
    for (const [port, ask] of Object.entries(asked))
      answered[port] = await ask().then(() => 'answered', (failure) => failure.name + ': ' + failure.message);
    answered.readiness = await authority.reading.readiness.ready();
    process.stdout.write(JSON.stringify(answered));
  `;
}

for (const selector of ["keto", "spicedb"])
  test(`after close, every port of a ${selector} authority refuses as closed, quoting no key`, async () => {
    const ran = await executed(
      process.execPath,
      [
        "--experimental-strip-types",
        "--input-type=module",
        "--eval",
        closedProgram(selector),
      ],
      { cwd: process.cwd() },
    );
    const answered = JSON.parse(ran.stdout) as Readonly<
      Record<string, unknown>
    >;
    assert.equal(answered["readiness"], false);
    for (const port of ["access", "claims", "tuples", "grants", "erasure"]) {
      const refusal = String(answered[port]);
      assert.match(refusal, /^ProjectAccessUnavailable: .*closed/u, port);
      assert.ok(!refusal.includes(key), port);
    }
  });

/** What the API's own root composes and reads under `named`, its own variables cleared. */
async function apiComposed(
  named: Readonly<Record<string, string>>,
): Promise<unknown> {
  const program = `
    const root = await import('./src/roots/nativeHttp.ts');
    const authority = root.nativeAccessAuthority();
    process.stdout.write(JSON.stringify({
      reading: authority.reading !== undefined,
      grants: authority.grants !== undefined,
      erasure: authority.erasure !== undefined,
      issuerTimeoutMs: root.nativeRunnerClientSettings().requestTimeoutMs,
    }));
    authority.close();
  `;
  const ran = await executed(
    process.execPath,
    ["--experimental-strip-types", "--input-type=module", "--eval", program],
    {
      cwd: process.cwd(),
      env: {
        ...Object.fromEntries(
          Object.entries(process.env).filter(
            ([name]) => !name.startsWith("CHUG_API_"),
          ),
        ),
        CHUG_API_HYDRA_ADMIN_URL: "http://127.0.0.1:3/",
        CHUG_API_OIDC_AUDIENCE: "chuggy",
        ...named,
      },
    },
  );
  return JSON.parse(ran.stdout) as unknown;
}

test("the API under spicedb composes grants and erasure, and its Keto timeout still bounds the issuer's calls", async () => {
  const spicedb = {
    CHUG_API_ACCESS_AUTHORITY: "spicedb",
    CHUG_API_SPICEDB_ENDPOINT: "127.0.0.1:1",
    CHUG_API_SPICEDB_KEY_FILE: keyFile,
  };
  assert.deepEqual(await apiComposed(spicedb), {
    reading: true,
    grants: true,
    erasure: true,
    issuerTimeoutMs: timeoutMsDefault,
  });
  assert.deepEqual(
    await apiComposed({ ...spicedb, CHUG_API_KETO_TIMEOUT_MS: "750" }),
    { reading: true, grants: true, erasure: true, issuerTimeoutMs: 750 },
  );
});

/** A stopping wired to an app, its pool and an authority that each record being closed, the app then closed. */
const stoppingProgram = (stopping: string): string => `
  const { default: fastify } = await import('fastify');
  const closed = [];
  const app = fastify();
  const pool = { end: () => { closed.push('pool'); return Promise.resolve(); } };
  const authority = { close: () => { closed.push('authority'); } };
  ${stopping}
  await app.ready();
  await app.close();
  process.stdout.write(JSON.stringify(closed));
`;

test("a plane's stopping and the API's each close the authority once the app has closed", async () => {
  for (const stopping of [
    `const { planeStopping } = await import('./src/roots/planeStopping.ts');
     planeStopping(app, 'a plane', pool, authority);`,
    `const root = await import('./src/roots/nativeHttp.ts');
     root.nativeStopping(app, { pool }, [], authority);`,
  ]) {
    const ran = await executed(
      process.execPath,
      [
        "--experimental-strip-types",
        "--input-type=module",
        "--eval",
        stoppingProgram(stopping),
      ],
      { cwd: process.cwd() },
    );
    assert.deepEqual(
      (JSON.parse(ran.stdout) as string[]).sort(),
      ["authority", "pool"],
      stopping,
    );
  }
});

/** What `root`'s Keto variables, as `ketoNamed` holds them, are read as. */
function ketoSettings(root: Root): Readonly<Record<string, unknown>> {
  const readTimeoutMs = root.timeout === "Unread" ? timeoutMsDefault : 250;
  const writeTimeoutMs =
    root.timeout === "ReadAndWrite" ? 250 : timeoutMsDefault;
  return {
    authority: "Keto",
    ...(root.read === "Unread"
      ? {}
      : {
          read: {
            readUrl: "http://127.0.0.1:1/",
            requestTimeoutMs: readTimeoutMs,
          },
        }),
    ...(root.write === "Unread"
      ? {}
      : {
          write: {
            writeUrl: "http://127.0.0.1:2/",
            requestTimeoutMs: writeTimeoutMs,
          },
        }),
  };
}

/** What `root`'s SpiceDB variables, as `spicedbNamed` holds them, are read as. */
function spicedbSettings(root: Root): Readonly<Record<string, unknown>> {
  const named = {
    endpoint: "127.0.0.1:1",
    keyFile,
    keyFileVariable: `${root.prefix}SPICEDB_KEY_FILE`,
    requestTimeoutMs: root.timeout === "Unread" ? timeoutMsDefault : 350,
  };
  return {
    authority: "Spicedb",
    ...(root.read === "Unread" ? {} : { read: named }),
    ...(root.write === "Unread" ? {} : { write: named }),
  };
}

/** Each authority's selector, its settings, and the shadow's beside it. */
const shadowed = [
  {
    authority: "keto",
    shadow: "spicedb",
    settings: (root: Root) => ({
      ...ketoSettings(root),
      shadow: spicedbSettings(root),
    }),
  },
  {
    authority: "spicedb",
    shadow: "keto",
    settings: (root: Root) => ({
      ...spicedbSettings(root),
      shadow: ketoSettings(root),
    }),
  },
] as const;

for (const root of roots)
  for (const { authority, shadow, settings } of shadowed)
    test(`${root.root} under ${authority} composes a ${shadow} shadow beside every side the authority composes`, async () => {
      const found = await composed(root, {
        ...ketoNamed(root),
        ...spicedbNamed(root),
        [`${root.prefix}ACCESS_AUTHORITY`]: authority,
        [`${root.prefix}ACCESS_SHADOW`]: shadow,
      });
      assert.equal(found.refused, undefined);
      assert.deepEqual(found.settings, settings(root));
      assert.deepEqual(found.composed, {
        reading: root.read !== "Unread",
        grants: root.write !== "Unread",
        erasure: root.read !== "Unread" && root.write !== "Unread",
      });
    });

/** Every refusal a shadow selection may meet in `root`, each with the refusal it must give. */
function shadowRefusals(
  root: Root,
): readonly (readonly [Record<string, string>, string])[] {
  const named = { ...ketoNamed(root), ...spicedbNamed(root) };
  const authority = `${root.prefix}ACCESS_AUTHORITY`;
  const selector = `${root.prefix}ACCESS_SHADOW`;
  const underKeto = { ...named, [selector]: "spicedb" };
  const underSpicedb = { ...named, [authority]: "spicedb", [selector]: "keto" };
  const ketoMissing = [
    ...(root.read === "Unread" ? [] : [`${root.prefix}KETO_READ_URL`]),
    ...(root.write === "Unread" ? [] : [`${root.prefix}KETO_WRITE_URL`]),
  ];
  return [
    [
      { ...named, [selector]: "keto" },
      `${selector} must not name the authority's own server`,
    ],
    [
      { ...named, [authority]: "spicedb", [selector]: "spicedb" },
      `${selector} must not name the authority's own server`,
    ],
    [
      { ...named, [selector]: "SpiceDB" },
      `${selector} must be keto or spicedb`,
    ],
    [{ ...named, [selector]: "" }, `${selector} must be keto or spicedb`],
    [
      without(underKeto, `${root.prefix}SPICEDB_ENDPOINT`),
      `${root.prefix}SPICEDB_ENDPOINT is required`,
    ],
    [
      without(underKeto, `${root.prefix}SPICEDB_KEY_FILE`),
      `${root.prefix}SPICEDB_KEY_FILE is required`,
    ],
    ...ketoMissing.map(
      (variable) =>
        [without(underSpicedb, variable), `${variable} is required`] as const,
    ),
  ];
}

for (const root of roots)
  test(`${root.root} refuses a shadow that is the authority, unknown, or missing a variable a side needs, naming it`, async () => {
    for (const [named, refused] of shadowRefusals(root)) {
      const found = await composed(root, named);
      assert.equal(found.refused, refused, JSON.stringify(named));
      assert.ok(!refused.includes(key));
    }
  });

test("a worker plane composing no authority refuses a shadow, under either selector", async () => {
  const worker = roots.find((root) => root.root === "workerPlane");
  assert.ok(worker !== undefined);
  for (const [authority, shadow] of [
    ["keto", "spicedb"],
    ["spicedb", "keto"],
  ] as const)
    assert.equal(
      (
        await composed(worker, {
          CHUG_WORKER_PLANE_ACCESS_AUTHORITY: authority,
          CHUG_WORKER_PLANE_ACCESS_SHADOW: shadow,
          CHUG_WORKER_PLANE_SPICEDB_KEY_FILE: keyFile,
        })
      ).refused,
      "CHUG_WORKER_PLANE_ACCESS_SHADOW names a shadow where no authority is composed",
      authority,
    );
});

/**
 * A program composing the API's authority under `authority` with the other
 * server as its shadow, nothing listening at either, and a sink recording what
 * it observes and when it is closed into `happened`; then `body`.
 */
function shadowProgram(
  authority: string,
  shadow: string,
  body: string,
): string {
  return `
    const grpc = await import('@grpc/grpc-js');
    const happened = [];
    const original = grpc.Client.prototype.close;
    grpc.Client.prototype.close = function () { happened.push('client closed'); return original.call(this); };
    const { accessAuthority } = await import('./src/roots/accessAuthority.ts');
    let observedOnce;
    const observation = new Promise((done) => { observedOnce = done; });
    const authority = accessAuthority('CHUG_API_', {
      CHUG_API_ACCESS_AUTHORITY: ${JSON.stringify(authority)},
      CHUG_API_ACCESS_SHADOW: ${JSON.stringify(shadow)},
      CHUG_API_KETO_READ_URL: 'http://127.0.0.1:1/',
      CHUG_API_KETO_WRITE_URL: 'http://127.0.0.1:1/',
      CHUG_API_SPICEDB_ENDPOINT: '127.0.0.1:1',
      CHUG_API_SPICEDB_KEY_FILE: ${JSON.stringify(keyFile)},
    }, { read: 'Required', write: 'Optional', timeout: 'Read', bound: (_, fallback) => fallback }, {
      observed: (observed) => { happened.push(observed); observedOnce(); },
      close: () => { happened.push('sink closed'); },
    });
    ${body}
    process.stdout.write(JSON.stringify(happened));
  `;
}

async function shadowRan(program: string): Promise<unknown> {
  const ran = await executed(
    process.execPath,
    ["--experimental-strip-types", "--input-type=module", "--eval", program],
    { cwd: process.cwd() },
  );
  return JSON.parse(ran.stdout) as unknown;
}

for (const { authority, shadow } of shadowed)
  test(`a ${shadow} shadow selected beside ${authority} is asked through the composed ports`, async () => {
    const happened = await shadowRan(
      shadowProgram(
        authority,
        shadow,
        `
          await authority.reading.access.authorize('someone', { tenant: 'acme', project: 'web' }, 'Read').catch(() => undefined);
          await observation;
          authority.close();
        `,
      ),
    );
    assert.deepEqual(happened, [
      {
        observed: "Faulted",
        server: shadow === "keto" ? "Keto" : "Spicedb",
        call: "Check",
      },
      "sink closed",
      "client closed",
      "client closed",
    ]);
  });

test("closing a shadowed authority writes the sink's totals, then closes the shadow's client", async () => {
  const happened = await shadowRan(
    shadowProgram("keto", "spicedb", "authority.close();"),
  );
  assert.deepEqual(happened, ["sink closed", "client closed", "client closed"]);
});
