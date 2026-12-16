/**
 * The API reads which tickets landed in the repository that declares an
 * action, and through which work cycle, without reading a finalizer row.
 *
 * `read_action_declaring_binding` ANSWERS THE LIVE BINDING DECLARING AN ACTION,
 * as `record_action_observation` decides whether one does, and nothing where
 * none does.
 *
 * `read_repository_landed_tickets` LISTS A LIVE BINDING'S LANDED TICKETS,
 * newest landing first and to a count: each ticket's commit and landing time
 * as `read_ticket_landed_commit` derives them, and the work cycle of the
 * request whose promotion that function took them from. A ticket whose
 * landing names another repository, or none, is not listed. The answer is
 * bounded by the count; the work behind it is each ticket that repository
 * ever prepared, found by the index added here.
 */

import { apiRole, boundaryOwnerRole, type Migration } from "../shared.ts";

const declaringSignature =
  "public.read_action_declaring_binding(text, text, text)";
const landedSignature =
  "public.read_repository_landed_tickets(text, text, text, integer)";

export const migration226: Migration = {
  version: 226,
  name: "the API reads the tickets landed in the repository declaring an action",
  statements: [
    `CREATE INDEX finalization_attempt_by_repository
       ON public.finalization_attempt USING btree (tenant, project, repository, ticket)`,
    `CREATE FUNCTION public.read_action_declaring_binding(in_tenant text, in_project text, in_action text)
       RETURNS TABLE(repository text, recovery_epoch text)
       LANGUAGE sql STABLE SECURITY DEFINER
       SET search_path TO 'pg_catalog', 'public', 'pg_temp'
       AS $$
         SELECT b.repository, b.recovery_epoch
           FROM repository_action a
           JOIN project_repository b
             ON b.tenant=a.tenant AND b.project=a.project
            AND b.repository=a.repository
          WHERE a.tenant=in_tenant AND a.project=in_project
            AND a.action=in_action AND b.retired_at IS NULL
       $$`,
    `CREATE FUNCTION public.read_repository_landed_tickets(in_tenant text, in_project text, in_repository text, in_count integer)
       RETURNS TABLE(ticket bigint, repository_commit text, landed_after timestamp with time zone, work_cycle bigint)
       LANGUAGE sql STABLE SECURITY DEFINER
       SET search_path TO 'pg_catalog', 'public', 'pg_temp'
       AS $$
         SELECT t.ticket, l.repository_commit, l.landed_after, w.work_cycle
           FROM (SELECT DISTINCT a.ticket FROM finalization_attempt a
                  WHERE a.tenant=in_tenant AND a.project=in_project
                    AND a.repository=in_repository) t
          CROSS JOIN LATERAL read_ticket_landed_commit(in_tenant, in_project, t.ticket) l
          CROSS JOIN LATERAL (
            SELECT f.work_cycle
              FROM finalization_attempt a
              JOIN finalization_request f
                ON f.tenant=a.tenant AND f.project=a.project AND f.request=a.request
              LEFT JOIN commit_permit p
                ON p.tenant=a.tenant AND p.project=a.project AND p.attempt=a.attempt
              LEFT JOIN finalization_reconciliation r
                ON r.tenant=p.tenant AND r.project=p.project AND r.permit=p.permit
             WHERE a.tenant=in_tenant AND a.project=in_project
               AND a.ticket=t.ticket
               AND (r.verdict='Promoted' OR a.outcome='Landed')
             ORDER BY f.authorizing_seq DESC,
                      coalesce(p.granted_at, a.prepared_at) DESC,
                      p.permit DESC NULLS LAST, a.attempt DESC
             LIMIT 1) w
          WHERE l.repository=in_repository AND NOT l.retired
          ORDER BY l.landed_after DESC, t.ticket DESC
          LIMIT greatest(in_count, 0)
       $$`,
    ...[declaringSignature, landedSignature].flatMap((signature) => [
      `ALTER FUNCTION ${signature} OWNER TO ${boundaryOwnerRole}`,
      `REVOKE ALL ON FUNCTION ${signature} FROM PUBLIC`,
      `GRANT EXECUTE ON FUNCTION ${signature} TO ${apiRole}`,
    ]),
  ],
};
