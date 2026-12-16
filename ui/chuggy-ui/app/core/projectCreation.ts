import type { z } from "zod";

import {
  projectDisplayNameCharsMax,
  projectDisplayNameSchema,
  projectNameCharsMax,
  projectNameSchema,
} from "../../../../src/contract/requests.ts";
import type { projectCreationSchema } from "../../../../src/contract/requests.ts";

import type { ApiFailure } from "./apiRequest.ts";
import type { Copy } from "./copy.ts";

export type ProjectCreationForm = z.infer<typeof projectCreationSchema>;

export const projectCreationRoutePath = "/projects/new";

export interface ProjectCreationQuery {
  readonly workspace?: string | undefined;
}

export function projectCreationQueryOf(
  search: Readonly<Record<string, unknown>>,
): ProjectCreationQuery {
  const named = projectNameSchema.safeParse(search["workspace"]);
  return { workspace: named.success ? named.data : undefined };
}

function projectCreationQueryText(name: string): string {
  try {
    JSON.parse(name);
  } catch {
    return name;
  }
  return JSON.stringify(name);
}

export function projectCreationPathIn(workspace: string): string {
  return `${projectCreationRoutePath}?workspace=${encodeURIComponent(projectCreationQueryText(workspace))}`;
}

export const projectNameRule: Copy = { id: "project-creation-name-rule" };
export const projectNameLengthFault: Copy = {
  id: "project-creation-name-too-long",
};

export const projectDisplayNameRule: Copy = {
  id: "project-creation-display-name-rule",
};
export const projectDisplayNameControlFault: Copy = {
  id: "project-creation-display-name-control",
};

export interface ProjectCreationNaming {
  readonly name: string;
  readonly address?: string | undefined;
}

export function projectAddressOf(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/gu, "-")
    .replace(/^-+|-+$/gu, "")
    .slice(0, projectNameCharsMax)
    .replace(/-+$/u, "");
}

export function projectCreationAddress(naming: ProjectCreationNaming): string {
  return naming.address ?? projectAddressOf(naming.name);
}

export function projectCreationAddressAsked(
  naming: ProjectCreationNaming,
): boolean {
  return (
    naming.address !== undefined ||
    (naming.name.trim() !== "" && projectAddressOf(naming.name) === "")
  );
}

export function projectCreationNameLine(naming: ProjectCreationNaming): {
  readonly line: Copy;
  readonly fault: boolean;
} {
  const fault = projectDisplayNameFault(naming.name);
  if (fault !== undefined) return { line: fault, fault: true };
  if (naming.name.trim() === "")
    return { line: projectDisplayNameRule, fault: false };
  const address = projectCreationAddress(naming);
  return address === ""
    ? { line: { id: "project-creation-address-none" }, fault: false }
    : {
        line: { id: "project-creation-address-made", args: { address } },
        fault: false,
      };
}

export function projectDisplayNameFault(name: string): Copy | undefined {
  const trimmed = name.trim();
  if (trimmed === "") return undefined;
  if (trimmed.length > projectDisplayNameCharsMax)
    return projectNameLengthFault;
  return projectDisplayNameSchema.safeParse(name).success
    ? undefined
    : projectDisplayNameControlFault;
}

export const tenantNameReservedFault: Copy = {
  id: "project-creation-tenant-reserved",
};

export const tenantCreationRefusedLine: Copy = {
  id: "project-creation-tenant-needs-invite",
};

export function projectCreationNameFault(name: string): Copy | undefined {
  if (name === "") return undefined;
  if (name.length > projectNameCharsMax) return projectNameLengthFault;
  return projectNameSchema.safeParse(name).success
    ? undefined
    : projectNameRule;
}

export function projectCreationSendable(form: ProjectCreationForm): boolean {
  return (
    projectNameSchema.safeParse(form.tenant).success &&
    projectNameSchema.safeParse(form.project).success &&
    projectDisplayNameSchema.safeParse(form.name).success
  );
}

export interface ProjectCreationSent {
  readonly fields: ProjectCreationForm;
  readonly operation: string;
}

export function projectCreationStanding(
  sent: ProjectCreationSent | undefined,
  fields: ProjectCreationForm,
): ProjectCreationSent | undefined {
  return sent?.fields.tenant === fields.tenant &&
    sent.fields.project === fields.project &&
    sent.fields.name === fields.name
    ? sent
    : undefined;
}

function projectCreationConflict(code: string): Copy {
  switch (code) {
    case "TenantTaken":
      return { id: "project-creation-refusal-taken" };
    case "ProjectExists":
      return { id: "project-creation-refusal-exists" };
    default:
      return { id: "project-creation-refusal-conflict" };
  }
}

function projectCreationRejected(code: string): Copy {
  switch (code) {
    case "TenantNameInvalid":
    case "ProjectNameInvalid":
      return projectNameRule;
    case "ProjectDisplayNameInvalid":
      return projectDisplayNameControlFault;
    case "TenantNameReserved":
      return tenantNameReservedFault;
    case "TenantCreationNotPermitted":
      return tenantCreationRefusedLine;
    default:
      return { id: "project-creation-refusal-refused" };
  }
}

export function projectCreationRefusalLabel(failure: ApiFailure): Copy {
  switch (failure.outcome) {
    case "Conflict":
      return projectCreationConflict(failure.code);
    case "Rejected":
      return projectCreationRejected(failure.code);
    case "Absent":
    case "Retryable":
      return { id: "project-creation-refusal-unavailable" };
    case "Unauthenticated":
      return { id: "project-creation-refusal-not-signed-in" };
    case "Fault":
      return { id: "project-creation-refusal-failed" };
    case "Unreachable":
      return { id: "project-creation-refusal-unreachable" };
    case "Unreadable":
      return { id: "project-creation-refusal-unreadable" };
  }
}
