/**
 * A job attempt's bearer reads whether a member's personal runner claimed it,
 * so the worker plane can hold a connector's credential to such an attempt.
 *
 * `read_worker_task_workload` IS REPLACED WHOLE, returning `personal` beside
 * every column it returned, under the owner and grants it had.
 */

import {
  boundaryOwnerRole,
  workerPlaneRole,
  type Migration,
} from "../shared.ts";

const signature = "public.read_worker_task_workload(in_secret_digest text)";

export const migration224: Migration = {
  version: 224,
  name: "a job attempt's bearer reads whether a member's runner claimed it",
  statements: [
    `DROP FUNCTION ${signature}`,
    `CREATE FUNCTION ${signature} RETURNS TABLE(task_kind text, stage bigint, evaluator bigint, canonical text, overrides text, selection text, personal boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT t.kind,t.stage,t.evaluator,c.canonical,
                d.overrides::text,d.selection::text,a.personal
           FROM execution_attempt a
           JOIN execution e ON e.tenant=a.tenant AND e.project=a.project
                           AND e.execution=a.execution
           JOIN execution_request_task t ON t.tenant=e.tenant AND t.project=e.project
                                        AND t.request=e.source_request AND t.task=e.task
           JOIN configuration_revision c ON c.tenant=e.tenant AND c.project=e.project
                                        AND c.revision=e.configuration_revision
           LEFT JOIN ticket_definition d ON d.tenant=e.tenant AND d.project=e.project
                                        AND d.ticket=e.ticket
          WHERE a.capability_secret_digest=in_secret_digest
            AND ((a.state IN ('Placing','Running') AND e.status IN ('Launching','Running'))
              OR (a.state='Reported' AND e.status='Terminal'))
            AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                   ORDER BY ordinal DESC LIMIT 1)
       $$`,
    `ALTER FUNCTION ${signature} OWNER TO ${boundaryOwnerRole}`,
    `REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC`,
    `GRANT ALL ON FUNCTION ${signature} TO ${workerPlaneRole}`,
  ],
};
