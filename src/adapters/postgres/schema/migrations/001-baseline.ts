import { baselineFunctions } from "./baseline/functions.ts";
import { baselineRelations } from "./baseline/relations.ts";
import { baselineConstraints } from "./baseline/constraints.ts";
import { baselinePrivileges } from "./baseline/privileges.ts";
import { baselineSeed } from "./baseline/seed.ts";
import { roleStatement, type Migration } from "../shared.ts";

const baselineInstalledSetting = "chuggy.baseline_installed";

const baselineChainCommit = "bb6be85cb2134b5f755fc75d073b9bab4993c0f8";

export const migration001: Migration = {
  version: 1,
  name: "the database baseline",
  statements: [
    ...[
      "chuggy_ticket_service",
      "chuggy_api",
      "chuggy_boundary_owner",
      "chuggy_selector_service",
      "chuggy_selector_control",
      "chuggy_selector_review",
      "chuggy_scheduler",
      "chuggy_finalizer",
      "chuggy_worker_plane",
      "chuggy_configuration_importer",
      "chuggy_pool_plane",
      "chuggy_access_plane",
      "chuggy_metrics_plane",
      "chuggy_agreement_plane",
    ].map(roleStatement),
    "SET LOCAL check_function_bodies = false",
    ...baselineFunctions,
    ...baselineRelations,
    ...baselineConstraints,
    ...baselinePrivileges,
    ...baselineSeed,
    `SELECT set_config('${baselineInstalledSetting}', 'on', true)`,
  ],
};

export const baselineReplaced = `DO $$
BEGIN
  IF current_setting('${baselineInstalledSetting}', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'this database stopped at migration %, which the baseline replaced; migrate it first with a chuggy build that still carries the migration chain, such as commit ${baselineChainCommit}',
      (SELECT max(version) FROM schema_migration);
  END IF;
END
$$`;
