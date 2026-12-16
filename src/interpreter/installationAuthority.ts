import type { InstallationId } from "../domain/ids.ts";

export interface InstallationAuthorityRead {
  installationAuthority(): Promise<InstallationId>;
}
