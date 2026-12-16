import type { WorkerContractPeer } from "../../src/contract/workerContract.ts";

export function workerContractPeerNaming(
  release: string | undefined,
): WorkerContractPeer {
  return { release, features: undefined };
}
