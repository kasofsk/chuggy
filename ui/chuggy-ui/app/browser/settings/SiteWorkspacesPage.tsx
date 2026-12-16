import { useState } from "react";
import type { ReactNode } from "react";

import type {
  AccessSiteAbilities,
  AccessSiteTenant,
} from "../../../../../src/contract/accessPlane.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy, CopyText } from "../../core/copy.ts";
import type { PanelState } from "../../core/freshness.ts";
import {
  siteWorkspaceInvitesLabel,
  siteWorkspaceOffered,
  siteWorkspacesCountLine,
  siteWorkspacesWithheld,
  siteWorkspaceUnnamedLine,
} from "../../core/siteWorkspaces.ts";
import { Notice } from "../ui/Notice.tsx";
import type { TableRow } from "../ui/Table.tsx";
import {
  SettingsListing,
  SettingsListingCut,
  SettingsListingNone,
  SettingsListingSection,
  SettingsListingStacked,
  SettingsListingUnread,
  SettingsListingWithheld,
} from "./SettingsListing.tsx";
import { SettingsPage, useSettingsTenant } from "./SettingsPage.tsx";
import { SiteWorkspaceNew } from "./SiteWorkspaceCreation.tsx";
import { SiteWorkspaceLinks } from "./SiteWorkspaceLinks.tsx";
import {
  useSiteWorkspaceLinks,
  useSiteWorkspaces,
} from "./siteWorkspacesResource.ts";
import { TenantPersonWho } from "./TenantPersonRow.tsx";
import { useSiteAbilities } from "./tenantPermissionsResource.ts";

import "./tenantPeople.css";
import { Tooltip } from "../ui/Tooltip.tsx";

function SiteWorkspaceAdmins(props: {
  readonly listed: AccessSiteTenant;
  readonly unnamed: Copy | undefined;
}): ReactNode {
  const text = useCopyText();
  return (
    <ul className="grid min-w-0 gap-1">
      {props.listed.administrators.map((person) => (
        <li key={person.subject}>
          <TenantPersonWho person={person} />
        </li>
      ))}
      {props.unnamed === undefined ? null : (
        <li className="text-sm text-ink-3">{text(props.unnamed)}</li>
      )}
    </ul>
  );
}

type SiteWorkspaceColumn = "workspace" | "admins" | "invites";

function siteWorkspaceRow(
  listed: AccessSiteTenant,
  text: CopyText,
): TableRow<SiteWorkspaceColumn> {
  const unnamed = siteWorkspaceUnnamedLine(listed);
  const none = listed.administrators.length === 0 && unnamed === undefined;
  return {
    key: listed.tenant,
    cells: {
      workspace: (
        <Tooltip trigger="abbreviation" text={listed.tenant}>
          <span
            className="tabular-cut block font-strong text-ink-1"
            translate="no"
          >
            {listed.displayName}
          </span>
        </Tooltip>
      ),
      admins: none ? (
        <SettingsListingNone />
      ) : (
        <SiteWorkspaceAdmins listed={listed} unnamed={unnamed} />
      ),
      invites: (
        <span className={listed.createAccounts ? undefined : "text-ink-3"}>
          {text(siteWorkspaceInvitesLabel(listed.createAccounts))}
        </span>
      ),
    },
    empty: none ? ["admins"] : [],
  };
}

function SiteWorkspacesTable(props: {
  readonly tenants: readonly AccessSiteTenant[];
}): ReactNode {
  const text = useCopyText();
  return (
    <SettingsListingStacked
      className="people-table"
      caption={text({ id: "settings-workspaces-title" })}
      columns={[
        {
          key: "workspace",
          label: text({ id: "settings-workspaces-workspace" }),
          rowHeader: true,
          headClassName: "w-[28%]",
        },
        { key: "admins", label: text({ id: "settings-workspaces-admins" }) },
        {
          key: "invites",
          label: text({ id: "settings-workspaces-invites" }),
          headClassName: "w-[14em]",
        },
      ]}
      rows={props.tenants.map((listed) => siteWorkspaceRow(listed, text))}
    />
  );
}

function SiteWorkspacesListed(props: {
  readonly tenant: string;
  readonly abilities: AccessSiteAbilities;
}): ReactNode {
  const text = useCopyText();
  const listed = useSiteWorkspaces(props.tenant);
  const read = useSiteWorkspaceLinks(props.tenant);
  const links = read.state === "Ready" ? read.value.links : undefined;
  const [created, setCreated] = useState<Copy | undefined>(undefined);
  return (
    <>
      {created === undefined ? null : (
        <Notice tone="pass" inline role="status" detail={text(created)} />
      )}
      {listed.state === "Ready" ? (
        <>
          <SettingsListingSection
            heading={text(siteWorkspacesCountLine(listed.value.tenants.length))}
            action={
              <SiteWorkspaceNew
                tenant={props.tenant}
                abilities={props.abilities}
                links={links !== undefined}
                onSaid={setCreated}
              />
            }
          >
            {listed.value.tenants.length === 0 ? null : (
              <SiteWorkspacesTable tenants={listed.value.tenants} />
            )}
          </SettingsListingSection>
          {listed.value.truncated ? <SettingsListingCut /> : null}
        </>
      ) : (
        <SettingsListingUnread
          state={listed}
          withheld={text(siteWorkspacesWithheld)}
        />
      )}
      <SiteWorkspaceLinks
        tenant={props.tenant}
        links={links ?? []}
        abilities={props.abilities}
      />
    </>
  );
}

function SiteWorkspaces(props: {
  readonly tenant: string;
  readonly read: PanelState<AccessSiteAbilities>;
}): ReactNode {
  const text = useCopyText();
  const read = props.read;
  const withheld = text(siteWorkspacesWithheld);
  if (read.state !== "Ready")
    return <SettingsListingUnread state={read} withheld={withheld} />;
  if (!siteWorkspaceOffered(read.value))
    return <SettingsListingWithheld line={withheld} />;
  return <SiteWorkspacesListed tenant={props.tenant} abilities={read.value} />;
}

export function SiteWorkspacesPage(): ReactNode {
  const tenant = useSettingsTenant();
  const text = useCopyText();
  return (
    <SettingsPage title={text({ id: "settings-workspaces-title" })}>
      <SettingsListing>
        <SiteWorkspaces tenant={tenant} read={useSiteAbilities(tenant)} />
      </SettingsListing>
    </SettingsPage>
  );
}
