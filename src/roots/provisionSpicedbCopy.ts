import { ketoAccessTuples } from "../adapters/keto/accessTuples.ts";
import { spicedbAccessAudit } from "../adapters/spicedb/accessAudit.ts";
import { spicedbAccessTuples } from "../adapters/spicedb/accessTuples.ts";
import type { SpicedbClient } from "../adapters/spicedb/client.ts";
import { spicedbReadiness } from "../adapters/spicedb/projectAccess.ts";
import { spicedbProjectGrants } from "../adapters/spicedb/projectGrants.ts";
import {
  accessCopied,
  accessCopyExitCode,
  AccessCopyListingCut,
  AccessCopyUnready,
  type AccessCopySettings,
} from "../interpreter/accessCopy.ts";
import { accessDefaultsListingPagesMaxDefault } from "../interpreter/accessDefaults.ts";
import {
  checkedProjectAccessSettings,
  ProjectAccessUnavailable,
  type ProjectAccessSettings,
} from "../interpreter/projectAccess.ts";
import {
  accessAuthoritySpicedbClient,
  accessAuthoritySpicedbRequired,
  type AccessAuthoritySpicedb,
} from "./accessAuthority.ts";
import {
  planeEnvironmentPositive,
  planeEnvironmentRequired,
  planeEnvironmentSwitch,
} from "./planeEnvironment.ts";

const applyVariable = "CHUG_PROVISION_APPLY";
const listingPagesVariable = "CHUG_PROVISION_LISTING_PAGES_MAX";

interface ProvisionCopySettings {
  readonly copy: AccessCopySettings;
  readonly keto: ProjectAccessSettings;
  readonly spicedb: AccessAuthoritySpicedb;
}

function provisionCopySettings(): ProvisionCopySettings {
  return {
    copy: {
      apply: planeEnvironmentSwitch(applyVariable),
      listingPagesMax: planeEnvironmentPositive(
        listingPagesVariable,
        accessDefaultsListingPagesMaxDefault,
      ),
    },
    keto: checkedProjectAccessSettings({
      readUrl: planeEnvironmentRequired("CHUG_PROVISION_KETO_READ_URL"),
    }),
    spicedb: accessAuthoritySpicedbRequired("CHUG_PROVISION_", process.env),
  };
}

function provisionCopyFailure(failure: unknown): string {
  if (
    failure instanceof AccessCopyListingCut ||
    failure instanceof AccessCopyUnready
  )
    return failure.message;
  if (failure instanceof ProjectAccessUnavailable)
    return `a store did not answer: ${failure.message}`;
  return "an unexpected failure";
}

async function provisionCopyRun(
  settings: ProvisionCopySettings,
  client: SpicedbClient,
): Promise<0 | 1 | 2> {
  try {
    const result = await accessCopied(
      {
        keto: ketoAccessTuples(settings.keto),
        spicedb: spicedbAccessTuples(client),
        spicedbReadiness: spicedbReadiness(client),
        audit: spicedbAccessAudit(client),
        grants: spicedbProjectGrants(client),
      },
      settings.copy,
      (line) => process.stdout.write(`${line}\n`),
    );
    const code = accessCopyExitCode(result);
    process.stdout.write(
      code === 0
        ? "the stores hold the same tuples, and nothing was refused\n"
        : settings.copy.apply
          ? `a refusal or a difference remains after ${String(result.passes)} passes\n`
          : `a refusal or a difference remains; nothing was written, and ${applyVariable}=1 writes the difference\n`,
    );
    return code;
  } catch (failure) {
    const remedy =
      failure instanceof AccessCopyListingCut
        ? `; ${listingPagesVariable} raises the bound`
        : "";
    process.stderr.write(
      `provision spicedb copy: ${provisionCopyFailure(failure)}${remedy}\n`,
    );
    return 2;
  } finally {
    client.close();
  }
}

async function main(): Promise<void> {
  let settings: ProvisionCopySettings;
  let client: SpicedbClient;
  try {
    settings = provisionCopySettings();
    client = accessAuthoritySpicedbClient(settings.spicedb);
  } catch (failure) {
    process.stderr.write(
      `provision spicedb copy: ${failure instanceof Error ? failure.message : "the settings could not be read"}\n`,
    );
    process.exitCode = 2;
    return;
  }
  process.exitCode = await provisionCopyRun(settings, client);
}

await main();
