import type { ApiPorts, ApiResult } from "./apiRequest.ts";
import { apiPersonalRunnerServes } from "./apiRoutes.ts";
import { failureWords } from "./failureWords.ts";
import type { SetupServeDue } from "./setupNext.ts";
import type { SetupServeAnswered, SetupServeWritten } from "./setupReport.ts";

function setupServeWrittenOf(result: ApiResult<unknown>): SetupServeWritten {
  return result.outcome === "Ok"
    ? { written: true }
    : { written: false, failure: failureWords(result).word };
}

export async function setupServeAsked(
  ports: ApiPorts,
  due: SetupServeDue,
): Promise<SetupServeAnswered> {
  return {
    given: setupServeWrittenOf(
      await apiPersonalRunnerServes(ports, due.partition, true),
    ),
  };
}
