import { forgeApps } from "../../../../src/contract/rosters.ts";
import type { ForgeAppName } from "../../../../src/contract/rosters.ts";

export interface ForgePress {
  readonly tenant: string;
  readonly returnPath: string;
  readonly installs: readonly ForgeAppName[];
}

function forgePressInstallsOf(
  value: unknown,
): readonly ForgeAppName[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const members: readonly unknown[] = value;
  const installs = forgeApps.filter((app) => members.includes(app));
  return installs.length === members.length ? installs : undefined;
}

export function forgePressOf(
  fields: Readonly<Record<string, unknown>>,
): ForgePress | undefined {
  const { tenant, returnPath } = fields;
  if (typeof tenant !== "string" || typeof returnPath !== "string")
    return undefined;
  const installs = forgePressInstallsOf(fields["installs"]);
  return installs === undefined ? undefined : { tenant, returnPath, installs };
}

export function forgePressSentOn(
  press: ForgePress,
  app: ForgeAppName,
): ForgePress {
  return {
    tenant: press.tenant,
    returnPath: press.returnPath,
    installs: [...press.installs, app],
  };
}
