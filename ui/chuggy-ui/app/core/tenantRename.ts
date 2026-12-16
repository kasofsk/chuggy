import type { AccessTenantAbilities } from "../../../../src/contract/accessPlane.ts";
import { projectDisplayNameSchema } from "../../../../src/contract/requests.ts";

export function tenantRenameOffered(
  abilities: AccessTenantAbilities | undefined,
): boolean {
  return abilities?.administerTenant === true;
}

export function tenantRenameSent(
  typed: string,
  current: string,
): string | undefined {
  const parsed = projectDisplayNameSchema.safeParse(typed);
  return parsed.success && parsed.data !== current ? parsed.data : undefined;
}
