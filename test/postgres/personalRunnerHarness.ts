import { workerPoolAgentToken } from "../../src/interpreter/workerPoolAssignment.ts";
import type { PostgresHarness } from "./harness.ts";

export const personalRunnerHarnessPlatform = "Platform:Linux:Amd64";

export interface PersonalRunnerHarnessPolled {
  readonly live: boolean;
  readonly offered?: boolean;
  readonly capabilities?: readonly string[];
  readonly credentials?: readonly string[];
  readonly roomMib?: number;
}

export async function personalRunnerHarnessPolled(
  harness: PostgresHarness,
  principal: string,
  polled: PersonalRunnerHarnessPolled,
): Promise<void> {
  const offered =
    polled.offered === false ? [] : [workerPoolAgentToken("Claude")];
  await harness.query(
    `UPDATE personal_runner SET executions_polled_at=CASE WHEN $2::boolean THEN now() END,
       agents_advertised=true,capabilities=$3::text[],credentials_named=$4::jsonb,
       memory_room_mib=$5::bigint
     WHERE principal=$1`,
    [
      principal,
      polled.live,
      polled.capabilities ?? [personalRunnerHarnessPlatform, ...offered],
      polled.credentials === undefined
        ? null
        : JSON.stringify({ Claude: polled.credentials }),
      polled.roomMib ?? null,
    ],
  );
}
