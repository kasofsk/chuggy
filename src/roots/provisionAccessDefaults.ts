/**
 * The administrative command that gives the site, and the tenants and projects
 * that existed before their creation wrote them, their default authority
 * holders.
 *
 * IT READS AND WRITES THE AUTHORITY AND NOTHING ELSE. What a level holds is
 * tuples, so no database is involved and no identity in one is.
 *
 * IT WRITES ONLY WHEN TOLD TO. Without `CHUG_PROVISION_APPLY=1` it reports what
 * it would do and writes nothing, and any other value is refused, so a typo is
 * never read as either answer.
 *
 * What it decides, and why, is `../interpreter/accessDefaults.ts`'s; this is
 * the wiring.
 */

import {
  AccessDefaultsListingCut,
  accessDefaultsListingPagesMaxDefault,
  accessDefaultsProvisioned,
  type AccessDefaultsSettings,
} from "../interpreter/accessDefaults.ts";
import { accessShadowProcessLog } from "../interpreter/accessShadow.ts";
import { asTenantId } from "../interpreter/projectStore.ts";
import { accessAuthority } from "./accessAuthority.ts";
import { planeEnvironmentPositive } from "./planeEnvironment.ts";

const tenantVariable = "CHUG_PROVISION_TENANT";
const applyVariable = "CHUG_PROVISION_APPLY";
const listingPagesVariable = "CHUG_PROVISION_LISTING_PAGES_MAX";

function provisionDefaultsApply(): boolean {
  const value = process.env[applyVariable];
  if (value === undefined || value === "") return false;
  if (value === "1") return true;
  throw new Error(`${applyVariable} must be 1 or unset`);
}

function provisionDefaultsSettings(): AccessDefaultsSettings {
  const tenant = process.env[tenantVariable];
  return {
    tenant:
      tenant === undefined || tenant === "" ? undefined : asTenantId(tenant),
    apply: provisionDefaultsApply(),
    listingPagesMax: planeEnvironmentPositive(
      listingPagesVariable,
      accessDefaultsListingPagesMaxDefault,
    ),
  };
}

async function main(): Promise<void> {
  const settings = provisionDefaultsSettings();
  const authority = accessAuthority(
    "CHUG_PROVISION_",
    process.env,
    {
      read: "Required",
      write: "Required",
      timeout: "Unread",
      bound: planeEnvironmentPositive,
    },
    accessShadowProcessLog((line) => {
      process.stderr.write(line);
    }),
  );
  try {
    await accessDefaultsProvisioned(
      { tuples: authority.reading.tuples, grants: authority.grants },
      settings,
      (line) => process.stdout.write(`${line}\n`),
    );
  } finally {
    authority.close();
  }
  process.stdout.write(
    settings.apply
      ? "wrote the defaults above\n"
      : `wrote nothing; ${applyVariable}=1 writes the defaults above\n`,
  );
}

await main().catch((failure: unknown) => {
  const message =
    failure instanceof Error ? failure.message : "unknown provisioning failure";
  const remedy =
    failure instanceof AccessDefaultsListingCut
      ? `; nothing was written past it, and ${listingPagesVariable} raises the bound`
      : "";
  process.stderr.write(`provision access defaults: ${message}${remedy}\n`);
  process.exitCode = 1;
});
