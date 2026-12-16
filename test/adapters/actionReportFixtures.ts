import type { FastifyInstance } from "fastify";

import { createNativeHttpApp } from "../../src/adapters/http/server.ts";
import type { ActionApprovals } from "../../src/interpreter/actionApprovals.ts";
import type { ActionReports } from "../../src/interpreter/actionReport.ts";

function unserved(calls: string[], port: string): never {
  return new Proxy(
    {},
    {
      get: (_target, method) => () => {
        calls.push(`${port}.${String(method)}`);
        return Promise.reject(new Error(`${port} is not served here`));
      },
    },
  ) as never;
}

function actionRoutesApp(
  calls: string[],
  reports: ActionReports | undefined,
  approvals: ActionApprovals | undefined,
): FastifyInstance {
  return createNativeHttpApp(
    unserved(calls, "web"),
    {
      authenticateBearer: (token) => {
        calls.push(`authentication:${token}`);
        return Promise.resolve({ authenticated: "InvalidToken" as const });
      },
    },
    unserved(calls, "readiness"),
    unserved(calls, "installation"),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    reports,
    undefined,
    undefined,
    unserved(calls, "personalRunners"),
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    approvals,
  );
}

export function actionReportsApp(
  calls: string[],
  reports: ActionReports,
): FastifyInstance {
  return actionRoutesApp(calls, reports, undefined);
}

export function actionApprovalsApp(
  calls: string[],
  approvals: ActionApprovals,
): FastifyInstance {
  return actionRoutesApp(calls, undefined, approvals);
}
