/**
 * Version 1, the database baseline: the whole schema, installed into an empty
 * database by one version. The versions after it that the baseline replaced
 * keep their places in the ledger and each carries only `baselineReplaced`,
 * which raises unless the setting version 1 turns on for its own transaction
 * is on. So a database whose ledger stops partway through those versions is
 * refused, rather than having their rows recorded over a schema that never
 * took their changes.
 *
 * The group roles come first, since the grants that follow name them. Function
 * bodies are not checked, because the functions are created ahead of the
 * relations those bodies read.
 */

import { baselineFunctions } from "./baseline/functions.ts";
import { baselineRelations } from "./baseline/relations.ts";
import { baselineConstraints } from "./baseline/constraints.ts";
import { baselinePrivileges } from "./baseline/privileges.ts";
import { baselineSeed } from "./baseline/seed.ts";
import { roleStatement, type Migration } from "../shared.ts";

/**
 * The setting version 1 turns on last, for its own transaction. Nothing in
 * chuggy sets it otherwise; a session, role or database that does switches the
 * refusal off.
 */
const baselineInstalledSetting = "chuggy.baseline_installed";

/** A commit whose migrations still take a database through every replaced version one at a time. */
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

/** What every version the baseline replaced runs: a refusal of any database that did not take version 1 in this transaction. */
export const baselineReplaced = `DO $$
BEGIN
  IF current_setting('${baselineInstalledSetting}', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'this database stopped at migration %, which the baseline replaced; migrate it first with a chuggy build that still carries the migration chain, such as commit ${baselineChainCommit}',
      (SELECT max(version) FROM schema_migration);
  END IF;
END
$$`;
