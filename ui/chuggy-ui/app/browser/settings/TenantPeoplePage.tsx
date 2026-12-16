import type { ReactNode } from "react";

import type {
  AccessTenantAbilities,
  AccessTenantPeople,
  AccessTenantPerson,
} from "../../../../../src/contract/accessPlane.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy } from "../../core/copy.ts";
import {
  tenantInvitationOffered,
  tenantPeopleCountLine,
  tenantPeopleOtherIssuersLine,
  tenantPeopleParted,
  tenantPeopleWithheld,
  tenantPersonEditOffered,
} from "../../core/tenantPeople.ts";
import { PanelUnready } from "../DataPanel.tsx";
import { Notice } from "../ui/Notice.tsx";
import type { TableColumn } from "../ui/Table.tsx";
import {
  SettingsListing,
  SettingsListingCut,
  SettingsListingSection,
  SettingsListingStacked,
  SettingsListingUnread,
} from "./SettingsListing.tsx";
import { SettingsPage, useSettingsTenant } from "./SettingsPage.tsx";
import { TenantDeletion } from "./UnrunDeletion.tsx";
import { TenantInvite } from "./TenantInvite.tsx";
import { TenantInviteLinks } from "./TenantInviteLinks.tsx";
import { tenantPersonRow } from "./TenantPersonRow.tsx";
import type { TenantPersonColumn } from "./TenantPersonRow.tsx";
import { TenantRename } from "./TenantRename.tsx";
import {
  useTenantAbilities,
  useTenantInviteLinks,
  useTenantPeople,
} from "./tenantPeopleResource.ts";

import "./tenantPeople.css";

function TenantPeopleTable(props: {
  readonly caption: Copy;
  readonly named: Copy;
  readonly tenant: string;
  readonly people: readonly AccessTenantPerson[];
  readonly projects: readonly string[];
  readonly abilities: AccessTenantAbilities | undefined;
}): ReactNode {
  const text = useCopyText();
  const editable = tenantPersonEditOffered(props.abilities, props.projects);
  const columns: TableColumn<TenantPersonColumn>[] = [
    { key: "person", label: text(props.named), rowHeader: true },
    {
      key: "held",
      label: text({ id: "settings-people-workspace" }),
      headClassName: "people-col-held",
    },
    {
      key: "projects",
      label: text({ id: "settings-people-projects" }),
      headClassName: "people-col-projects",
    },
  ];
  if (editable)
    columns.push({
      key: "edit",
      label: text({ id: "settings-edit" }),
      actions: true,
      headClassName: "people-col-edit",
    });
  return (
    <SettingsListingStacked
      className="people-table"
      caption={text(props.caption)}
      columns={columns}
      rows={props.people.map((person) =>
        tenantPersonRow({
          tenant: props.tenant,
          person,
          projects: props.projects,
          abilities: props.abilities,
          editable,
        }),
      )}
    />
  );
}

function TenantPeopleListed(props: {
  readonly tenant: string;
  readonly listed: AccessTenantPeople;
  readonly abilities: AccessTenantAbilities | undefined;
}): ReactNode {
  const text = useCopyText();
  const { tenant, listed, abilities } = props;
  const read = useTenantInviteLinks(tenant);
  const links = read.state === "Ready" ? read.value.links : undefined;
  const parted = tenantPeopleParted(listed.people);
  const otherIssuers = tenantPeopleOtherIssuersLine(listed.otherIssuers);
  const table = { tenant, projects: listed.projects, abilities };
  return (
    <>
      <SettingsListingSection
        heading={text(tenantPeopleCountLine(parted.people.length))}
        action={
          abilities === undefined ||
          !tenantInvitationOffered(abilities) ? undefined : (
            <TenantInvite
              tenant={tenant}
              projects={listed.projects}
              abilities={abilities}
              links={links !== undefined}
            />
          )
        }
      >
        {parted.people.length === 0 ? null : (
          <TenantPeopleTable
            caption={{ id: "settings-people-title" }}
            named={{ id: "settings-people-person" }}
            people={parted.people}
            {...table}
          />
        )}
      </SettingsListingSection>
      {links === undefined ? null : (
        <TenantInviteLinks
          tenant={tenant}
          links={links}
          abilities={abilities}
        />
      )}
      {parted.identities.length === 0 ? null : (
        <SettingsListingSection
          heading={text({ id: "settings-people-identities" })}
        >
          <TenantPeopleTable
            caption={{ id: "settings-people-identities" }}
            named={{ id: "settings-people-identity" }}
            people={parted.identities}
            {...table}
          />
        </SettingsListingSection>
      )}
      {otherIssuers === undefined ? null : (
        <Notice tone="info" inline detail={text(otherIssuers)} />
      )}
      {listed.truncated ? <SettingsListingCut /> : null}
    </>
  );
}

export function TenantPeoplePage(): ReactNode {
  const text = useCopyText();
  const tenant = useSettingsTenant();
  const people = useTenantPeople(tenant);
  const read = useTenantAbilities(tenant);
  const abilities = read.state === "Ready" ? read.value : undefined;
  return (
    <SettingsPage title={text({ id: "settings-people-title" })}>
      <SettingsListing>
        {people.state === "Ready" ? (
          <TenantPeopleListed
            tenant={tenant}
            listed={people.value}
            abilities={abilities}
          />
        ) : (
          <SettingsListingUnread
            state={people}
            withheld={text(tenantPeopleWithheld)}
          />
        )}
        {people.state !== "Ready" || read.state === "Pending" ? null : (
          <PanelUnready state={read} />
        )}
        <TenantRename tenant={tenant} abilities={abilities} />
        <TenantDeletion tenant={tenant} />
      </SettingsListing>
    </SettingsPage>
  );
}
