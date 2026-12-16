import type { SpicedbClient } from "../adapters/spicedb/client.ts";
import {
  spicedbSchemaExit,
  spicedbSchemaWritten,
} from "../adapters/spicedb/schemaWrite.ts";
import {
  accessAuthoritySpicedbClient,
  accessAuthoritySpicedbRequired,
} from "./accessAuthority.ts";
import { planeEnvironmentSwitch } from "./planeEnvironment.ts";

async function main(): Promise<void> {
  let force: boolean;
  let client: SpicedbClient;
  try {
    force = planeEnvironmentSwitch("CHUG_PROVISION_SCHEMA_FORCE");
    client = accessAuthoritySpicedbClient(
      accessAuthoritySpicedbRequired("CHUG_PROVISION_", process.env),
    );
  } catch (failure) {
    process.stderr.write(
      `provision spicedb schema: could not run: ${failure instanceof Error ? failure.message : "the settings could not be read"}\n`,
    );
    process.exitCode = 2;
    return;
  }
  try {
    const exit = spicedbSchemaExit(
      await spicedbSchemaWritten(client, { force }),
    );
    const stream = exit.code === 0 ? process.stdout : process.stderr;
    for (const line of exit.lines)
      stream.write(`provision spicedb schema: ${line}\n`);
    process.exitCode = exit.code;
  } finally {
    client.close();
  }
}

await main();
