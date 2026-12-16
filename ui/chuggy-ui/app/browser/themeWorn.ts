import { logWarned } from "./ports.ts";
import type { ThemeDocument } from "../../../../src/contract/appearance.ts";
import type { KeyValuePort } from "../core/sessionHolder.ts";
import {
  themeAssignmentsOf,
  themeCacheRead,
  themeCacheWrite,
  themeScopeOf,
  themeTokens,
  themeWorn,
} from "../core/themeTokens.ts";
import type { ThemeAssignment, ThemeScope } from "../core/themeTokens.ts";

export function themeAssignmentsPut(
  root: HTMLElement,
  assignments: readonly ThemeAssignment[],
): void {
  for (const property of themeTokens) root.style.removeProperty(property);
  for (const { property, value } of assignments)
    root.style.setProperty(property, value);
}

export function themeScopeAt(
  matches: readonly {
    readonly routeId: string;
    readonly params: Parameters<typeof themeScopeOf>[0];
  }[],
): ThemeScope {
  const partition = matches.find(
    (match) => match.routeId === "/$tenant/$project",
  );
  return partition === undefined ? undefined : themeScopeOf(partition.params);
}

let themeRefusedSaid: string | undefined;

export function themeWear(
  root: HTMLElement,
  store: KeyValuePort,
  scope: ThemeScope,
  theme: ThemeDocument | undefined,
): void {
  if (theme === undefined) {
    themeAssignmentsPut(root, themeCacheRead(store, scope));
    return;
  }
  const worn = themeWorn(theme);
  const refused = JSON.stringify(theme);
  if (worn.refused && themeRefusedSaid !== refused) {
    themeRefusedSaid = refused;
    logWarned(
      `the theme "${theme.name}" draws below the contrast rule, so the default is worn`,
    );
  }
  const assignments = themeAssignmentsOf(worn.theme);
  themeAssignmentsPut(root, assignments);
  themeCacheWrite(store, scope, assignments);
}
