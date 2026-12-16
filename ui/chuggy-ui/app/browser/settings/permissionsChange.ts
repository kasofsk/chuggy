import type { QueryClient } from "@tanstack/react-query";

import type {
  AccessAuthorityPerson,
  AccessGroup,
  AccessTenantAbilities,
} from "../../../../../src/contract/accessPlane.ts";
import type { ApiPorts, ApiResult } from "../../core/apiRequest.ts";
import { consoleWriteKey } from "../../core/consoleWrite.ts";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import type { CopyText } from "../../core/copy.ts";
import {
  permissionAdditionChoices,
  permissionAdditionPeople,
  permissionChangeable,
  type PermissionAdmits,
  type PermissionAuthority,
  type PermissionHolder,
  type PermissionLevel,
  type PermissionRow,
} from "../../core/permissions.ts";
import { accessFailureLabel } from "../../core/tenantPeople.ts";
import type {
  PermissionHolderPressed,
  PermissionsAddition,
} from "./PermissionAddition.tsx";
import type { PermissionsRemoval } from "./PermissionsSection.tsx";

export type PermissionChange = "Removal" | "Addition";

export interface PermissionHolderRoutes {
  readonly group: (group: AccessGroup) => Promise<ApiResult<undefined>>;
  readonly person: (subject: string) => Promise<ApiResult<undefined>>;
  readonly tenant:
    ((tenant: string) => Promise<ApiResult<undefined>>) | undefined;
}

export interface PermissionsChanging<Authority extends PermissionAuthority> {
  readonly tenant: string;
  readonly level: PermissionLevel;
  readonly scope: readonly string[];
  readonly abilities: AccessTenantAbilities | undefined;
  readonly people:
    { readonly people: readonly AccessAuthorityPerson[] } | undefined;
  readonly admits: (authority: Authority) => PermissionAdmits;
  readonly routes: (
    ports: ApiPorts,
    authority: Authority,
    change: PermissionChange,
  ) => PermissionHolderRoutes;
  readonly reread: (client: QueryClient) => Promise<void>;
  readonly text: CopyText;
}

function permissionHolderUnrouted(holder: PermissionHolder): never {
  throw new Error(`no route sends ${holder.kind} for this permission`);
}

function permissionHolderSent(
  routes: PermissionHolderRoutes,
  holder: PermissionHolder,
): Promise<ApiResult<undefined>> {
  switch (holder.kind) {
    case "Group":
      return routes.group(holder.group);
    case "Person":
      return routes.person(holder.person.subject);
    case "TenantAdmins":
      return routes.tenant === undefined
        ? permissionHolderUnrouted(holder)
        : routes.tenant(holder.tenant);
    case "SiteStanding":
    case "Unnamed":
      return permissionHolderUnrouted(holder);
  }
}

function permissionsChangeWrite<Authority extends PermissionAuthority>(
  changing: PermissionsChanging<Authority>,
  change: PermissionChange,
  named: readonly string[],
): ConsoleWrite<PermissionHolderPressed<Authority>, undefined> {
  return {
    mutationKey: consoleWriteKey(...named),
    write: async (ports, pressed, client) => {
      const answered = await permissionHolderSent(
        changing.routes(ports, pressed.row.authority, change),
        pressed.holder,
      );
      if (answered.outcome !== "Ok") await changing.reread(client);
      return answered;
    },
    refusal: (failure) => changing.text(accessFailureLabel(failure)),
    landed: (client) => changing.reread(client),
  };
}

export function permissionsChange<Authority extends PermissionAuthority>(
  changing: PermissionsChanging<Authority>,
): {
  readonly removal: PermissionsRemoval<Authority>;
  readonly addition: PermissionsAddition<Authority>;
} {
  const changeable = (row: PermissionRow<Authority>): boolean =>
    permissionChangeable(changing.level, row.authority, changing.abilities);
  const people = (row: PermissionRow<Authority>) =>
    permissionAdditionPeople(changing.people, row);
  const removal = permissionsChangeWrite(changing, "Removal", [
    "permission-removal",
    changing.level,
    ...changing.scope,
  ]);
  return {
    removal: { removable: changeable, write: removal },
    addition: {
      addable: changeable,
      choices: (row) =>
        permissionAdditionChoices(
          changing.level,
          row,
          changing.admits(row.authority),
          changing.tenant,
          people(row),
        ),
      people: (row) => people(row) ?? [],
      write: (row) =>
        permissionsChangeWrite(changing, "Addition", [
          "permission-addition",
          changing.level,
          ...changing.scope,
          row.authority,
        ]),
    },
  };
}
