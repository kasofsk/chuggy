import { z } from "zod";

import { setupBindPollMs } from "./setupBind.ts";
import { setupMergePollMs } from "./setupMerge.ts";
import { setupRemoteWaitMs } from "./setupRemote.ts";
import { setupLivePollMs } from "./setupRunner.ts";
import { setupSignInPollMs } from "./setupSignIn.ts";
import { setupWatchPollMs } from "./setupTicket.ts";

export interface SetupPacing {
  readonly signInPollMs: number;
  readonly livePollMs: number;
  readonly remoteWaitMs: number;
  readonly bindPollMs: number;
  readonly mergePollMs: number;
  readonly watchPollMs: number;
}

export const setupPacing: SetupPacing = {
  signInPollMs: setupSignInPollMs,
  livePollMs: setupLivePollMs,
  remoteWaitMs: setupRemoteWaitMs,
  bindPollMs: setupBindPollMs,
  mergePollMs: setupMergePollMs,
  watchPollMs: setupWatchPollMs,
};

function setupPacingField(msMax: number) {
  return z.number().int().min(1).max(msMax).optional();
}

const setupPacingSchema = z.strictObject({
  signInPollMs: setupPacingField(setupPacing.signInPollMs),
  livePollMs: setupPacingField(setupPacing.livePollMs),
  remoteWaitMs: setupPacingField(setupPacing.remoteWaitMs),
  bindPollMs: setupPacingField(setupPacing.bindPollMs),
  mergePollMs: setupPacingField(setupPacing.mergePollMs),
  watchPollMs: setupPacingField(setupPacing.watchPollMs),
});

export function setupPacingRead(text: string | undefined): SetupPacing {
  if (text === undefined) return setupPacing;
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return setupPacing;
  }
  const named = setupPacingSchema.safeParse(parsed);
  if (!named.success) return setupPacing;
  return {
    signInPollMs: named.data.signInPollMs ?? setupPacing.signInPollMs,
    livePollMs: named.data.livePollMs ?? setupPacing.livePollMs,
    remoteWaitMs: named.data.remoteWaitMs ?? setupPacing.remoteWaitMs,
    bindPollMs: named.data.bindPollMs ?? setupPacing.bindPollMs,
    mergePollMs: named.data.mergePollMs ?? setupPacing.mergePollMs,
    watchPollMs: named.data.watchPollMs ?? setupPacing.watchPollMs,
  };
}
