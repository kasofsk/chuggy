import type { createNativeHttpApp } from "../../src/adapters/http/server.ts";

type NativeHttpPorts =
  Parameters<typeof createNativeHttpApp> extends [
    unknown,
    unknown,
    ...infer Rest,
  ]
    ? Rest
    : never;

export function recordedPort(reached: string[], port: string): never {
  return new Proxy(
    {},
    {
      get: (_target, method) => () => {
        reached.push(`${port}.${String(method)}`);
        return Promise.reject(new Error(`${port} is not served here`));
      },
    },
  ) as never;
}

export function recordedPorts(
  reached: string[],
  chat: unknown = recordedPort(reached, "chat"),
  agreements: unknown = undefined,
): NativeHttpPorts {
  const port = (name: string) => recordedPort(reached, name);
  return [
    port("readiness"),
    port("installation"),
    undefined,
    port("events"),
    port("selectorSettings"),
    port("forgeCredentials"),
    port("onboarding"),
    port("creation"),
    port("placement"),
    port("sessionPlacement"),
    port("threadLive"),
    port("actionReports"),
    port("actionReach"),
    port("landings"),
    port("personalRunners"),
    port("threadLimits"),
    chat as never,
    port("inbox"),
    port("agentAccounts"),
    undefined,
    port("landingQueues"),
    { projects: port("projectDeletion"), tenants: port("tenantDeletion") },
    port("takes"),
    port("proposalMerges"),
    port("accessTokens"),
    port("connectors"),
    port("appearance"),
    { themes: port("projectAppearance"), images: port("projectImages") },
    agreements as never,
    port("actionApprovals"),
  ];
}
