/**
 * The catalogs the suites of what an approval shows evaluate under: a plan
 * shown alone, a change summary shown beside it, and that summary under a
 * destructive rule, and the release of two evaluation stages
 * they are taken under.
 */

import { canonicalConfigurationOf } from "../../src/interpreter/authoring.ts";
import { plainAuthoring, refinementInstance } from "../actor/harness.ts";

/** A catalog whose approval shows the plan its command evaluator hands back. */
export const approvalShowsCatalog = canonicalConfigurationOf({
  version: 2,
  image: "worker:v2",
  workloads: {
    build: {
      runner: "Agent",
      prompt: { text: "Build it." },
      worker: {
        mode: { type: "SingleAgent", agent: "Claude", arguments: [] },
        setup: [],
        files: [],
      },
    },
    plan: {
      runner: "Commands",
      commands: ["./plan.sh"],
      handoffs: ["plan.txt"],
    },
    approval: {
      runner: "Approval",
      approvers: "Developer",
      shows: { evaluator: "plan", document: "plan.txt" },
    },
  },
  plans: {
    gated: [
      { name: "plan", evaluators: ["plan"] },
      { name: "sign-off", evaluators: ["approval"] },
    ],
  },
  defaults: { work: "build", evaluation: "gated" },
  outputs: [
    {
      name: "plan",
      path: "plan.txt",
      mediaType: "text/plain",
      renderer: "Text",
    },
  ],
});

/** Where the plan evaluator hands back its change summary. */
export const approvalShowsChangesPath = "changes.json";

/** `approvalShowsCatalog` with its approval naming a change summary its evaluator hands back beside the plan. */
export const approvalShowsChangesCatalog = (() => {
  const parsed = JSON.parse(approvalShowsCatalog) as {
    workloads: {
      plan: { handoffs: string[] };
      approval: { shows: { changes?: string } };
    };
  };
  parsed.workloads.plan.handoffs.push(approvalShowsChangesPath);
  parsed.workloads.approval.shows.changes = approvalShowsChangesPath;
  return canonicalConfigurationOf(parsed);
})();

/** `approvalShowsChangesCatalog` with its approval holding a destructive rule naming admins. */
export const approvalShowsDestructiveCatalog = (() => {
  const parsed = JSON.parse(approvalShowsChangesCatalog) as {
    workloads: { approval: { destructive?: { approvers: string } } };
  };
  parsed.workloads.approval.destructive = { approvers: "Admin" };
  return canonicalConfigurationOf(parsed);
})();

/** A release of two evaluation stages, each of one evaluator. */
export const approvalShowsRelease = {
  authoring: {
    ...plainAuthoring,
    prog: [
      { key: 1, evaluators: [{ key: 1 }] },
      { key: 2, evaluators: [{ key: 1 }] },
    ],
  },
  config: { ...refinementInstance, maxStages: 2 },
};
