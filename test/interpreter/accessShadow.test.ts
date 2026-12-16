/**
 * One authority answering with a shadow beside it, over recording fakes of
 * both: every caller is handed the authority's answer or fault, a check never
 * waits on the shadow, writes reach the authority first, and what is observed
 * names only closed rosters.
 *
 * EVERY WAIT IS ON A SIGNAL: a fake's held promise, or the sink's own count.
 */

import assert from "node:assert/strict";
import { test } from "node:test";

import {
  accessShadow,
  accessShadowInFlightMax,
  accessShadowProcessLog,
  type AccessShadowPorts,
  type AccessShadowServer,
  type AccessShadowSide,
} from "../../src/interpreter/accessShadow.ts";
import type { Authority } from "../../src/interpreter/operationInbox.ts";
import { oidcPrincipal } from "../../src/interpreter/principal.ts";
import type { ProjectGrant } from "../../src/interpreter/projectGrant.ts";
import { asProjectId, asTenantId } from "../../src/interpreter/projectStore.ts";
import {
  accessShadowRecording,
  type AccessShadowRecording,
} from "./accessShadowFixture.ts";

const principal = oidcPrincipal(
  "https://accounts.shadow.test",
  "chosen-principal-7f3a",
);
const tenant = asTenantId("chosen-tenant-91c2");
const partition = { tenant, project: asProjectId("chosen-project-5d0e") };
const grant: ProjectGrant = {
  namespace: "Project",
  object: `${tenant}/${partition.project}`,
  relation: "readers",
  holder: { subject: "Principal", principal },
};
const allowed = { kind: "Read" } as unknown as Authority;

/** How a fake answers one call. */
type Answer = "Allow" | "Refuse" | "Fault" | "Pending";

/** A promise a case settles itself. */
interface Held {
  readonly promise: Promise<unknown>;
  resolve(value: unknown): void;
  reject(failure: Error): void;
}

function held(): Held {
  let resolve!: (value: unknown) => void;
  let reject!: (failure: Error) => void;
  const promise = new Promise<unknown>((settle, fail) => {
    resolve = settle;
    reject = fail;
  });
  return { promise, resolve, reject };
}

/** A fake side, every call it is asked recorded in `order` under its server. */
interface Fake {
  readonly side: AccessShadowSide;
  readonly calls: string[];
  readonly held: Held[];
  answer: Answer;
  /** Run on every call, after it is recorded. */
  onCall: () => void;
}

function fake(server: AccessShadowServer, order: string[]): Fake {
  const made: Fake = {
    side: undefined as unknown as AccessShadowSide,
    calls: [],
    held: [],
    answer: "Allow",
    onCall: () => undefined,
  };
  const failure = new Error(`${server} fault`);
  const called = (call: string, yes: unknown, no: unknown): Promise<never> => {
    made.calls.push(call);
    order.push(`${server}:${call}`);
    made.onCall();
    switch (made.answer) {
      case "Allow":
        return Promise.resolve(yes as never);
      case "Refuse":
        return Promise.resolve(no as never);
      case "Fault":
        return Promise.reject(failure);
      case "Pending": {
        const holding = held();
        made.held.push(holding);
        return holding.promise as Promise<never>;
      }
    }
  };
  const written = (call: string) => () => called(call, undefined, undefined);
  (made as { side: AccessShadowSide }).side = {
    server,
    reading: {
      access: {
        authorize: () => called("authorize", allowed, undefined),
        authorizeTenant: () => called("authorizeTenant", allowed, undefined),
        authorizeSite: () => called("authorizeSite", allowed, undefined),
      },
      claims: { claimed: () => called("claimed", true, false) },
      readiness: { ready: () => called("ready", true, false) },
      tuples: {
        page: () => called("page", { tuples: [], next: "" }, undefined),
      },
    },
    grants: {
      write: written("write"),
      writeAll: written("writeAll"),
      remove: written("remove"),
    },
    erasure: {
      projectErased: written("projectErased"),
      tenantErased: written("tenantErased"),
    },
  };
  return made;
}

interface Composed {
  readonly authority: Fake;
  readonly shadow: Fake;
  readonly order: string[];
  readonly sink: AccessShadowRecording;
  readonly ports: AccessShadowPorts;
}

function composed(
  authorityServer: AccessShadowServer = "Keto",
  shadowServer: AccessShadowServer = "Spicedb",
): Composed {
  const order: string[] = [];
  const authority = fake(authorityServer, order);
  const shadow = fake(shadowServer, order);
  const sink = accessShadowRecording();
  return {
    authority,
    shadow,
    order,
    sink,
    ports: accessShadow(authority.side, shadow.side, sink),
  };
}

function reading(ports: AccessShadowPorts) {
  assert.ok(ports.reading !== undefined);
  return ports.reading;
}

/** Each compared call, asked of the composed ports, and what an allowing answer and a refusing one are. */
const asked: readonly {
  readonly call: string;
  readonly ask: (ports: AccessShadowPorts) => Promise<unknown>;
  readonly yes: unknown;
  readonly no: unknown;
}[] = [
  {
    call: "authorize",
    ask: (ports) =>
      reading(ports).access.authorize(principal, partition, "Read"),
    yes: allowed,
    no: undefined,
  },
  {
    call: "authorizeTenant",
    ask: (ports) =>
      reading(ports).access.authorizeTenant(principal, tenant, "GrantMember"),
    yes: allowed,
    no: undefined,
  },
  {
    call: "authorizeSite",
    ask: (ports) =>
      reading(ports).access.authorizeSite(principal, "CreateTenant"),
    yes: allowed,
    no: undefined,
  },
  {
    call: "claimed",
    ask: (ports) => reading(ports).claims.claimed(tenant),
    yes: true,
    no: false,
  },
];

const answers: readonly Answer[] = ["Allow", "Refuse", "Fault", "Pending"];

test("every check and claim answers as the authority does, whatever the shadow does", async () => {
  for (const { call, ask, yes, no } of asked)
    for (const authorityAnswer of ["Allow", "Refuse", "Fault"] as const)
      for (const shadowAnswer of answers) {
        const named = `${call}: authority ${authorityAnswer}, shadow ${shadowAnswer}`;
        const { authority, shadow, ports } = composed();
        authority.answer = authorityAnswer;
        shadow.answer = shadowAnswer;
        const answered = ask(ports);
        if (authorityAnswer === "Fault")
          await assert.rejects(answered, /^Error: Keto fault$/u, named);
        else
          assert.deepEqual(
            await answered,
            authorityAnswer === "Allow" ? yes : no,
            named,
          );
        assert.deepEqual(shadow.calls, [call], named);
      }
});

test("a check settles while the shadow's call is still pending, and is compared once it settles", async () => {
  const { shadow, sink, ports } = composed();
  shadow.answer = "Pending";
  assert.equal(
    await reading(ports).access.authorize(principal, partition, "Read"),
    allowed,
  );
  assert.deepEqual(sink.observations, []);
  shadow.held[0]?.resolve(allowed);
  await sink.until(1);
  assert.deepEqual(sink.observations, [
    { observed: "Agreed", question: "Project" },
  ]);
});

test("a shadow that faults a check or a claim is observed as faulted, by its server and the call", async () => {
  const { shadow, sink, ports } = composed();
  shadow.answer = "Fault";
  await reading(ports).access.authorizeTenant(principal, tenant, "GrantMember");
  await reading(ports).claims.claimed(tenant);
  await sink.until(2);
  assert.deepEqual(sink.observations, [
    { observed: "Faulted", server: "Spicedb", call: "Check" },
    { observed: "Faulted", server: "Spicedb", call: "Claim" },
  ]);
});

test("nothing is compared where the authority faulted", async () => {
  const { authority, shadow, sink, ports } = composed();
  authority.answer = "Fault";
  shadow.answer = "Pending";
  await assert.rejects(
    reading(ports).access.authorizeSite(principal, "CreateTenant"),
  );
  shadow.held[0]?.resolve(allowed);
  shadow.answer = "Fault";
  await assert.rejects(reading(ports).claims.claimed(tenant));
  await sink.until(1);
  assert.deepEqual(sink.observations, [
    { observed: "Faulted", server: "Spicedb", call: "Claim" },
  ]);
});

test("past the bound on shadow questions in flight, a check asks the authority alone and is shed, and settling one admits the next", async () => {
  const { authority, shadow, sink, ports } = composed();
  shadow.answer = "Pending";
  const access = reading(ports).access;
  for (let index = 0; index < accessShadowInFlightMax; index += 1)
    await access.authorize(principal, partition, "Read");
  assert.equal(shadow.calls.length, accessShadowInFlightMax);
  assert.equal(await access.authorize(principal, partition, "Read"), allowed);
  assert.equal(await reading(ports).claims.claimed(tenant), true);
  assert.equal(shadow.calls.length, accessShadowInFlightMax);
  assert.equal(authority.calls.length, accessShadowInFlightMax + 2);
  assert.deepEqual(sink.observations, [
    { observed: "Shed", call: "Check" },
    { observed: "Shed", call: "Claim" },
  ]);
  shadow.held[0]?.resolve(allowed);
  await sink.until(3);
  assert.equal(await access.authorize(principal, partition, "Read"), allowed);
  assert.equal(shadow.calls.length, accessShadowInFlightMax + 1);
});

/** Each write call, made through the composed ports. */
const writes: readonly {
  readonly call: string;
  readonly observed: string;
  readonly write: (ports: AccessShadowPorts) => Promise<void>;
}[] = [
  {
    call: "write",
    observed: "Write",
    write: (ports) =>
      ports.grants?.write(grant) ?? Promise.reject(new Error("no grants")),
  },
  {
    call: "writeAll",
    observed: "WriteAll",
    write: (ports) =>
      ports.grants?.writeAll([grant]) ?? Promise.reject(new Error("no grants")),
  },
  {
    call: "remove",
    observed: "Remove",
    write: (ports) =>
      ports.grants?.remove(grant) ?? Promise.reject(new Error("no grants")),
  },
  {
    call: "projectErased",
    observed: "ProjectErased",
    write: (ports) =>
      ports.erasure?.projectErased(partition) ??
      Promise.reject(new Error("no erasure")),
  },
  {
    call: "tenantErased",
    observed: "TenantErased",
    write: (ports) =>
      ports.erasure?.tenantErased(tenant) ??
      Promise.reject(new Error("no erasure")),
  },
];

test("each write reaches the authority before the shadow, and the shadow only once the authority's has succeeded", async () => {
  for (const { call, write } of writes) {
    const succeeded = composed();
    await write(succeeded.ports);
    assert.deepEqual(
      succeeded.order,
      [`Keto:${call}`, `Spicedb:${call}`],
      call,
    );
    assert.deepEqual(succeeded.sink.observations, [], call);

    const failed = composed();
    failed.authority.answer = "Fault";
    await assert.rejects(write(failed.ports), /^Error: Keto fault$/u, call);
    assert.deepEqual(failed.order, [`Keto:${call}`], call);
    assert.deepEqual(failed.sink.observations, [], call);
  }
});

test("a write the shadow fails still resolves, and is observed as faulted by its server and the call", async () => {
  for (const { call, observed, write } of writes) {
    const { shadow, sink, ports } = composed("Spicedb", "Keto");
    shadow.answer = "Fault";
    await write(ports);
    assert.deepEqual(
      sink.observations,
      [{ observed: "Faulted", server: "Keto", call: observed }],
      call,
    );
  }
});

test("a write waits on the shadow's own write before it resolves", async () => {
  const { shadow, ports } = composed();
  shadow.answer = "Pending";
  const shadowCalled = new Promise<void>((done) => {
    shadow.onCall = done;
  });
  let resolved = false;
  const written = ports.grants?.write(grant).then(() => {
    resolved = true;
  });
  await shadowCalled;
  assert.equal(resolved, false);
  shadow.held[0]?.resolve(undefined);
  await written;
  assert.equal(resolved, true);
});

test("listings and readiness ask the authority alone", async () => {
  const { authority, shadow, ports } = composed();
  assert.equal(await reading(ports).readiness.ready(), true);
  assert.deepEqual(
    await reading(ports).tuples.page(
      { query: "Namespace", namespace: "Project" },
      undefined,
    ),
    { tuples: [], next: "" },
  );
  authority.answer = "Refuse";
  assert.equal(await reading(ports).readiness.ready(), false);
  assert.deepEqual(authority.calls, ["ready", "page", "ready"]);
  assert.deepEqual(shadow.calls, []);
});

test("a disagreement names its question, its kind, and the server that allowed, with either side the authority", async () => {
  for (const [authorityServer, shadowServer] of [
    ["Keto", "Spicedb"],
    ["Spicedb", "Keto"],
  ] as const)
    for (const authorityAllows of [true, false]) {
      const { authority, shadow, sink, ports } = composed(
        authorityServer,
        shadowServer,
      );
      authority.answer = authorityAllows ? "Allow" : "Refuse";
      shadow.answer = authorityAllows ? "Refuse" : "Allow";
      for (const { ask } of asked) await ask(ports);
      await sink.until(asked.length);
      const allowedBy = authorityAllows ? authorityServer : shadowServer;
      assert.deepEqual(
        sink.observations,
        [
          {
            observed: "Disagreed",
            allowedBy,
            question: "Project",
            access: "Read",
          },
          {
            observed: "Disagreed",
            allowedBy,
            question: "Tenant",
            access: "GrantMember",
          },
          {
            observed: "Disagreed",
            allowedBy,
            question: "Site",
            access: "CreateTenant",
          },
          { observed: "Disagreed", allowedBy, question: "Claim" },
        ],
        `${authorityServer} authority, allowing: ${String(authorityAllows)}`,
      );
    }
});

test("answers that agree are observed as agreed, by question", async () => {
  const { authority, shadow, sink, ports } = composed();
  authority.answer = "Refuse";
  shadow.answer = "Refuse";
  for (const { ask } of asked) await ask(ports);
  await sink.until(asked.length);
  assert.deepEqual(
    sink.observations.map((observation) => observation.observed),
    ["Agreed", "Agreed", "Agreed", "Agreed"],
  );
  assert.deepEqual(
    sink.observations.map((observation) =>
      observation.observed === "Agreed" ? observation.question : undefined,
    ),
    ["Project", "Tenant", "Site", "Claim"],
  );
});

test("a sink that throws fails no call", async () => {
  const order: string[] = [];
  const authority = fake("Keto", order);
  const shadow = fake("Spicedb", order);
  shadow.answer = "Fault";
  let thrown = 0;
  let settle!: () => void;
  const settled = new Promise<void>((done) => {
    settle = done;
  });
  const ports = accessShadow(authority.side, shadow.side, {
    observed: () => {
      thrown += 1;
      if (thrown === 2) settle();
      throw new Error("sink down");
    },
    close: () => undefined,
  });
  assert.equal(
    await reading(ports).access.authorize(principal, partition, "Read"),
    allowed,
  );
  await ports.grants?.write(grant);
  await settled;
  assert.equal(thrown, 2);
});

test("a shadow composing fewer ports than the authority is refused", () => {
  const order: string[] = [];
  const authority = fake("Keto", order);
  const shadow = fake("Spicedb", order);
  for (const port of ["reading", "grants", "erasure"] as const)
    assert.throws(
      () =>
        accessShadow(
          authority.side,
          { ...shadow.side, [port]: undefined },
          accessShadowRecording(),
        ),
      new RegExp(`the shadow composes no ${port}$`, "u"),
    );
  assert.throws(
    () =>
      accessShadow(
        authority.side,
        { ...shadow.side, server: "Keto" },
        accessShadowRecording(),
      ),
    /cannot shadow itself/u,
  );
});

test("the process log writes a key's count at its first, second, fourth and eighth observations, every total at close, and nothing after", () => {
  const lines: string[] = [];
  const log = accessShadowProcessLog((line) => {
    lines.push(line);
  });
  for (let index = 0; index < 9; index += 1)
    log.observed({ observed: "Agreed", question: "Site" });
  log.observed({ observed: "Shed", call: "Claim" });
  assert.ok(lines.every((line) => line.endsWith("\n")));
  assert.deepEqual(
    lines.map((line) => JSON.parse(line) as unknown),
    [
      {
        accessShadow: "Observed",
        observed: "Agreed",
        question: "Site",
        count: 1,
      },
      {
        accessShadow: "Observed",
        observed: "Agreed",
        question: "Site",
        count: 2,
      },
      {
        accessShadow: "Observed",
        observed: "Agreed",
        question: "Site",
        count: 4,
      },
      {
        accessShadow: "Observed",
        observed: "Agreed",
        question: "Site",
        count: 8,
      },
      { accessShadow: "Observed", observed: "Shed", call: "Claim", count: 1 },
    ],
  );
  lines.length = 0;
  log.close();
  assert.deepEqual(
    lines.map((line) => JSON.parse(line) as unknown),
    [
      {
        accessShadow: "Closed",
        totals: [
          { observed: "Agreed", question: "Site", total: 9 },
          { observed: "Shed", call: "Claim", total: 1 },
        ],
      },
    ],
  );
  lines.length = 0;
  log.observed({ observed: "Agreed", question: "Site" });
  log.close();
  assert.deepEqual(lines, []);
});

test("no line the process log writes holds the principal, tenant or project a call named", async () => {
  const lines: string[] = [];
  const order: string[] = [];
  const authority = fake("Keto", order);
  const shadow = fake("Spicedb", order);
  const log = accessShadowProcessLog((line) => {
    lines.push(line);
  });
  let observedCount = 0;
  let settle!: () => void;
  const settled = new Promise<void>((done) => {
    settle = done;
  });
  const ports = accessShadow(authority.side, shadow.side, {
    observed: (observation) => {
      log.observed(observation);
      observedCount += 1;
      if (observedCount === asked.length * 2 + writes.length) settle();
    },
    close: () => {
      log.close();
    },
  });
  shadow.answer = "Refuse";
  for (const { ask } of asked) await ask(ports);
  shadow.answer = "Fault";
  for (const { ask } of asked) await ask(ports);
  for (const { write } of writes) await write(ports);
  await settled;
  log.close();
  assert.ok(lines.length > 0);
  for (const chosen of [principal, tenant, partition.project, "fault"])
    assert.ok(!lines.join("").includes(chosen), chosen);
});
