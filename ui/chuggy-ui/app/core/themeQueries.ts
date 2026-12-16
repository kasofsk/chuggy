import { endpointPath } from "../../../../src/contract/endpoints.ts";
import { nativeHttpRoutes } from "../../../../src/contract/http.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import {
  ownedThemeSchema,
  ownedThemesResponseSchema,
  projectAppearanceResponseSchema,
  projectThemeResponseSchema,
  themeChoiceResponseSchema,
} from "../../../../src/contract/responses.ts";

import { apiGet } from "./apiRoutes.ts";
import { consoleCallerQuery, consolePartitionQuery } from "./consoleQuery.ts";

export function projectAppearanceQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "appearance", (ports, signal) =>
    apiGet(
      ports,
      endpointPath(nativeHttpRoutes.projectAppearance, partition),
      (value) => projectAppearanceResponseSchema.parse(value),
      signal,
    ),
  );
}

export function projectThemeQuery(partition: PartitionIdentity) {
  return consolePartitionQuery(partition, "appearance-theme", (ports, signal) =>
    apiGet(
      ports,
      endpointPath(nativeHttpRoutes.projectTheme, partition),
      (value) => projectThemeResponseSchema.parse(value),
      signal,
    ),
  );
}

export function themeChoiceQuery() {
  return consoleCallerQuery("theme-choice", (ports, signal) =>
    apiGet(
      ports,
      nativeHttpRoutes.themeChoice,
      (value) => themeChoiceResponseSchema.parse(value),
      signal,
    ),
  );
}

export function ownedThemeQuery(theme: number) {
  return consoleCallerQuery(`theme-${String(theme)}`, (ports, signal) =>
    apiGet(
      ports,
      endpointPath(nativeHttpRoutes.ownTheme, { theme }),
      (value) => ownedThemeSchema.parse(value),
      signal,
    ),
  );
}

export function ownedThemesQuery() {
  return consoleCallerQuery("themes", (ports, signal) =>
    apiGet(
      ports,
      nativeHttpRoutes.ownThemes,
      (value) => ownedThemesResponseSchema.parse(value),
      signal,
    ),
  );
}
