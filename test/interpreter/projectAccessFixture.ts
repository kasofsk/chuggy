import type { ProjectAccess } from "../../src/interpreter/projectAccess.ts";

export const projectAccessSiteRefused: ProjectAccess["authorizeSite"] = () =>
  Promise.resolve(undefined);
