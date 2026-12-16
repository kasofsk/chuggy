import {
  createRoute,
  redirect,
  useParams,
  useSearch,
} from "@tanstack/react-router";
import type { AnyRoute } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { catalogQueryOf } from "../../core/catalogConfigurations.ts";
import type { CatalogQuery } from "../../core/catalogConfigurations.ts";
import { settingsRoutes } from "../../core/settingsNav.ts";
import { CatalogPage } from "../catalog/CatalogPage.tsx";
import { useProjectAbilities } from "../projectAbilities.tsx";
import { ProjectlessFrame } from "../ProjectCreation.tsx";
import { ConnectorsPage } from "../connectors/ConnectorsPage.tsx";
import { RepositoriesPage } from "../RepositoriesPage.tsx";
import { RepositoryPage } from "../repositories/RepositoryPage.tsx";
import { AccessTokensPage } from "./AccessTokensPage.tsx";
import { AppearanceSettingsPage } from "./AppearanceSettingsPage.tsx";
import { ThreadSettingsPage } from "./ThreadSettingsPage.tsx";
import { MyRunnerPage } from "./MyRunnerPage.tsx";
import { PlacementSettingsPage } from "./PlacementSettingsPage.tsx";
import { PreferencesPage } from "./PreferencesPage.tsx";
import { ProjectPermissionsPage } from "./ProjectPermissionsPage.tsx";
import { SettingsLayout } from "./SettingsLayout.tsx";
import { SitePermissionsPage } from "./SitePermissionsPage.tsx";
import { SiteWorkspacesPage } from "./SiteWorkspacesPage.tsx";
import { TenantAccountsPage } from "./TenantAccountsPage.tsx";
import { TenantPeoplePage } from "./TenantPeoplePage.tsx";
import { TenantPermissionsPage } from "./TenantPermissionsPage.tsx";
import { UsageSettingsPage } from "./UsageSettingsPage.tsx";

function SettingsCatalog(): ReactNode {
  return (
    <CatalogPage query={useSearch({ from: settingsRoutes.project.catalog })} />
  );
}

function projectPageRoutes<TParent extends AnyRoute>(parent: TParent) {
  const getParentRoute = (): TParent => parent;
  return [
    createRoute({
      getParentRoute,
      path: "/threads",
      component: ThreadSettingsPage,
    }),
    createRoute({
      getParentRoute,
      path: "/placement",
      component: PlacementSettingsPage,
    }),
    createRoute({
      getParentRoute,
      path: "/permissions",
      component: ProjectPermissionsPage,
    }),
    createRoute({
      getParentRoute,
      path: "/access-tokens",
      component: AccessTokensPage,
    }),
    createRoute({
      getParentRoute,
      path: "/repositories",
      component: RepositoriesPage,
    }),
    createRoute({
      getParentRoute,
      path: "/repositories/$repository",
      component: RepositoryPage,
    }),
    createRoute({
      getParentRoute,
      path: "/connectors",
      component: ConnectorsPage,
    }),
    createRoute({
      getParentRoute,
      path: "/appearance",
      component: AppearanceSettingsPage,
    }),
    createRoute({
      getParentRoute,
      path: "/catalog",
      component: SettingsCatalog,
      validateSearch: (
        search: Readonly<Record<string, unknown>>,
      ): CatalogQuery => catalogQueryOf(search),
    }),
  ] as const;
}

function workspacePageRoutes<TParent extends AnyRoute>(parent: TParent) {
  const getParentRoute = (): TParent => parent;
  return [
    createRoute({
      getParentRoute,
      path: "/people",
      component: TenantPeoplePage,
    }),
    createRoute({
      getParentRoute,
      path: "/accounts",
      component: TenantAccountsPage,
    }),
    createRoute({
      getParentRoute,
      path: "/permissions",
      component: TenantPermissionsPage,
    }),
    createRoute({
      getParentRoute,
      path: "/runner",
      component: MyRunnerPage,
    }),
    createRoute({
      getParentRoute,
      path: "/usage",
      component: UsageSettingsPage,
    }),
  ] as const;
}

function sitePageRoutes<TParent extends AnyRoute>(parent: TParent) {
  const getParentRoute = (): TParent => parent;
  return [
    createRoute({
      getParentRoute,
      path: "/site/workspaces",
      component: SiteWorkspacesPage,
    }),
    createRoute({
      getParentRoute,
      path: "/site/permissions",
      component: SitePermissionsPage,
    }),
  ] as const;
}

function personPageRoutes<TParent extends AnyRoute>(parent: TParent) {
  const getParentRoute = (): TParent => parent;
  return [
    createRoute({
      getParentRoute,
      path: "/preferences",
      component: PreferencesPage,
    }),
  ] as const;
}

function ProjectSettings(): ReactNode {
  const params = useParams({ from: "/$tenant/$project" });
  const abilities = useProjectAbilities(params);
  return (
    <SettingsLayout
      tenant={params.tenant}
      project={params.project}
      administers={abilities?.administer === true}
    />
  );
}

function WorkspaceSettings(): ReactNode {
  const params = useParams({ from: "/tenants/$tenant/settings" });
  return (
    <ProjectlessFrame>
      <SettingsLayout
        tenant={params.tenant}
        project={undefined}
        administers={false}
      />
    </ProjectlessFrame>
  );
}

export function projectSettingsRoutes<TParent extends AnyRoute>(
  parent: TParent,
) {
  const settings = createRoute({
    getParentRoute: (): TParent => parent,
    path: "/settings",
    component: ProjectSettings,
  });
  const getParentRoute = (): typeof settings => settings;
  const index = createRoute({ getParentRoute, path: "/" });
  const workspace = createRoute({ getParentRoute, path: "/workspace" });
  const workspaceIndex = createRoute({
    getParentRoute: (): typeof workspace => workspace,
    path: "/",
    beforeLoad: ({ params }) => {
      redirect({
        to: settingsRoutes.project.people,
        params,
        replace: true,
        throw: true,
      });
    },
  });
  const workspacePages = workspace.addChildren([
    workspaceIndex,
    ...workspacePageRoutes(workspace),
  ]);
  return settings.addChildren([
    index,
    ...projectPageRoutes(settings),
    workspacePages,
    ...sitePageRoutes(settings),
    ...personPageRoutes(settings),
  ]);
}

export function workspaceSettingsRoutes<TParent extends AnyRoute>(
  parent: TParent,
) {
  const settings = createRoute({
    getParentRoute: (): TParent => parent,
    path: "/tenants/$tenant/settings",
    component: WorkspaceSettings,
  });
  const index = createRoute({
    getParentRoute: (): typeof settings => settings,
    path: "/",
  });
  return settings.addChildren([
    index,
    ...workspacePageRoutes(settings),
    ...sitePageRoutes(settings),
    ...personPageRoutes(settings),
  ]);
}
