import assert from "node:assert/strict";
import { test } from "node:test";

import { v1 } from "@authzed/authzed-node";

import {
  encodeInventoryCursor,
  parseInventoryCursor,
} from "../../src/adapters/http/contract.ts";
import { inventoryResponse } from "../../src/adapters/http/outcomes.ts";
import { spicedbId } from "../../src/adapters/spicedb/client.ts";
import {
  spicedbProjectAccess,
  spicedbReadablePageProjectsMax,
  spicedbReadablePagesMax,
} from "../../src/adapters/spicedb/projectAccess.ts";
import {
  asPrincipal,
  type InventoryPartition,
} from "../../src/interpreter/nativeWeb.ts";
import {
  ProjectAccessUnavailable,
  projectAccessObject,
} from "../../src/interpreter/projectAccess.ts";
import {
  authorizedProjectInventory,
  type ProjectInventoryStore,
} from "../../src/interpreter/projectInventory.ts";
import {
  asProjectId,
  asTenantId,
  type Lifecycle,
  type Partition,
} from "../../src/interpreter/projectStore.ts";
import {
  spicedbFound,
  spicedbRecordingClient,
  type SpicedbAnswers,
} from "../adapters/spicedbFixtures.ts";

const reader = asPrincipal("reader");

interface HeldProject extends InventoryPartition {
  readonly lifecycle: Lifecycle;
}

function at(tenant: string, project: string): Partition {
  return { tenant: asTenantId(tenant), project: asProjectId(project) };
}

function held(partition: Partition, lifecycle: Lifecycle): HeldProject {
  return { ...partition, name: `Named ${partition.project}`, lifecycle };
}

function follows(left: Partition, right: Partition): boolean {
  return left.tenant === right.tenant
    ? left.project > right.project
    : left.tenant > right.tenant;
}

function storeOf(projects: readonly HeldProject[]): ProjectInventoryStore {
  return {
    projects: (readable, after, limit) => {
      const named = new Set(readable.map(projectAccessObject));
      return Promise.resolve(
        projects
          .filter(
            (each) =>
              each.lifecycle !== "Retention" &&
              named.has(projectAccessObject(each)) &&
              (after === undefined || follows(each, after)),
          )
          .sort((left, right) => (follows(left, right) ? 1 : -1))
          .slice(0, limit)
          .map(({ tenant, project, name }) => ({ tenant, project, name })),
      );
    },
  };
}

function installationOf(
  readable: readonly Partition[],
  projects: readonly HeldProject[],
) {
  const { client, recorded } = spicedbRecordingClient({
    lookup: () => readable.map((each) => spicedbFound(each)),
  });
  return {
    inventory: authorizedProjectInventory(
      spicedbProjectAccess(client),
      storeOf(projects),
    ),
    calls: () => Object.values(recorded).flat().length,
  };
}

const readable = [
  at("beta", "delta"),
  at("alpha", "mike"),
  at("beta", "alpha"),
  at("alpha", "echo"),
  at("delta", "kilo"),
];

const ordered = [
  at("alpha", "echo"),
  at("alpha", "mike"),
  at("beta", "alpha"),
  at("beta", "delta"),
  at("delta", "kilo"),
];

const unreadable = [
  at("aardvark", "first"),
  at("alpha", "foxtrot"),
  at("alpha", "zulu"),
  at("beta", "bravo"),
  at("charlie", "only"),
  at("zeta", "last"),
];

const readableHeld = readable.map((each) => held(each, "Active"));

test("two installations differing only in projects the caller may not read answer the same bytes, at any limit and any cursor", async () => {
  const alone = installationOf(readable, readableHeld);
  const among = installationOf(readable, [
    ...unreadable.map((each) => held(each, "Active")),
    ...readableHeld,
  ]);
  const cursors = [
    undefined,
    ...readable,
    ...unreadable,
    at("alpha", "absent"),
    at("beta", "charlie"),
    at("zz", "absent"),
  ];
  for (const after of cursors)
    for (const limit of [1, 2, 4, 5, 100]) {
      const [left, right] = await Promise.all(
        [alone, among].map(async ({ inventory }) =>
          JSON.stringify(
            inventoryResponse(await inventory.projects(reader, after, limit)),
          ),
        ),
      );
      const where = `${after === undefined ? "no cursor" : projectAccessObject(after)} at ${String(limit)}`;
      assert.equal(left, right, where);
      const rest = ordered.filter(
        (each) => after === undefined || follows(each, after),
      );
      const page = await among.inventory.projects(reader, after, limit);
      assert.deepEqual(
        page.projects.map(({ tenant, project }) => ({ tenant, project })),
        rest.slice(0, limit),
        where,
      );
      assert.deepEqual(
        page.nextAfter,
        rest.length > limit ? rest[limit - 1] : undefined,
        where,
      );
    }
});

test("following the cursor lists a readable set larger than one page once each, in order, and ends with no cursor", async () => {
  const { inventory } = installationOf(readable, [
    ...readableHeld,
    ...unreadable.map((each) => held(each, "Active")),
  ]);
  for (const limit of [1, 2, 5]) {
    const listed: string[] = [];
    let after: Partition | undefined;
    let pages = 0;
    do {
      const page = await inventory.projects(reader, after, limit);
      listed.push(...page.projects.map((each) => each.name));
      after =
        page.nextAfter === undefined
          ? undefined
          : parseInventoryCursor(encodeInventoryCursor(page.nextAfter));
      pages += 1;
    } while (after !== undefined && pages <= ordered.length);
    assert.deepEqual(
      listed,
      ordered.map((each) => `Named ${each.project}`),
    );
    assert.equal(pages, Math.ceil(ordered.length / limit));
  }
});

test("a readable project in `Retention`, or one the store does not hold, is neither listed nor a reason for a cursor", async () => {
  const active = at("alpha", "one");
  const retained = at("alpha", "two");
  const absent = at("beta", "three");
  const { inventory } = installationOf(
    [absent, retained, active],
    [held(active, "Active"), held(retained, "Retention")],
  );
  assert.deepEqual(await inventory.projects(reader, undefined, 1), {
    projects: [{ ...active, name: "Named one" }],
  });
});

test("the authority is called as often however many projects the caller may not read", async () => {
  for (const mine of [[], readable]) {
    const counts: number[] = [];
    for (const others of [0, 1, 500]) {
      const { inventory, calls } = installationOf(mine, [
        ...mine.map((each) => held(each, "Active")),
        ...Array.from({ length: others }, (_, index) =>
          held(at("aardvark", `hidden-${String(index)}`), "Active"),
        ),
      ]);
      await inventory.projects(reader, undefined, 100);
      counts.push(calls());
    }
    assert.deepEqual(counts, [1, 1, 1]);
  }
});

const project = at("alpha", "one");

const fullPage = Array.from({ length: spicedbReadablePageProjectsMax }, () =>
  spicedbFound(project),
);

const unanswered = (code: number): Error =>
  Object.assign(new Error("unanswered"), { code });

const foundWith = (
  changed: Partial<v1.LookupResourcesResponse>,
): SpicedbAnswers => ({
  lookup: () => [
    spicedbFound(project),
    { ...spicedbFound(project), ...changed },
  ],
});

const lookupFailures: Readonly<Record<string, SpicedbAnswers>> = {
  "is not answered": { failures: { lookupResources: unanswered(14) } },
  "ends in an error after a full page": {
    lookup: (request) => {
      if (request.optionalCursor !== undefined) throw unanswered(13);
      return fullPage;
    },
  },
  "answers an ID that is not base64url": foundWith({ resourceObjectId: "+" }),
  "answers an object that is no project": foundWith({
    resourceObjectId: spicedbId("Project object", "readiness"),
  }),
  "answers a conditional permission": foundWith({
    permissionship: v1.LookupPermissionship.CONDITIONAL_PERMISSION,
  }),
  "answers an unspecified permission": foundWith({
    permissionship: v1.LookupPermissionship.UNSPECIFIED,
  }),
  "answers a full page and no cursor": {
    lookup: () =>
      fullPage.map(({ resourceObjectId, permissionship }) => ({
        resourceObjectId,
        permissionship,
      })),
  },
};

for (const [why, answers] of Object.entries(lookupFailures))
  test(`a lookup that ${why} fails the list as an unavailable authority`, async () => {
    const { client } = spicedbRecordingClient(answers);
    await assert.rejects(
      authorizedProjectInventory(
        spicedbProjectAccess(client),
        storeOf([held(project, "Active")]),
      ).projects(reader, undefined, 100),
      ProjectAccessUnavailable,
    );
  });

test("a lookup past its bound of pages fails the list, and asks no further", async () => {
  const { client, recorded } = spicedbRecordingClient({
    lookup: () => fullPage,
  });
  await assert.rejects(
    authorizedProjectInventory(
      spicedbProjectAccess(client),
      storeOf([held(project, "Active")]),
    ).projects(reader, undefined, 100),
    ProjectAccessUnavailable,
  );
  assert.equal(recorded.lookups.length, spicedbReadablePagesMax);
});
