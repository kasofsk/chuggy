import { nativeHttpRoutes } from "../../../../src/contract/http.ts";

import type { ApiFailure } from "./apiRequest.ts";
import { apiCreateProject } from "./apiRoutes.ts";
import { base64urlFromBytes } from "./base64url.ts";
import type { Copy } from "./copy.ts";
import { operationIdBytesCount } from "./operationFollow.ts";
import {
  projectCreationAddress,
  projectCreationNameFault,
  projectCreationRefusalLabel,
  projectDisplayNameFault,
} from "./projectCreation.ts";
import type { SetupAsked } from "./setupArguments.ts";
import type { SetupPorts } from "./setupPorts.ts";
import type { SetupProjectEnded, SetupReport } from "./setupReport.ts";
import { setupRunnerAtNamed, setupWritePorts } from "./setupRunner.ts";
import type { SetupRunnerEntered } from "./setupRunner.ts";

export type SetupProjectAsked = Extract<
  SetupAsked,
  { readonly asked: "Project" }
>;

export const setupProjectWrites: readonly string[] = [
  `POST ${nativeHttpRoutes.projects}`,
];

export function setupProjectFault(
  name: string,
  address: string,
): Copy | undefined {
  const named = projectDisplayNameFault(name);
  if (named !== undefined) return named;
  if (address === "") return { id: "project-creation-address-none" };
  return projectCreationNameFault(address);
}

function setupProjectAgain(failure: ApiFailure): boolean {
  switch (failure.outcome) {
    case "Absent":
    case "Retryable":
    case "Fault":
    case "Unreachable":
      return true;
    case "Conflict":
    case "Rejected":
    case "Unauthenticated":
    case "Unreadable":
      return false;
  }
}

async function setupProjectSent(
  ports: SetupPorts,
  asked: SetupProjectAsked,
  session: Extract<SetupRunnerEntered, { readonly entered: "In" }>["session"],
  address: string,
): Promise<SetupProjectEnded> {
  const result = await apiCreateProject(
    setupWritePorts(
      session.api,
      session.bearer,
      session.agreement,
      setupProjectWrites,
    ),
    { tenant: asked.workspace, project: address, name: asked.name },
    base64urlFromBytes(ports.drawBytes(operationIdBytesCount)),
  );
  if (result.outcome === "Ok")
    return {
      ended: "Made",
      project: result.value.project,
      name: result.value.name,
    };
  return {
    ended: "Refused",
    refusal: projectCreationRefusalLabel(result),
    again: setupProjectAgain(result),
  };
}

export async function setupProject(
  ports: SetupPorts,
  asked: SetupProjectAsked,
  entered: SetupRunnerEntered,
): Promise<SetupReport> {
  if (entered.entered === "Out") return entered.report;
  const { workspace, name } = asked;
  const given = asked.answers.project;
  const address = projectCreationAddress({ name, address: given });
  const fault = setupProjectFault(name, address);
  const ended: SetupProjectEnded =
    fault === undefined
      ? await setupProjectSent(ports, asked, entered.session, address)
      : { ended: "Refused", refusal: fault, again: false };
  if (entered.session.agreement.asked)
    return { report: "Unagreed", site: entered.session.site, asked: "Project" };
  return {
    report: "Project",
    site: entered.session.site,
    login: entered.session.login,
    ...setupRunnerAtNamed({ workspace, project: given }, entered.session),
    name,
    ended,
  };
}
