/**
 * The wake pass reads the change log only as far as no row below can still
 * commit, and finds a change's draft or ticket by its whole key.
 *
 * `thread_wake_cursor` GAINS `horizon`, the highest sequence below which every
 * appending transaction has ended, and the fence it is raised from:
 * `fence_sequence`, the head when it was set, and `fence_holders`, the virtual
 * transactions then holding `project_change` open for writing. Every row
 * inserted is inserted under that lock, taken before its sequence is drawn and
 * held to its transaction's end, so a head read before the holders are listed
 * is passed only by rows whose transactions are in that list or have ended.
 *
 * `thread_wake_horizon` RAISES THE HORIZON AND ANSWERS IT, waiting on nobody:
 * to the head at once when nothing holds the lock, and to a fence's head once
 * every holder it listed has ended, a rolled-back one included. A fence is
 * replaced only once it has settled, so appends that keep overlapping delay
 * the horizon by one fence rather than holding it.
 *
 * `thread_wake_candidates` IS REPLACED WHOLE, reading `(in_after, in_through]`
 * and joining `draft` on its whole key. `append_project_change`'s reading door
 * is replaced whole to find its draft or ticket the same way. A resource that
 * is not the canonical decimal of a ticket number keys no row and raises
 * nothing, as the cast compare it replaces matched nothing.
 */

import {
  boundaryOwnerRole,
  schedulerRole,
  ticketServiceRole,
  type Migration,
} from "../shared.ts";

const horizonSignature = "public.thread_wake_horizon()";
const candidatesBefore =
  "public.thread_wake_candidates(in_after bigint, in_max bigint)";
const candidatesSignature =
  "public.thread_wake_candidates(in_after bigint, in_through bigint, in_max bigint)";
const appendSignature =
  "public.append_project_change(in_tenant text, in_project text, in_kind text, in_resource text)";

/** The ticket a change's resource names, or NULL where it names none a bigint holds. */
function ticketKeyed(resource: string): string {
  return `(CASE WHEN ${resource} ~ '^[1-9][0-9]{0,18}$'
                 AND (length(${resource})<19
                      OR ${resource} COLLATE "C"<='9223372036854775807')
               THEN ${resource}::bigint END)`;
}

export const migration227: Migration = {
  version: 227,
  name: "the wake pass reads the change log as far as no row below can still commit",
  statements: [
    `ALTER TABLE public.thread_wake_cursor
       ADD COLUMN horizon bigint,
       ADD COLUMN fence_sequence bigint,
       ADD COLUMN fence_holders text[]`,
    `UPDATE public.thread_wake_cursor SET horizon=sequence`,
    `ALTER TABLE public.thread_wake_cursor
       ALTER COLUMN horizon SET DEFAULT 0,
       ALTER COLUMN horizon SET NOT NULL,
       ADD CONSTRAINT thread_wake_cursor_horizon_is_not_negative
         CHECK (horizon >= 0),
       ADD CONSTRAINT thread_wake_cursor_fence_is_whole
         CHECK ((fence_sequence IS NULL) = (fence_holders IS NULL))`,
    `GRANT UPDATE(horizon,fence_sequence,fence_holders)
       ON TABLE public.thread_wake_cursor TO ${boundaryOwnerRole}`,
    `CREATE FUNCTION ${horizonSignature} RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE head bigint; holders text[]; fenced bigint; fenced_by text[];
             settled boolean; raised bigint;
     BEGIN
       SELECT coalesce(max(c.sequence),0) INTO head FROM project_change c;
       SELECT coalesce(array_agg(DISTINCT l.virtualtransaction),'{}')
         INTO holders FROM pg_locks l
        WHERE l.locktype='relation' AND l.mode='RowExclusiveLock'
          AND l.relation='project_change'::regclass
          AND l.database=(SELECT d.oid FROM pg_database d
                           WHERE d.datname=current_database());
       SELECT w.fence_sequence,w.fence_holders INTO fenced,fenced_by
         FROM thread_wake_cursor w WHERE w.singleton;
       settled := fenced IS NOT NULL AND NOT EXISTS (
         SELECT FROM pg_locks l WHERE l.virtualtransaction=ANY(fenced_by));
       UPDATE thread_wake_cursor w
          SET horizon=greatest(w.horizon,
                               CASE WHEN cardinality(holders)=0 THEN head END,
                               CASE WHEN settled THEN fenced END),
              fence_sequence=CASE WHEN cardinality(holders)=0 THEN NULL
                                  WHEN fenced IS NULL OR settled THEN head
                                  ELSE w.fence_sequence END,
              fence_holders=CASE WHEN cardinality(holders)=0 THEN NULL
                                 WHEN fenced IS NULL OR settled THEN holders
                                 ELSE w.fence_holders END
        WHERE w.singleton
        RETURNING w.horizon INTO raised;
       RETURN raised;
     END $$`,
    `ALTER FUNCTION ${horizonSignature} OWNER TO ${boundaryOwnerRole}`,
    `REVOKE ALL ON FUNCTION ${horizonSignature} FROM PUBLIC`,
    `GRANT ALL ON FUNCTION ${horizonSignature} TO ${schedulerRole}`,
    `DROP FUNCTION ${candidatesBefore}`,
    `CREATE FUNCTION ${candidatesSignature} RETURNS TABLE(sequence bigint, tenant text, project text, kind text, resource text, reason text, principal text, session text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT c.sequence,c.tenant,c.project,c.kind,c.resource,c.wake_reason,
              s.principal,s.session
         FROM project_change c
         JOIN draft d
           ON d.tenant=c.tenant AND d.project=c.project
          AND d.ticket=${ticketKeyed("c.resource")}
         JOIN agent_session s
           ON s.tenant=d.tenant AND s.project=d.project
          AND s.session=d.origin_session
          AND s.kind='Thread' AND s.state='Open'
          AND c.sequence>s.opened_after_sequence
        WHERE c.sequence>coalesce(in_after,0)
          AND c.sequence<=coalesce(in_through,0)
          AND c.wake_reason IS NOT NULL
        ORDER BY c.sequence,s.session
        LIMIT least(coalesce(in_max,64),
                    64)
     $$`,
    `ALTER FUNCTION ${candidatesSignature} OWNER TO ${boundaryOwnerRole}`,
    `REVOKE ALL ON FUNCTION ${candidatesSignature} FROM PUBLIC`,
    `GRANT ALL ON FUNCTION ${candidatesSignature} TO ${schedulerRole}`,
    `DROP FUNCTION ${appendSignature}`,
    `CREATE FUNCTION ${appendSignature} RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       RETURN append_project_change(
         in_tenant,in_project,in_kind,in_resource,(CASE in_kind
    WHEN 'Draft' THEN
      (SELECT 'DraftDeleted' FROM draft d
        WHERE d.tenant=in_tenant AND d.project=in_project
          AND d.ticket=${ticketKeyed("in_resource")} AND d.state='Deleted')
    WHEN 'Ticket' THEN
      (SELECT CASE p.phase WHEN 'Escalated' THEN 'TicketEscalated'
                           WHEN 'Done' THEN 'TicketCompleted'
                           WHEN 'Revoked' THEN 'TicketAbandoned' END
         FROM ticket_projection p
        WHERE p.tenant=in_tenant AND p.project=in_project
          AND p.ticket=${ticketKeyed("in_resource")})
  END)::text);
     END $$`,
    `ALTER FUNCTION ${appendSignature} OWNER TO ${boundaryOwnerRole}`,
    `REVOKE ALL ON FUNCTION ${appendSignature} FROM PUBLIC`,
    `GRANT ALL ON FUNCTION ${appendSignature} TO ${schedulerRole}`,
    `GRANT ALL ON FUNCTION ${appendSignature} TO ${ticketServiceRole}`,
  ],
};
