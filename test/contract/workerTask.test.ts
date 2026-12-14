/**
 * The documents a pod is launched with, held against what the launchers build
 * and against the interpreter's grant, worker configuration and execution
 * profile they restate, and read by each release replayed on a plane.
 */

import assert from "node:assert/strict";
import test from "node:test";

import { z } from "zod";

import {
  sessionTaskVariable,
  workerTaskVariable,
} from "../../src/contract/workerEnvironment.ts";
import { sessionBearerPattern } from "../../src/contract/sessionPlane.ts";
import {
  filesystemAccesses,
  handoffPathsMax,
  poolEnvelopeSchema,
  pushPathsRefusedMax,
  sessionTaskDocumentSchema,
  workerTaskAnswerSchema,
  workTaskCredentialsListed,
  workTaskDocumentSchema,
  type WorkTaskDocument,
} from "../../src/contract/workerTask.ts";
import {
  filesystemAccessOrder,
  type PolicyAuthorityGrant,
} from "../../src/interpreter/taskAuthority.ts";
import type { ExecutionProfile } from "../../src/interpreter/executionScheduler.ts";
import {
  contractVersionAccepted,
  workerContractRunnerSessions,
} from "../../src/interpreter/workerPlane.ts";
import type {
  WorkerConfiguration,
  WorkerMode,
} from "../../src/contract/taskConfiguration.ts";
import { sessionPodDocuments } from "../adapters/sessionPodDocumentFixture.ts";
import { workerPodDocuments } from "../adapters/workerPodDocumentFixture.ts";
import {
  workerContractReleaseExport,
  workerContractReleaseSchema,
  workerContractReplayed,
  workerContractWireOf,
} from "./workerContractReleases.ts";

/** Every key any member of a union names, the optional ones included. */
type KeysOf<Value> = Value extends unknown ? keyof Value : never;

/** Whether both sides name the same keys, which assignability misses for a key one side adds as optional. */
type SameKeys<Wire, Interpreter> = [KeysOf<Wire>] extends [KeysOf<Interpreter>]
  ? [KeysOf<Interpreter>] extends [KeysOf<Wire>]
    ? true
    : false
  : false;

interface RenderedPod {
  readonly spec: {
    readonly containers: readonly {
      readonly env?: readonly {
        readonly name: string;
        readonly value: string;
      }[];
    }[];
  };
}

/** The one document a pod carries under its variable, as the image parses it. */
function carried(pod: RenderedPod, variable: string): object {
  const values = pod.spec.containers.flatMap(({ env }) =>
    (env ?? []).filter(({ name }) => name === variable),
  );
  assert.equal(values.length, 1);
  return JSON.parse(values[0]?.value ?? "") as object;
}

/** Every golden work pod, of which there is at least one. */
function workPods(): readonly RenderedPod[] {
  const pods = Object.values(
    workerPodDocuments() as Record<string, { readonly pod: RenderedPod }>,
  ).map(({ pod }) => pod);
  assert.ok(pods.length > 0);
  return pods;
}

/** Every golden session pod, of which there is at least one. */
function sessionPods(): readonly RenderedPod[] {
  const pods = Object.values(
    sessionPodDocuments() as Record<string, RenderedPod>,
  );
  assert.ok(pods.length > 0);
  return pods;
}

test("each golden work pod carries a document the contract names in full", () => {
  for (const pod of workPods()) {
    const document = carried(pod, workerTaskVariable);
    assert.deepEqual(workTaskDocumentSchema.strict().parse(document), document);
  }
});

test("each golden session pod carries a document the contract names in full", () => {
  for (const pod of sessionPods()) {
    const document = carried(pod, sessionTaskVariable);
    assert.deepEqual(
      sessionTaskDocumentSchema.strict().parse(document),
      document,
    );
  }
});

for (const [plane, kind, pods, variable, schema] of [
  ["job", "work", workPods, "workerTaskVariable", "workTaskDocumentSchema"],
  [
    "session",
    "session",
    sessionPods,
    "sessionTaskVariable",
    "sessionTaskDocumentSchema",
  ],
] as const)
  for (const release of workerContractReplayed(plane))
    test(`each golden ${kind} pod carries a document a ${release} image reads, under the variable it reads it from`, async () => {
      const read = await workerContractReleaseExport(
        release,
        "workerEnvironment",
        variable,
        z.string(),
      );
      const document = await workerContractReleaseExport(
        release,
        "workerTask",
        schema,
        workerContractReleaseSchema,
      );
      for (const pod of pods()) document.parse(carried(pod, read));
    });

/** Each golden work pod's task, its worker a Codex mode naming `effort` where one is given. */
function codexTasks(effort?: string): readonly object[] {
  const mode = {
    type: "SingleAgent",
    agent: "Codex",
    arguments: [],
    model: "gpt-5",
    ...(effort === undefined ? {} : { effort }),
  };
  return workPods().map((pod) => ({
    ...carried(pod, workerTaskVariable),
    worker: { mode, setup: [], files: [] },
  }));
}

test("a task's Codex mode carries an effort Codex names, refuses one it does not, and carries none where it names none", () => {
  for (const task of [...codexTasks(), ...codexTasks("xhigh")])
    assert.deepEqual(workTaskDocumentSchema.strict().parse(task), task);
  for (const task of codexTasks("turbo"))
    assert.ok(!workTaskDocumentSchema.safeParse(task).success);
});

for (const release of workerContractReplayed("job"))
  test(`a ${release} image reads a task whose Codex mode names an effort, as it reads one naming none`, async () => {
    const document = await workerContractReleaseExport(
      release,
      "workerTask",
      "workTaskDocumentSchema",
      workerContractReleaseSchema,
    );
    for (const task of [...codexTasks(), ...codexTasks("xhigh")])
      assert.ok(document.safeParse(task).success);
  });

test("a task names the ref its finalization lands on, or none, and never an empty one", () => {
  for (const pod of workPods()) {
    const document = carried(pod, workerTaskVariable);
    const named = { ...document, targetRef: "refs/heads/main" };
    assert.deepEqual(workTaskDocumentSchema.strict().parse(named), named);
    assert.deepEqual(workTaskDocumentSchema.strict().parse(document), document);
    assert.ok(
      !workTaskDocumentSchema.safeParse({ ...document, targetRef: "" }).success,
    );
  }
});

test("a task names what its core merges in, or nothing, and never an empty ref or change, nor a merge without its pipeline answer", () => {
  for (const pod of workPods()) {
    const document = without(carried(pod, workerTaskVariable), ["targetMerge"]);
    for (const targetMerge of [
      { ref: "HEAD", pipelinesWritable: true },
      {
        ref: "refs/heads/main",
        pipelinesWritable: false,
        change: "2".repeat(40),
      },
    ]) {
      const named = { ...document, targetMerge };
      assert.deepEqual(workTaskDocumentSchema.strict().parse(named), named);
    }
    assert.deepEqual(workTaskDocumentSchema.strict().parse(document), document);
    for (const targetMerge of [
      { ref: "", pipelinesWritable: true },
      { ref: "HEAD", pipelinesWritable: true, change: "" },
      { ref: "HEAD" },
    ])
      assert.ok(
        !workTaskDocumentSchema.safeParse({ ...document, targetMerge }).success,
        JSON.stringify(targetMerge),
      );
  }
});

test("a task names the paths its push may not change, or none, and never an empty list or an empty path", () => {
  for (const pod of workPods()) {
    const document = carried(pod, workerTaskVariable);
    const named = { ...document, pushPathsRefused: [".forgejo/workflows/"] };
    assert.deepEqual(workTaskDocumentSchema.strict().parse(named), named);
    assert.deepEqual(workTaskDocumentSchema.strict().parse(document), document);
    for (const pushPathsRefused of [
      [],
      [""],
      Array.from({ length: pushPathsRefusedMax + 1 }, () => ".forge/"),
    ])
      assert.ok(
        !workTaskDocumentSchema.safeParse({ ...document, pushPathsRefused })
          .success,
      );
  }
});

test("a task names the files it hands back, or none, and never an empty list, an empty path or more than its bound", () => {
  for (const pod of workPods()) {
    const document = carried(pod, workerTaskVariable);
    const named = { ...document, handoffPaths: ["out/plan.txt"] };
    assert.deepEqual(workTaskDocumentSchema.strict().parse(named), named);
    for (const handoffPaths of [
      [],
      [""],
      Array.from({ length: handoffPathsMax + 1 }, (_, at) => `${String(at)}`),
    ])
      assert.ok(
        !workTaskDocumentSchema.safeParse({ ...document, handoffPaths })
          .success,
      );
  }
});

test("a task lists the credentials its configuration named beside its grant, and one listing none lists its granted ones", () => {
  for (const pod of workPods()) {
    const document = without(carried(pod, workerTaskVariable), [
      "credentialsListed",
    ]);
    const granted = workTaskDocumentSchema.parse(document);
    assert.deepEqual(
      workTaskCredentialsListed(granted),
      granted.authority.credentials,
    );
    const listed = { ...document, credentialsListed: ["absent", "workspace"] };
    const parsed = workTaskDocumentSchema.strict().parse(listed);
    assert.deepEqual(parsed, listed);
    assert.deepEqual(workTaskCredentialsListed(parsed), [
      "absent",
      "workspace",
    ]);
    assert.ok(
      !workTaskDocumentSchema.safeParse({ ...document, credentialsListed: [1] })
        .success,
    );
  }
});

for (const release of workerContractReplayed("job"))
  test(`a ${release} image reads a task that lists credentials beside its grant`, async () => {
    const document = await workerContractReleaseExport(
      release,
      "workerTask",
      "workTaskDocumentSchema",
      workerContractReleaseSchema,
    );
    for (const pod of workPods())
      assert.ok(
        document.safeParse({
          ...carried(pod, workerTaskVariable),
          credentialsListed: ["absent"],
        }).success,
      );
  });

/** `document` less the fields `keys` names. */
function without(document: object, keys: readonly string[]): object {
  return Object.fromEntries(
    Object.entries(document).filter(([key]) => !keys.includes(key)),
  );
}

/** What each golden session pod's attempt fetches when a pod holds it, and when a pool does and the fetch is all its harness is told. */
function sessionAnswers(): readonly {
  readonly podPlaced: object;
  readonly poolHeld: object;
}[] {
  return sessionPods().map((pod) => {
    const document = sessionTaskDocumentSchema
      .strict()
      .parse(carried(pod, sessionTaskVariable));
    const podPlaced = without(document, ["workerPlane", "api", "bounds"]);
    return {
      podPlaced,
      poolHeld: {
        ...podPlaced,
        api: document.api,
        bounds: document.bounds,
        model: "m",
      },
    };
  });
}

test("a pool-held session's answer names its site's API, bounds and model together, and a pod-placed one names none", () => {
  for (const { podPlaced, poolHeld } of sessionAnswers()) {
    assert.deepEqual(workerTaskAnswerSchema.parse(podPlaced), podPlaced);
    assert.deepEqual(workerTaskAnswerSchema.parse(poolHeld), poolHeld);
    for (const missing of ["api", "bounds", "model"])
      assert.equal(
        workerTaskAnswerSchema.safeParse(without(poolHeld, [missing])).success,
        false,
        missing,
      );
    assert.equal(
      workerTaskAnswerSchema.safeParse({ ...poolHeld, model: "" }).success,
      false,
    );
  }
});

test("a pool-held session's bounds may name no idle limit, and any other bound they leave out is refused", () => {
  for (const { poolHeld } of sessionAnswers()) {
    const { bounds } = z
      .object({ bounds: z.record(z.string(), z.number()) })
      .parse(poolHeld);
    const unbounded = { ...poolHeld, bounds: without(bounds, ["idleMs"]) };
    assert.deepEqual(workerTaskAnswerSchema.parse(unbounded), unbounded);
    for (const missing of Object.keys(bounds).filter(
      (bound) => bound !== "idleMs",
    ))
      assert.equal(
        workerTaskAnswerSchema.safeParse({
          ...poolHeld,
          bounds: without(bounds, [missing]),
        }).success,
        false,
        missing,
      );
  }
});

for (const release of workerContractReplayed("session")) {
  const launches = contractVersionAccepted(
    workerContractRunnerSessions,
    workerContractWireOf(release),
  );
  test(`a ${release} harness reads a pod-placed session's answer as it did, and a pool-held one ${launches ? "whole" : "less what it does not name"}`, async () => {
    const answer = await workerContractReleaseExport(
      release,
      "workerTask",
      "workerTaskAnswerSchema",
      workerContractReleaseSchema,
    );
    for (const { podPlaced, poolHeld } of sessionAnswers()) {
      assert.deepEqual(answer.parse(podPlaced), podPlaced);
      assert.deepEqual(answer.parse(poolHeld), launches ? poolHeld : podPlaced);
    }
  });
}

test("a pool's envelope carries a session's bearer as it carries an attempt's", () => {
  const bearer = `chgs_${"a".repeat(240)}`;
  assert.match(bearer, sessionBearerPattern);
  const envelope = {
    callbackUrl: "https://plane.invalid",
    bearer,
    workspace: "/workspace",
    timeoutSecsMax: 1,
    outputBytesMax: 1,
  };
  assert.deepEqual(poolEnvelopeSchema.parse(envelope), envelope);
});

test("the grant the wire names is the interpreter's", () => {
  assert.deepEqual([...filesystemAccesses], [...filesystemAccessOrder]);
  const asTheInterpreters = (
    grant: WorkTaskDocument["authority"],
  ): PolicyAuthorityGrant => grant;
  const asTheWires = (
    grant: PolicyAuthorityGrant,
  ): WorkTaskDocument["authority"] => grant;
  const sameKeys: SameKeys<
    WorkTaskDocument["authority"],
    PolicyAuthorityGrant
  > = true;
  assert.ok(sameKeys);
  const grant: PolicyAuthorityGrant = {
    tools: ["editor"],
    credentials: ["workspace"],
    network: false,
    filesystem: "ReadWorkspace",
    mayCompleteTask: false,
  };
  assert.deepEqual(
    asTheInterpreters(workTaskDocumentSchema.shape.authority.parse(grant)),
    asTheWires(grant),
  );
});

test("the worker configuration the wire names is the interpreter's", () => {
  const asTheInterpreters = (
    worker: NonNullable<WorkTaskDocument["worker"]>,
  ): WorkerConfiguration => worker;
  const asTheWires = (
    worker: WorkerConfiguration,
  ): NonNullable<WorkTaskDocument["worker"]> => worker;
  type WireWorker = NonNullable<WorkTaskDocument["worker"]>;
  type WireMode = Extract<WireWorker, { mode: unknown }>["mode"];
  /** Variant by variant, so a key one variant adds cannot hide behind another that names it. */
  const sameKeys: [
    SameKeys<
      Extract<WireWorker, { mode: unknown }>,
      Extract<WorkerConfiguration, { mode: unknown }>
    >,
    SameKeys<
      Extract<WireWorker, { arguments: unknown }>,
      Extract<WorkerConfiguration, { arguments: unknown }>
    >,
    SameKeys<
      Extract<WireMode, { agent: "Claude" }>,
      Extract<WorkerMode, { agent: "Claude" }>
    >,
    SameKeys<
      Extract<WireMode, { agent: "Codex" }>,
      Extract<WorkerMode, { agent: "Codex" }>
    >,
    SameKeys<
      Extract<WireMode, { type: "Commands" }>,
      Extract<WorkerMode, { type: "Commands" }>
    >,
    SameKeys<WireWorker["files"][number], WorkerConfiguration["files"][number]>,
  ] = [true, true, true, true, true, true];
  assert.ok(sameKeys.every(Boolean));
  const worker: WorkerConfiguration = {
    mode: { type: "Commands", commands: ["just check"] },
    setup: ["npm ci"],
    files: [{ path: ".npmrc", content: "fund=false" }],
  };
  assert.deepEqual(
    asTheInterpreters(
      workTaskDocumentSchema.shape.worker.unwrap().parse(worker),
    ),
    asTheWires(worker),
  );
});

test("the execution profile the wire names is the interpreter's", () => {
  const sameKeys: SameKeys<WorkTaskDocument["profile"], ExecutionProfile> =
    true;
  assert.ok(sameKeys);
  const profile: ExecutionProfile = {
    profile: "standard",
    runtimeVersion: "1",
  };
  const asTheInterpreters = (
    wire: WorkTaskDocument["profile"],
  ): ExecutionProfile => wire;
  assert.deepEqual(
    asTheInterpreters(workTaskDocumentSchema.shape.profile.parse(profile)),
    profile,
  );
});
