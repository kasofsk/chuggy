import {
  workerContractFeatures,
  workerContractFeaturesText,
  type WorkerContractFeature,
} from "../contract/workerContract.ts";

export const workerContractClientFeatures = workerContractFeaturesText(
  Object.keys(workerContractFeatures) as WorkerContractFeature[],
);
