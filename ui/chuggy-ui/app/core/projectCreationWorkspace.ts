import type {
  AccessCallerTenants,
  AccessSiteAbilities,
} from "../../../../src/contract/accessPlane.ts";

import type { Copy, CopyOrData } from "./copy.ts";
import type { PanelState } from "./freshness.ts";
import { siteWorkspaceOffered } from "./siteWorkspaces.ts";

export type ProjectCreationWorkspaceEntry =
  | {
      readonly entry: "Held";
      readonly tenant: string;
      readonly displayName: string;
    }
  | { readonly entry: "New" };

const projectCreationWorkspaceNewText: CopyOrData = {
  id: "project-creation-workspace-new",
};

export function projectCreationWorkspaceEntryText(
  entry: ProjectCreationWorkspaceEntry,
): CopyOrData {
  switch (entry.entry) {
    case "Held":
      return entry.displayName;
    case "New":
      return projectCreationWorkspaceNewText;
  }
}

const projectCreationWithheldUnheld = {
  label: { id: "project-creation-workspace-unheld-label" },
  detail: { id: "project-creation-workspace-unheld-detail" },
} as const;

const projectCreationWithheldUnadministered = {
  label: { id: "project-creation-workspace-unadmin-label" },
  detail: { id: "project-creation-workspace-unadmin-detail" },
} as const;

export type ProjectCreationWorkspaceOffer =
  | { readonly offer: "Pending" }
  | { readonly offer: "Typed"; readonly name: string }
  | {
      readonly offer: "Choice";
      readonly entries: readonly ProjectCreationWorkspaceEntry[];
      readonly start: ProjectCreationWorkspaceEntry | undefined;
    }
  | {
      readonly offer: "Withheld";
      readonly label: Copy;
      readonly detail: Copy;
    };

export type ProjectCreationWorkspaceDrawn = Exclude<
  ProjectCreationWorkspaceOffer,
  { readonly offer: "Withheld" }
>;

type ProjectCreationWorkspaceHeld = Extract<
  ProjectCreationWorkspaceEntry,
  { readonly entry: "Held" }
>;

function projectCreationWorkspaceAdministered(
  held: AccessCallerTenants,
): readonly ProjectCreationWorkspaceHeld[] {
  return held.tenants
    .filter((listed) => listed.administer)
    .map((listed) => ({
      entry: "Held",
      tenant: listed.tenant,
      displayName: listed.displayName,
    }));
}

export function projectCreationWorkspaceOffer(
  held: PanelState<AccessCallerTenants>,
  abilities: PanelState<AccessSiteAbilities>,
  named: string | undefined,
): ProjectCreationWorkspaceOffer {
  const typed = { offer: "Typed", name: named ?? "" } as const;
  if (held.state === "Failed" || held.state === "Absent") return typed;
  if (held.state === "Pending") return { offer: "Pending" };
  if (held.value.truncated) return typed;
  const administered = projectCreationWorkspaceAdministered(held.value);
  const sole = administered.length === 1 ? administered[0] : undefined;
  if (abilities.state === "Failed")
    return { offer: "Typed", name: named ?? sole?.tenant ?? "" };
  if (abilities.state === "Pending") return { offer: "Pending" };
  const entries: readonly ProjectCreationWorkspaceEntry[] = [
    ...administered,
    ...(siteWorkspaceOffered(
      abilities.state === "Ready" ? abilities.value : undefined,
    )
      ? [{ entry: "New" as const }]
      : []),
  ];
  const first = entries[0];
  if (first === undefined)
    return {
      offer: "Withheld",
      ...(held.value.tenants.length === 0
        ? projectCreationWithheldUnheld
        : projectCreationWithheldUnadministered),
    };
  return {
    offer: "Choice",
    entries,
    start:
      administered.find((entry) => entry.tenant === named) ??
      sole ??
      (administered.length === 0 ? first : undefined),
  };
}

type ProjectCreationWorkspaceChoice = Extract<
  ProjectCreationWorkspaceOffer,
  { readonly offer: "Choice" }
>;

export type ProjectCreationWorkspaceSaid =
  | { readonly said: "Picked"; readonly tenant: string }
  | { readonly said: "Making"; readonly name: string }
  | { readonly said: "Typed"; readonly name: string }
  | undefined;

function projectCreationWorkspaceSaidName(
  said: ProjectCreationWorkspaceSaid,
): string | undefined {
  if (said === undefined) return undefined;
  return said.said === "Picked" ? said.tenant : said.name;
}

function projectCreationWorkspaceEntryHeld(
  offer: ProjectCreationWorkspaceChoice,
  tenant: string,
): ProjectCreationWorkspaceEntry | undefined {
  return offer.entries.find(
    (entry) => entry.entry === "Held" && entry.tenant === tenant,
  );
}

function projectCreationWorkspaceEntryNew(
  offer: ProjectCreationWorkspaceChoice,
): ProjectCreationWorkspaceEntry | undefined {
  return offer.entries.find((entry) => entry.entry === "New");
}

export function projectCreationWorkspaceChosen(
  offer: ProjectCreationWorkspaceChoice,
  said: ProjectCreationWorkspaceSaid,
): ProjectCreationWorkspaceEntry | undefined {
  if (said === undefined) return offer.start;
  switch (said.said) {
    case "Picked":
      return projectCreationWorkspaceEntryHeld(offer, said.tenant);
    case "Making":
      return projectCreationWorkspaceEntryNew(offer);
    case "Typed":
      return (
        projectCreationWorkspaceEntryHeld(offer, said.name) ??
        (said.name === "" ? undefined : projectCreationWorkspaceEntryNew(offer))
      );
  }
}

export function projectCreationWorkspaceTenant(
  offer: ProjectCreationWorkspaceOffer,
  said: ProjectCreationWorkspaceSaid,
): string {
  switch (offer.offer) {
    case "Pending":
    case "Withheld":
      return "";
    case "Typed":
      return projectCreationWorkspaceSaidName(said) ?? offer.name;
    case "Choice": {
      const chosen = projectCreationWorkspaceChosen(offer, said);
      if (chosen === undefined) return "";
      return chosen.entry === "Held"
        ? chosen.tenant
        : (projectCreationWorkspaceSaidName(said) ?? "");
    }
  }
}

export function projectCreationWorkspacePicked(
  offer: ProjectCreationWorkspaceChoice,
  said: ProjectCreationWorkspaceSaid,
  picked: ProjectCreationWorkspaceEntry,
): ProjectCreationWorkspaceSaid {
  if (picked.entry === "Held") return { said: "Picked", tenant: picked.tenant };
  const making = projectCreationWorkspaceChosen(offer, said)?.entry === "New";
  return {
    said: "Making",
    name: making ? projectCreationWorkspaceTenant(offer, said) : "",
  };
}

export function projectCreationWorkspaceNamed(
  offer: ProjectCreationWorkspaceOffer,
  name: string,
): ProjectCreationWorkspaceSaid {
  return offer.offer === "Choice"
    ? { said: "Making", name }
    : { said: "Typed", name };
}
