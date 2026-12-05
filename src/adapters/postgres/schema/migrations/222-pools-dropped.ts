/**
 * A project's pools, their registration tokens, the project owner fallback and
 * an execution's copy of it are dropped.
 *
 * IT DELETES ROWS RATHER THAN REFUSES. Every `worker_pool`,
 * `worker_pool_registration_token` and `project_owner_fallback` row goes with
 * its table, and every execution's `owner_fallback` with its column and
 * `execution_owner_fallback_is_known`. A pool is a machine the API refuses and
 * the fallback decides nothing, so no row has anything to become, and a
 * database holding them is migrated like one that holds none. A pool's Hydra
 * client and its Keto tuple are outside the database, and are removed by hand.
 *
 * `project_deletion_holds` IS REPLACED holding `projectDeletionHoldingsAt222`,
 * 174's without `WorkerPool`, and `delete_unrun_project` by 215's emptying
 * `projectDeletionRelationsAt222`, 215's without the two tables. Both keep
 * their owner and grants. The grants on the tables and on the column go with
 * them.
 */

import {
  projectDeleteFunction,
  projectDeletionHoldsFunction,
  type Migration,
} from "../shared.ts";
import { projectDeletionRelationsAt215 } from "./215-project-connectors.ts";

/** The project's relations this migration drops with every row they hold. */
const droppedTablesAt222 = [
  "worker_pool",
  "worker_pool_registration_token",
  "project_owner_fallback",
] as const;

/** Every relation keyed by a project that its deletion empties, children before the relations they point at. */
export const projectDeletionRelationsAt222 =
  projectDeletionRelationsAt215.filter(
    (relation) => !(droppedTablesAt222 as readonly string[]).includes(relation),
  );

const projectHolds = `public.${projectDeletionHoldsFunction}(in_tenant text, in_project text)`;
const projectDelete = `public.${projectDeleteFunction}(in_tenant text, in_project text)`;

/** What keeps a project from deletion, each by the relation that holds it. */
export const projectDeletionHoldingsAt222 = {
  ReleasedTicket: "journal_entry",
  Execution: "execution",
  Session: "agent_session",
  ActionObservation: "action_observation",
} as const;

const projectHoldings = `CREATE OR REPLACE FUNCTION ${projectHolds} RETURNS text[]
       LANGUAGE sql STABLE SECURITY DEFINER
       SET search_path TO 'pg_catalog', 'public', 'pg_temp'
       AS $$
         SELECT array_remove(ARRAY[${Object.entries(
           projectDeletionHoldingsAt222,
         )
           .map(
             ([holding, relation]) =>
               `CASE WHEN EXISTS(SELECT 1 FROM public.${relation} h WHERE h.tenant=p.tenant AND h.project=p.project) THEN '${holding}' END`,
           )
           .join(",\n           ")}]::text[], NULL)
           FROM public.project p
          WHERE p.tenant=in_tenant AND p.project=in_project
       $$`;

const projectDeletion = `CREATE OR REPLACE FUNCTION ${projectDelete} RETURNS TABLE(outcome text, held text[])
       LANGUAGE plpgsql VOLATILE SECURITY DEFINER
       SET search_path TO 'pg_catalog', 'public', 'pg_temp'
       AS $$
         DECLARE holdings text[];
         BEGIN
           PERFORM 1 FROM public.project p
             WHERE p.tenant=in_tenant AND p.project=in_project FOR UPDATE;
           IF NOT FOUND THEN
             RETURN QUERY SELECT 'NotFound'::text, ARRAY[]::text[];
             RETURN;
           END IF;
           holdings := public.${projectDeletionHoldsFunction}(in_tenant, in_project);
           IF cardinality(holdings) > 0 THEN
             RETURN QUERY SELECT 'Held'::text, holdings;
             RETURN;
           END IF;
           UPDATE public.project p SET lifecycle='Deleting'
            WHERE p.tenant=in_tenant AND p.project=in_project;
           DELETE FROM public.project_creation_grant g WHERE g.operation IN (
             SELECT o.operation FROM public.project_creation_operation o
              WHERE o.tenant=in_tenant AND o.project=in_project);
           ${projectDeletionRelationsAt222
             .map(
               (relation) =>
                 `DELETE FROM public.${relation} d WHERE d.tenant=in_tenant AND d.project=in_project;`,
             )
             .join("\n           ")}
           DELETE FROM public.invite_link l WHERE l.tenant=in_tenant
              AND l.projects @> jsonb_build_array(jsonb_build_object('project', in_project));
           DELETE FROM public.project p WHERE p.tenant=in_tenant AND p.project=in_project;
           INSERT INTO public.project_vacancy(tenant,project) VALUES(in_tenant,in_project)
             ON CONFLICT DO NOTHING;
           DELETE FROM public.capacity_account c
            WHERE c.account=public.project_capacity_account(in_tenant, in_project);
           RETURN QUERY SELECT 'Deleted'::text, ARRAY[]::text[];
         END $$`;

export const migration222: Migration = {
  version: 222,
  name: "a project's pools and its owner fallback are dropped",
  statements: [
    projectHoldings,
    projectDeletion,
    ...droppedTablesAt222.map((relation) => `DROP TABLE public.${relation}`),
    `ALTER TABLE public.execution DROP CONSTRAINT execution_owner_fallback_is_known`,
    `ALTER TABLE public.execution DROP COLUMN owner_fallback`,
  ],
};
