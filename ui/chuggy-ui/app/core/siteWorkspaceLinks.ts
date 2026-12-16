import {
  accessWorkspaceLinkCreationSchema,
  accessWorkspaceLinkNoteCharsMax,
  accessWorkspaceLinkNoteSchema,
  type AccessSiteAbilities,
  type AccessWorkspaceLink,
  type AccessWorkspaceLinkCreation,
} from "../../../../src/contract/accessPlane.ts";
import { textCodePointsCount } from "../../../../src/contract/http.ts";

import type { Copy } from "./copy.ts";
import { projectNameLengthFault } from "./projectCreation.ts";

export const siteWorkspaceLinkWords = {
  note: { id: "settings-workspaces-note" },
  workspace: { id: "settings-workspaces-workspace" },
  mode: { id: "settings-workspaces-link-mode" },
  about: { id: "settings-workspaces-link-about" },
  heading: { id: "settings-workspaces-links" },
} as const satisfies Readonly<Record<string, Copy>>;

export const siteWorkspaceLinkNoteLinesFault: Copy = {
  id: "settings-workspaces-note-lines",
};

export function siteWorkspaceLinkNoteFault(note: string): Copy | undefined {
  if (note === "" || accessWorkspaceLinkNoteSchema.safeParse(note).success)
    return undefined;
  return textCodePointsCount(note) > accessWorkspaceLinkNoteCharsMax
    ? projectNameLengthFault
    : siteWorkspaceLinkNoteLinesFault;
}

export function siteWorkspaceLinkBody(
  createAccounts: boolean,
  note: string,
): AccessWorkspaceLinkCreation {
  return note === "" ? { createAccounts } : { createAccounts, note };
}

export function siteWorkspaceLinkSendable(
  creation: AccessWorkspaceLinkCreation,
): boolean {
  return accessWorkspaceLinkCreationSchema.safeParse(creation).success;
}

export function siteWorkspaceLinkRevocable(
  abilities: AccessSiteAbilities,
  link: AccessWorkspaceLink,
): boolean {
  return (
    link.state === "Open" &&
    abilities.createTenant &&
    (!link.createAccounts || abilities.manageAuthorities)
  );
}
