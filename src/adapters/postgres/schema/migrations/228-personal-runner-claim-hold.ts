import {
  boundaryOwnerRole,
  personalRunnerHoldingCompletionsFunction,
  poolPlaneRole,
  type Migration,
} from "../shared.ts";

export const personalRunnerClaimHoldSecsMax = 60;

const holdingSignature = `public.${personalRunnerHoldingCompletionsFunction}(in_tenant text, in_owner text, in_principal text, in_capabilities text[], in_memory_ceiling_mib bigint, in_memory_mib_default bigint)`;

export const migration228: Migration = {
  version: 228,
  name: "a personal runner's freed room waits briefly for its started ticket's next stage",
  statements: [
    `CREATE INDEX execution_attempt_personal_ended
       ON public.execution_attempt USING btree (tenant, pool, pool_principal, ended_at)
       WHERE personal`,
    `CREATE FUNCTION ${holdingSignature} RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH ended AS MATERIALIZED (
         SELECT DISTINCT x.tenant, x.project, x.execution, x.ticket, x.cluster,
                x.completion_operation
           FROM execution_attempt a
           JOIN execution x
             ON x.tenant=a.tenant AND x.project=a.project AND x.execution=a.execution
          WHERE a.tenant=in_tenant AND a.personal AND a.pool=in_owner
            AND a.pool_principal=in_principal
            AND a.ended_at>now()-make_interval(secs=>${String(personalRunnerClaimHoldSecsMax)})
            AND a.state='Reported' AND x.status='Terminal'
       ), staged AS MATERIALIZED (
         SELECT s.tenant, s.project, s.execution
           FROM (SELECT DISTINCT e.cluster FROM ended e) c
          CROSS JOIN LATERAL execution_between_stages(c.cluster) s
       ), next AS (
         SELECT e.tenant, e.project, e.execution,
                EXISTS(SELECT 1 FROM execution_attempt i
                        WHERE i.tenant=n.tenant AND i.project=n.project
                          AND i.execution=n.execution AND i.invoked) AS invoked,
                (n.status NOT IN ('Terminal','Cancelled')
                 AND n.placement='Pool' AND n.owner=in_owner
                 AND worker_pool_inventory_matches(n.requirement_value,in_capabilities)
                 AND (in_memory_ceiling_mib IS NULL
                      OR COALESCE(n.memory_mib,in_memory_mib_default)<=in_memory_ceiling_mib))
                  IS TRUE AS takeable
           FROM ended e
           JOIN journal_entry j
             ON j.tenant=e.tenant AND j.project=e.project
            AND j.cause_kind='Operation' AND j.cause_id=e.completion_operation
           JOIN execution_request q
             ON q.tenant=j.tenant AND q.project=j.project
            AND q.authorizing_seq=j.seq AND q.ticket=e.ticket
           JOIN execution n
             ON n.tenant=q.tenant AND n.project=q.project
            AND n.source_request=q.request
       )
       SELECT count(*)
         FROM ended e
        WHERE (EXISTS(SELECT 1 FROM staged s
                       WHERE s.tenant=e.tenant AND s.project=e.project
                         AND s.execution=e.execution)
               OR EXISTS(SELECT 1 FROM next n
                          WHERE n.tenant=e.tenant AND n.project=e.project
                            AND n.execution=e.execution))
          AND NOT EXISTS(SELECT 1 FROM next n
                          WHERE n.tenant=e.tenant AND n.project=e.project
                            AND n.execution=e.execution AND n.invoked)
          AND (NOT EXISTS(SELECT 1 FROM next n
                           WHERE n.tenant=e.tenant AND n.project=e.project
                             AND n.execution=e.execution)
               OR EXISTS(SELECT 1 FROM next n
                          WHERE n.tenant=e.tenant AND n.project=e.project
                            AND n.execution=e.execution AND n.takeable))
     $$`,
    `ALTER FUNCTION ${holdingSignature} OWNER TO ${boundaryOwnerRole}`,
    `REVOKE ALL ON FUNCTION ${holdingSignature} FROM PUBLIC`,
    `GRANT EXECUTE ON FUNCTION ${holdingSignature} TO ${poolPlaneRole}`,
  ],
};
