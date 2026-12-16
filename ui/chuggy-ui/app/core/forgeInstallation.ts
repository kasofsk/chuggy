import type {
  ForgeAccountKindName,
  ForgeAppName,
} from "../../../../src/contract/rosters.ts";
import type {
  ForgeAppResponse,
  ForgeAppsResponse,
  ForgeInstallationResponse,
  ForgeRepositoriesResponse,
} from "../../../../src/contract/responses.ts";

import { base64urlFromBytes } from "./base64url.ts";
import type { Copy } from "./copy.ts";
import { forgePressOf } from "./forgePress.ts";
import type { ForgePress } from "./forgePress.ts";
import type { KeyValuePort } from "./sessionHolder.ts";

export const forgeInstallTransactionKey = "chuggy.forgeInstall";

export const forgeInstallStateBytesCount = 32;

export interface ForgeInstallTransaction extends ForgePress {
  readonly state: string;
}

export function forgeInstallState(
  drawBytes: (count: number) => Uint8Array,
): string {
  return base64urlFromBytes(drawBytes(forgeInstallStateBytesCount));
}

export function forgeInstallBegin(
  store: KeyValuePort,
  transaction: ForgeInstallTransaction,
): void {
  store.write(forgeInstallTransactionKey, JSON.stringify(transaction));
}

export function forgeInstallTake(
  store: KeyValuePort,
): ForgeInstallTransaction | undefined {
  const stored = store.read(forgeInstallTransactionKey);
  store.remove(forgeInstallTransactionKey);
  if (stored === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(stored);
    return forgeInstallTransactionOf(parsed);
  } catch {
    return undefined;
  }
}

function forgeInstallTransactionOf(
  parsed: unknown,
): ForgeInstallTransaction | undefined {
  if (typeof parsed !== "object" || parsed === null) return undefined;
  const fields = parsed as Record<string, unknown>;
  const state = fields["state"];
  if (typeof state !== "string") return undefined;
  const press = forgePressOf(fields);
  return press === undefined ? undefined : { ...press, state };
}

export function forgeInstallOffered(
  apps: ForgeAppsResponse,
  app: ForgeAppName,
): ForgeAppResponse | undefined {
  if (apps.authorization === undefined) return undefined;
  return apps.apps.find((held) => held.app === app);
}

export function forgeInstallUrl(installUrl: string, state: string): string {
  return `${installUrl}?state=${encodeURIComponent(state)}`;
}

export const forgeInstallSuggestedMax = 100;

export function forgeInstallSuggestedUrl(
  installUrl: string,
  state: string,
  granted: ForgeRepositoriesResponse,
): string {
  if (
    granted.selection !== "Selected" ||
    granted.truncated ||
    granted.accountId === undefined ||
    granted.repositories.length > forgeInstallSuggestedMax
  )
    return forgeInstallUrl(installUrl, state);
  const ids = granted.repositories.map(
    (repository) => `&repository_ids[]=${encodeURIComponent(repository.id)}`,
  );
  return `${installUrl}/permissions?suggested_target_id=${encodeURIComponent(granted.accountId)}${ids.join("")}&state=${encodeURIComponent(state)}`;
}

export function forgeInstallLabel(app: ForgeAppName): Copy {
  switch (app) {
    case "portal":
      return { id: "repositories-install-portal" };
    case "worker":
      return { id: "repositories-install-worker" };
  }
}

export const forgeAppStandings = ["Installed", "Missing"] as const;

export type ForgeAppStanding = (typeof forgeAppStandings)[number];

export interface ForgeAccountRow {
  readonly account: string;
  readonly kind: ForgeAccountKindName;
  readonly portal: ForgeAppStanding;
  readonly worker: ForgeAppStanding;
}

function forgeAppStanding(
  claims: readonly ForgeInstallationResponse[],
  app: ForgeAppName,
): ForgeAppStanding {
  return claims.some((claim) => claim.app === app) ? "Installed" : "Missing";
}

export function forgeAccountRows(
  installations: readonly ForgeInstallationResponse[],
): readonly ForgeAccountRow[] {
  const rows: ForgeAccountRow[] = [];
  for (const claim of installations) {
    if (rows.some((row) => row.account === claim.account)) continue;
    const claims = installations.filter(
      (held) => held.account === claim.account,
    );
    rows.push({
      account: claim.account,
      kind: claim.accountKind,
      portal: forgeAppStanding(claims, "portal"),
      worker: forgeAppStanding(claims, "worker"),
    });
  }
  return rows;
}

export function forgeWorkerlessAccounts(
  installations: readonly ForgeInstallationResponse[],
): readonly string[] {
  return forgeAccountRows(installations)
    .filter((row) => row.worker === "Missing")
    .map((row) => row.account);
}

export function forgeAccountInstallationId(
  installations: readonly ForgeInstallationResponse[],
  account: string,
  app: ForgeAppName,
): string | undefined {
  return installations.find(
    (claim) => claim.account === account && claim.app === app,
  )?.installationId;
}

export function forgePortalInstallations(
  installations: readonly ForgeInstallationResponse[],
): readonly ForgeInstallationResponse[] {
  return installations.filter((claim) => claim.app === "portal");
}

export function forgeWorkerInstallations(
  installations: readonly ForgeInstallationResponse[],
): readonly ForgeInstallationResponse[] {
  const listed = forgePortalInstallations(installations).map(
    (claim) => claim.account,
  );
  return installations.filter(
    (claim) => claim.app === "worker" && listed.includes(claim.account),
  );
}
