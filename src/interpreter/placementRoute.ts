import { placementRoutes, type PlacementRoute } from "../contract/rosters.ts";
import type { Authority } from "./operationInbox.ts";
import type { Principal } from "./principal.ts";
import { hostedRunsGranted, type ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";

export const placementRouteHosted: Readonly<Record<PlacementRoute, boolean>> = {
  InCluster: true,
  Pool: false,
};

export const allPlacementWrites = ["Written", "Unchanged", "NotFound"] as const;
export type PlacementWrite = (typeof allPlacementWrites)[number];

export type PlacementRead<View> =
  | { readonly result: "NotFound" }
  | { readonly result: "Found"; readonly view: View };

export type PlacementWritten<View> =
  | { readonly result: "NotFound" }
  | { readonly result: "HostedRunsNotGranted" }
  | { readonly result: "Written" | "Unchanged"; readonly view: View };

export interface PlacementAdministration<
  Routes,
  View,
  Written = PlacementWritten<View>,
> {
  read(
    principal: Principal,
    partition: Partition,
  ): Promise<PlacementRead<View>>;
  write(
    principal: Principal,
    partition: Partition,
    placement: Routes,
  ): Promise<Written>;
}

export function placementChoices(
  administers: boolean,
  hosted: boolean,
): readonly PlacementRoute[] {
  if (!administers) return [];
  return placementRoutes.filter(
    (route) => hosted || !placementRouteHosted[route],
  );
}

function placementRefused(
  routes: readonly PlacementRoute[],
  hosted: boolean,
): boolean {
  return !hosted && routes.some((route) => placementRouteHosted[route]);
}

export async function placementRouteGranted(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
  route: PlacementRoute,
): Promise<boolean> {
  return (
    !placementRouteHosted[route] ||
    hostedRunsGranted(access, principal, partition.tenant)
  );
}

export async function placementReader(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
): Promise<
  { readonly administers: boolean; readonly hosted: boolean } | undefined
> {
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return undefined;
  const administers =
    (await access.authorize(principal, partition, "Administer")) !== undefined;
  const hosted =
    administers &&
    (await hostedRunsGranted(access, principal, partition.tenant));
  return { administers, hosted };
}

export interface PlacementHeld<Placement> {
  readonly placement: Placement;
  readonly routes: readonly PlacementRoute[];
}

export async function placementWritten<Placement, View>(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
  held: () => Promise<PlacementHeld<Placement>>,
  write: (
    authority: Authority,
    placement: Placement,
  ) => Promise<PlacementWrite>,
  view: (hosted: boolean) => Promise<View>,
): Promise<PlacementWritten<View>> {
  const authority = await access.authorize(principal, partition, "Administer");
  if (authority === undefined) return { result: "NotFound" };
  const decided = await held();
  const hosted = await hostedRunsGranted(access, principal, partition.tenant);
  if (placementRefused(decided.routes, hosted))
    return { result: "HostedRunsNotGranted" };
  const written = await write(authority, decided.placement);
  if (written === "NotFound") return { result: "NotFound" };
  return { result: written, view: await view(hosted) };
}
