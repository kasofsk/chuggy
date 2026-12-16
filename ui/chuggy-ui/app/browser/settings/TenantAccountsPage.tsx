import type { ReactNode } from "react";

import type {
  ForgeAccountKindName,
  ForgeAppName,
} from "../../../../../src/contract/rosters.ts";
import type { ForgeInstallationResponse } from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy } from "../../core/copy.ts";
import {
  forgeAccountInstallationId,
  forgeAccountRows,
} from "../../core/forgeInstallation.ts";
import type {
  ForgeAccountRow,
  ForgeAppStanding,
} from "../../core/forgeInstallation.ts";
import { forgeAccountsWithheld } from "../../core/projectRepositories.ts";
import {
  forgeAppStandingTone,
  forgeInstallationPermissionsTone,
} from "../../core/tones.ts";
import {
  forgeInstallationPermissionsQuery,
  forgeInstallationsQuery,
} from "../../core/tenantQueries.ts";
import { usePanelState } from "../api.ts";
import { PanelUnready } from "../DataPanel.tsx";
import { currentPath } from "../ports.ts";
import { ConnectGithub } from "../repositories/ConnectGithub.tsx";
import {
  ForgeReturned,
  useForgeReturned,
} from "../repositories/ForgeReturned.tsx";
import { InstallLink } from "../repositories/InstallLink.tsx";
import { EmptyState } from "../ui/EmptyState.tsx";
import { Notice } from "../ui/Notice.tsx";
import { Panel } from "../ui/Panel.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Table } from "../ui/Table.tsx";
import { buttonLookClassName } from "../ui/Button.tsx";
import { SettingsPage, useSettingsTenant } from "./SettingsPage.tsx";

function forgeAppStandingLabel(standing: ForgeAppStanding): Copy {
  switch (standing) {
    case "Installed":
      return { id: "settings-accounts-installed" };
    case "Missing":
      return { id: "settings-accounts-missing" };
  }
}

function forgeAccountKindLabel(kind: ForgeAccountKindName): Copy {
  switch (kind) {
    case "User":
      return { id: "settings-accounts-kind-user" };
    case "Organization":
      return { id: "settings-accounts-kind-organization" };
  }
}

function InstalledApp(props: {
  readonly tenant: string;
  readonly installationId: string;
}): ReactNode {
  const text = useCopyText();
  const read = usePanelState(
    forgeInstallationPermissionsQuery(props.tenant, props.installationId),
  );
  if (read.state !== "Ready" || read.value.permissions !== "Behind")
    return (
      <StatusBadge tone={forgeAppStandingTone("Installed")} size="small">
        {text(forgeAppStandingLabel("Installed"))}
      </StatusBadge>
    );
  return (
    <>
      <StatusBadge
        tone={forgeInstallationPermissionsTone(read.value.permissions)}
        size="small"
      >
        {text({ id: "settings-accounts-update-pending" })}
      </StatusBadge>
      <a
        href={read.value.settingsUrl}
        className={buttonLookClassName({ size: "sm" })}
        rel="noopener noreferrer"
        target="_blank"
      >
        {text({ id: "settings-accounts-review" })}
      </a>
    </>
  );
}

function AppStanding(props: {
  readonly tenant: string;
  readonly installations: readonly ForgeInstallationResponse[];
  readonly account: string;
  readonly app: ForgeAppName;
  readonly standing: ForgeAppStanding;
}): ReactNode {
  const text = useCopyText();
  const installationId = forgeAccountInstallationId(
    props.installations,
    props.account,
    props.app,
  );
  if (installationId === undefined)
    return (
      <StatusBadge tone={forgeAppStandingTone(props.standing)} size="small">
        {text(forgeAppStandingLabel(props.standing))}
      </StatusBadge>
    );
  return <InstalledApp tenant={props.tenant} installationId={installationId} />;
}

function AccountTable(props: {
  readonly tenant: string;
  readonly installations: readonly ForgeInstallationResponse[];
}): ReactNode {
  const text = useCopyText();
  const rows = forgeAccountRows(props.installations);
  if (rows.length === 0)
    return <EmptyState label={text({ id: "settings-accounts-none" })} />;
  const standing = (row: ForgeAccountRow, app: ForgeAppName): ReactNode => (
    <AppStanding
      tenant={props.tenant}
      installations={props.installations}
      account={row.account}
      app={app}
      standing={app === "portal" ? row.portal : row.worker}
    />
  );
  return (
    <Table
      caption={text({ id: "settings-accounts-table" })}
      stacked={{
        columns: [
          {
            key: "account",
            label: text({ id: "settings-accounts-account" }),
            rowHeader: true,
          },
          { key: "kind", label: text({ id: "settings-accounts-kind" }) },
          {
            key: "portal",
            label: text({ id: "settings-accounts-portal" }),
            wide: true,
          },
          {
            key: "worker",
            label: text({ id: "settings-accounts-worker" }),
            wide: true,
          },
        ],
        rows: rows.map((row) => ({
          key: row.account,
          cells: {
            account: row.account,
            kind: text(forgeAccountKindLabel(row.kind)),
            portal: (
              <span className="flex flex-wrap items-center gap-2">
                {standing(row, "portal")}
              </span>
            ),
            worker: (
              <span className="flex flex-wrap items-center gap-2">
                {standing(row, "worker")}
                {row.worker === "Missing" ? (
                  <InstallLink
                    tenant={props.tenant}
                    returnPath={currentPath()}
                    app="worker"
                  />
                ) : null}
              </span>
            ),
          },
        })),
      }}
    />
  );
}

export function TenantAccountsPage(): ReactNode {
  const text = useCopyText();
  const tenant = useSettingsTenant();
  const returned = useForgeReturned(tenant);
  const accounts = usePanelState(forgeInstallationsQuery(tenant));
  const installations =
    accounts.state === "Ready" ? accounts.value.installations : undefined;
  const withheld = accounts.state === "Absent";
  const adding =
    (installations !== undefined && installations.length > 0) ||
    returned?.standing === "Uninstalled";
  return (
    <SettingsPage title={text({ id: "settings-accounts-title" })}>
      <Panel
        variant="section"
        title={text({ id: "settings-accounts-title" })}
        about={text({ id: "settings-accounts-about" })}
        meta={
          <span className="flex items-center gap-2">
            {withheld ? null : (
              <ConnectGithub tenant={tenant} returnPath={currentPath()} />
            )}
            {adding ? (
              <InstallLink
                tenant={tenant}
                returnPath={currentPath()}
                app="portal"
                label={{ id: "settings-accounts-add" }}
              />
            ) : null}
          </span>
        }
      >
        <ForgeReturned word={returned} />
        {withheld ? (
          <Notice tone="parked" inline detail={text(forgeAccountsWithheld)} />
        ) : (
          <PanelUnready state={accounts} />
        )}
        {installations === undefined ? null : (
          <AccountTable tenant={tenant} installations={installations} />
        )}
      </Panel>
    </SettingsPage>
  );
}
