import { z } from "zod";

import {
  configurationCatalogNameSchema,
  configurationFollowingSchema,
  type ConfigurationFollowing,
  type WorkloadDefaults,
} from "./configurationDocument.ts";

export const configurationSelectionSchema = z.strictObject({
  work: configurationCatalogNameSchema.optional(),
  evaluation: configurationCatalogNameSchema.optional(),
  finalization: configurationCatalogNameSchema.optional(),
  configuration: configurationFollowingSchema.optional(),
});

export type ConfigurationSelection = z.infer<
  typeof configurationSelectionSchema
>;

export function configurationSelectionEmpty(
  selection: ConfigurationSelection | undefined,
): boolean {
  return (
    selection === undefined ||
    (selection.work === undefined &&
      selection.evaluation === undefined &&
      selection.finalization === undefined &&
      selection.configuration === undefined)
  );
}

export function configurationFollowingOf(
  selection: ConfigurationSelection | undefined,
  defaults: Readonly<WorkloadDefaults> | undefined,
): ConfigurationFollowing {
  return selection?.configuration ?? defaults?.configuration ?? "Pinned";
}
