import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accessCopied,
  accessCopyBatchGrantsMax,
  accessCopyExitCode,
  AccessCopyListingCut,
  accessCopyPassesMax,
  AccessCopyUnready,
  type AccessCopyAuditor,
  type AccessCopyPorts,
  type AccessCopyResult,
  type AccessCopyStore,
} from "../../src/interpreter/accessCopy.ts";
import type {
  AccessTuple,
  AccessTupleReader,
} from "../../src/interpreter/accessPlane.ts";
import type { ProjectGrant } from "../../src/interpreter/projectGrant.ts";

/** One tuple of one namespace, as a fake store holds it. */
interface CopyRow {
  readonly namespace: string;
  readonly tuple: AccessTuple;
}

const copyKey = (row: CopyRow): string => JSON.stringify(row);

const copyRow = (
  namespace: string,
  object: string,
  relation: string,
  id: string,
): CopyRow => ({
  namespace,
  tuple: { object, relation, subject: { subject: "Id", id } },
});

function copyRowOf(grant: ProjectGrant): CopyRow {
  const { holder } = grant;
  return {
    namespace: grant.namespace,
    tuple: {
      object: grant.object,
      relation: grant.relation,
      subject:
        holder.subject === "Principal"
          ? { subject: "Id", id: holder.principal }
          : {
              subject: "Set",
              namespace: holder.namespace,
              object: holder.object,
              relation: holder.subject === "Object" ? "" : holder.relation,
            },
    },
  };
}

/** The moment in a pass a case acts at. */
type CopyMoment = "SpicedbListed" | "KetoListed";

interface CopyFakeOptions {
  readonly keto?: readonly CopyRow[];
  readonly spicedb?: readonly CopyRow[];
  readonly refused?: (row: CopyRow) => boolean;
  readonly ready?: boolean;
  readonly pageTuplesMax?: number;
  /** Writes are recorded and never reach the fake SpiceDB. */
  readonly writesLost?: boolean;
  readonly at?: (moment: CopyMoment, pass: number, fake: CopyFake) => void;
}

/** Two stores in memory, and everything a run asked of them in order. */
interface CopyFake {
  readonly ports: AccessCopyPorts;
  readonly keto: CopyRow[];
  readonly spicedb: Map<string, CopyRow>;
  readonly events: string[];
  readonly batches: (readonly ProjectGrant[])[];
  readonly removed: ProjectGrant[];
  readonly lines: string[];
  pass: number;
}

function copyReader(
  fake: CopyFake,
  store: AccessCopyStore,
  rows: () => readonly CopyRow[],
  pageTuplesMax: number,
  at: CopyFakeOptions["at"],
): AccessTupleReader {
  return {
    page: (query, token) => {
      assert.equal(query.query, "Namespace");
      const listed = rows().filter((row) => row.namespace === query.namespace);
      const start = Number(token ?? "0");
      const end = start + pageTuplesMax;
      fake.events.push(`${store} ${query.namespace}`);
      const next = end < listed.length ? String(end) : undefined;
      if (next === undefined && query.namespace === "Site")
        at?.(
          store === "Keto" ? "KetoListed" : "SpicedbListed",
          fake.pass,
          fake,
        );
      return Promise.resolve({
        tuples: listed.slice(start, end).map((row) => row.tuple),
        next,
      });
    },
  };
}

function copyFake(options: CopyFakeOptions = {}): CopyFake {
  const fake: CopyFake = {
    ports: undefined as unknown as AccessCopyPorts,
    keto: [...(options.keto ?? [])],
    spicedb: new Map((options.spicedb ?? []).map((row) => [copyKey(row), row])),
    events: [],
    batches: [],
    removed: [],
    lines: [],
    pass: 0,
  };
  const auditor: AccessCopyAuditor = (namespace, tuple) =>
    options.refused?.({ namespace, tuple }) === true
      ? "SubjectType"
      : undefined;
  const pageTuplesMax = options.pageTuplesMax ?? 2;
  Object.assign(fake, {
    ports: {
      keto: copyReader(
        fake,
        "Keto",
        () => fake.keto,
        pageTuplesMax,
        options.at,
      ),
      spicedb: copyReader(
        fake,
        "SpiceDB",
        () => [...fake.spicedb.values()],
        pageTuplesMax,
        options.at,
      ),
      spicedbReadiness: {
        ready: () => {
          fake.events.push("ready");
          return Promise.resolve(options.ready ?? true);
        },
      },
      audit: {
        read: () => {
          fake.pass += 1;
          fake.events.push("audit");
          return Promise.resolve(auditor);
        },
      },
      grants: {
        write: () => Promise.reject(new Error("a copy writes in batches")),
        writeAll: (grants: readonly ProjectGrant[]) => {
          fake.events.push("write");
          fake.batches.push(grants);
          if (options.writesLost !== true)
            for (const grant of grants) {
              const row = copyRowOf(grant);
              fake.spicedb.set(copyKey(row), row);
            }
          return Promise.resolve();
        },
        remove: (grant: ProjectGrant) => {
          fake.events.push("remove");
          fake.removed.push(grant);
          fake.spicedb.delete(copyKey(copyRowOf(grant)));
          return Promise.resolve();
        },
      },
    } satisfies AccessCopyPorts,
  });
  return fake;
}

function copyRun(
  fake: CopyFake,
  apply: boolean,
  listingPagesMax = 64,
): Promise<AccessCopyResult> {
  return accessCopied(fake.ports, { apply, listingPagesMax }, (line) =>
    fake.lines.push(line),
  );
}

const written = (fake: CopyFake): readonly string[] =>
  fake.batches.flat().map((grant) => copyKey(copyRowOf(grant)));

const alice = copyRow("Project", "5:acmeweb", "developers", "7:issuer-alice");
const bob = copyRow("Tenant", "acme", "admins", "7:issuer-bob");
const carol = copyRow("Site", "site", "admins", "7:issuer-carol");

test("a dry run is one pass and writes nothing, though SpiceDB lacks a tuple and holds an extra", async () => {
  const fake = copyFake({ keto: [alice, bob], spicedb: [bob, carol] });
  const result = await copyRun(fake, false);
  assert.deepEqual(result, { passes: 1, refused: 0, differing: true });
  assert.equal(accessCopyExitCode(result), 1);
  assert.deepEqual(fake.batches, []);
  assert.deepEqual(fake.removed, []);
  assert.equal(fake.events.filter((event) => event === "audit").length, 1);
  assert.ok(
    fake.lines.includes(
      "pass 1 Project: 1 listed in Keto, 0 in SpiceDB, 0 refused, 1 missing, 0 extra",
    ),
    fake.lines.join("\n"),
  );
});

test("each pass reads the schema, lists every namespace of SpiceDB to its end, then asks Keto", async () => {
  const fake = copyFake({ keto: [alice, bob, carol], spicedb: [] });
  const result = await copyRun(fake, true);
  assert.equal(result.passes, 2);
  const passes = fake.events.join(" ").split("audit").slice(1);
  assert.equal(passes.length, 2);
  for (const pass of passes) {
    const asked = pass
      .trim()
      .split(" ")
      .filter((word) => word !== "write");
    const stores = asked.filter((_, index) => index % 2 === 0);
    const firstKeto = stores.indexOf("Keto");
    assert.ok(firstKeto > 0, pass);
    assert.ok(
      stores.slice(0, firstKeto).every((store) => store === "SpiceDB"),
      pass,
    );
    assert.ok(
      stores.slice(firstKeto).every((store) => store === "Keto"),
      pass,
    );
    assert.deepEqual(
      asked.filter((_, index) => index % 2 === 1),
      ["Project", "Tenant", "Site", "Project", "Tenant", "Site"],
    );
  }
  assert.equal(fake.events[0], "ready");
});

test("a grant written to Keto and then SpiceDB between a pass's two listings is never removed", async () => {
  const fake = copyFake({
    keto: [bob],
    spicedb: [bob],
    at: (moment, pass, at) => {
      if (moment !== "SpicedbListed" || pass !== 1) return;
      at.keto.push(alice);
      at.spicedb.set(copyKey(alice), alice);
    },
  });
  const result = await copyRun(fake, true);
  assert.deepEqual(fake.removed, []);
  assert.ok(fake.spicedb.has(copyKey(alice)));
  assert.equal(accessCopyExitCode(result), 0);
});

test("a grant revoked from both after a pass's Keto listing is written by that pass, removed by the next, and the run ends clean", async () => {
  const fake = copyFake({
    keto: [alice, bob],
    spicedb: [bob],
    at: (moment, pass, at) => {
      if (moment !== "KetoListed" || pass !== 1) return;
      at.keto.splice(at.keto.indexOf(alice), 1);
      at.spicedb.delete(copyKey(alice));
    },
  });
  const result = await copyRun(fake, true);
  assert.deepEqual(written(fake), [copyKey(alice)]);
  assert.deepEqual(fake.removed.map(copyRowOf), [alice]);
  assert.equal(fake.spicedb.has(copyKey(alice)), false);
  assert.deepEqual(result, { passes: 3, refused: 0, differing: false });
  assert.equal(accessCopyExitCode(result), 0);
});

test("a tuple revoked and granted again between a pass's Keto listing and its removal is removed by that pass and written by the next", async () => {
  const fake = copyFake({
    keto: [bob],
    spicedb: [alice, bob],
    at: (moment, pass, at) => {
      if (moment !== "KetoListed" || pass !== 1) return;
      at.keto.push(alice);
      at.spicedb.set(copyKey(alice), alice);
    },
  });
  const result = await copyRun(fake, true);
  assert.deepEqual(
    fake.events.filter((event) => event === "write" || event === "remove"),
    ["remove", "write"],
  );
  assert.deepEqual(fake.removed.map(copyRowOf), [alice]);
  assert.deepEqual(written(fake), [copyKey(alice)]);
  assert.ok(fake.spicedb.has(copyKey(alice)));
  assert.deepEqual(result, { passes: 3, refused: 0, differing: false });
});

test("a refusal alone ends the run after one pass, with exit 1", async () => {
  const fake = copyFake({
    keto: [alice, bob],
    spicedb: [bob],
    refused: (row) => copyKey(row) === copyKey(alice),
  });
  const result = await copyRun(fake, true);
  assert.deepEqual(result, { passes: 1, refused: 1, differing: false });
  assert.equal(accessCopyExitCode(result), 1);
});

test("a difference that never clears ends with exit 1 after the last pass", async () => {
  const fake = copyFake({ keto: [alice], spicedb: [], writesLost: true });
  const result = await copyRun(fake, true);
  assert.deepEqual(result, {
    passes: accessCopyPassesMax,
    refused: 0,
    differing: true,
  });
  assert.equal(fake.batches.length, accessCopyPassesMax);
  assert.equal(accessCopyExitCode(result), 1);
});

test("no batch exceeds the bound, and a tuple Keto lists twice is written once", async () => {
  const many = Array.from(
    { length: accessCopyBatchGrantsMax * 2 + 1 },
    (_, index) =>
      copyRow("Project", `5:acmep${String(index)}`, "viewers", "7:issuer-dan"),
  );
  const fake = copyFake({
    keto: [...many, alice, alice],
    spicedb: [],
    pageTuplesMax: 100,
  });
  const result = await copyRun(fake, true);
  assert.equal(accessCopyExitCode(result), 0);
  assert.ok(fake.batches.length >= 3);
  for (const batch of fake.batches)
    assert.ok(batch.length <= accessCopyBatchGrantsMax, String(batch.length));
  const all = written(fake);
  assert.equal(all.length, many.length + 1);
  assert.equal(new Set(all).size, all.length);
});

for (const store of ["Keto", "SpiceDB"] as const)
  test(`a ${store} listing the bound cuts ends the run before anything is written`, async () => {
    const rows = [
      alice,
      { ...alice, tuple: { ...alice.tuple, object: "5:acmeapi" } },
      { ...alice, tuple: { ...alice.tuple, object: "5:acmedocs" } },
    ];
    const fake = copyFake({
      keto: store === "Keto" ? [...rows, bob] : [bob],
      spicedb: store === "SpiceDB" ? rows : [],
      pageTuplesMax: 1,
    });
    await assert.rejects(copyRun(fake, true, 2), AccessCopyListingCut);
    assert.deepEqual(fake.batches, []);
    assert.deepEqual(fake.removed, []);
  });

test("SpiceDB not ready ends the run before anything is listed", async () => {
  const fake = copyFake({ keto: [alice], ready: false });
  await assert.rejects(copyRun(fake, true), AccessCopyUnready);
  assert.deepEqual(fake.events, ["ready"]);
});

test("a refused tuple is reported by its object and never written, and no line holds a principal", async () => {
  const refusedRow = copyRow("Tenant", "acme", "owners", "7:issuer-erin");
  const setRow: CopyRow = {
    namespace: "Tenant",
    tuple: {
      object: "acme",
      relation: "admin_granters",
      subject: {
        subject: "Set",
        namespace: "Elsewhere",
        object: "7:issuer-erin",
        relation: "admins",
      },
    },
  };
  const fake = copyFake({
    keto: [refusedRow, setRow, alice, bob],
    spicedb: [carol],
    refused: (row) =>
      copyKey(row) === copyKey(refusedRow) || copyKey(row) === copyKey(setRow),
  });
  const result = await copyRun(fake, true);
  assert.equal(result.refused, 2);
  assert.ok(!written(fake).includes(copyKey(refusedRow)));
  assert.ok(!written(fake).includes(copyKey(setRow)));
  assert.ok(
    fake.lines.includes(
      "pass 1 refused Tenant:acme#owners from a principal: the relation takes no subject of its type",
    ),
    fake.lines.join("\n"),
  );
  assert.ok(
    fake.lines.includes(
      "pass 1 refused Tenant:acme#admin_granters from Elsewhere#admins: the relation takes no subject of its type",
    ),
    fake.lines.join("\n"),
  );
  for (const line of fake.lines)
    for (const principal of ["erin", "alice", "bob", "carol"])
      assert.ok(!line.includes(principal), line);
});
