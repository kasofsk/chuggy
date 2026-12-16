import { z } from "zod";

import type { RunConfigurationResponse } from "../../../../src/contract/responses.ts";
import type { PanelState } from "./freshness.ts";

export const runConfigurationFilesMax = 512;

export const runConfigurationArgvMax = 1_024;

const truncationMarkerSchema = z.object({
  chuggy_truncated: z.object({
    bytes: z.number().int().nonnegative(),
    digest: z.string().min(1),
  }),
});

const snapshotFileSchema = z.object({
  source: z.string().min(1),
  path: z.string().min(1),
  bytes: z.number().int().nonnegative(),
  digest: z.string().min(1).optional(),
  content: z.string().optional(),
  truncated: z.boolean().optional(),
});

export const runConfigurationSnapshotSchema = z.object({
  argv: z.array(z.string()).max(runConfigurationArgvMax),
  argvTruncated: truncationMarkerSchema.optional(),
  agent: z.string().optional(),
  brief: z.string().optional().catch(undefined),
  briefTruncated: truncationMarkerSchema.optional(),
  claudeVersion: z.string().optional(),
  init: z.unknown(),
  files: z.array(snapshotFileSchema).max(runConfigurationFilesMax),
  dropped: z.array(snapshotFileSchema).max(runConfigurationFilesMax),
  droppedOmitted: z.number().int().nonnegative().optional(),
});
export type RunConfigurationSnapshot = z.infer<
  typeof runConfigurationSnapshotSchema
>;

export type RunConfigurationReading =
  | {
      readonly reading: "Snapshot";
      readonly snapshot: RunConfigurationSnapshot;
    }
  | { readonly reading: "Unreadable" };

export function runConfigurationRead(content: string): RunConfigurationReading {
  let parsed: unknown;
  try {
    parsed = JSON.parse(content);
  } catch {
    return { reading: "Unreadable" };
  }
  const read = runConfigurationSnapshotSchema.safeParse(parsed);
  return read.success
    ? { reading: "Snapshot", snapshot: read.data }
    : { reading: "Unreadable" };
}

function truncationMarkerOf(
  value: unknown,
): { readonly bytes: number } | undefined {
  const marker = truncationMarkerSchema.safeParse(value);
  return marker.success ? marker.data.chuggy_truncated : undefined;
}

export type RunPrompt =
  | { readonly prompt: "Kept"; readonly text: string }
  | { readonly prompt: "NotKept" }
  | { readonly prompt: "Unreadable" };

function runPromptLast(snapshot: RunConfigurationSnapshot): boolean {
  if (snapshot.agent === undefined) return snapshot.claudeVersion !== undefined;
  return snapshot.agent === "Claude" || snapshot.agent === "Codex";
}

function runPromptOnStdin(argv: readonly string[]): boolean {
  return argv.some(
    (word, at) =>
      word === "--input-format=stream-json" ||
      (word === "--input-format" && argv[at + 1] === "stream-json"),
  );
}

export function runPromptOf(snapshot: RunConfigurationSnapshot): RunPrompt {
  if (snapshot.brief !== undefined && snapshot.brief.length > 0)
    return { prompt: "Kept", text: snapshot.brief };
  const text = snapshot.argv.at(-1);
  if (
    truncationMarkerOf(snapshot.briefTruncated) !== undefined ||
    truncationMarkerOf(snapshot.argvTruncated) !== undefined ||
    runPromptOnStdin(snapshot.argv) ||
    !runPromptLast(snapshot) ||
    text === undefined ||
    text.length === 0
  )
    return { prompt: "NotKept" };
  return { prompt: "Kept", text };
}

export function runPromptRead(content: string): RunPrompt {
  const reading = runConfigurationRead(content);
  return reading.reading === "Snapshot"
    ? runPromptOf(reading.snapshot)
    : { prompt: "Unreadable" };
}

export function runPromptOfPanel(
  state: PanelState<RunConfigurationResponse>,
): RunPrompt | undefined {
  switch (state.state) {
    case "Pending":
      return undefined;
    case "Ready":
      return runPromptRead(state.value.content);
    case "Absent":
      return { prompt: "NotKept" };
    case "Failed":
      return { prompt: "Unreadable" };
  }
}

export const runPromptHeadLinesMax = 6;

export const runPromptHeadCharsMax = 480;

export function runPromptHead(text: string): {
  readonly head: string;
  readonly cut: boolean;
} {
  const lines = text.split("\n").slice(0, runPromptHeadLinesMax).join("\n");
  const head = lines.slice(0, runPromptHeadCharsMax);
  return head.length === text.length
    ? { head, cut: false }
    : { head: `${head.trimEnd()}…`, cut: true };
}
