import type { PlacementRoute } from "../../src/contract/rosters.ts";
import type {
  SessionRouteKind,
  SessionRouteReads,
  SessionRunners,
} from "../../src/interpreter/sessionPlacement.ts";

export function sessionRoutesAt(
  routes: Partial<Record<SessionRouteKind, PlacementRoute>> = {},
  runners: SessionRunners = {
    mine: "Unregistered",
    inquiry: "Unregistered",
  },
): SessionRouteReads {
  return {
    route: (_partition, kind) =>
      Promise.resolve({
        route: routes[kind] ?? "InCluster",
        source: "Project",
      }),
    runners: () => Promise.resolve(runners),
  };
}

export function sessionRoutesFlipping(
  first: PlacementRoute,
  runners: SessionRunners,
): SessionRouteReads {
  let reads = 0;
  return {
    route: () => {
      reads += 1;
      return Promise.resolve({
        route:
          reads % 2 === 1 ? first : first === "Pool" ? "InCluster" : "Pool",
        source: "Project",
      });
    },
    runners: () => Promise.resolve(runners),
  };
}
