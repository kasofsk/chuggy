import type { ApiFailure } from "./apiRequest.ts";
import type { ProjectCreationForm } from "./projectCreation.ts";

export type ProjectCreationField = keyof ProjectCreationForm;

export function projectCreationRefusalField(
  failure: ApiFailure | undefined,
): ProjectCreationField | undefined {
  if (failure === undefined) return undefined;
  if (failure.outcome !== "Conflict" && failure.outcome !== "Rejected")
    return undefined;
  switch (failure.code) {
    case "TenantTaken":
    case "TenantNameInvalid":
    case "TenantNameReserved":
    case "TenantCreationNotPermitted":
      return "tenant";
    case "ProjectExists":
    case "ProjectNameInvalid":
      return "project";
    case "ProjectDisplayNameInvalid":
      return "name";
    default:
      return undefined;
  }
}
