import type { ApiPorts } from "../app/core/apiRequest.ts";
import { setupAnswersNone } from "../app/core/setupArguments.ts";
import type { SetupAnswers } from "../app/core/setupArguments.ts";
import { setupNext } from "../app/core/setupNext.ts";
import type { SetupMergeSeen } from "../app/core/setupNext.ts";
import { readSetup } from "../app/core/setupReads.ts";
import type { SetupReads } from "../app/core/setupReads.ts";
import { setupRepositoryRead } from "../app/core/setupRemote.ts";
import type { SetupNext } from "../app/core/setupReport.ts";
import { setupStanding } from "../app/core/setupStanding.ts";
import type {
  SetupPluginHere,
  SetupStanding,
} from "../app/core/setupStanding.ts";
import { setupSiteAnswered } from "./setupSite.ts";
import type { SetupSite } from "./setupSite.ts";

export const stoodSite = "https://chuggy.example";

export interface Asking {
  readonly answers?: Partial<SetupAnswers>;
  readonly remote?: string;
  readonly sent?: string[];
  readonly through?: (ports: ApiPorts) => ApiPorts;
  readonly named?: boolean;
  readonly plugin?: SetupPluginHere;
  readonly merge?: SetupMergeSeen;
}

export function sitePorts(site: SetupSite, sent: string[] = []): ApiPorts {
  return {
    fetch: (target, init) => {
      sent.push(`${init.method} ${target}`);
      const answer = setupSiteAnswered(site, target) ?? {
        status: 500,
        body: {},
      };
      return Promise.resolve(
        new Response(JSON.stringify(answer.body), { status: answer.status }),
      );
    },
    bearer: () => Promise.resolve("access"),
    sleepMs: () => Promise.resolve(),
  };
}

export function siteRead(
  site: SetupSite,
  asking: Asking = {},
): Promise<SetupReads> {
  const ports = sitePorts(site, asking.sent);
  return readSetup(asking.through?.(ports) ?? ports, {
    site: stoodSite,
    answers: { ...setupAnswersNone, ...asking.answers },
    remote:
      asking.remote === undefined
        ? undefined
        : setupRepositoryRead(asking.remote),
    workspaces: {
      tenants: site.tenants,
      truncated: site.fates.get("workspaces") === "Cut",
    },
  });
}

export async function stood(
  site: SetupSite,
  asking: Asking = {},
): Promise<SetupStanding> {
  return setupStanding(
    await siteRead(site, asking),
    asking.named ?? true,
    asking.plugin ?? "On",
  );
}

export async function nextOf(
  site: SetupSite,
  asking: Asking = {},
): Promise<SetupNext> {
  return setupNext(
    await stood(site, asking),
    {
      ...setupAnswersNone,
      ...asking.answers,
    },
    "linux",
    undefined,
    undefined,
    undefined,
    asking.merge,
  );
}
