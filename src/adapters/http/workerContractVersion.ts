import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";

import {
  contractVersionRefusalStatus,
  workerContractFeatures,
  workerContractFeaturesHeader,
  workerContractFeaturesOf,
  workerContractFeaturesText,
  workerContractHeader,
  workerContractRelease,
  type WorkerContractFeature,
  type WorkerContractPeer,
} from "../../contract/workerContract.ts";
import {
  contractVersionAccepted,
  contractVersionRefusal,
  type WorkerContractRange,
} from "../../interpreter/workerPlane.ts";

const workerContractNamedFeatures = workerContractFeaturesText(
  Object.keys(workerContractFeatures) as WorkerContractFeature[],
);

export function workerContractNamed(app: FastifyInstance): void {
  app.addHook("onRequest", async (_request, reply) => {
    reply.header(workerContractHeader, workerContractRelease);
    reply.header(workerContractFeaturesHeader, workerContractNamedFeatures);
  });
}

function workerContractOfferedText(
  request: FastifyRequest,
  header: string,
): string | undefined {
  const offered = request.headers[header];
  return Array.isArray(offered) ? offered.join(", ") : offered;
}

export function workerContractOffered(
  request: FastifyRequest,
): string | undefined {
  return workerContractOfferedText(request, workerContractHeader);
}

export function workerContractPeer(
  request: FastifyRequest,
): WorkerContractPeer {
  return {
    release: workerContractOffered(request),
    features: workerContractFeaturesOf(
      workerContractOfferedText(request, workerContractFeaturesHeader),
    ),
  };
}

export function workerContractChecked(
  range: WorkerContractRange,
): (
  request: FastifyRequest,
  reply: FastifyReply,
) => Promise<FastifyReply | undefined> {
  const refusal = contractVersionRefusal(range);
  return async (request, reply) =>
    contractVersionAccepted(range, workerContractOffered(request))
      ? undefined
      : reply.code(contractVersionRefusalStatus).send(refusal);
}
