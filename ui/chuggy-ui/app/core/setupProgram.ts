export const setupProgramPath = "/chuggy-setup.mjs";
export const setupClientId = "chuggy-setup";
export const setupCallbackPath = "/callback";
export const setupScopes: readonly string[] = ["openid", "offline_access"];
export const setupNodeMajorMin = 24;

export const setupPluginSource = "https://github.com/kasofsk/chuggy-docs.git";
export const setupPluginSparse: readonly string[] = [
  ".claude-plugin",
  "plugins",
];
export const setupPluginMarketplace = "chuggy";
export const setupPluginId = "chuggy@chuggy";

export function setupPluginSkill(folder: string): string {
  return `${folder}/skills/setup/SKILL.md`;
}

export const setupLoopbackHost = "127.0.0.1";

export function setupNodeMajor(version: string): number | undefined {
  const major = /^(\d+)\./u.exec(version)?.[1];
  return major === undefined ? undefined : Number(major);
}

export function setupNodeAccepted(version: string): boolean {
  const major = setupNodeMajor(version);
  return major !== undefined && major >= setupNodeMajorMin;
}

export function setupLoopbackAddress(port: number): string {
  return `http://${setupLoopbackHost}:${String(port)}/`;
}

export function setupRedirectUri(port: number | undefined): string {
  const authority =
    port === undefined
      ? setupLoopbackHost
      : `${setupLoopbackHost}:${String(port)}`;
  return `http://${authority}${setupCallbackPath}`;
}
