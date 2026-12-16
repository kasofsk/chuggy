import {
  type LeadOffering,
  type PlacementRoute,
  type PlacementRouteSource,
  type SessionRunnerStanding,
} from "../contract/rosters.ts";
import { memberScopeReserved } from "./agentSession.ts";
import type { Authority } from "./operationInbox.ts";
import {
  placementChoices,
  placementReader,
  placementRouteGranted,
  placementRouteHosted,
  placementWritten,
  type PlacementAdministration,
  type PlacementRead,
  type PlacementWrite,
  type PlacementWritten,
} from "./placementRoute.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition, ProjectId, TenantId } from "./projectStore.ts";

export const allSessionRouteKinds = ["Thread"] as const;
export type SessionRouteKind = (typeof allSessionRouteKinds)[number];

export type SessionRoutes = Readonly<Record<SessionRouteKind, PlacementRoute>>;

export interface SessionRouting {
  readonly routes: SessionRoutes;
  readonly projectRoutes: ReadonlyMap<
    TenantId,
    ReadonlyMap<ProjectId, Partial<SessionRoutes>>
  >;
}

export interface SessionRouteResolved {
  readonly route: PlacementRoute;
  readonly source: PlacementRouteSource;
}

export const sessionRunnerPolledSecsMax = 120;

export const sessionPoolTurnDwellSecs = 30 * 60;

export interface SessionRunners {
  readonly mine: SessionRunnerStanding;
  readonly inquiry: SessionRunnerStanding;
}

export function sessionRunnersServing(
  runners: SessionRunners,
  partition: Partition,
): SessionRunnerStanding {
  return memberScopeReserved(partition) ? runners.inquiry : runners.mine;
}

export interface SessionRouteReads {
  route(
    partition: Partition,
    kind: SessionRouteKind,
  ): Promise<SessionRouteResolved>;
  runners(
    partition: Partition,
    member: Principal | undefined,
  ): Promise<SessionRunners>;
}

export type SessionPlacementChoice = SessionRoutes;

export interface SessionPlacementStore extends SessionRouteReads {
  write(
    partition: Partition,
    placement: SessionPlacementChoice,
    authority: Authority,
  ): Promise<PlacementWrite>;
}

export interface SessionPlacementView {
  readonly routes: Readonly<Record<SessionRouteKind, SessionRouteResolved>>;
  readonly choices: readonly PlacementRoute[];
  readonly runners: SessionRunners;
}

export const sessionPlacementProjectRunnersCompatibility =
  "Unregistered" satisfies SessionRunnerStanding;

export const sessionPlacementLeadCompatibility = {
  lead: { route: "InCluster", source: "Default" },
  leadOffering: "Own",
  leadOfferings: ["Own"],
} as const satisfies {
  readonly lead: SessionRouteResolved;
  readonly leadOffering: LeadOffering;
  readonly leadOfferings: readonly LeadOffering[];
};

export type SessionPlacementRead = PlacementRead<SessionPlacementView>;
export type SessionPlacementWritten = PlacementWritten<SessionPlacementView>;

export type SessionPlacementAdministration = PlacementAdministration<
  SessionPlacementChoice,
  SessionPlacementView,
  SessionPlacementWritten
>;

async function sessionPlacementView(
  store: SessionPlacementStore,
  principal: Principal,
  partition: Partition,
  choices: readonly PlacementRoute[],
): Promise<SessionPlacementView> {
  return {
    routes: { Thread: await store.route(partition, "Thread") },
    choices,
    runners: await store.runners(partition, principal),
  };
}

export function sessionPlacementAdministration(
  access: ProjectAccess,
  store: SessionPlacementStore,
): SessionPlacementAdministration {
  return {
    read: async (principal, partition) => {
      const reader = await placementReader(access, principal, partition);
      if (reader === undefined) return { result: "NotFound" };
      return {
        result: "Found",
        view: await sessionPlacementView(
          store,
          principal,
          partition,
          placementChoices(reader.administers, reader.hosted),
        ),
      };
    },
    write: (principal, partition, placement) =>
      placementWritten<SessionPlacementChoice, SessionPlacementView>(
        access,
        principal,
        partition,
        () =>
          Promise.resolve({
            placement: { Thread: placement.Thread },
            routes: [placement.Thread],
          }),
        (authority, held) => store.write(partition, held, authority),
        (hosted) =>
          sessionPlacementView(
            store,
            principal,
            partition,
            placementChoices(true, hosted),
          ),
      ),
  };
}

export function sessionRunnerServes(
  route: PlacementRoute,
  mine: SessionRunnerStanding,
): boolean {
  return placementRouteHosted[route] || mine !== "Unregistered";
}

export type SessionSpendThread =
  | { readonly spend: "Admitted"; readonly route: PlacementRoute }
  | { readonly spend: "HostedRunsNotGranted" | "NoRunner" };

export async function sessionSpendRoute(
  access: ProjectAccess,
  routes: SessionRouteReads,
  principal: Principal,
  partition: Partition,
): Promise<SessionSpendThread> {
  const route: PlacementRoute = memberScopeReserved(partition)
    ? "Pool"
    : (await routes.route(partition, "Thread")).route;
  if (!(await placementRouteGranted(access, principal, partition, route)))
    return { spend: "HostedRunsNotGranted" };
  if (placementRouteHosted[route]) return { spend: "Admitted", route };
  return sessionRunnerServes(
    route,
    sessionRunnersServing(
      await routes.runners(partition, principal),
      partition,
    ),
  )
    ? { spend: "Admitted", route }
    : { spend: "NoRunner" };
}
