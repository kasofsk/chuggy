import type { ProjectAccess } from "../../src/interpreter/projectAccess.ts";

export const projectAccessSiteRefused: ProjectAccess["authorizeSite"] = () =>
  Promise.resolve(undefined);

export const projectAccessListingUnasked: ProjectAccess["readableProjects"] =
  () => Promise.reject(new Error("no project listing was to be asked for"));
