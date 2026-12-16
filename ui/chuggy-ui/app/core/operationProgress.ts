import type { PartitionIdentity } from "../../../../src/contract/http.ts";

import type { ApiPorts } from "./apiRequest.ts";
import type { ConsoleWriteProgress } from "./consoleWrite.ts";
import { followOperation, operationAbandoned } from "./operationFollow.ts";
import type { OperationStep, OperationSubmission } from "./operationFollow.ts";

export async function followOperationProgressed(
  ports: ApiPorts,
  partition: PartitionIdentity,
  submission: OperationSubmission,
  ticket: number,
  progress: ConsoleWriteProgress<OperationStep>,
  unsaid: string,
  startedFrom?: OperationStep,
): Promise<OperationStep> {
  try {
    const followed = await followOperation(
      ports,
      partition,
      submission,
      ticket,
      (step) => {
        progress.report(step);
      },
      undefined,
      startedFrom,
    );
    return followed.step;
  } catch (thrown: unknown) {
    const abandoned = operationAbandoned({
      type: "Thrown",
      reason: thrown instanceof Error ? thrown.message : unsaid,
    });
    progress.report(abandoned);
    return abandoned;
  }
}
