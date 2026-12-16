import type { PersonalRunnerResponse } from "../../../src/contract/responses.ts";
import type {
  PlacementRoute,
  SessionRunnerStanding,
} from "../../../src/contract/rosters.ts";
import { answer } from "./screenHarness.tsx";
import { sessionPlacementBody } from "./sessionPlacementFixture.ts";
import { executionPlacementBody } from "./workRunnerFixture.ts";

type WorkRunnerAnswer = () => Promise<Response>;

export interface WorkRunnerReads {
  readonly mine?: SessionRunnerStanding;
  readonly personal?:
    { readonly live: boolean; readonly project: string } | WorkRunnerAnswer;
  readonly work?: PlacementRoute | WorkRunnerAnswer;
}

export function workRunnerUnreadable(): Promise<Response> {
  return Promise.resolve(answer({ error: { code: "InternalError" } }, 500));
}

function personalRunnerBody(personal: {
  readonly live: boolean;
  readonly project: string;
}): PersonalRunnerResponse {
  return {
    runners: [
      {
        id: "runner-1",
        capabilities: ["Platform:Linux:Amd64"],
        registeredAt: "2026-10-09T00:00:00Z",
        live: personal.live,
        executionsLive: personal.live,
        held: [],
        heldTruncated: false,
      },
    ],
    projects: [
      {
        project: personal.project,
        priority: "Normal",
        waiting: 0,
        waitingTruncated: false,
      },
    ],
  };
}

export function workRunnerOver(
  reads: WorkRunnerReads,
): (served: typeof fetch) => typeof fetch {
  const personal = reads.personal;
  const work = reads.work ?? "Pool";
  return (served) =>
    ((url: string, init?: RequestInit) => {
      if (url.endsWith("/session-placement"))
        return Promise.resolve(
          answer(
            sessionPlacementBody({
              project: "Unregistered",
              ...(reads.mine === undefined ? {} : { mine: reads.mine }),
            }),
          ),
        );
      if (url.endsWith("/execution-placement"))
        return typeof work === "function"
          ? work()
          : Promise.resolve(answer(executionPlacementBody(work)));
      if (url.endsWith("/personal-runner"))
        return typeof personal === "function"
          ? personal()
          : Promise.resolve(
              personal === undefined
                ? answer({ error: { code: "NotFound" } }, 404)
                : answer(personalRunnerBody(personal)),
            );
      return served(url, init);
    }) as typeof fetch;
}
