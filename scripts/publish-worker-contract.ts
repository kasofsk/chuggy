#!/usr/bin/env node

import { spawnSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

import {
  workerContractRelease,
  workerContractVersionOf,
} from "../src/contract/workerContract.ts";
import {
  packWorkerContract,
  workspaceManifest,
  type PackedWorkerContract,
} from "./pack-worker-contract.ts";

export interface WorkerContractPublishPorts {
  readonly clean: () => boolean;
  readonly commit: () => string;
  readonly tagged: (tag: string) => boolean;
  readonly released: (tag: string) => boolean;
  readonly pack: (
    outDirectory: string,
    release: string,
  ) => PackedWorkerContract;
  readonly release: (
    tag: string,
    commit: string,
    tarball: string,
    title: string,
    notes: string,
  ) => void;
  readonly tag: (tag: string, commit: string) => void;
}

export type WorkerContractPublished =
  | { readonly published: "Refused"; readonly why: string }
  | {
      readonly published: "Packed" | "Released";
      readonly packed: PackedWorkerContract;
      readonly commit: string;
      readonly tag: string;
    };

export function workerContractTag(release: string): string {
  return `worker-contract-v${release}`;
}

export function publishWorkerContract(
  ports: WorkerContractPublishPorts,
  name: string,
  release: string,
  outDirectory: string,
  dryRun: boolean,
): WorkerContractPublished {
  const tag = workerContractTag(release);
  if (!ports.clean())
    return {
      published: "Refused",
      why: "the working tree has changes the tag would not name",
    };
  if (workerContractVersionOf(release) === undefined)
    return {
      published: "Refused",
      why: `${release} is not a major, a minor and a patch`,
    };
  if (ports.tagged(tag))
    return { published: "Refused", why: `${tag} is already a tag` };
  if (ports.released(tag))
    return { published: "Refused", why: `${tag} is already released` };
  const commit = ports.commit();
  const packed = ports.pack(outDirectory, release);
  if (dryRun) return { published: "Packed", packed, commit, tag };
  ports.release(
    tag,
    commit,
    packed.tarball,
    `${name} ${release}`,
    `Packed at ${commit} (sha256 ${packed.sha256}).`,
  );
  ports.tag(tag, commit);
  return { published: "Released", packed, commit, tag };
}

function publishWorkerContractCommand(
  command: string,
  args: readonly string[],
  allowed: readonly number[] = [0],
): {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
} {
  const run = spawnSync(command, args, { encoding: "utf8" });
  if (run.error !== undefined) throw run.error;
  const status = run.status ?? -1;
  if (!allowed.includes(status))
    throw new Error(
      `${command} ${args.join(" ")} exited ${String(status)}\n${run.stderr}`,
    );
  return { status, stdout: run.stdout, stderr: run.stderr };
}

export function publishWorkerContractReleased(viewed: {
  readonly status: number;
  readonly stdout: string;
  readonly stderr: string;
}): boolean {
  if (viewed.status === 0) return true;
  if (/^release not found$/mu.test(viewed.stderr)) return false;
  throw new Error("gh could not say whether the release exists");
}

function publishWorkerContractRelease(
  tag: string,
  commit: string,
  tarball: string,
  title: string,
  notes: string,
): void {
  publishWorkerContractCommand("gh", [
    "release",
    "create",
    tag,
    tarball,
    "--target",
    commit,
    "--title",
    title,
    "--notes",
    notes,
  ]);
}

const publishWorkerContractGit: Pick<
  WorkerContractPublishPorts,
  "clean" | "commit" | "tagged" | "tag"
> = {
  clean: () =>
    publishWorkerContractCommand("git", ["status", "--porcelain"]).stdout ===
    "",
  commit: () =>
    publishWorkerContractCommand("git", ["rev-parse", "HEAD"]).stdout.trim(),
  tagged: (tag) =>
    publishWorkerContractCommand(
      "git",
      ["rev-parse", "--quiet", "--verify", `refs/tags/${tag}`],
      [0, 1],
    ).status === 0,
  tag: (tag, commit) => {
    publishWorkerContractCommand("git", ["tag", tag, commit]);
  },
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({
    options: {
      "dry-run": { type: "boolean" },
      out: { type: "string" },
      release: { type: "string" },
    },
  });
  const published = publishWorkerContract(
    {
      ...publishWorkerContractGit,
      released: (tag) =>
        publishWorkerContractReleased(
          publishWorkerContractCommand("gh", ["release", "view", tag], [0, 1]),
        ),
      pack: packWorkerContract,
      release: publishWorkerContractRelease,
    },
    workspaceManifest().name,
    values.release ?? workerContractRelease,
    values.out === undefined
      ? mkdtempSync(join(tmpdir(), "worker-contract-publish-"))
      : resolve(values.out),
    values["dry-run"] === true,
  );
  if (published.published === "Refused") {
    process.stderr.write(`publish-worker-contract: ${published.why}\n`);
    process.exitCode = 1;
  } else
    process.stdout.write(
      `${published.published} ${published.packed.sha256}  ${published.packed.tarball}\n` +
        `${published.published === "Released" ? "released and tagged" : "would release and tag"} ${published.tag} at ${published.commit}\n`,
    );
}
