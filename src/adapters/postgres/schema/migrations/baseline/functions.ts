export const baselineFunctions: readonly string[] = [
  `CREATE FUNCTION public.accept_dispatch_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text, in_key_version text, in_key_digest text, in_payload_digest text, in_retained_key_digests text[], in_retained_payload_digests text[], in_command text, in_ordinary_soft_limit bigint, in_hard_limit bigint, in_via_session text, in_via_token text DEFAULT NULL::text, in_via_token_name text DEFAULT NULL::text) RETURNS TABLE(result text, operation text, ordinal bigint, state text, authority_kind text, admission text, lifecycle_generation bigint, lifecycle text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
     DECLARE command_value jsonb; ticket_value bigint; accepted record;
     BEGIN
       BEGIN command_value:=in_command::jsonb;
       EXCEPTION WHEN others THEN RETURN QUERY SELECT 'InvalidCommand'::text,NULL::text,NULL::bigint,
         NULL::text,NULL::text,NULL::text,NULL::bigint,NULL::text; RETURN; END;
       IF command_value->>'version'<>'1'
          OR command_value->>'command' NOT IN ('ManualDispatch','ProposeDispatch')
          OR NOT command_integer(command_value->'ticket')
          OR (command_value->>'ticket') !~ '^[1-9][0-9]*$'
          OR NOT command_integer(command_value->'expectedTicketVersion')
          OR (command_value->>'expectedTicketVersion') !~ '^[1-9][0-9]*$' THEN
         RETURN QUERY SELECT 'InvalidCommand'::text,NULL::text,NULL::bigint,
           NULL::text,NULL::text,NULL::text,NULL::bigint,NULL::text; RETURN;
       END IF;
       BEGIN ticket_value:=(command_value->>'ticket')::bigint;
       EXCEPTION WHEN numeric_value_out_of_range THEN RETURN QUERY SELECT 'InvalidCommand'::text,
         NULL::text,NULL::bigint,NULL::text,NULL::text,NULL::text,NULL::bigint,NULL::text; RETURN; END;
       IF command_value->>'command'='ProposeDispatch' AND (
          jsonb_typeof(command_value->'observedViewToken')<>'object'
          OR command_value->'observedViewToken'->>'tenant'<>in_tenant
          OR command_value->'observedViewToken'->>'project'<>in_project
          OR jsonb_typeof(command_value->'observedViewToken'->'recoveryEpoch')<>'string'
          OR length(command_value->'observedViewToken'->>'recoveryEpoch') NOT BETWEEN 1 AND 256
          OR command_value->'observedViewToken'->>'schemaVersion'<>'1'
          OR NOT command_integer(command_value->'observedViewToken'->'watermark')
          OR (command_value->'observedViewToken'->>'watermark') !~ '^(0|[1-9][0-9]*)$'
          OR (command_value->'observedViewToken'->>'digest') !~ '^[0-9a-f]{64}$'
          OR jsonb_typeof(command_value->'selectorDecisionReference')<>'string'
          OR length(command_value->>'selectorDecisionReference') NOT BETWEEN 1 AND 256) THEN
         RETURN QUERY SELECT 'InvalidCommand'::text,NULL::text,NULL::bigint,
           NULL::text,NULL::text,NULL::text,NULL::bigint,NULL::text; RETURN;
       END IF;
       SELECT * INTO accepted FROM accept_operation(
         in_tenant,in_project,in_operation,in_authority_kind,in_authority_subject,
         in_key_version,in_key_digest,in_payload_digest,in_retained_key_digests,
         in_retained_payload_digests,jsonb_build_object('version',1,'command','Decide',
           'ticketCommand',jsonb_build_object('type','ResumeTicket','value',ticket_value))::text,
         in_ordinary_soft_limit,in_hard_limit,in_via_session,in_via_token,in_via_token_name);
       IF accepted.result='Accepted' THEN UPDATE operation AS stored
         SET command=in_command,command_tag=command_value->>'command'
         WHERE stored.tenant=in_tenant AND stored.project=in_project
           AND stored.operation=in_operation; END IF;
       RETURN QUERY SELECT accepted.result::text,accepted.operation::text,accepted.ordinal::bigint,
         accepted.state::text,accepted.authority_kind::text,accepted.admission::text,
         accepted.lifecycle_generation::bigint,accepted.lifecycle::text;
     END $_$;


ALTER FUNCTION public.accept_dispatch_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text, in_key_version text, in_key_digest text, in_payload_digest text, in_retained_key_digests text[], in_retained_payload_digests text[], in_command text, in_ordinary_soft_limit bigint, in_hard_limit bigint, in_via_session text, in_via_token text, in_via_token_name text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.accept_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text, in_key_version text, in_key_digest text, in_payload_digest text, in_retained_key_digests text[], in_retained_payload_digests text[], in_command text, in_ordinary_soft_limit bigint, in_hard_limit bigint, in_via_session text, in_via_token text DEFAULT NULL::text, in_via_token_name text DEFAULT NULL::text) RETURNS TABLE(result text, operation text, ordinal bigint, state text, authority_kind text, admission text, lifecycle_generation bigint, lifecycle text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
     DECLARE project_lifecycle text; project_generation bigint; next_ordinal bigint;
       pending_total bigint; pending_ordinary bigint; existing record;
       command_value jsonb; command_tag text; priority text; admission_class text;
       action_id text; authorizing_sequence bigint; action_resolution text;
     BEGIN
       IF cardinality(in_retained_key_digests) <> cardinality(in_retained_payload_digests) THEN
         RAISE EXCEPTION 'idempotency digest arrays disagree';
       END IF;

       BEGIN
         command_value := in_command::jsonb;
       EXCEPTION WHEN others THEN
         RETURN QUERY SELECT 'InvalidCommand'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         RETURN;
       END;
       IF ticket_command_is_valid(command_value) IS NOT TRUE THEN
         RETURN QUERY SELECT 'InvalidCommand'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         RETURN;
       END IF;
       IF command_value->>'command' = 'Decide'
          AND jsonb_typeof(command_value->'ticketCommand') = 'object' THEN
         command_tag := command_value->'ticketCommand'->>'type';
       ELSIF command_value->>'command' IN ('ReleaseDraft', 'UpdateTicket') THEN
         command_tag := command_value->>'command';
       ELSIF command_value->>'command' = 'ChangeTicketOverrides' THEN
         command_tag := 'ChangeTicketOverrides';
         action_id := command_value->>'action';
         BEGIN
           authorizing_sequence := (command_value->>'authorizingSeq')::bigint;
         EXCEPTION WHEN numeric_value_out_of_range THEN
           RETURN QUERY SELECT 'InvalidCommand'::text, NULL::text, NULL::bigint,
             NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
           RETURN;
         END;
       ELSIF command_value->>'command' = 'ResolveNativeAction'
          AND jsonb_typeof(command_value->'action') = 'string'
          AND length(command_value->>'action') BETWEEN 1 AND 256
          AND jsonb_typeof(command_value->'authorizingSeq') = 'number'
          AND (command_value->>'authorizingSeq') ~ '^[1-9][0-9]*$'
          AND command_value->>'resolution' IN ('Resume', 'Revoke', 'Approve', 'Reject') THEN
         command_tag := 'ResolveNativeAction';
         action_id := command_value->>'action';
         BEGIN
           authorizing_sequence := (command_value->>'authorizingSeq')::bigint;
         EXCEPTION WHEN numeric_value_out_of_range THEN
           RETURN QUERY SELECT 'InvalidCommand'::text, NULL::text, NULL::bigint,
             NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
           RETURN;
         END;
         action_resolution := command_value->>'resolution';
       ELSE
         RETURN QUERY SELECT 'InvalidCommand'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         RETURN;
       END IF;

       IF command_tag = 'RevokeTicket' OR
          (command_tag = 'ResolveNativeAction' AND action_resolution = 'Revoke') THEN
         priority := 'Safety'; admission_class := 'CorrectnessReducing';
       ELSIF command_tag IN ('ReleaseDraft', 'UpdateTicket', 'ChangeTicketOverrides', 'ResumeTicket') OR
             (command_tag = 'ResolveNativeAction' AND action_resolution IN ('Resume', 'Approve', 'Reject')) THEN
         priority := 'Ordinary'; admission_class := 'Ordinary';
       ELSE
         RETURN QUERY SELECT 'InvalidCommand'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         RETURN;
       END IF;

       SELECT p.lifecycle, p.lifecycle_generation INTO STRICT project_lifecycle, project_generation
         FROM project p WHERE p.tenant=in_tenant AND p.project=in_project FOR UPDATE;

       SELECT o.operation, d.ordinal, d.state, o.authority_kind, o.admission,
              d.lifecycle_generation, offered.payload_digest AS offered_payload, o.payload_digest
         INTO existing
         FROM unnest(in_retained_key_digests, in_retained_payload_digests)
              AS offered(key_digest, payload_digest)
         JOIN operation o ON o.tenant=in_tenant AND o.project=in_project
              AND o.authority_kind=in_authority_kind AND o.key_digest=offered.key_digest
         JOIN decision_input d ON d.tenant=o.tenant AND d.project=o.project
              AND d.input_kind='Operation' AND d.input_id=o.operation
         ORDER BY (o.payload_digest = offered.payload_digest) DESC
         LIMIT 1;
       IF FOUND THEN
         IF existing.payload_digest IS DISTINCT FROM existing.offered_payload THEN
           RETURN QUERY SELECT 'IdempotencyConflict'::text, NULL::text, NULL::bigint,
             NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         ELSE
           RETURN QUERY SELECT 'Original'::text, existing.operation::text,
             existing.ordinal::bigint, existing.state::text, existing.authority_kind::text,
             existing.admission::text, existing.lifecycle_generation::bigint, NULL::text;
         END IF;
         RETURN;
       END IF;

       IF command_tag='ResolveNativeAction' AND NOT EXISTS (
         SELECT 1 FROM native_action a JOIN native_action_resolution r
           USING (tenant, project, action)
          WHERE a.tenant=in_tenant AND a.project=in_project AND a.action=action_id
            AND a.state='Open' AND a.authorizing_seq=authorizing_sequence
            AND r.resolution=action_resolution FOR UPDATE OF a)
       THEN
         RETURN QUERY SELECT 'InvalidCommand'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         RETURN;
       END IF;
       IF command_tag='ChangeTicketOverrides' AND NOT EXISTS (
         SELECT 1 FROM native_action a
          WHERE a.tenant=in_tenant AND a.project=in_project AND a.action=action_id
            AND a.state='Open' AND a.authorizing_seq=authorizing_sequence
            AND a.kind='TicketEscalation'
            AND a.ticket=(command_value->>'ticket')::bigint FOR UPDATE OF a)
       THEN
         RETURN QUERY SELECT 'InvalidCommand'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         RETURN;
       END IF;
       IF command_tag IN ('ReleaseDraft', 'UpdateTicket') AND NOT EXISTS (
         SELECT 1 FROM draft_revision r
          WHERE r.tenant=in_tenant AND r.project=in_project
            AND r.ticket=(command_value->>'ticket')::bigint
            AND r.authoring_version=(command_value->>'authoringVersion')::bigint
            AND r.configuration_revision=command_value->>'configurationRevision')
       THEN
         RETURN QUERY SELECT 'InvalidCommand'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         RETURN;
       END IF;

       SELECT count(*), count(*) FILTER (WHERE d.base_priority='Ordinary')
         INTO pending_total, pending_ordinary FROM decision_input d
        WHERE d.tenant=in_tenant AND d.project=in_project AND d.state='Pending';
       IF pending_total >= in_hard_limit THEN
         RETURN QUERY SELECT 'Unavailable'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         RETURN;
       END IF;
       IF priority='Ordinary' AND pending_ordinary >= in_ordinary_soft_limit THEN
         RETURN QUERY SELECT 'Backpressure'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, NULL::text;
         RETURN;
       END IF;
       IF NOT (project_lifecycle = 'Active' OR
          (admission_class = 'CorrectnessReducing' AND
           project_lifecycle IN ('Suspended', 'IntegrityBlocked', 'Deleting'))) THEN
         RETURN QUERY SELECT 'NotAdmitted'::text, NULL::text, NULL::bigint,
           NULL::text, NULL::text, NULL::text, NULL::bigint, project_lifecycle;
         RETURN;
       END IF;

       UPDATE project p SET ingress_next=p.ingress_next+1
        WHERE p.tenant=in_tenant AND p.project=in_project
        RETURNING p.ingress_next-1 INTO next_ordinal;
       INSERT INTO operation
         (tenant, project, operation, authority_kind, authority_subject, admission,
          key_version, key_digest, payload_digest, command, command_tag, via_session, via_token, via_token_name)
       VALUES (in_tenant, in_project, in_operation, in_authority_kind, in_authority_subject,
          admission_class, in_key_version, in_key_digest, in_payload_digest, in_command, command_tag,
          in_via_session, in_via_token, in_via_token_name);
       INSERT INTO decision_input (tenant, project, ordinal, input_kind, input_id, base_priority, lifecycle_generation)
       VALUES (in_tenant, in_project, next_ordinal, 'Operation', in_operation, priority, project_generation);
       INSERT INTO project_readiness (tenant, project, ready, generation)
       VALUES (in_tenant, in_project, true, 1)
       ON CONFLICT (tenant, project) DO UPDATE
         SET ready=true, generation=project_readiness.generation+1;
       RETURN QUERY SELECT 'Accepted'::text, in_operation, next_ordinal, 'Pending'::text,
         in_authority_kind, admission_class, project_generation, NULL::text;
     END $_$;


ALTER FUNCTION public.accept_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text, in_key_version text, in_key_digest text, in_payload_digest text, in_retained_key_digests text[], in_retained_payload_digests text[], in_command text, in_ordinary_soft_limit bigint, in_hard_limit bigint, in_via_session text, in_via_token text, in_via_token_name text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.advance_thread_wake_cursor(in_sequence bigint) RETURNS bigint
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       UPDATE thread_wake_cursor
          SET sequence=greatest(sequence,coalesce(in_sequence,0))
        WHERE singleton
        RETURNING sequence
     $$;


ALTER FUNCTION public.advance_thread_wake_cursor(in_sequence bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_credential_holds(in_principal text, in_agent text) RETURNS TABLE(credential text, reason text, until timestamp with time zone)
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT u.credential, u.usage_window, u.resets_at
           FROM agent_account_usage u
          CROSS JOIN agent_account_settings(in_principal,in_agent) t
          WHERE u.principal=in_principal AND u.agent=in_agent
            AND u.resets_at>now()
            AND u.utilization>=(CASE u.usage_window
                                  WHEN 'five_hour' THEN t.five_hour_percent
                                  WHEN 'seven_day' THEN t.seven_day_percent
                                END)::double precision/100
         UNION ALL
         SELECT l.credential, 'limit', COALESCE(l.resets_at,l.observed_at+interval '1 hour')
           FROM agent_account_limit l
          WHERE l.principal=in_principal AND l.agent=in_agent
            AND COALESCE(l.resets_at,l.observed_at+interval '1 hour')>now()
            AND NOT EXISTS(SELECT 1 FROM agent_account_usage u
                            WHERE u.principal=l.principal AND u.agent=l.agent
                              AND u.credential=l.credential
                              AND u.observed_at>l.observed_at)
         UNION ALL
         SELECT o.credential, 'off',
                now()+make_interval(secs=>2592000)
           FROM agent_account_credential_off o
          WHERE o.principal=in_principal AND o.agent=in_agent
       $$;


ALTER FUNCTION public.agent_account_credential_holds(in_principal text, in_agent text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_credential_kept(in_principal text, in_agent text, in_credential text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         DECLARE named text := COALESCE(in_credential,
           CASE in_agent WHEN 'Claude' THEN 'claude' WHEN 'Codex' THEN 'codex' END);
         BEGIN
           PERFORM pg_advisory_xact_lock(hashtextextended(
             'agent-account-credential:' || in_principal || '/' || in_agent, 0));
           WITH held AS (
             SELECT k.credential, max(k.observed_at) AS observed_at
               FROM (SELECT u.credential, u.observed_at FROM agent_account_usage u
                      WHERE u.principal=in_principal AND u.agent=in_agent
                     UNION ALL
                     SELECT l.credential, l.observed_at FROM agent_account_limit l
                      WHERE l.principal=in_principal AND l.agent=in_agent) k
              GROUP BY k.credential),
           evicted AS (
             SELECT h.credential FROM held h
              WHERE NOT EXISTS(SELECT 1 FROM held n WHERE n.credential=named)
              ORDER BY h.observed_at, h.credential
              LIMIT greatest((SELECT count(*) FROM held)
                             - 15, 0)),
           readings AS (
             DELETE FROM agent_account_usage u USING evicted e
              WHERE u.principal=in_principal AND u.agent=in_agent
                AND u.credential=e.credential)
           DELETE FROM agent_account_limit l USING evicted e
            WHERE l.principal=in_principal AND l.agent=in_agent
              AND l.credential=e.credential;
           RETURN named;
         END $$;


ALTER FUNCTION public.agent_account_credential_kept(in_principal text, in_agent text, in_credential text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_credential_pause(in_principal text, in_agent text) RETURNS TABLE(credential text, paused_until timestamp with time zone, reasons text[])
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         WITH holding AS (
           SELECT h.credential, h.reason, h.until
             FROM agent_account_credential_holds(in_principal,in_agent) h)
         SELECT h.credential, max(h.until), array_agg(h.reason ORDER BY h.reason)
           FROM holding h
          WHERE h.reason='off'
             OR NOT EXISTS(SELECT 1 FROM holding o
                            WHERE o.credential=h.credential AND o.reason='off')
          GROUP BY h.credential
          ORDER BY h.credential
       $$;


ALTER FUNCTION public.agent_account_credential_pause(in_principal text, in_agent text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_credential_standing(in_principal text) RETURNS TABLE(agent text, credential text, five_hour_utilization double precision, five_hour_resets_at timestamp with time zone, five_hour_observed_at timestamp with time zone, seven_day_utilization double precision, seven_day_resets_at timestamp with time zone, seven_day_observed_at timestamp with time zone, paused_until timestamp with time zone, reasons text[], admitted_by_press boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH held AS (
         SELECT u.agent, u.credential FROM agent_account_usage u
          WHERE u.principal = in_principal
         UNION
         SELECT l.agent, l.credential FROM agent_account_limit l
          WHERE l.principal = in_principal
         UNION
         SELECT o.agent, o.credential FROM agent_account_credential_off o
          WHERE o.principal = in_principal)
       SELECT h.agent, h.credential,
              f.utilization, f.resets_at, f.observed_at,
              w.utilization, w.resets_at, w.observed_at,
              p.paused_until, p.reasons, p.admitted_by_press
         FROM held h
         JOIN (VALUES (1, 'Claude'), (2, 'Codex')) k(position, agent) ON k.agent = h.agent
        CROSS JOIN LATERAL agent_account_named_pause(in_principal, h.agent, ARRAY[h.credential]) p
         LEFT JOIN agent_account_usage f
           ON f.principal = in_principal AND f.agent = h.agent
          AND f.credential = h.credential AND f.usage_window = 'five_hour'
         LEFT JOIN agent_account_usage w
           ON w.principal = in_principal AND w.agent = h.agent
          AND w.credential = h.credential AND w.usage_window = 'seven_day'
        ORDER BY k.position, h.credential COLLATE "C"
     $$;


ALTER FUNCTION public.agent_account_credential_standing(in_principal text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_named_credential_pauses(in_principal text, in_agent text, in_credentials text[]) RETURNS TABLE(credential text, paused_until timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT c.credential, c.paused_until
           FROM agent_account_credential_pause(in_principal,in_agent) c
          WHERE c.credential=ANY(in_credentials)
          ORDER BY c.credential
       $$;


ALTER FUNCTION public.agent_account_named_credential_pauses(in_principal text, in_agent text, in_credentials text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_named_pause(in_principal text, in_agent text, in_credentials text[]) RETURNS TABLE(paused_until timestamp with time zone, reasons text[], admitted_by_press boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         WITH given AS (
           SELECT DISTINCT n.credential FROM unnest(in_credentials) n(credential)),
         held AS (
           SELECT c.credential, c.paused_until, c.reasons
             FROM agent_account_credential_pause(in_principal,in_agent) c
             JOIN given g ON g.credential=c.credential),
         paused AS (
           SELECT h.* FROM held h
            WHERE EXISTS(SELECT 1 FROM given)
              AND NOT EXISTS(SELECT 1 FROM given g
                              WHERE NOT EXISTS(SELECT 1 FROM held n
                                                WHERE n.credential=g.credential))),
         holding AS (
           SELECT DISTINCT r.reason FROM paused h CROSS JOIN LATERAL unnest(h.reasons) r(reason)),
         limited AS (
           SELECT max(l.observed_at) AS observed_at
             FROM paused h
             JOIN agent_account_limit l
               ON l.principal=in_principal AND l.agent=in_agent
              AND l.credential=h.credential
            WHERE 'limit'=ANY(h.reasons))
         SELECT COALESCE((SELECT min(h.paused_until) FROM paused h
                           WHERE h.reasons<>'{off}'::text[]),
                         (SELECT min(h.paused_until) FROM paused h)),
                (SELECT COALESCE(array_agg(r.reason ORDER BY r.reason),'{}'::text[])
                   FROM holding r),
                COALESCE((SELECT bool_and(r.reason='limit') FROM holding r
                           WHERE r.reason<>'off'),false)
                  AND EXISTS(SELECT 1 FROM agent_account_press p
                              CROSS JOIN limited m
                              WHERE p.principal=in_principal AND p.agent=in_agent
                                AND p.spent_at IS NULL
                                AND p.pressed_at>m.observed_at)
       $$;


ALTER FUNCTION public.agent_account_named_pause(in_principal text, in_agent text, in_credentials text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_pause(in_principal text, in_agent text) RETURNS TABLE(paused_until timestamp with time zone, reasons text[], admitted_by_press boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT h.paused_until, h.reasons, h.admitted_by_press
           FROM agent_account_pause_holding(in_principal,in_agent) h
       $$;


ALTER FUNCTION public.agent_account_pause(in_principal text, in_agent text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_pause_holding(in_principal text, in_agent text) RETURNS TABLE(paused_until timestamp with time zone, reasons text[], admitted_by_press boolean, credentials text[])
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         WITH live AS (
           SELECT r.credentials_named->in_agent AS named
             FROM personal_runner r
            WHERE r.owner=in_principal AND r.last_polled_at>now()-make_interval(secs=>120)
           UNION ALL
           SELECT h.credentials_named->in_agent
             FROM chat_host h
            WHERE h.owner=in_principal AND h.last_polled_at>now()-make_interval(secs=>120)),
         given AS (
           SELECT ARRAY(SELECT DISTINCT n.credential
                          FROM live l
                         CROSS JOIN LATERAL jsonb_array_elements_text(l.named) n(credential)
                         WHERE l.named IS NOT NULL) AS credentials),
         paused AS (
           SELECT c.credential
             FROM agent_account_credential_pause(in_principal,in_agent) c),
         held AS (
           SELECT h.credential, max(h.until) AS paused_until,
                  array_agg(h.reason ORDER BY h.reason) AS reasons
             FROM agent_account_credential_holds(in_principal,in_agent) h
            WHERE h.reason<>'off'
            GROUP BY h.credential),
         counted AS (
           SELECT p.credential FROM paused p CROSS JOIN given g
            WHERE cardinality(g.credentials)>0 AND p.credential=ANY(g.credentials)
           UNION ALL
           SELECT h.credential FROM held h CROSS JOIN given g
            WHERE cardinality(g.credentials)=0),
         holding AS (
           SELECT DISTINCT r.reason FROM held h CROSS JOIN LATERAL unnest(h.reasons) r(reason)),
         limited AS (
           SELECT max(l.observed_at) AS observed_at
             FROM held h
             JOIN agent_account_limit l
               ON l.principal=in_principal AND l.agent=in_agent
              AND l.credential=h.credential
            WHERE 'limit'=ANY(h.reasons)),
         answered AS (
           SELECT n.paused_until, n.reasons, n.admitted_by_press
             FROM given g
            CROSS JOIN LATERAL agent_account_named_pause(in_principal,in_agent,g.credentials) n
            WHERE cardinality(g.credentials)>0
           UNION ALL
           SELECT (SELECT max(h.paused_until) FROM held h),
                  (SELECT COALESCE(array_agg(r.reason ORDER BY r.reason),'{}'::text[])
                     FROM holding r),
                  COALESCE((SELECT bool_and(r.reason='limit') FROM holding r),false)
                    AND EXISTS(SELECT 1 FROM agent_account_press p
                                CROSS JOIN limited m
                                WHERE p.principal=in_principal AND p.agent=in_agent
                                  AND p.spent_at IS NULL
                                  AND p.pressed_at>m.observed_at)
             FROM given g
            WHERE cardinality(g.credentials)=0)
         SELECT a.paused_until, a.reasons, a.admitted_by_press,
                CASE WHEN a.paused_until IS NULL THEN '{}'::text[]
                     ELSE ARRAY(SELECT c.credential FROM counted c
                                 ORDER BY c.credential COLLATE "C") END
           FROM answered a
       $$;


ALTER FUNCTION public.agent_account_pause_holding(in_principal text, in_agent text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_session_paused(in_principal text, in_kind text, in_credentials text[]) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT CASE WHEN in_kind='Lead' THEN true
                     WHEN in_kind IN ('Thread','Inquiry')
                       THEN t.pauses_threads OR held.reasons='{off}'::text[]
                     ELSE false END
                AND held.paused_until IS NOT NULL
           FROM agent_account_settings(in_principal,'Claude') t
          CROSS JOIN (SELECT h.paused_until, h.reasons
             FROM agent_account_pause(in_principal,'Claude') h
            WHERE COALESCE(cardinality(in_credentials),0)=0
           UNION ALL
           SELECT h.paused_until, h.reasons
             FROM agent_account_named_pause(in_principal,'Claude',in_credentials) h
            WHERE COALESCE(cardinality(in_credentials),0)>0) held
       $$;


ALTER FUNCTION public.agent_account_session_paused(in_principal text, in_kind text, in_credentials text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_settings(in_principal text, in_agent text) RETURNS TABLE(five_hour_percent smallint, seven_day_percent smallint, pauses_threads boolean)
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT COALESCE(s.five_hour_percent,80::smallint),
                COALESCE(s.seven_day_percent,90::smallint),
                COALESCE(s.pauses_threads,false)
           FROM (SELECT 1) one
           LEFT JOIN agent_account_setting s
             ON s.principal=in_principal AND s.agent=in_agent
       $$;


ALTER FUNCTION public.agent_account_settings(in_principal text, in_agent text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_account_standing(in_principal text) RETURNS TABLE(agent text, five_hour_percent smallint, seven_day_percent smallint, pauses_threads boolean, five_hour_utilization double precision, five_hour_resets_at timestamp with time zone, five_hour_observed_at timestamp with time zone, seven_day_utilization double precision, seven_day_resets_at timestamp with time zone, seven_day_observed_at timestamp with time zone, limit_window text, limit_resets_at timestamp with time zone, limit_observed_at timestamp with time zone, paused_until timestamp with time zone, reasons text[], admitted_by_press boolean, pause_credentials text[])
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT k.agent, t.five_hour_percent, t.seven_day_percent, t.pauses_threads,
              f.utilization, f.resets_at, f.observed_at,
              w.utilization, w.resets_at, w.observed_at,
              l.usage_window, l.resets_at, l.observed_at,
              h.paused_until, h.reasons, h.admitted_by_press, h.credentials
         FROM (VALUES (1, 'Claude'), (2, 'Codex')) k(position, agent)
        CROSS JOIN LATERAL agent_account_settings(in_principal, k.agent) t
        CROSS JOIN LATERAL agent_account_pause_holding(in_principal, k.agent) h
         LEFT JOIN LATERAL (
           SELECT u.utilization, u.resets_at, u.observed_at FROM agent_account_usage u
            WHERE u.principal = in_principal AND u.agent = k.agent
              AND u.usage_window = 'five_hour'
            ORDER BY u.observed_at DESC, u.credential
            LIMIT 1) f ON true
         LEFT JOIN LATERAL (
           SELECT u.utilization, u.resets_at, u.observed_at FROM agent_account_usage u
            WHERE u.principal = in_principal AND u.agent = k.agent
              AND u.usage_window = 'seven_day'
            ORDER BY u.observed_at DESC, u.credential
            LIMIT 1) w ON true
         LEFT JOIN LATERAL (
           SELECT n.usage_window, n.resets_at, n.observed_at FROM agent_account_limit n
            WHERE n.principal = in_principal AND n.agent = k.agent
            ORDER BY n.observed_at DESC, n.credential
            LIMIT 1) l ON true
        ORDER BY k.position
     $$;


ALTER FUNCTION public.agent_account_standing(in_principal text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.agent_session_is_written_once() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       IF (NEW.tenant,NEW.project,NEW.session,NEW.kind,NEW.principal,
           NEW.credential_slot,NEW.account,NEW.cluster,NEW.opened_at,NEW.open_key,
           NEW.scope)
          IS DISTINCT FROM
          (OLD.tenant,OLD.project,OLD.session,OLD.kind,OLD.principal,
           OLD.credential_slot,OLD.account,OLD.cluster,OLD.opened_at,OLD.open_key,
           OLD.scope) THEN
         RAISE EXCEPTION 'session % would change what it was opened as', OLD.session
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF OLD.agent_reference IS NOT NULL
          AND NEW.agent_reference IS DISTINCT FROM OLD.agent_reference THEN
         RAISE EXCEPTION
           'session % already runs under a runtime session, and a second is a second transcript',
           OLD.session USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF OLD.state = 'Closed' AND NEW.state <> 'Closed' THEN
         RAISE EXCEPTION 'session % is closed, and a closed session takes no more turns',
           OLD.session USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF NEW.turn_next < OLD.turn_next OR NEW.attempt_next < OLD.attempt_next THEN
         RAISE EXCEPTION 'session % would reuse an ordinal or an attempt number', OLD.session
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       RETURN NEW;
     END $$;`,
  `CREATE FUNCTION public.answer_evaluation_approval(in_tenant text, in_project text, in_operation text, in_manifest text, in_completion text, in_authority_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE answer jsonb; person text; asked record; verdict text;
         report text; result_digest text; ordinal bigint; submitted text;
       BEGIN
         SELECT o.command::jsonb, o.authority_subject INTO answer, person
           FROM operation o
          WHERE o.tenant = in_tenant AND o.project = in_project
            AND o.operation = in_operation
            AND o.command_tag = 'ResolveNativeAction';
         IF NOT FOUND OR answer->>'resolution' NOT IN ('Approve', 'Reject') THEN
           RAISE EXCEPTION 'operation % is no answer to an evaluation approval', in_operation
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         SELECT e.execution, e.ticket, e.task, e.status, e.requirement_value,
                q.effect_position, q.request INTO asked
           FROM native_action a
           JOIN execution e
             ON e.tenant = a.tenant AND e.project = a.project AND e.execution = a.execution
           JOIN execution_request q
             ON q.tenant = e.tenant AND q.project = e.project AND q.request = e.source_request
          WHERE a.tenant = in_tenant AND a.project = in_project
            AND a.action = answer->>'action' AND a.kind = 'EvaluationApproval'
          FOR UPDATE OF e;
         IF NOT FOUND THEN
           RAISE EXCEPTION 'approval % stands for no execution', answer->>'action'
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         UPDATE native_action
            SET state = 'Resolved', resolution = answer->>'resolution',
                answered_by = person, answered_at = now(),
                feedback = answer->>'feedback'
          WHERE tenant = in_tenant AND project = in_project
            AND action = answer->>'action' AND state = 'Open'
            AND authorizing_seq = (answer->>'authorizingSeq')::bigint;
         IF NOT FOUND THEN
           RETURN 'Withdrawn';
         END IF;
         IF asked.status <> 'Queued' OR asked.requirement_value IS NOT NULL THEN
           RAISE EXCEPTION 'approval % was open for an execution no longer awaiting it', answer->>'action'
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         verdict := CASE WHEN answer->>'resolution' = 'Approve' THEN 'Pass' ELSE 'Fail' END;
         report := CASE WHEN verdict = 'Pass' THEN 'Approved by ' ELSE 'Rejected by ' END
           || person || coalesce(': ' || (answer->>'feedback'), '.');
         result_digest := encode(sha256(convert_to(
           concat_ws(':', 'chuggy:approval-result:v1',
             length(in_tenant), in_tenant, length(in_project), in_project,
             length(asked.execution), asked.execution,
             length(answer->>'action'), answer->>'action',
             length(in_manifest), in_manifest, verdict,
             length(report), report), 'UTF8')), 'hex');
         UPDATE project p SET manifest_next = p.manifest_next + 1
          WHERE p.tenant = in_tenant AND p.project = in_project
          RETURNING p.manifest_next - 1 INTO ordinal;
         INSERT INTO execution_result
           (tenant, project, manifest, execution, attempt, action, manifest_ordinal,
            schema_version, digest, verdict)
         VALUES (in_tenant, in_project, in_manifest, asked.execution, NULL,
            answer->>'action', ordinal, 3, result_digest, verdict);
         INSERT INTO execution_result_report (tenant, project, manifest, report)
         VALUES (in_tenant, in_project, in_manifest, report);
         SELECT s.result INTO submitted FROM submit_task_completion(
           in_tenant, in_project, asked.execution, asked.ticket, asked.task,
           asked.effect_position,
           CASE WHEN verdict = 'Pass' THEN 'Passed' ELSE 'Failed' END,
           in_manifest, result_digest, NULL, in_completion,
           in_authority_subject) s;
         IF submitted IS DISTINCT FROM 'Submitted' THEN
           RAISE EXCEPTION 'the completion boundary answered an approval''s verdict %', submitted
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         PERFORM 1 FROM execution_request q
          WHERE q.tenant = in_tenant AND q.project = in_project
            AND q.request = asked.request
          FOR UPDATE SKIP LOCKED;
         IF FOUND THEN
           UPDATE execution_request q SET state = 'Fulfilled'
            WHERE q.tenant = in_tenant AND q.project = in_project
              AND q.request = asked.request AND q.state = 'Registered'
              AND NOT EXISTS (SELECT 1 FROM execution e
                               WHERE e.tenant = q.tenant AND e.project = q.project
                                 AND e.source_request = q.request
                                 AND e.status NOT IN ('Terminal', 'Cancelled'));
         END IF;
         RETURN 'Answered';
       END $$;


ALTER FUNCTION public.answer_evaluation_approval(in_tenant text, in_project text, in_operation text, in_manifest text, in_completion text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.answer_session_turn(in_secret_digest text, in_generation bigint, in_turn text, in_result text, in_batch_first bigint, in_batch_last bigint, in_model text, in_tokens bigint, in_cost_micros bigint, in_duration_ms bigint, in_tools text[], in_readings jsonb) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
     DECLARE bound record; stored record;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN 'Fenced'; END IF;
       IF in_result IS NULL OR length(in_result)>65536
          OR (in_batch_first IS NULL)<>(in_batch_last IS NULL)
          OR coalesce(in_batch_first,1)>coalesce(in_batch_last,1)
          OR coalesce(in_batch_first,1) NOT BETWEEN 1 AND 65536
          OR coalesce(in_batch_last,1) NOT BETWEEN 1 AND 65536
          OR array_position(in_tools,NULL) IS NOT NULL
          OR EXISTS(SELECT 1 FROM unnest(coalesce(in_tools,'{}'::text[])) named
                     WHERE length(named) NOT BETWEEN 1
                           AND 128)
          OR (in_readings IS NOT NULL
              AND (jsonb_typeof(in_readings) IS DISTINCT FROM 'array'
                   OR jsonb_array_length(in_readings) NOT BETWEEN 1 AND 8
                   OR EXISTS(SELECT 1 FROM jsonb_array_elements(in_readings) x(offered)
                              WHERE jsonb_typeof(offered) IS DISTINCT FROM 'object'
                  OR coalesce(offered->>'cause','') NOT IN ('Compaction','End')
                  OR (offered ? 'compaction'
                      AND (offered->>'cause' <> 'Compaction'
                           OR jsonb_typeof(offered->'compaction') IS DISTINCT FROM 'object'
                           OR coalesce(offered->'compaction'->>'trigger','') NOT IN ('Auto','Manual')
                           OR NOT (jsonb_typeof(offered->'compaction'->'tokensBefore') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->'compaction'->>'tokensBefore','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->'compaction'->>'tokensBefore','') ~ '^[0-9]+$'
               THEN (offered->'compaction'->>'tokensBefore')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991)
                           OR (offered->'compaction' ? 'tokensAfter'
                               AND NOT (jsonb_typeof(offered->'compaction'->'tokensAfter') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->'compaction'->>'tokensAfter','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->'compaction'->>'tokensAfter','') ~ '^[0-9]+$'
               THEN (offered->'compaction'->>'tokensAfter')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991))))
                  OR (offered ? 'window'
                      AND (jsonb_typeof(offered->'window') IS DISTINCT FROM 'object'
                           OR octet_length((offered->'window')::text) > 4194304))))) THEN
         RETURN 'Conflict';
       END IF;
       SELECT t.state,t.attempt,t.claim_generation,t.result,t.batch_first,
              t.batch_last,t.failure,t.ordinal
         INTO stored FROM session_turn t
        WHERE t.tenant=bound.tenant AND t.project=bound.project
          AND t.session=bound.session AND t.turn=in_turn FOR UPDATE;
       IF NOT FOUND THEN RETURN 'Conflict'; END IF;
       IF stored.state='Abandoned' AND stored.failure='TurnStopped' THEN
         UPDATE session_attempt a SET idle_since=now()
          WHERE a.attempt=bound.attempt AND a.idle_since IS NULL
            AND NOT EXISTS(SELECT 1 FROM session_turn h
                            WHERE h.tenant=bound.tenant AND h.project=bound.project
                              AND h.session=bound.session AND h.state='Claimed');
         RETURN 'Stopped';
       END IF;
       IF stored.state='Answered' THEN
         RETURN CASE WHEN stored.result=in_result
                      AND stored.batch_first IS NOT DISTINCT FROM in_batch_first
                      AND stored.batch_last IS NOT DISTINCT FROM in_batch_last
                     THEN 'AlreadyAnswered' ELSE 'Conflict' END;
       END IF;
       IF stored.state<>'Claimed' OR stored.attempt<>bound.attempt
          OR stored.claim_generation<>in_generation THEN
         RETURN 'Conflict';
       END IF;
       UPDATE session_turn t
          SET state='Answered',result=in_result,batch_first=in_batch_first,
              batch_last=in_batch_last,attempt=NULL,claim_generation=NULL,
              claimed_at=NULL,ended_at=now(),
              model=in_model,tokens=in_tokens,cost_micros=in_cost_micros,
              duration_ms=in_duration_ms,tools=in_tools
        WHERE t.tenant=bound.tenant AND t.project=bound.project
          AND t.session=bound.session AND t.turn=in_turn;
       INSERT INTO session_turn_context
           (tenant,project,session,turn_ordinal,reading,cause,
            compaction_trigger,compaction_tokens_before,compaction_tokens_after,context_window)
         SELECT bound.tenant,bound.project,bound.session,stored.ordinal,
                x.reading,offered->>'cause',offered->'compaction'->>'trigger',
                (offered->'compaction'->>'tokensBefore')::bigint,
                (offered->'compaction'->>'tokensAfter')::bigint,
                offered->'window'
           FROM jsonb_array_elements(coalesce(in_readings,'[]'::jsonb))
                WITH ORDINALITY x(offered,reading);
       UPDATE session_attempt a SET idle_since=now() WHERE a.attempt=bound.attempt;
       RETURN 'Answered';
     END $_$;


ALTER FUNCTION public.answer_session_turn(in_secret_digest text, in_generation bigint, in_turn text, in_result text, in_batch_first bigint, in_batch_last bigint, in_model text, in_tokens bigint, in_cost_micros bigint, in_duration_ms bigint, in_tools text[], in_readings jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.append_project_change(in_tenant text, in_project text, in_kind text, in_resource text) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       RETURN append_project_change(
         in_tenant,in_project,in_kind,in_resource,(CASE in_kind
    WHEN 'Draft' THEN
      (SELECT 'DraftDeleted' FROM draft d
        WHERE d.tenant=in_tenant AND d.project=in_project
          AND d.ticket::text=in_resource AND d.state='Deleted')
    WHEN 'Ticket' THEN
      (SELECT CASE p.phase WHEN 'Escalated' THEN 'TicketEscalated'
                           WHEN 'Done' THEN 'TicketCompleted'
                           WHEN 'Revoked' THEN 'TicketAbandoned' END
         FROM ticket_projection p
        WHERE p.tenant=in_tenant AND p.project=in_project
          AND p.ticket::text=in_resource)
  END)::text);
     END $$;


ALTER FUNCTION public.append_project_change(in_tenant text, in_project text, in_kind text, in_resource text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.append_project_change(in_tenant text, in_project text, in_kind text, in_resource text, in_wake_reason text) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE appended bigint;
     BEGIN
       INSERT INTO project_change (tenant,project,kind,resource,wake_reason)
       VALUES (in_tenant,in_project,in_kind,in_resource,in_wake_reason)
       RETURNING sequence INTO appended;
       PERFORM pg_notify('chuggy_project_change','');
       RETURN appended;
     END $$;


ALTER FUNCTION public.append_project_change(in_tenant text, in_project text, in_kind text, in_resource text, in_wake_reason text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.authenticate_session_bearer(in_secret_digest text) RETURNS TABLE(tenant text, project text, session text, kind text, principal text, scope text, capabilities text[])
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.tenant,a.project,a.session,s.kind,s.principal,s.scope,
              CASE WHEN a.host_capabilities IS NULL THEN s.capabilities
               ELSE ARRAY(SELECT c FROM unnest(s.capabilities) WITH ORDINALITY r(c,o)
                           WHERE c=ANY(a.host_capabilities) ORDER BY o) END
         FROM session_attempt a
         JOIN agent_session s ON s.tenant=a.tenant AND s.project=a.project
                             AND s.session=a.session
        WHERE a.bearer_secret_digest=in_secret_digest
          AND a.state IN ('Placing','Running') AND s.state='Open'
          AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1)
     $$;


ALTER FUNCTION public.authenticate_session_bearer(in_secret_digest text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.bind_project_repository(in_tenant text, in_project text, in_repository text, in_recovery_epoch text, in_operation text, in_authority_kind text, in_authority_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
   DECLARE existing project_repository_bind_operation%ROWTYPE;
           standing project_repository%ROWTYPE;
           current_epoch text;
           accepted text;
   BEGIN
     PERFORM pg_advisory_xact_lock(hashtextextended('operation:'||in_operation,0));
     SELECT * INTO existing FROM project_repository_bind_operation
      WHERE operation=in_operation;
     IF FOUND THEN
       IF existing.tenant=in_tenant AND existing.project=in_project
          AND existing.repository=in_repository
          AND existing.recovery_epoch=in_recovery_epoch
          AND existing.authority_kind=in_authority_kind
          AND existing.authority_subject=in_authority_subject
         THEN RETURN 'AlreadyBound'; END IF;
       RETURN 'OperationConflict';
     END IF;
     PERFORM pg_advisory_xact_lock(hashtextextended('repository:'||in_repository,0));
     PERFORM 1 FROM project WHERE tenant=in_tenant AND project=in_project FOR UPDATE;
     IF NOT FOUND THEN RAISE EXCEPTION USING ERRCODE='foreign_key_violation',
       MESSAGE='repository binding project is absent'; END IF;
     SELECT epoch INTO current_epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1;
     IF current_epoch IS DISTINCT FROM in_recovery_epoch
       THEN RETURN 'RecoveryEpochMismatch'; END IF;
     PERFORM 1 FROM project_repository b
      WHERE b.repository=in_repository AND b.retired_at IS NULL
        AND (b.tenant<>in_tenant OR b.project<>in_project);
     IF FOUND THEN RETURN 'RepositoryBoundElsewhere'; END IF;
     SELECT * INTO standing FROM project_repository b
      WHERE b.tenant=in_tenant AND b.project=in_project
        AND b.repository=in_repository;
     IF NOT FOUND THEN
       INSERT INTO project_repository(tenant,project,repository,recovery_epoch)
         VALUES(in_tenant,in_project,in_repository,in_recovery_epoch);
       accepted := 'Bound';
     ELSIF standing.retired_at IS NULL THEN
       accepted := 'AlreadyBound';
     ELSE
       UPDATE project_repository b SET retired_at=NULL
        WHERE b.tenant=in_tenant AND b.project=in_project
          AND b.repository=in_repository;
       accepted := 'Bound';
     END IF;
     INSERT INTO project_repository_bind_operation
       (operation,tenant,project,repository,recovery_epoch,
        authority_kind,authority_subject,outcome)
       VALUES(in_operation,in_tenant,in_project,in_repository,in_recovery_epoch,
              in_authority_kind,in_authority_subject,accepted);
     RETURN accepted;
   END $$;


ALTER FUNCTION public.bind_project_repository(in_tenant text, in_project text, in_repository text, in_recovery_epoch text, in_operation text, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.bind_session_reference(in_secret_digest text, in_generation bigint, in_reference text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record; held text;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN 'Fenced'; END IF;
       IF in_reference IS NULL
          OR length(in_reference) NOT BETWEEN 1 AND 256 THEN
         RETURN 'Conflict';
       END IF;
       SELECT s.agent_reference INTO held FROM agent_session s
        WHERE s.tenant=bound.tenant AND project=bound.project AND session=bound.session FOR UPDATE;
       IF held IS NULL THEN
         UPDATE agent_session s SET agent_reference=in_reference WHERE s.tenant=bound.tenant AND project=bound.project AND session=bound.session;
         RETURN 'Bound';
       END IF;
       RETURN CASE WHEN held=in_reference THEN 'AlreadyBound' ELSE 'Conflict' END;
     END $$;


ALTER FUNCTION public.bind_session_reference(in_secret_digest text, in_generation bigint, in_reference text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.cancel_pending_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE locked_state text;
     BEGIN
       SELECT state INTO locked_state FROM decision_input
        WHERE tenant=in_tenant AND project=in_project AND input_kind='Operation' AND input_id=in_operation FOR UPDATE;
       IF NOT FOUND THEN RETURN NULL; END IF;
       IF locked_state <> 'Pending' THEN RETURN CASE locked_state WHEN 'Journaled' THEN 'Succeeded' ELSE locked_state END; END IF;
       UPDATE decision_input SET state='Cancelled', terminal_at=now(),
         settled_authority_kind=in_authority_kind, settled_authority_subject=in_authority_subject
        WHERE tenant=in_tenant AND project=in_project AND input_kind='Operation' AND input_id=in_operation;
       PERFORM publish_project_notification(in_tenant,in_project,'Operation',in_operation,NULL,NULL);
       RETURN locked_state;
     END $$;


ALTER FUNCTION public.cancel_pending_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.chat_host_session_assignments(in_tenant text, in_owner text, in_principal text, in_assignments text[]) RETURNS SETOF text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.assignment FROM session_attempt a
        WHERE a.tenant=in_tenant AND a.holder_kind='ChatHost' AND a.pool=in_owner
          AND a.pool_principal=in_principal AND a.assignment=ANY(in_assignments)
     $$;


ALTER FUNCTION public.chat_host_session_assignments(in_tenant text, in_owner text, in_principal text, in_assignments text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.chat_host_session_attempt_held(in_tenant text, in_owner text, in_principal text, in_assignment text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT EXISTS(SELECT 1
                       FROM chat_host_session_attempt_holding(in_tenant,in_owner,in_principal) h
                      WHERE h.assignment=in_assignment)
     $$;


ALTER FUNCTION public.chat_host_session_attempt_held(in_tenant text, in_owner text, in_principal text, in_assignment text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.chat_host_session_attempt_holding(in_tenant text, in_owner text, in_principal text) RETURNS TABLE(assignment text, project text, session text, attempt text, generation bigint, image text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.assignment,a.project,a.session,a.attempt,a.generation,a.image
         FROM session_attempt a
         JOIN agent_session s ON s.tenant=a.tenant AND s.project=a.project
                             AND s.session=a.session
        WHERE a.tenant=in_tenant AND a.holder_kind='ChatHost' AND a.pool=in_owner
          AND a.pool_principal=in_principal
          AND EXISTS(SELECT 1 FROM chat_host h
                      WHERE h.tenant=a.tenant AND h.owner=in_owner
                        AND h.principal=in_principal)
          AND a.state IN ('Placing','Running')
          AND a.lease_expires_at>now()
          AND a.recovery_epoch=(SELECT r.epoch FROM recovery_epoch r
                                 ORDER BY r.ordinal DESC LIMIT 1)
          AND s.state='Open'
          AND (a.project=member_scope_project(in_owner)
               OR EXISTS(SELECT 1 FROM project p
                          WHERE p.tenant=a.tenant AND p.project=a.project
                            AND p.lifecycle='Active'))
     $$;


ALTER FUNCTION public.chat_host_session_attempt_holding(in_tenant text, in_owner text, in_principal text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.chat_host_session_images(in_tenant text, in_owner text, in_principal text, in_max bigint) RETURNS SETOF text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT DISTINCT h.image
         FROM chat_host_session_attempt_holding(in_tenant,in_owner,in_principal) h
        ORDER BY h.image LIMIT in_max
     $$;


ALTER FUNCTION public.chat_host_session_images(in_tenant text, in_owner text, in_principal text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.chat_host_sessions_awaiting_claim(in_tenant text, in_owner text, in_principal text, in_backoff_secs bigint, in_max bigint, in_member_scope boolean DEFAULT false) RETURNS TABLE(project text, session text, kind text, capabilities text[], agent_reference text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT s.project,s.session,s.kind,s.capabilities,s.agent_reference
         FROM (SELECT s.tenant,s.project,s.session,s.kind,s.capabilities,
                      s.agent_reference,s.state,s.standing,h.credentials_named
                 FROM chat_host h
                 JOIN project p ON p.tenant=h.tenant AND p.lifecycle='Active'
                 JOIN agent_session s ON s.tenant=p.tenant AND s.project=p.project
                                     AND s.principal=h.owner
                WHERE h.tenant=in_tenant AND h.owner=in_owner
                  AND h.principal=in_principal
               UNION ALL
               SELECT s.tenant,s.project,s.session,s.kind,s.capabilities,
                      s.agent_reference,s.state,s.standing,h.credentials_named
                 FROM chat_host h
                 JOIN agent_session s
                   ON s.tenant=h.tenant
                  AND s.project=member_scope_project(h.owner)
                  AND s.principal=h.owner AND s.scope='Member'
                WHERE h.tenant=in_tenant AND h.owner=in_owner
                  AND h.principal=in_principal AND in_member_scope) s
        WHERE s.state='Open' AND s.kind IN ('Thread','Inquiry')
          AND (session_waiting_route(s.tenant,s.project,s.session)='Pool'
               OR (s.standing
                   AND session_waiting_route(s.tenant,s.project,s.session) IS NULL
                   AND EXISTS(SELECT 1 FROM (SELECT a.holder_kind,a.pool,a.pool_principal
                   FROM session_attempt a
                  WHERE a.tenant=s.tenant AND a.project=s.project
                    AND a.session=s.session
                  ORDER BY a.attempt_number DESC LIMIT 1) last
                WHERE last.holder_kind='ChatHost' AND last.pool=in_owner
                  AND last.pool_principal=in_principal)))
          AND NOT agent_account_session_paused(in_owner,s.kind,
                ARRAY(SELECT jsonb_array_elements_text(s.credentials_named->'Claude')))
          AND NOT EXISTS(SELECT 1 FROM session_attempt a
                  WHERE a.tenant=s.tenant AND a.project=s.project
                    AND a.session=s.session
                    AND (a.state IN ('Placing','Running')
                         OR a.ended_at > now() - make_interval(
                              secs => in_backoff_secs::double precision)))
        ORDER BY session_turn_claimable_since(s.tenant,s.project,s.session),
                 s.project,s.session
        LIMIT in_max
     $$;


ALTER FUNCTION public.chat_host_sessions_awaiting_claim(in_tenant text, in_owner text, in_principal text, in_backoff_secs bigint, in_max bigint, in_member_scope boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.chat_host_threads_closed(in_tenant text, in_owner text, in_principal text, in_max bigint) RETURNS TABLE(project text, session text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT s.project,s.session
         FROM chat_host h
         JOIN agent_session s ON s.tenant=h.tenant AND s.principal=h.owner
        WHERE h.tenant=in_tenant AND h.owner=in_owner AND h.principal=in_principal
          AND s.kind='Thread' AND s.state='Closed'
          AND EXISTS(SELECT 1 FROM (SELECT a.holder_kind,a.pool,a.pool_principal
                   FROM session_attempt a
                  WHERE a.tenant=s.tenant AND a.project=s.project
                    AND a.session=s.session
                  ORDER BY a.attempt_number DESC LIMIT 1) last
                WHERE last.holder_kind='ChatHost' AND last.pool=h.owner
                  AND last.pool_principal=h.principal)
        ORDER BY s.closed_at DESC,s.project,s.session
        LIMIT in_max
     $$;


ALTER FUNCTION public.chat_host_threads_closed(in_tenant text, in_owner text, in_principal text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.choose_session_ticket_wakes(in_secret_digest text, in_generation bigint, in_thread text) RETURNS TABLE(verdict text, thread text, host text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record; held text;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'Fenced'::text,NULL::text,NULL::text; RETURN;
       END IF;
       IF bound.kind<>'Thread' THEN
         RETURN QUERY SELECT 'NotThread'::text,NULL::text,NULL::text; RETURN;
       END IF;
       SELECT s.state INTO held FROM agent_session s
        WHERE s.tenant=bound.tenant AND s.project=bound.project
          AND s.session=bound.session
          FOR UPDATE;
       IF held<>'Open' THEN
         RETURN QUERY SELECT 'Fenced'::text,NULL::text,NULL::text; RETURN;
       END IF;
       UPDATE agent_session s SET ticket_wakes=in_thread
        WHERE s.tenant=bound.tenant AND s.project=bound.project
          AND s.session=bound.session
          AND s.ticket_wakes IS DISTINCT FROM in_thread;
       RETURN QUERY SELECT 'Recorded'::text,settings.*
         FROM (SELECT s.ticket_wakes AS thread,h.ticket_wakes AS host
         FROM agent_session s
         LEFT JOIN chat_host h ON h.tenant=s.tenant AND h.owner=s.principal
        WHERE s.tenant=bound.tenant AND s.project=bound.project
          AND s.session=bound.session AND s.kind='Thread') settings;
     END $$;


ALTER FUNCTION public.choose_session_ticket_wakes(in_secret_digest text, in_generation bigint, in_thread text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.claim_session_turn(in_secret_digest text, in_generation bigint) RETURNS TABLE(turn text, ordinal bigint, input_kind text, input text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record; standing record; picked record;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN; END IF;
       SELECT t.turn,t.ordinal,t.input_kind,t.input,t.attempt INTO standing
         FROM session_turn t WHERE t.tenant=bound.tenant AND project=bound.project AND session=bound.session AND t.state='Claimed' FOR UPDATE;
       IF FOUND THEN
         IF standing.attempt=bound.attempt THEN
           RETURN QUERY SELECT standing.turn,standing.ordinal,
                               standing.input_kind,standing.input;
         END IF;
         RETURN;
       END IF;
       SELECT t.turn,t.ordinal,t.input_kind,t.input,t.route INTO picked FROM session_turn t
        WHERE t.tenant=bound.tenant AND project=bound.project AND session=bound.session AND t.state='Queued'
        ORDER BY t.ordinal LIMIT 1 FOR UPDATE;
       IF NOT FOUND THEN RETURN; END IF;
       IF picked.route IS DISTINCT FROM (
            SELECT CASE WHEN a.pool IS NULL THEN 'InCluster' ELSE 'Pool' END
              FROM session_attempt a
             WHERE a.tenant=bound.tenant AND a.project=bound.project
               AND a.session=bound.session AND a.attempt=bound.attempt) THEN
         RETURN;
       END IF;
       UPDATE session_turn t
          SET state='Claimed',attempt=bound.attempt,claim_generation=in_generation,
              claimed_at=now()
        WHERE t.tenant=bound.tenant AND project=bound.project AND session=bound.session AND t.turn=picked.turn;
       UPDATE session_attempt a SET idle_since=NULL WHERE a.attempt=bound.attempt;
       RETURN QUERY SELECT picked.turn,picked.ordinal,picked.input_kind,picked.input;
     END $$;


ALTER FUNCTION public.claim_session_turn(in_secret_digest text, in_generation bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.close_agent_session(in_tenant text, in_project text, in_session text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held text;
     BEGIN
       SELECT s.state INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND project=in_project AND session=in_session FOR UPDATE;
       IF NOT FOUND OR held<>'Open' THEN RETURN false; END IF;
       UPDATE session_turn t
          SET state='Abandoned',failure='SessionClosed',ended_at=now(),
              attempt=NULL,claim_generation=NULL,claimed_at=NULL
        WHERE t.tenant=in_tenant AND project=in_project AND session=in_session AND t.state IN ('Queued','Claimed');
       UPDATE agent_session s SET state='Closed',closed_at=now(),standing=false
        WHERE s.tenant=in_tenant AND project=in_project AND session=in_session;
       RETURN true;
     END $$;


ALTER FUNCTION public.close_agent_session(in_tenant text, in_project text, in_session text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.close_member_thread(in_tenant text, in_project text, in_session text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held text;
     BEGIN
       SELECT s.state INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.session=in_session
          AND s.kind='Thread'
        FOR UPDATE;
       IF NOT FOUND THEN RETURN 'NoThread'; END IF;
       IF held<>'Open' THEN RETURN 'AlreadyClosed'; END IF;
       PERFORM close_agent_session(in_tenant,in_project,in_session);
       RETURN 'Closed';
     END $$;


ALTER FUNCTION public.close_member_thread(in_tenant text, in_project text, in_session text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.command_integer(value jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $_$
     BEGIN
       IF value IS NULL OR jsonb_typeof(value) <> 'number'
          OR value::text !~ '^-?(0|[1-9][0-9]*)$' THEN
         RETURN false;
       END IF;
       RETURN value::text::numeric BETWEEN -9007199254740991 AND 9007199254740991;
     EXCEPTION WHEN numeric_value_out_of_range THEN
       RETURN false;
     END $_$;


ALTER FUNCTION public.command_integer(value jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.command_reference(value jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
       SELECT command_integer(value) AND value > '0'::jsonb
     $$;


ALTER FUNCTION public.command_reference(value jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.command_task_definition(definition jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
       SELECT jsonb_typeof(definition) = 'object'
          AND command_reference(definition->'workload')
          AND command_reference(definition->'inputs')
          AND command_reference(definition->'executionRequirements')
          AND command_reference(definition->'resultContract')
     $$;


ALTER FUNCTION public.command_task_definition(definition jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.commit_permit_concludes_once() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       IF OLD.state = 'Concluded' THEN
         RAISE EXCEPTION 'permit % is already concluded, and a permit is spent once', OLD.permit
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF (NEW.tenant, NEW.project, NEW.permit, NEW.attempt, NEW.recovery_epoch,
           NEW.lifecycle_generation)
          IS DISTINCT FROM
          (OLD.tenant, OLD.project, OLD.permit, OLD.attempt, OLD.recovery_epoch,
           OLD.lifecycle_generation) THEN
         RAISE EXCEPTION 'permit % would change the identity, epoch or generation it was granted under',
           OLD.permit USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       RETURN NEW;
     END $$;


ALTER FUNCTION public.commit_permit_concludes_once() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.configuration_following_candidates(in_tenant text, in_project text, in_repository text, in_commit text, in_authority_subject text, in_after bigint, in_max integer) RETURNS TABLE(ticket bigint, revision bigint, held text, held_canonical text, head text, head_canonical text, brief text, overrides text, selection text, authoring text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH found AS (
         SELECT t.ticket, t.revision, t.configuration_revision AS held,
                c.canonical AS held_canonical, h.revision AS head,
                k.canonical AS head_canonical, d.brief::text AS brief,
                d.overrides::text AS overrides, d.selection::text AS selection,
                r.authoring
           FROM ticket_projection t
           JOIN repository_configuration_provenance p
             ON p.tenant = t.tenant AND p.project = t.project
            AND p.revision = t.configuration_revision
            AND p.repository = in_repository
           JOIN repository_configuration_provenance h
             ON h.tenant = t.tenant AND h.project = t.project
            AND h.repository = in_repository AND h.repository_commit = in_commit
            AND h.name = p.name
           JOIN configuration_revision c
             ON c.tenant = t.tenant AND c.project = t.project
            AND c.revision = t.configuration_revision
           JOIN configuration_revision k
             ON k.tenant = t.tenant AND k.project = t.project
            AND k.revision = h.revision
           JOIN ticket_definition d
             ON d.tenant = t.tenant AND d.project = t.project AND d.ticket = t.ticket
           JOIN draft e
             ON e.tenant = t.tenant AND e.project = t.project AND e.ticket = t.ticket
            AND e.state = 'Released'
           JOIN draft_revision r
             ON r.tenant = e.tenant AND r.project = e.project AND r.ticket = e.ticket
            AND r.authoring_version = e.released_authoring_version
           JOIN draft_revision n
             ON n.tenant = e.tenant AND n.project = e.project AND n.ticket = e.ticket
            AND n.authoring_version = e.authoring_version
          WHERE t.tenant = in_tenant AND t.project = in_project
            AND t.phase = 'Pending' AND t.ticket > in_after
            AND t.configuration_revision <> h.revision
            AND d.brief IS NOT NULL
            AND (e.authoring_version = e.released_authoring_version
                 OR (n.authority_kind = 'Service'
                     AND n.authority_subject = in_authority_subject))
            AND COALESCE(d.selection->>'configuration',
                  (c.canonical::jsonb)->'defaults'->>'configuration',
                  'Pinned') = 'Latest'
          ORDER BY t.ticket
          LIMIT in_max
       )
       SELECT f.ticket, f.revision, f.held,
              CASE WHEN row_number() OVER (PARTITION BY f.held ORDER BY f.ticket) = 1
                   THEN f.held_canonical END,
              f.head,
              CASE WHEN row_number() OVER (PARTITION BY f.head ORDER BY f.ticket) = 1
                   THEN f.head_canonical END,
              f.brief, f.overrides, f.selection, f.authoring
         FROM found f
        ORDER BY f.ticket
     $$;


ALTER FUNCTION public.configuration_following_candidates(in_tenant text, in_project text, in_repository text, in_commit text, in_authority_subject text, in_after bigint, in_max integer) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.create_configuration_revision(in_tenant text, in_project text, in_revision text, in_parent text, in_canonical text, in_digest text, in_kind text, in_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE existing configuration_revision%ROWTYPE; inserted boolean := false;
     BEGIN
       BEGIN
         INSERT INTO configuration_revision
           (tenant,project,revision,parent,canonical,digest,authority_kind,authority_subject)
         VALUES (in_tenant,in_project,in_revision,in_parent,in_canonical,in_digest,in_kind,in_subject)
         ON CONFLICT (tenant,project,revision) DO NOTHING RETURNING true INTO inserted;
       EXCEPTION
         WHEN foreign_key_violation THEN RETURN 'ParentNotFound';
         WHEN unique_violation THEN NULL;
       END;
       IF inserted THEN
         PERFORM publish_project_notification(in_tenant,in_project,'Configuration',in_revision,NULL,NULL);
         RETURN 'Created';
       END IF;
       SELECT * INTO existing FROM configuration_revision
        WHERE tenant=in_tenant AND project=in_project AND revision=in_revision;
       RETURN CASE WHEN existing.canonical=in_canonical AND existing.digest=in_digest
         AND existing.parent IS NOT DISTINCT FROM in_parent THEN 'AlreadyExists' ELSE 'IdentityConflict' END;
     END $$;


ALTER FUNCTION public.create_configuration_revision(in_tenant text, in_project text, in_revision text, in_parent text, in_canonical text, in_digest text, in_kind text, in_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.create_draft(in_tenant text, in_project text, in_configuration text, in_configuration_digest text, in_expected_head bigint, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_origin_session text, in_finalization_kind text DEFAULT NULL::text, in_finalization_policy text DEFAULT NULL::text) RETURNS TABLE(result text, ticket bigint, authoring_version bigint, state text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE minted bigint; kind text; mode text; policy text; target text;
     BEGIN
       IF NOT EXISTS (SELECT 1 FROM configuration_revision WHERE tenant=in_tenant AND project=in_project
            AND revision=in_configuration AND digest=in_configuration_digest)
         THEN RETURN QUERY SELECT 'ConfigurationNotFound',NULL::bigint,NULL::bigint,NULL::text; RETURN; END IF;
       IF in_repository IS NOT NULL AND NOT EXISTS (SELECT 1 FROM project_repository
            WHERE tenant=in_tenant AND project=in_project AND repository=in_repository
              AND retired_at IS NULL)
         THEN RETURN QUERY SELECT 'RepositoryNotBound',NULL::bigint,NULL::bigint,NULL::text; RETURN; END IF;
       IF in_finalization_kind IS NULL
          AND (in_finalization_mode IS NOT NULL OR in_finalization_policy IS NOT NULL) THEN
         RAISE EXCEPTION 'draft finalization: a mode or a policy names the kind it belongs to'
           USING ERRCODE = 'invalid_parameter_value';
       END IF;
       kind := in_finalization_kind; mode := in_finalization_mode; policy := in_finalization_policy;
       IF kind IS NULL THEN
         SELECT b.landing_kind,b.landing_mode,b.landing_policy INTO kind,mode,policy
           FROM project_repository b
          WHERE b.tenant=in_tenant AND b.project=in_project AND b.repository=in_repository;
       END IF;
       IF kind IS NULL THEN kind := 'GitMerge'; mode := 'Push'; policy := 'Direct'; END IF;
       target := in_finalization_target;
       IF (kind = 'PullRequest' OR mode IS NOT DISTINCT FROM 'PullRequestMerge') AND in_branch IS NULL THEN
         RETURN QUERY SELECT 'LandingUnbranched',NULL::bigint,NULL::bigint,NULL::text; RETURN;
       END IF;
       UPDATE project SET ticket_next=ticket_next+1
        WHERE tenant=in_tenant AND project=in_project AND lifecycle='Active' AND head=in_expected_head
        RETURNING ticket_next-1 INTO minted;
       IF minted IS NULL THEN RETURN QUERY SELECT 'Stale',NULL::bigint,NULL::bigint,NULL::text; RETURN; END IF;
       INSERT INTO draft (tenant,project,ticket,authoring_version,state,configuration_revision,origin_session)
         VALUES (in_tenant,in_project,minted,1,'Draft',in_configuration,in_origin_session);
       INSERT INTO draft_revision (tenant,project,ticket,authoring_version,configuration_revision,authoring,overrides,selection,authority_kind,authority_subject)
         VALUES (in_tenant,in_project,minted,1,in_configuration,in_authoring,in_overrides::jsonb,in_selection::jsonb,in_kind,in_subject);
       INSERT INTO draft_brief (tenant,project,ticket,title,intent,branch,finalization_kind,finalization_mode,finalization_target,finalization_policy,repository)
         VALUES (in_tenant,in_project,minted,in_title,in_intent,in_branch,kind,mode,target,policy,in_repository);
       INSERT INTO draft_brief_link (tenant,project,ticket,ordinal,url)
         SELECT in_tenant,in_project,minted,link.ordinal,link.url
           FROM unnest(in_links) WITH ORDINALITY AS link(url,ordinal);
       INSERT INTO draft_brief_image (tenant,project,ticket,ordinal,artifact)
         SELECT in_tenant,in_project,minted,image.ordinal,image.artifact
           FROM unnest(in_images) WITH ORDINALITY AS image(artifact,ordinal);
       INSERT INTO draft_brief_check (tenant,project,ticket,ordinal,command)
         SELECT in_tenant,in_project,minted,line.ordinal,line.command
           FROM unnest(in_checks) WITH ORDINALITY AS line(command,ordinal);
       PERFORM publish_project_notification(in_tenant,in_project,'Draft',minted::text,NULL,1);
       RETURN QUERY SELECT 'Created',minted,1::bigint,'Draft'::text;
     END $$;


ALTER FUNCTION public.create_draft(in_tenant text, in_project text, in_configuration text, in_configuration_digest text, in_expected_head bigint, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_origin_session text, in_finalization_kind text, in_finalization_policy text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.create_draft_in_epic(in_tenant text, in_project text, in_configuration text, in_configuration_digest text, in_expected_head bigint, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_origin_session text, in_finalization_kind text, in_finalization_policy text, in_epic bigint) RETURNS TABLE(result text, ticket bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE minted bigint; fenced boolean; found_epic epic%ROWTYPE; members bigint[];
               revised bigint; created_result text; created_ticket bigint;
       BEGIN
         SELECT p.ticket_next, (p.lifecycle='Active' AND p.head=in_expected_head)
           INTO minted, fenced FROM project p
          WHERE p.tenant=in_tenant AND p.project=in_project
            FOR UPDATE;
         IF NOT FOUND OR NOT fenced THEN
           RETURN QUERY SELECT d.result, d.ticket FROM create_draft(in_tenant, in_project, in_configuration, in_configuration_digest, in_expected_head, in_authoring, in_title, in_intent, in_links, in_images, in_checks, in_branch, in_finalization_mode, in_finalization_target, in_repository, in_overrides, in_selection, in_kind, in_subject, in_origin_session, in_finalization_kind, in_finalization_policy) d;
           RETURN;
         END IF;
         SELECT * INTO found_epic FROM epic e
          WHERE e.tenant=in_tenant AND e.project=in_project AND e.number=in_epic;
         IF NOT FOUND THEN
           RETURN QUERY SELECT 'MissingEpic', NULL::bigint;
           RETURN;
         END IF;
         IF found_epic.visibility = 'Archived' THEN
           RETURN QUERY SELECT 'ArchivedEpic', NULL::bigint;
           RETURN;
         END IF;
         members := ARRAY(SELECT m.ticket FROM epic_ticket m
                           WHERE m.tenant=in_tenant AND m.project=in_project AND m.epic=in_epic
                           ORDER BY m.ticket) || minted;
         IF cardinality(members) > 100 THEN
           RETURN QUERY SELECT 'ManyTickets', NULL::bigint;
           RETURN;
         END IF;
         IF octet_length('{"description":' || to_json(found_epic.description)::text
              || CASE WHEN found_epic.summary IS NULL THEN '' ELSE ',"summary":' || to_json(found_epic.summary)::text END
              || ',"tickets":[' || array_to_string(members, ',')
              || '],"title":' || to_json(found_epic.title)::text
              || ',"visibility":' || to_json(found_epic.visibility)::text || '}')
            > 65536 THEN
           RETURN QUERY SELECT 'LargeContent', NULL::bigint;
           RETURN;
         END IF;
         SELECT d.result, d.ticket INTO created_result, created_ticket
           FROM create_draft(in_tenant, in_project, in_configuration, in_configuration_digest, in_expected_head, in_authoring, in_title, in_intent, in_links, in_images, in_checks, in_branch, in_finalization_mode, in_finalization_target, in_repository, in_overrides, in_selection, in_kind, in_subject, in_origin_session, in_finalization_kind, in_finalization_policy) d;
         IF created_result IS DISTINCT FROM 'Created' THEN
           RETURN QUERY SELECT created_result, created_ticket;
           RETURN;
         END IF;
         revised := found_epic.revision + 1;
         UPDATE epic e SET revision=revised
          WHERE e.tenant=in_tenant AND e.project=in_project AND e.number=in_epic;
         INSERT INTO epic_ticket(tenant,project,epic,ticket)
           VALUES(in_tenant,in_project,in_epic,created_ticket);
         INSERT INTO epic_change(tenant,project,epic,revision,actor_kind,actor_subject,
                                 title,summary,description,visibility,tickets)
           VALUES(in_tenant,in_project,in_epic,revised,in_kind,in_subject,
                  found_epic.title,found_epic.summary,found_epic.description,
                  found_epic.visibility,members);
         RETURN QUERY SELECT created_result, created_ticket;
       END $$;


ALTER FUNCTION public.create_draft_in_epic(in_tenant text, in_project text, in_configuration text, in_configuration_digest text, in_expected_head bigint, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_origin_session text, in_finalization_kind text, in_finalization_policy text, in_epic bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.create_owned_theme(in_principal text, in_document jsonb, in_themes_max bigint) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE created bigint;
       BEGIN
         PERFORM pg_advisory_xact_lock(hashtextextended('owned-theme:' || in_principal, 0));
         IF (SELECT count(*) FROM owned_theme WHERE principal = in_principal) >= in_themes_max
         THEN RETURN NULL;
         END IF;
         INSERT INTO owned_theme(principal, document) VALUES (in_principal, in_document)
           RETURNING theme INTO created;
         RETURN created;
       END
     $$;


ALTER FUNCTION public.create_owned_theme(in_principal text, in_document jsonb, in_themes_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.create_project(in_tenant text, in_project text, in_name text, in_standing text, in_tenant_reserved boolean, in_operation text, in_authority_kind text, in_authority_subject text) RETURNS TABLE(outcome text, tenant_created boolean, grants_written boolean, operation text, name text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE existing project_creation_operation%ROWTYPE;
             existing_name text;
             refusal text;
     BEGIN
       IF in_standing IS NULL
          OR in_standing NOT IN ('Administers','Claimed','Unclaimed') THEN
         RAISE EXCEPTION 'create_project: unknown standing %', in_standing
           USING ERRCODE='invalid_parameter_value';
       END IF;
       PERFORM pg_advisory_xact_lock(hashtextextended('project-creation:'||in_operation,0));
       SELECT * INTO existing FROM project_creation_operation o
        WHERE o.operation=in_operation;
       IF FOUND THEN
         SELECT coalesce(p.name,p.project) INTO existing_name FROM project p
          WHERE p.tenant=existing.tenant AND p.project=existing.project;
         IF existing.tenant=in_tenant AND existing.project=in_project
            AND existing_name=in_name
            AND existing.authority_kind=in_authority_kind
            AND existing.authority_subject=in_authority_subject
           THEN RETURN QUERY SELECT 'AlreadyCreated', existing.tenant_created,
             EXISTS(SELECT 1 FROM project_creation_grant g
                     WHERE g.operation=in_operation), in_operation, existing_name;
           ELSE RETURN QUERY VALUES ('OperationConflict', false, false, in_operation, NULL::text);
         END IF;
         RETURN;
       END IF;
       IF in_standing='Claimed' THEN
         refusal := 'TenantTaken';
       ELSIF in_standing='Unclaimed' AND in_tenant_reserved
             AND NOT EXISTS(SELECT 1 FROM tenant t WHERE t.tenant=in_tenant) THEN
         RETURN QUERY VALUES ('TenantReserved', false, false, in_operation, NULL::text);
         RETURN;
       ELSE
         INSERT INTO tenant(tenant) VALUES(in_tenant) ON CONFLICT DO NOTHING;
         tenant_created := FOUND;
         IF in_standing='Unclaimed' AND NOT tenant_created THEN
           refusal := 'TenantTaken';
         ELSE
           INSERT INTO project(tenant,project,name,lifecycle)
             VALUES(in_tenant,in_project,in_name,'Active') ON CONFLICT DO NOTHING;
           IF NOT FOUND THEN
             refusal := 'ProjectExists';
           ELSE
             INSERT INTO project_creation_operation
               (operation,tenant,project,tenant_created,authority_kind,authority_subject)
               VALUES(in_operation,in_tenant,in_project,tenant_created,
                      in_authority_kind,in_authority_subject);
             RETURN QUERY VALUES ('Created', tenant_created, false, in_operation, in_name);
             RETURN;
           END IF;
         END IF;
       END IF;
       SELECT * INTO existing FROM project_creation_operation o
        WHERE o.tenant=in_tenant AND o.project=in_project
          AND o.authority_kind=in_authority_kind
          AND o.authority_subject=in_authority_subject;
       IF FOUND THEN
         RETURN QUERY SELECT 'AlreadyCreated', existing.tenant_created,
           EXISTS(SELECT 1 FROM project_creation_grant g
                   WHERE g.operation=existing.operation), existing.operation,
           (SELECT coalesce(p.name,p.project) FROM project p
             WHERE p.tenant=in_tenant AND p.project=in_project);
       ELSE
         RETURN QUERY VALUES (refusal, false, false, in_operation, NULL::text);
       END IF;
     END $$;


ALTER FUNCTION public.create_project(in_tenant text, in_project text, in_name text, in_standing text, in_tenant_reserved boolean, in_operation text, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.decision_command_is_valid(command jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $$
     DECLARE tag text; value jsonb;
     BEGIN
       IF command IS NULL OR jsonb_typeof(command) <> 'object'
          OR jsonb_typeof(command->'type') IS DISTINCT FROM 'string' THEN
         RETURN false;
       END IF;
       tag := command->>'type'; value := command->'value';
       IF tag = 'CreateTicket' THEN
         RETURN NOT (value ? 'deps' OR value ? 'prog')
           AND released_ticket_is_valid(value);
       END IF;
       IF tag IN ('RevokeTicket', 'ResumeTicket') THEN
         RETURN command_reference(value);
       END IF;
       IF tag = 'ReportTaskTerminal' THEN
         RETURN task_report_is_valid(value);
       END IF;
       IF jsonb_typeof(value) IS DISTINCT FROM 'object'
          OR NOT command_reference(value->'ticket') THEN
         RETURN false;
       END IF;
       IF tag = 'UpdateTicket' THEN
         RETURN command_reference(value->'expectedRevision')
           AND NOT (value->'definition' ? 'deps' OR value->'definition' ? 'prog')
           AND released_ticket_is_valid(value->'definition');
       END IF;
       IF tag = 'DispatchTicket' THEN
         RETURN command_reference(value->'source');
       END IF;
       IF tag = 'ReportFinalizationResult' THEN
         RETURN command_reference(value->'workCycle')
           AND command_reference(value->'generation')
           AND COALESCE(value->'result'->>'type', '')
             IN ('FinalizationSucceeded', 'FinalizationNeedsWork', 'FinalizationResultUnavailable')
           AND command_reference(value->'result'->'value');
       END IF;
       RETURN false;
     END $$;


ALTER FUNCTION public.decision_command_is_valid(command jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.decision_event_is_valid(event jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $$
     DECLARE tag text; value jsonb; item jsonb;
     BEGIN
       IF event IS NULL OR jsonb_typeof(event) <> 'object'
          OR jsonb_typeof(event->'type') IS DISTINCT FROM 'string' THEN
         RETURN false;
       END IF;
       tag := event->>'type'; value := event->'value';
       IF tag = 'TicketCreated' THEN
         RETURN released_ticket_is_valid(value);
       END IF;
       IF tag IN ('TicketRevoked', 'TicketWorkResumed', 'TicketEvaluationResumed',
                  'TicketFinalizationResumed') THEN
         RETURN command_reference(value);
       END IF;
       IF jsonb_typeof(value) IS DISTINCT FROM 'object'
          OR NOT command_reference(value->'ticket') THEN
         RETURN false;
       END IF;
       IF tag = 'TicketUpdated' THEN
         RETURN command_reference(value->'revision')
           AND value->'revision' > to_jsonb(1)
           AND released_ticket_is_valid(value->'definition')
           AND value->'definition'->'id' = value->'ticket';
       END IF;
       IF tag = 'TicketDispatched' THEN
         RETURN command_reference(value->'source');
       END IF;
       IF tag = 'TicketWorkResultAccepted' THEN
         RETURN validated_task_result_is_valid(value->'result')
           AND command_reference(value->'acceptedSourceRef');
       END IF;
       IF tag IN ('TicketWorkProcessFailed', 'TicketWorkExecutionUnavailable') THEN
         RETURN task_identity_is_valid(value->'task')
           AND command_reference(value->'evidence');
       END IF;
       IF tag IN ('TicketEvaluationProgressed', 'TicketEvaluationPassed',
                  'TicketEvaluationBlocked', 'TicketEvaluationReworkStarted',
                  'TicketEvaluationFailureEscalated')
          AND (NOT task_report_is_valid(value->'report')
               OR value->'report'->'value'->'ticket'
                  IS DISTINCT FROM value->'ticket') THEN
         RETURN false;
       END IF;
       IF tag IN ('TicketEvaluationProgressed', 'TicketEvaluationPassed',
                  'TicketEvaluationBlocked') THEN
         RETURN true;
       END IF;
       IF tag IN ('TicketEvaluationReworkStarted', 'TicketEvaluationFailureEscalated') THEN
         IF jsonb_typeof(value->'evidence') IS DISTINCT FROM 'array'
            OR jsonb_array_length(value->'evidence') < 1 THEN
           RETURN false;
         END IF;
         FOR item IN SELECT element
               FROM jsonb_array_elements(value->'evidence') AS elements(element) LOOP
           IF NOT command_reference(item->'evaluator')
              OR NOT command_reference(item->'resultRef') THEN
             RETURN false;
           END IF;
         END LOOP;
         RETURN true;
       END IF;
       IF tag IN ('TicketFinalizationSucceeded', 'TicketFinalizationNeedsWork',
                  'TicketFinalizationUnavailable') THEN
         RETURN command_reference(value->'workCycle')
           AND command_reference(value->'generation')
           AND command_reference(value->'evidence');
       END IF;
       IF tag = 'TicketEvaluationInvalidated' THEN
         RETURN command_reference(value->'workCycle')
           AND command_reference(value->'evidence');
       END IF;
       IF tag = 'TicketEvaluationFailureInvalidated' THEN
         RETURN task_report_is_valid(value->'report')
           AND value->'report'->'value'->'ticket' IS NOT DISTINCT FROM value->'ticket'
           AND command_reference(value->'evidence');
       END IF;
       RETURN false;
     END $$;


ALTER FUNCTION public.decision_event_is_valid(event jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.decision_refusal_is_valid(code text, refusal text) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE value jsonb; item jsonb;
     BEGIN
       IF code IS NULL OR refusal IS NULL OR NOT (refusal IS JSON OBJECT) THEN
         RETURN false;
       END IF;
       IF (refusal::jsonb)->>'type' IS DISTINCT FROM code THEN
         RETURN false;
       END IF;
       value := (refusal::jsonb)->'value';
       IF code IN ('TicketAlreadyExists', 'SelfDependency', 'TicketNotFound', 'TicketNotPending', 'TicketIdentityMismatch', 'TicketNotRevocable', 'TicketNotResumable') THEN
         RETURN command_reference(value);
       END IF;
       IF jsonb_typeof(value) IS DISTINCT FROM 'object'
          OR NOT command_reference(value->'ticket') THEN
         RETURN false;
       END IF;
       IF code IN ('DependenciesNotFound', 'DependenciesRevoked', 'DependencyCycle', 'DependenciesIncomplete') THEN
         IF jsonb_typeof(value->'dependencies') IS DISTINCT FROM 'array'
            OR jsonb_array_length(value->'dependencies') < 1
            OR (SELECT count(DISTINCT element)
                  FROM jsonb_array_elements(value->'dependencies') AS elements(element))
               <> jsonb_array_length(value->'dependencies') THEN
           RETURN false;
         END IF;
         FOR item IN SELECT element
               FROM jsonb_array_elements(value->'dependencies') AS elements(element) LOOP
           IF NOT command_reference(item) THEN RETURN false; END IF;
         END LOOP;
         RETURN true;
       END IF;
       IF code = 'TicketRevisionStale' THEN
         RETURN command_reference(value->'expected')
           AND command_reference(value->'current');
       END IF;
       IF code = 'TaskNotCurrent' THEN
         RETURN task_identity_is_valid(value->'task');
       END IF;
       IF code = 'EvaluationNotCurrent' THEN
         RETURN command_reference(value->'workCycle');
       END IF;
       IF code = 'FinalizationNotCurrent' THEN
         RETURN command_reference(value->'workCycle')
           AND command_reference(value->'generation');
       END IF;
       RETURN false;
     END $$;


ALTER FUNCTION public.decision_refusal_is_valid(code text, refusal text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.delete_draft(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_kind text, in_subject text) RETURNS TABLE(result text, authoring_version bigint, state text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE current draft%ROWTYPE;
             left_epic record;
             members bigint[];
     BEGIN
       PERFORM 1 FROM project p WHERE p.tenant=in_tenant AND p.project=in_project FOR UPDATE;
       SELECT * INTO current FROM draft WHERE tenant=in_tenant AND project=in_project AND ticket=in_ticket FOR UPDATE;
       IF NOT FOUND THEN RETURN QUERY SELECT 'NotFound',NULL::bigint,NULL::text; RETURN; END IF;
       IF current.state <> 'Draft' THEN RETURN QUERY SELECT 'NotDraft',current.authoring_version,current.state; RETURN; END IF;
       IF current.authoring_version <> in_expected THEN RETURN QUERY SELECT 'Stale',current.authoring_version,current.state; RETURN; END IF;
       INSERT INTO draft_revision (tenant,project,ticket,authoring_version,configuration_revision,authoring,authority_kind,authority_subject)
         SELECT r.tenant,r.project,r.ticket,r.authoring_version+1,r.configuration_revision,r.authoring,in_kind,in_subject
           FROM draft_revision r WHERE r.tenant=in_tenant AND r.project=in_project AND r.ticket=in_ticket
            AND r.authoring_version=current.authoring_version;
       UPDATE draft d SET state='Deleted',authoring_version=d.authoring_version+1
        WHERE d.tenant=in_tenant AND d.project=in_project AND d.ticket=in_ticket;
       FOR left_epic IN
         SELECT m.epic FROM epic_ticket m
          WHERE m.tenant=in_tenant AND m.project=in_project AND m.ticket=in_ticket
          ORDER BY m.epic
       LOOP
         DELETE FROM epic_ticket m
          WHERE m.tenant=in_tenant AND m.project=in_project AND m.epic=left_epic.epic AND m.ticket=in_ticket;
         members := ARRAY(SELECT m.ticket FROM epic_ticket m
                           WHERE m.tenant=in_tenant AND m.project=in_project AND m.epic=left_epic.epic
                           ORDER BY m.ticket);
         UPDATE epic e SET revision=e.revision+1
          WHERE e.tenant=in_tenant AND e.project=in_project AND e.number=left_epic.epic;
         INSERT INTO epic_change(tenant,project,epic,revision,actor_kind,actor_subject,
                                 title,summary,description,visibility,tickets)
           SELECT e.tenant,e.project,e.number,e.revision,in_kind,in_subject,
                  e.title,e.summary,e.description,e.visibility,members
             FROM epic e WHERE e.tenant=in_tenant AND e.project=in_project AND e.number=left_epic.epic;
       END LOOP;
       PERFORM publish_project_notification(in_tenant,in_project,'Draft',in_ticket::text,NULL,current.authoring_version+1);
       RETURN QUERY SELECT 'Deleted',current.authoring_version+1,'Deleted'::text;
     END $$;


ALTER FUNCTION public.delete_draft(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_kind text, in_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.delete_owned_theme(in_principal text, in_theme bigint) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH deleted AS (
         DELETE FROM owned_theme
          WHERE principal = in_principal AND theme = in_theme
         RETURNING 1)
       SELECT EXISTS (SELECT FROM deleted)
     $$;


ALTER FUNCTION public.delete_owned_theme(in_principal text, in_theme bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.delete_unrun_project(in_tenant text, in_project text) RETURNS TABLE(outcome text, held text[])
    LANGUAGE plpgsql SECURITY DEFINER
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
           holdings := public.project_deletion_holds(in_tenant, in_project);
           IF cardinality(holdings) > 0 THEN
             RETURN QUERY SELECT 'Held'::text, holdings;
             RETURN;
           END IF;
           UPDATE public.project p SET lifecycle='Deleting'
            WHERE p.tenant=in_tenant AND p.project=in_project;
           DELETE FROM public.project_creation_grant g WHERE g.operation IN (
             SELECT o.operation FROM public.project_creation_operation o
              WHERE o.tenant=in_tenant AND o.project=in_project);
           DELETE FROM public.project_connector_change d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.project_connector d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.access_token d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.draft_brief_check d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.draft_brief_image d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.draft_brief_link d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.draft_revision d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.draft_brief d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.draft d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.epic_ticket d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.epic d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.epic_change d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.dispatch_candidate_dependency d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.dispatch_candidate d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.dispatch_view d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.selector_project_settings d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.selector_project_settings_history d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.scheduler_incident d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.decision_input d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.operation d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.project_readiness d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.project_change d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.project_notification d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.member_thread_limit d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.project_execution_placement d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.project_session_placement d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.personal_runner_project d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.ticket_projection d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.ticket_definition d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.ticket_source d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.input_bundle_reference d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.input_bundle d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.repository_action d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.repository_configuration_import d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.project_repository_bind_operation d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.project_repository d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.repository_configuration_workload_path d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.repository_configuration_provenance d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.repository_configuration_version d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.configuration_revision d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.project_creation_operation d WHERE d.tenant=in_tenant AND d.project=in_project;
           DELETE FROM public.invite_link l WHERE l.tenant=in_tenant
              AND l.projects @> jsonb_build_array(jsonb_build_object('project', in_project));
           DELETE FROM public.project p WHERE p.tenant=in_tenant AND p.project=in_project;
           INSERT INTO public.project_vacancy(tenant,project) VALUES(in_tenant,in_project)
             ON CONFLICT DO NOTHING;
           DELETE FROM public.capacity_account c
            WHERE c.account=public.project_capacity_account(in_tenant, in_project);
           RETURN QUERY SELECT 'Deleted'::text, ARRAY[]::text[];
         END $$;


ALTER FUNCTION public.delete_unrun_project(in_tenant text, in_project text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.delete_unrun_tenant(in_tenant text) RETURNS TABLE(outcome text, held text[])
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         DECLARE holdings text[];
         BEGIN
           holdings := public.tenant_deletion_holds(in_tenant);
           IF cardinality(holdings) > 0 THEN
             RETURN QUERY SELECT 'Held'::text, holdings;
             RETURN;
           END IF;
           DELETE FROM public.personal_runner_registration_token d WHERE d.tenant=in_tenant;
           DELETE FROM public.forge_installation d WHERE d.tenant=in_tenant;
           DELETE FROM public.invite_link d WHERE d.tenant=in_tenant OR d.workspace=in_tenant;
           DELETE FROM public.tenant d WHERE d.tenant=in_tenant;
           RETURN QUERY SELECT 'Deleted'::text, ARRAY[]::text[];
         END $$;


ALTER FUNCTION public.delete_unrun_tenant(in_tenant text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.durable_row_is_written_once() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       RAISE EXCEPTION
         '% is written once, and a row that could be edited is not evidence', TG_TABLE_NAME
         USING ERRCODE = 'integrity_constraint_violation';
     END $$;


ALTER FUNCTION public.durable_row_is_written_once() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.end_session_attempt(in_attempt text, in_generation bigint, in_evidence text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT a.tenant,a.project,a.session INTO bound FROM session_attempt a
        WHERE a.attempt=in_attempt FOR UPDATE;
       IF NOT FOUND THEN RETURN false; END IF;
       UPDATE session_attempt a
          SET state='Lost',evidence=in_evidence,ended_at=now(),
              lease_owner=NULL,lease_expires_at=NULL,idle_since=NULL
        WHERE a.attempt=in_attempt AND a.generation=in_generation
          AND a.state IN ('Placing','Running') AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1);
       IF NOT FOUND THEN RETURN false; END IF;
       PERFORM release_session_attempt_turns(
         bound.tenant,bound.project,bound.session,in_attempt);
       RETURN true;
     END $$;


ALTER FUNCTION public.end_session_attempt(in_attempt text, in_generation bigint, in_evidence text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.end_unlisted_chat_host_session_attempts(in_tenant text, in_owner text, in_principal text, in_listed text[], in_max bigint) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held record; ended bigint;
     BEGIN
       IF in_listed IS NULL OR array_position(in_listed, NULL) IS NOT NULL THEN
         RAISE EXCEPTION 'a chat host''s listed attempts must name each one'
           USING ERRCODE = 'null_value_not_allowed';
       END IF;
       ended:=0;
       FOR held IN SELECT h.project,h.session,h.attempt,h.generation
             FROM chat_host_session_attempt_holding(in_tenant,in_owner,in_principal) h
            WHERE NOT h.assignment=ANY(in_listed)
            ORDER BY h.project,h.session,h.attempt
            LIMIT in_max LOOP
         UPDATE session_attempt a
            SET state='Lost',evidence='Vanished',ended_at=now(),
                lease_owner=NULL,lease_expires_at=NULL,idle_since=NULL
          WHERE a.attempt=held.attempt AND a.generation=held.generation
            AND a.state IN ('Placing','Running');
         IF FOUND THEN
           PERFORM release_session_attempt_turns(in_tenant,held.project,held.session,held.attempt);
           ended:=ended+1;
         END IF;
       END LOOP;
       RETURN ended;
     END $$;


ALTER FUNCTION public.end_unlisted_chat_host_session_attempts(in_tenant text, in_owner text, in_principal text, in_listed text[], in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.enqueue_session_turn(in_tenant text, in_project text, in_session text, in_turn text, in_input_kind text, in_input text, in_route text) RETURNS TABLE(enqueued text, ordinal bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held record; standing bigint; queued bigint; minted bigint;
     BEGIN
       SELECT s.state,s.turn_next,s.scope INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND project=in_project AND session=in_session FOR UPDATE;
       IF NOT FOUND THEN
         RAISE EXCEPTION 'there is no session % to enqueue a turn for', in_session
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF held.scope='Member' AND in_route IS DISTINCT FROM 'Pool' THEN
         RAISE EXCEPTION 'session % is its member''s own and runs on their chat host alone',
           in_session USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       SELECT t.ordinal INTO standing FROM session_turn t
        WHERE t.tenant=in_tenant AND project=in_project AND session=in_session AND t.turn=in_turn;
       IF FOUND THEN
         RETURN QUERY SELECT 'AlreadyEnqueued'::text,standing; RETURN;
       END IF;
       IF held.state<>'Open' THEN
         RETURN QUERY SELECT 'Closed'::text,NULL::bigint; RETURN;
       END IF;
       SELECT count(*) INTO queued FROM session_turn t
        WHERE t.tenant=in_tenant AND project=in_project AND session=in_session AND t.state='Queued';
       IF queued>=256 THEN
         RETURN QUERY SELECT 'Backlogged'::text,NULL::bigint; RETURN;
       END IF;
       UPDATE agent_session s SET turn_next=s.turn_next+1
        WHERE s.tenant=in_tenant AND project=in_project AND session=in_session RETURNING s.turn_next-1 INTO minted;
       INSERT INTO session_turn (tenant,project,session,turn,ordinal,input_kind,input,route)
         VALUES(in_tenant,in_project,in_session,in_turn,minted,in_input_kind,in_input,in_route);
       RETURN QUERY SELECT 'Enqueued'::text,minted;
     END $$;


ALTER FUNCTION public.enqueue_session_turn(in_tenant text, in_project text, in_session text, in_turn text, in_input_kind text, in_input text, in_route text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.enqueue_thread_message(in_tenant text, in_project text, in_principal text, in_session text, in_turn text, in_input text, in_route text) RETURNS TABLE(enqueued text, ordinal bigint, session text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held record; standing bigint; queued bigint; answered record;
     BEGIN
       SELECT s.session,s.principal,s.state INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.session=in_session AND s.kind='Thread'
        FOR UPDATE;
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'NoThread'::text,NULL::bigint,NULL::text; RETURN;
       END IF;
       IF held.principal<>in_principal THEN
         RETURN QUERY SELECT 'NotYourThread'::text,NULL::bigint,held.session;
         RETURN;
       END IF;
       IF held.state<>'Open' THEN
         RETURN QUERY SELECT 'Closed'::text,NULL::bigint,held.session; RETURN;
       END IF;
       SELECT t.ordinal INTO standing FROM session_turn t
        WHERE t.tenant=in_tenant AND t.project=in_project
          AND t.session=held.session AND t.turn=in_turn;
       IF FOUND THEN
         RETURN QUERY SELECT 'AlreadyEnqueued'::text,standing,held.session; RETURN;
       END IF;
       SELECT count(*) INTO queued FROM session_turn t
        WHERE t.tenant=in_tenant AND t.project=in_project
          AND t.session=held.session AND t.state='Queued';
       IF queued>=8 THEN
         RETURN QUERY SELECT 'Backlogged'::text,NULL::bigint,held.session; RETURN;
       END IF;
       SELECT * INTO answered FROM enqueue_session_turn(
         in_tenant,in_project,held.session,in_turn,'UserMessage',in_input,in_route);
       RETURN QUERY SELECT CASE answered.enqueued
                             WHEN 'Enqueued' THEN 'Enqueued'
                             WHEN 'AlreadyEnqueued' THEN 'AlreadyEnqueued'
                             ELSE answered.enqueued END,
                          answered.ordinal,held.session;
     END $$;


ALTER FUNCTION public.enqueue_thread_message(in_tenant text, in_project text, in_principal text, in_session text, in_turn text, in_input text, in_route text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.enqueue_thread_offer_reply(in_tenant text, in_project text, in_principal text, in_session text, in_turn text, in_input text, in_route text) RETURNS TABLE(enqueued text, ordinal bigint, session text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held record; standing bigint; queued bigint; answered record;
     BEGIN
       SELECT s.session,s.principal,s.state INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.session=in_session AND s.kind='Thread'
        FOR UPDATE;
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'NoThread'::text,NULL::bigint,NULL::text; RETURN;
       END IF;
       IF held.principal<>in_principal THEN
         RETURN QUERY SELECT 'NotYourThread'::text,NULL::bigint,held.session;
         RETURN;
       END IF;
       IF held.state<>'Open' THEN
         RETURN QUERY SELECT 'Closed'::text,NULL::bigint,held.session; RETURN;
       END IF;
       SELECT t.ordinal INTO standing FROM session_turn t
        WHERE t.tenant=in_tenant AND t.project=in_project
          AND t.session=held.session AND t.turn=in_turn;
       IF FOUND THEN
         RETURN QUERY SELECT 'AlreadyEnqueued'::text,standing,held.session; RETURN;
       END IF;
       SELECT count(*) INTO queued FROM session_turn t
        WHERE t.tenant=in_tenant AND t.project=in_project
          AND t.session=held.session AND t.state='Queued';
       IF queued>=8 THEN
         RETURN QUERY SELECT 'Backlogged'::text,NULL::bigint,held.session; RETURN;
       END IF;
       SELECT * INTO answered FROM enqueue_session_turn(
         in_tenant,in_project,held.session,in_turn,'OfferReply',in_input,in_route);
       RETURN QUERY SELECT answered.enqueued,answered.ordinal,held.session;
     END $$;


ALTER FUNCTION public.enqueue_thread_offer_reply(in_tenant text, in_project text, in_principal text, in_session text, in_turn text, in_input text, in_route text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.evaluation_approval_closes() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       BEGIN
         UPDATE native_action SET state = 'Withdrawn'
          WHERE tenant = NEW.tenant AND project = NEW.project
            AND execution = NEW.execution AND state = 'Open';
         RETURN NULL;
       END $$;


ALTER FUNCTION public.evaluation_approval_closes() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.evaluation_approval_left() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       BEGIN
         UPDATE native_action SET state = 'Withdrawn'
          WHERE tenant = NEW.tenant AND project = NEW.project
            AND ticket = NEW.ticket AND kind = 'EvaluationApproval'
            AND state = 'Open';
         RETURN NULL;
       END $$;


ALTER FUNCTION public.evaluation_approval_left() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.evaluation_approval_opens() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE spawn record; asked text;
       BEGIN
         SELECT q.authorizing_seq, q.effect_position INTO STRICT spawn
           FROM execution_request q
          WHERE q.tenant = NEW.tenant AND q.project = NEW.project
            AND q.request = NEW.source_request AND q.kind = 'SpawnEvaluation';
         asked := 'EvaluationApproval:' || NEW.execution;
         INSERT INTO native_action
           (tenant, project, action, authorizing_seq, effect_position, ticket,
            action_version, kind, escalation, required_capability, execution)
         VALUES (NEW.tenant, NEW.project, asked, spawn.authorizing_seq,
            spawn.effect_position, NEW.ticket, spawn.authorizing_seq,
            'EvaluationApproval', 'NoEscalation', 'ApproveEvaluation', NEW.execution);
         INSERT INTO native_action_resolution (tenant, project, action, resolution)
         SELECT NEW.tenant, NEW.project, asked, unnest(ARRAY['Approve', 'Reject']);
         RETURN NULL;
       END $$;


ALTER FUNCTION public.evaluation_approval_opens() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.evaluation_stack_is_not_evaluation_stack_none() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
       BEGIN
         IF EXISTS (SELECT 1 FROM public.evaluation_stack_none o
                     WHERE o.tenant = NEW.tenant AND o.project = NEW.project
                       AND o.ticket = NEW.ticket AND o.work_cycle = NEW.work_cycle) THEN
           RAISE EXCEPTION 'a work cycle is prepared once, as a stack or as none'
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         RETURN NEW;
       END $$;`,
  `CREATE FUNCTION public.evaluation_stack_landings(in_tenant text, in_project text, in_repository text, in_target text, in_tip text, in_limit integer) RETURNS TABLE(landing_depth integer, landing_ticket bigint, landing_accepted text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         WITH RECURSIVE concluded AS (
           SELECT a.tenant, a.project, a.ticket, a.repository, a.target_ref,
                  a.target_commit, a.candidate_commit, a.input_bundle,
                  c.request AS proposal, c.base_ref, c.base_commit,
                  CASE
                    WHEN c.merge = 'Merged' THEN c.merge_commit
                    WHEN c.merge_reading = 'Accepted'
                     AND c.merge_reading_evidence->>'status' = 'Merged'
                      THEN c.merge_reading_evidence->>'mergeCommit'
                  END AS merged_commit
             FROM finalization_attempt a
             JOIN commit_permit p
               ON p.tenant = a.tenant AND p.project = a.project
              AND p.attempt = a.attempt
             JOIN finalization_reconciliation r
               ON r.tenant = p.tenant AND r.project = p.project
              AND r.permit = p.permit AND r.verdict = 'Promoted'
             LEFT JOIN finalization_change_proposal c
               ON c.tenant = a.tenant AND c.project = a.project
              AND c.request = a.request
            WHERE a.tenant = in_tenant AND a.project = in_project
              AND a.repository = in_repository
              AND coalesce(c.base_ref, a.target_ref) = in_target
         ), promoted AS (
           SELECT a.ticket, coalesce(a.base_commit, a.target_commit) AS target_commit,
                  coalesce(a.merged_commit, a.candidate_commit) AS landed_commit,
                  (SELECT s.commit
                     FROM input_bundle_reference m
                     JOIN execution_result_source s
                       ON s.tenant = m.tenant AND s.project = m.project
                      AND s.manifest = m.reference_id
                    WHERE m.tenant = a.tenant AND m.project = a.project
                      AND m.bundle = a.input_bundle
                      AND m.reference_kind = 'ResultManifest'
                    ORDER BY m.ordinal
                    LIMIT 1) AS accepted
             FROM concluded a
            WHERE a.proposal IS NULL OR a.merged_commit IS NOT NULL
         ), chain AS (
           SELECT 1 AS depth, p.ticket, p.landed_commit, p.accepted
             FROM promoted p WHERE p.target_commit = in_tip
           UNION ALL
           SELECT n.depth + 1, p.ticket, p.landed_commit, p.accepted
             FROM chain n JOIN promoted p ON p.target_commit = n.landed_commit
            WHERE n.depth < in_limit
         )
         SELECT depth, ticket, accepted FROM chain ORDER BY depth
       $$;


ALTER FUNCTION public.evaluation_stack_landings(in_tenant text, in_project text, in_repository text, in_target text, in_tip text, in_limit integer) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.evaluation_stack_none_is_not_evaluation_stack() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
       BEGIN
         IF EXISTS (SELECT 1 FROM public.evaluation_stack o
                     WHERE o.tenant = NEW.tenant AND o.project = NEW.project
                       AND o.ticket = NEW.ticket AND o.work_cycle = NEW.work_cycle) THEN
           RAISE EXCEPTION 'a work cycle is prepared once, as a stack or as none'
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         RETURN NEW;
       END $$;`,
  `CREATE FUNCTION public.evaluation_stack_removal_names_a_cycle() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
       BEGIN
         IF NOT EXISTS (SELECT 1 FROM public.evaluation_stack o
                         WHERE o.tenant = NEW.tenant AND o.project = NEW.project
                           AND o.ticket = NEW.ticket AND o.work_cycle = NEW.work_cycle)
            AND NOT EXISTS (SELECT 1 FROM public.evaluation_stack_none o
                             WHERE o.tenant = NEW.tenant AND o.project = NEW.project
                               AND o.ticket = NEW.ticket AND o.work_cycle = NEW.work_cycle) THEN
           RAISE EXCEPTION 'a removal names a prepared work cycle'
             USING ERRCODE = 'foreign_key_violation';
         END IF;
         RETURN NEW;
       END $$;`,
  `CREATE FUNCTION public.execution_appends_a_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       PERFORM append_project_change(
         NEW.tenant,NEW.project,'Execution',NEW.execution);
       RETURN NULL;
     END $$;


ALTER FUNCTION public.execution_appends_a_change() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.execution_attempt_agent_account(in_tenant text, in_project text, in_execution text, in_attempt text) RETURNS TABLE(principal text, agent text)
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT CASE WHEN a.personal THEN a.pool END, a.agent
           FROM execution_attempt a
          WHERE a.tenant=in_tenant AND a.project=in_project
            AND a.execution=in_execution AND a.attempt=in_attempt
       $$;


ALTER FUNCTION public.execution_attempt_agent_account(in_tenant text, in_project text, in_execution text, in_attempt text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.execution_attempt_is_fenced() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
       BEGIN
         IF OLD.state NOT IN ('Placing', 'Running') THEN
           IF OLD.cleanup_completed_at IS NULL AND NEW.cleanup_completed_at IS NOT NULL
              AND (to_jsonb(NEW) - 'cleanup_completed_at' - 'invoked' - 'agent')
                  IS NOT DISTINCT FROM (to_jsonb(OLD) - 'cleanup_completed_at' - 'invoked' - 'agent') THEN
             RETURN NEW;
           END IF;
           RAISE EXCEPTION 'attempt % is already %, and a finished attempt is written once',
             OLD.attempt, OLD.state USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         IF (NEW.tenant, NEW.project, NEW.execution, NEW.attempt, NEW.attempt_number,
             NEW.recovery_epoch)
            IS DISTINCT FROM
            (OLD.tenant, OLD.project, OLD.execution, OLD.attempt, OLD.attempt_number,
             OLD.recovery_epoch) THEN
           RAISE EXCEPTION 'attempt % would change the identity or epoch it was issued under',
             OLD.attempt USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         IF NEW.generation < OLD.generation THEN
           RAISE EXCEPTION 'attempt % would move its generation backwards', OLD.attempt
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         IF OLD.state = 'Running' AND NEW.state = 'Placing' THEN
           RAISE EXCEPTION 'attempt % would return to placement after running', OLD.attempt
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         RETURN NEW;
       END $$;`,
  `CREATE FUNCTION public.execution_attempt_started(in_tenant text, in_project text, in_execution text, in_attempt text) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT EXISTS(SELECT 1 FROM execution x JOIN execution s
                  ON s.tenant=x.tenant AND s.project=x.project AND s.ticket=x.ticket
                WHERE x.tenant=in_tenant AND x.project=in_project AND x.execution=in_execution
                  AND s.registered_at<x.registered_at)
           OR EXISTS(SELECT 1 FROM execution_attempt c
                WHERE c.tenant=in_tenant AND c.project=in_project AND c.execution=in_execution
                  AND c.attempt IS DISTINCT FROM in_attempt AND c.claimed_at IS NOT NULL)
     $$;


ALTER FUNCTION public.execution_attempt_started(in_tenant text, in_project text, in_execution text, in_attempt text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.execution_backlog(in_tenant text, in_project text) RETURNS TABLE(project_backlog bigint, installation_backlog bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT (SELECT count(*) FROM execution e
                WHERE e.tenant = in_tenant AND e.project = in_project
                  AND e.status NOT IN ('Terminal', 'Cancelled'))
            + (SELECT count(*) FROM execution_request q
                 JOIN execution_request_task t
                   ON t.tenant = q.tenant AND t.project = q.project AND t.request = q.request
                WHERE q.tenant = in_tenant AND q.project = in_project
                  AND q.kind IN ('SpawnWork', 'SpawnEvaluation') AND q.state = 'Open'),
              (SELECT count(*) FROM execution e
                WHERE e.status NOT IN ('Terminal', 'Cancelled'))
     $$;


ALTER FUNCTION public.execution_backlog(in_tenant text, in_project text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.execution_between_stages(in_cluster text) RETURNS TABLE(tenant text, project text, ticket bigint, account text, execution text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH awaited AS (
         SELECT q.tenant, q.project, q.ticket, q.authorizing_seq
           FROM execution_request q
          WHERE q.state='Open' AND q.kind IN ('SpawnWork','SpawnEvaluation')
         UNION
         SELECT q.tenant, q.project, q.ticket, q.authorizing_seq
           FROM execution n
           JOIN execution_request q
             ON q.tenant=n.tenant AND q.project=n.project AND q.request=n.source_request
          WHERE n.cluster=in_cluster AND n.status='Queued'
            AND n.requirement_value IS NOT NULL
       ), completed AS (
         SELECT c.tenant, c.project, c.ticket, c.account, c.execution
           FROM decision_input d
           JOIN execution c
             ON c.tenant=d.tenant AND c.project=d.project
            AND c.completion_operation=d.input_id
          WHERE d.state='Pending' AND d.base_priority='Completion'
            AND d.input_kind='Operation' AND c.cluster=in_cluster
         UNION
         SELECT c.tenant, c.project, c.ticket, c.account, c.execution
           FROM awaited w
           JOIN journal_entry j
             ON j.tenant=w.tenant AND j.project=w.project AND j.seq=w.authorizing_seq
           JOIN execution c
             ON c.tenant=j.tenant AND c.project=j.project
            AND c.completion_operation=j.cause_id AND c.ticket=w.ticket
          WHERE j.cause_kind='Operation' AND c.cluster=in_cluster
       )
       SELECT s.tenant, s.project, s.ticket, s.account, s.execution
         FROM completed s
         JOIN project p ON p.tenant=s.tenant AND p.project=s.project
        WHERE p.lifecycle='Active'
     $$;


ALTER FUNCTION public.execution_between_stages(in_cluster text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.execution_moves_legally() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE reported text;
     BEGIN
       IF OLD.status IN ('Terminal', 'Cancelled') THEN
         RAISE EXCEPTION 'execution % is already %, and a settled execution is written once',
           OLD.execution, OLD.status USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF (NEW.tenant, NEW.project, NEW.execution, NEW.ticket, NEW.task, NEW.source_request,
           NEW.account, NEW.cluster, NEW.configuration_revision, NEW.configuration_digest,
           NEW.requirement_identity,NEW.requirement_value,NEW.requirement_digest,
           NEW.requirement_source,NEW.platform_default_version)
          IS DISTINCT FROM
          (OLD.tenant, OLD.project, OLD.execution, OLD.ticket, OLD.task, OLD.source_request,
           OLD.account, OLD.cluster, OLD.configuration_revision, OLD.configuration_digest,
           OLD.requirement_identity,OLD.requirement_value,OLD.requirement_digest,
           OLD.requirement_source,OLD.platform_default_version) THEN
         RAISE EXCEPTION 'execution % would change an identity or a pin it was registered under',
           OLD.execution USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF NEW.status IS DISTINCT FROM OLD.status
          AND NOT execution_status_move_is_legal(OLD.status, NEW.status, OLD.requirement_value IS NOT NULL) THEN
         RAISE EXCEPTION 'execution % may not move from % to %',
           OLD.execution, OLD.status, NEW.status
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF NEW.attempt_next < OLD.attempt_next OR NEW.retries_spent < OLD.retries_spent THEN
         RAISE EXCEPTION 'execution % would reuse an attempt number or unspend a retry',
           OLD.execution USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF NEW.result_manifest IS NOT NULL THEN
         SELECT r.verdict INTO reported FROM execution_result r
          WHERE r.tenant = NEW.tenant AND r.project = NEW.project
            AND r.manifest = NEW.result_manifest;
         IF (NEW.outcome = 'Passed') IS DISTINCT FROM (reported = 'Pass') THEN
           RAISE EXCEPTION 'execution % settles % over a manifest that reported %',
             OLD.execution, NEW.outcome, reported
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
       END IF;
       RETURN NEW;
     END $$;`,
  `CREATE FUNCTION public.execution_result_artifact_appends_a_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       PERFORM append_project_change(NEW.tenant,NEW.project,'Execution',
         (SELECT named.execution FROM execution_result AS named
           WHERE named.tenant=NEW.tenant AND named.project=NEW.project
             AND named.manifest=NEW.manifest));
       RETURN NULL;
     END $$;


ALTER FUNCTION public.execution_result_artifact_appends_a_change() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.execution_result_is_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       RAISE EXCEPTION
         'result manifest % is written once, and a manifest that could be edited is not evidence',
         OLD.manifest
         USING ERRCODE = 'integrity_constraint_violation';
     END $$;`,
  `CREATE FUNCTION public.execution_result_reporter_is_unfenced() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE reporter text;
     BEGIN
       SELECT a.state INTO reporter FROM execution_attempt a
        WHERE a.tenant = NEW.tenant AND a.project = NEW.project
          AND a.execution = NEW.execution AND a.attempt = NEW.attempt;
       IF reporter = 'Superseded' THEN
         RAISE EXCEPTION
           'attempt % was fenced, and a fenced reporter''s manifest is not evidence',
           NEW.attempt USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       RETURN NEW;
     END $$;`,
  `CREATE FUNCTION public.execution_run_appends_a_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       PERFORM append_project_change(
         NEW.tenant,NEW.project,'Execution',NEW.execution);
       PERFORM append_project_change(NEW.tenant,NEW.project,'Ticket',
         (SELECT named.ticket::text FROM execution AS named
           WHERE named.tenant=NEW.tenant AND named.project=NEW.project
             AND named.execution=NEW.execution),
         NULL::text);
       RETURN NULL;
     END $$;


ALTER FUNCTION public.execution_run_appends_a_change() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.execution_run_evidence_is_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       RAISE EXCEPTION
         'run evidence for attempt % is written once, and evidence that could be edited is not evidence',
         OLD.attempt USING ERRCODE = 'integrity_constraint_violation';
     END $$;`,
  `CREATE FUNCTION public.execution_run_is_written_once() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       IF TG_OP = 'UPDATE' AND OLD.configuration_path IS NULL
          AND NEW.configuration_path IS NOT NULL
          AND (to_jsonb(NEW) - 'configuration_path' - 'configuration_digest' - 'configuration_bytes' - 'configuration_recorded_at')
              IS NOT DISTINCT FROM
              (to_jsonb(OLD) - 'configuration_path' - 'configuration_digest' - 'configuration_bytes' - 'configuration_recorded_at') THEN
         RETURN NEW;
       END IF;
       RAISE EXCEPTION
         'run % records its configuration once and is written once otherwise',
         OLD.attempt USING ERRCODE = 'integrity_constraint_violation';
     END $$;`,
  `CREATE FUNCTION public.execution_status_move_is_legal(before text, after text, requirement_named boolean) RETURNS boolean
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
       SELECT CASE before
         WHEN 'Queued'    THEN after IN ('Admitted', 'Cancelled')
                            OR (after = 'Terminal' AND NOT requirement_named)
         WHEN 'Admitted'  THEN after IN ('Launching', 'Terminal', 'Cancelled')
         WHEN 'Launching' THEN after IN ('Running', 'Terminal', 'Cancelled')
         WHEN 'Running'   THEN after IN ('Terminal', 'Cancelled')
         WHEN 'Terminal'  THEN after = 'Terminal'
         WHEN 'Cancelled' THEN after = 'Cancelled'
       END $$;


ALTER FUNCTION public.execution_status_move_is_legal(before text, after text, requirement_named boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.execution_ticket_registered(in_tenant text, in_project text, in_ticket bigint) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT min(s.registered_at) FROM execution s
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.ticket=in_ticket
     $$;


ALTER FUNCTION public.execution_ticket_registered(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.fail_session_turn(in_secret_digest text, in_generation bigint, in_turn text, in_failure text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record; stored record;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN 'Fenced'; END IF;
       IF in_failure IS NULL
          OR in_failure NOT IN ('AgentFailed', 'AgentRateLimited', 'AgentTurnsExhausted', 'AgentBudgetExhausted', 'StoreRefused') THEN
         RETURN 'Conflict';
       END IF;
       SELECT t.state,t.attempt,t.claim_generation,t.failure INTO stored
         FROM session_turn t
        WHERE t.tenant=bound.tenant AND t.project=bound.project
          AND t.session=bound.session AND t.turn=in_turn FOR UPDATE;
       IF NOT FOUND THEN RETURN 'Conflict'; END IF;
       IF stored.state='Abandoned' AND stored.failure='TurnStopped' THEN
         UPDATE session_attempt a SET idle_since=now()
          WHERE a.attempt=bound.attempt AND a.idle_since IS NULL
            AND NOT EXISTS(SELECT 1 FROM session_turn h
                            WHERE h.tenant=bound.tenant AND h.project=bound.project
                              AND h.session=bound.session AND h.state='Claimed');
         RETURN 'Stopped';
       END IF;
       IF stored.state='Failed' THEN
         RETURN CASE WHEN stored.failure=in_failure THEN 'AlreadyFailed'
                     ELSE 'Conflict' END;
       END IF;
       IF stored.state<>'Claimed' OR stored.attempt<>bound.attempt
          OR stored.claim_generation<>in_generation THEN
         RETURN 'Conflict';
       END IF;
       UPDATE session_turn t
          SET state='Failed',failure=in_failure,attempt=NULL,claim_generation=NULL,
              claimed_at=NULL,ended_at=now()
        WHERE t.tenant=bound.tenant AND t.project=bound.project
          AND t.session=bound.session AND t.turn=in_turn;
       UPDATE session_attempt a SET idle_since=now() WHERE a.attempt=bound.attempt;
       RETURN 'Failed';
     END $$;


ALTER FUNCTION public.fail_session_turn(in_secret_digest text, in_generation bigint, in_turn text, in_failure text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.fence_chat_host_attempts(in_tenant text, in_owner text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE stale record;
     BEGIN
       PERFORM pg_advisory_xact_lock(hashtextextended(
         'chat-host-claim:' || in_tenant || '/' || in_owner, 0));
       FOR stale IN SELECT q.project,q.session,q.attempt FROM session_attempt q
           WHERE q.tenant=in_tenant AND q.holder_kind='ChatHost' AND q.pool=in_owner
             AND q.pool_principal IS DISTINCT FROM (
               SELECT h.principal FROM chat_host h
                WHERE h.tenant=in_tenant AND h.owner=in_owner)
             AND q.state IN ('Placing','Running')
           ORDER BY q.tenant,q.project,q.session,q.attempt
             FOR UPDATE OF q LOOP
         UPDATE session_attempt a
            SET state='Superseded',generation=a.generation+1,evidence='Fenced',
                ended_at=now(),lease_owner=NULL,lease_expires_at=NULL,idle_since=NULL
          WHERE a.attempt=stale.attempt;
         PERFORM release_session_attempt_turns(in_tenant,stale.project,stale.session,stale.attempt);
       END LOOP;
     END $$;


ALTER FUNCTION public.fence_chat_host_attempts(in_tenant text, in_owner text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.fence_old_epoch_session_attempts(in_epoch text, in_max bigint) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE stale record; fenced bigint;
     BEGIN
       IF in_epoch<>(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1) THEN RETURN 0; END IF;
       fenced:=0;
       FOR stale IN SELECT a.tenant,a.project,a.session,a.attempt FROM session_attempt a
            WHERE a.state IN ('Placing','Running') AND a.recovery_epoch<>in_epoch
            ORDER BY a.tenant,a.project,a.session,a.attempt
            LIMIT in_max FOR UPDATE LOOP
         UPDATE session_attempt a
            SET state='Superseded',generation=a.generation+1,evidence='Fenced',
                ended_at=now(),lease_owner=NULL,lease_expires_at=NULL,idle_since=NULL
          WHERE a.attempt=stale.attempt;
         PERFORM release_session_attempt_turns(
           stale.tenant,stale.project,stale.session,stale.attempt);
         fenced:=fenced+1;
       END LOOP;
       RETURN fenced;
     END $$;


ALTER FUNCTION public.fence_old_epoch_session_attempts(in_epoch text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.fence_personal_runner_attempts(in_tenant text, in_owner text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       PERFORM pg_advisory_xact_lock(hashtextextended(
         'personal-runner-claim:' || in_tenant || '/' || in_owner, 0));
       UPDATE execution_attempt a SET capability_secret_digest=NULL
        WHERE (a.tenant,a.project,a.execution,a.attempt) IN (
          SELECT q.tenant,q.project,q.execution,q.attempt
            FROM execution_attempt q
           WHERE q.tenant=in_tenant AND q.personal AND q.pool=in_owner
             AND NOT EXISTS(SELECT 1 FROM personal_runner r
                             WHERE r.tenant=in_tenant AND r.owner=in_owner
                               AND r.principal=q.pool_principal)
             AND q.state IN ('Placing','Running')
           ORDER BY q.tenant,q.project,q.execution,q.attempt
             FOR UPDATE OF q);
     END $$;


ALTER FUNCTION public.fence_personal_runner_attempts(in_tenant text, in_owner text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.fill_project_vacancy(in_tenant text, in_project text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         DELETE FROM public.project_vacancy v
          WHERE v.tenant=in_tenant AND v.project=in_project
            AND EXISTS(SELECT 1 FROM public.project p
                        WHERE p.tenant=in_tenant AND p.project=in_project
                          AND p.lifecycle<>'Deleting')
       $$;


ALTER FUNCTION public.fill_project_vacancy(in_tenant text, in_project text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.finalization_change_proposal_is_written_once() RETURNS trigger
    LANGUAGE plpgsql
    AS $$ BEGIN
       IF TG_OP = 'DELETE' THEN
         RAISE EXCEPTION 'a change proposal that could be erased is not evidence'
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF (NEW.tenant, NEW.project, NEW.request, NEW.permit, NEW.proposal_request,
           NEW.head_ref, NEW.head_commit, NEW.base_ref, NEW.base_commit,
           NEW.title, NEW.body, NEW.opened_at)
          IS DISTINCT FROM
          (OLD.tenant, OLD.project, OLD.request, OLD.permit, OLD.proposal_request,
           OLD.head_ref, OLD.head_commit, OLD.base_ref, OLD.base_commit,
           OLD.title, OLD.body, OLD.opened_at) THEN
         RAISE EXCEPTION 'what a change proposal asked for is written once'
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF OLD.creation IS NOT NULL
          AND (NEW.creation, NEW.creation_contradiction, NEW.creation_evidence)
              IS DISTINCT FROM
              (OLD.creation, OLD.creation_contradiction, OLD.creation_evidence) THEN
         RAISE EXCEPTION 'a change proposal is created once and read back after'
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF OLD.merge IS NOT NULL
          AND (NEW.merge, NEW.merge_reason, NEW.merge_commit)
              IS DISTINCT FROM (OLD.merge, OLD.merge_reason, OLD.merge_commit)
          AND NOT (OLD.merge = 'HeadMoved' AND NEW.merge IS NULL
                   AND NEW.merge_head IS DISTINCT FROM OLD.merge_head) THEN
         RAISE EXCEPTION 'a change proposal is merged once and read back after'
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF NEW.attempts NOT IN (OLD.attempts, OLD.attempts + 1)
          OR NEW.refusals NOT IN (OLD.refusals, OLD.refusals + 1)
          OR NEW.declines NOT IN (OLD.declines, OLD.declines + 1)
          OR NEW.reconciliations
             NOT IN (OLD.reconciliations, OLD.reconciliations + 1)
          OR NEW.merge_attempts
             NOT IN (OLD.merge_attempts, OLD.merge_attempts + 1)
          OR NEW.merge_refusals
             NOT IN (OLD.merge_refusals, OLD.merge_refusals + 1)
          OR NEW.merge_declines
             NOT IN (OLD.merge_declines, OLD.merge_declines + 1)
          OR NEW.merge_readings
             NOT IN (OLD.merge_readings, OLD.merge_readings + 1)
          OR NEW.merge_updates
             NOT IN (OLD.merge_updates, OLD.merge_updates + 1)
          OR NEW.merge_update_declines
             NOT IN (OLD.merge_update_declines, OLD.merge_update_declines + 1) THEN
         RAISE EXCEPTION 'a change proposal counts one act at a time'
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       RETURN NEW;
     END $$;


ALTER FUNCTION public.finalization_change_proposal_is_written_once() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.finalization_reconciliation_concludes_once() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       IF OLD.verdict <> 'Unreadable' THEN
         RAISE EXCEPTION
           'reconciliation of permit % already concluded %, and a verdict is read once',
           OLD.permit, OLD.verdict USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF (NEW.tenant, NEW.project, NEW.permit, NEW.candidate_commit, NEW.target_ref)
          IS DISTINCT FROM
          (OLD.tenant, OLD.project, OLD.permit, OLD.candidate_commit, OLD.target_ref) THEN
         RAISE EXCEPTION
           'reconciliation of permit % would change the candidate or ref it was read against',
           OLD.permit USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       RETURN NEW;
     END $$;


ALTER FUNCTION public.finalization_reconciliation_concludes_once() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.follow_configuration_revision(in_tenant text, in_project text, in_ticket bigint, in_expected_revision bigint, in_configuration text, in_program text, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) RETURNS TABLE(result text, operation text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE held record; revised record; accepted record; answer text;
         brief jsonb; command_text text; move_key text; payload text;
       BEGIN
         PERFORM 1 FROM project p
          WHERE p.tenant = in_tenant AND p.project = in_project FOR UPDATE;
         SELECT e.authoring_version, e.released_authoring_version, d.brief,
                d.overrides::text AS overrides, d.selection::text AS selection,
                r.authoring, n.authority_kind, n.authority_subject
           INTO held
           FROM draft e
           JOIN ticket_definition d
             ON d.tenant = e.tenant AND d.project = e.project AND d.ticket = e.ticket
           JOIN draft_revision r
             ON r.tenant = e.tenant AND r.project = e.project AND r.ticket = e.ticket
            AND r.authoring_version = e.released_authoring_version
           JOIN draft_revision n
             ON n.tenant = e.tenant AND n.project = e.project AND n.ticket = e.ticket
            AND n.authoring_version = e.authoring_version
          WHERE e.tenant = in_tenant AND e.project = in_project
            AND e.ticket = in_ticket AND e.state = 'Released'
            AND d.brief IS NOT NULL
            FOR UPDATE OF e;
         IF NOT FOUND THEN
           RETURN QUERY SELECT 'NotFound'::text, NULL::text;
           RETURN;
         END IF;
         IF held.authoring_version <> held.released_authoring_version
            AND NOT (held.authority_kind = 'Service'
                     AND held.authority_subject = in_authority_subject) THEN
           RETURN QUERY SELECT 'Stale'::text, NULL::text;
           RETURN;
         END IF;
         brief := held.brief;
         BEGIN
           SELECT * INTO revised FROM revise_draft(
             in_tenant, in_project, in_ticket, held.authoring_version,
             in_configuration,
             jsonb_set(held.authoring::jsonb, '{program}', in_program::jsonb)::text,
             brief->>'title', brief->>'intent', ARRAY(SELECT x.value FROM jsonb_array_elements_text(COALESCE(brief->'links','[]'::jsonb)) WITH ORDINALITY AS x(value, ordinal) ORDER BY x.ordinal),
             ARRAY(SELECT x.value FROM jsonb_array_elements_text(COALESCE(brief->'images','[]'::jsonb)) WITH ORDINALITY AS x(value, ordinal) ORDER BY x.ordinal), ARRAY(SELECT x.value FROM jsonb_array_elements_text(COALESCE(brief->'checks','[]'::jsonb)) WITH ORDINALITY AS x(value, ordinal) ORDER BY x.ordinal), brief->>'branch',
             CASE WHEN brief->'finalization'->>'mode' IN ('Push','PullRequestMerge') THEN brief->'finalization'->>'mode' END, brief->'finalization'->>'target',
             brief->>'repository', held.overrides, held.selection, 'Service',
             in_authority_subject, CASE WHEN brief->'finalization'->>'mode' IN ('Push','PullRequestMerge') THEN 'GitMerge' ELSE brief->'finalization'->>'mode' END,
             CASE WHEN brief->'finalization'->>'mode' IN ('Push','PullRequestMerge') THEN coalesce(brief->>'landing','Direct') END);
           IF revised.result IS DISTINCT FROM 'Revised' THEN
             answer := revised.result;
             RAISE EXCEPTION USING ERRCODE = 'CHF01';
           END IF;
           command_text := jsonb_build_object('version', 1,
             'command', 'UpdateTicket', 'ticket', in_ticket,
             'expectedRevision', in_expected_revision,
             'authoringVersion', revised.authoring_version,
             'configurationRevision', in_configuration)::text;
           move_key := encode(sha256(convert_to('configuration-following:'
             || in_ticket::text || ':' || in_expected_revision::text || ':'
             || in_configuration, 'UTF8')), 'hex');
           payload := encode(sha256(convert_to(command_text, 'UTF8')), 'hex');
           SELECT * INTO accepted FROM accept_operation(
             in_tenant, in_project, in_operation, 'Service', in_authority_subject,
             'configuration-following-v1', move_key, payload, ARRAY[move_key],
             ARRAY[payload], command_text, in_ordinary_soft_limit, in_hard_limit,
             NULL);
           IF accepted.result IS DISTINCT FROM 'Accepted' THEN
             answer := accepted.result;
             RAISE EXCEPTION USING ERRCODE = 'CHF01';
           END IF;
         EXCEPTION WHEN SQLSTATE 'CHF01' THEN
           RETURN QUERY SELECT answer, NULL::text;
           RETURN;
         END;
         RETURN QUERY SELECT 'Accepted'::text, accepted.operation::text;
       END
     $$;


ALTER FUNCTION public.follow_configuration_revision(in_tenant text, in_project text, in_ticket bigint, in_expected_revision bigint, in_configuration text, in_program text, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.forge_installation_keeps_its_claim() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ BEGIN
         IF TG_OP = 'DELETE' THEN
           IF NOT EXISTS(SELECT 1 FROM public.project p WHERE p.tenant=OLD.tenant) THEN
             RETURN OLD;
           END IF;
           RAISE EXCEPTION 'a forge installation claim is released only with a tenant that holds no project'
             USING ERRCODE='integrity_constraint_violation';
         END IF;
         IF NEW.forge IS DISTINCT FROM OLD.forge
            OR NEW.app IS DISTINCT FROM OLD.app
            OR NEW.account IS DISTINCT FROM OLD.account
            OR NEW.tenant IS DISTINCT FROM OLD.tenant THEN
           RAISE EXCEPTION 'a forge installation does not change hands'
             USING ERRCODE='integrity_constraint_violation';
         END IF;
         RETURN NEW; END $$;


ALTER FUNCTION public.forge_installation_keeps_its_claim() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.heartbeat_session_attempt(in_secret_digest text, in_generation bigint, in_lease_secs bigint) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN false; END IF;
       UPDATE session_attempt a
          SET lease_expires_at=now()+make_interval(
                secs => in_lease_secs::double precision)
        WHERE a.attempt=bound.attempt AND a.state IN ('Placing','Running')
          AND a.pool IS NULL;
       IF FOUND THEN RETURN true; END IF;
       RETURN EXISTS(SELECT 1 FROM session_attempt a
                      WHERE a.attempt=bound.attempt AND a.pool IS NOT NULL
                        AND a.lease_expires_at>now());
     END $$;


ALTER FUNCTION public.heartbeat_session_attempt(in_secret_digest text, in_generation bigint, in_lease_secs bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.heartbeat_worker_attempt(in_secret_digest text, in_generation bigint, in_lease_secs bigint) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       BEGIN
         IF in_lease_secs <= 0 THEN RETURN false; END IF;
         UPDATE execution_attempt a
            SET lease_expires_at=now()+make_interval(secs=>in_lease_secs::double precision)
           FROM execution e
          WHERE a.capability_secret_digest=in_secret_digest
            AND a.generation=in_generation
            AND a.state='Running'
            AND a.lease_expires_at>now()
            AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1)
            AND e.tenant=a.tenant AND e.project=a.project AND e.execution=a.execution
            AND e.status='Running';
         IF FOUND THEN RETURN true; END IF;
         RETURN EXISTS(
           SELECT 1 FROM execution_attempt a
            WHERE a.capability_secret_digest=in_secret_digest
              AND a.generation=in_generation
              AND a.pool IS NOT NULL AND a.pool_refusal IS NULL
              AND a.lease_expires_at>now()
              AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1));
       END $$;


ALTER FUNCTION public.heartbeat_worker_attempt(in_secret_digest text, in_generation bigint, in_lease_secs bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.hide_member_thread(in_tenant text, in_project text, in_session text, in_hidden boolean) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held timestamptz;
     BEGIN
       SELECT s.hidden_at INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.session=in_session
          AND s.kind='Thread'
        FOR UPDATE;
       IF NOT FOUND THEN RETURN 'NoThread'; END IF;
       IF in_hidden AND held IS NULL THEN
         UPDATE agent_session s SET hidden_at=now()
          WHERE s.tenant=in_tenant AND s.project=in_project
            AND s.session=in_session;
       ELSIF NOT in_hidden AND held IS NOT NULL THEN
         UPDATE agent_session s SET hidden_at=NULL
          WHERE s.tenant=in_tenant AND s.project=in_project
            AND s.session=in_session;
       END IF;
       RETURN CASE WHEN in_hidden THEN 'Hidden' ELSE 'Shown' END;
     END $$;


ALTER FUNCTION public.hide_member_thread(in_tenant text, in_project text, in_session text, in_hidden boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.import_repository_actions(in_tenant text, in_project text, in_expected_repository text, in_expected_recovery_epoch text, in_commit text, in_actions text[], in_names text[]) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       IF in_actions IS NULL OR in_names IS NULL
          OR cardinality(in_actions) > 100
          OR cardinality(in_actions) <> cardinality(in_names) THEN
         RAISE EXCEPTION 'an import names at most % actions, each with its name',
           100 USING ERRCODE = 'invalid_parameter_value';
       END IF;
       PERFORM pg_advisory_xact_lock(
         hashtextextended('repository-action:'||in_tenant||'/'||in_project,0));
       PERFORM 1 FROM project_repository b
        WHERE b.tenant=in_tenant AND b.project=in_project
          AND b.repository=in_expected_repository
          AND b.recovery_epoch=in_expected_recovery_epoch;
       IF NOT FOUND THEN RETURN 'StaleBinding'; END IF;
       IF EXISTS(SELECT 1 FROM repository_action a
                   JOIN project_repository b
                     ON b.tenant=a.tenant AND b.project=a.project
                    AND b.repository=a.repository
                  WHERE a.tenant=in_tenant AND a.project=in_project
                    AND a.action=ANY(in_actions)
                    AND a.repository<>in_expected_repository
                    AND b.retired_at IS NULL) THEN
         RETURN 'IdentityConflict';
       END IF;
       DELETE FROM repository_action a
        WHERE a.tenant=in_tenant AND a.project=in_project
          AND (a.repository=in_expected_repository
               OR a.action=ANY(in_actions));
       INSERT INTO repository_action
         (tenant,project,action,name,repository,repository_commit)
       SELECT in_tenant,in_project,declared.action,declared.name,
              in_expected_repository,in_commit
         FROM unnest(in_actions,in_names) AS declared(action,name);
       RETURN 'Imported';
     END $$;


ALTER FUNCTION public.import_repository_actions(in_tenant text, in_project text, in_expected_repository text, in_expected_recovery_epoch text, in_commit text, in_actions text[], in_names text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.import_repository_configuration(in_tenant text, in_project text, in_expected_repository text, in_expected_recovery_epoch text, in_revision text, in_canonical text, in_digest text, in_commit text, in_path text, in_name text, in_workload_paths text, in_kind text, in_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
   DECLARE existing configuration_revision%ROWTYPE;
           provenance repository_configuration_provenance%ROWTYPE; inserted boolean := false;
           paths jsonb := coalesce(in_workload_paths,'{}')::jsonb;
   BEGIN
     PERFORM 1 FROM project WHERE tenant=in_tenant AND project=in_project FOR SHARE;
     PERFORM 1 FROM project_repository b
      WHERE b.tenant=in_tenant AND b.project=in_project
        AND b.repository=in_expected_repository
        AND b.recovery_epoch=in_expected_recovery_epoch;
     IF NOT FOUND THEN RETURN 'StaleBinding'; END IF;
     INSERT INTO configuration_revision
       (tenant,project,revision,parent,canonical,digest,authority_kind,authority_subject)
     VALUES (in_tenant,in_project,in_revision,NULL,in_canonical,in_digest,in_kind,in_subject)
     ON CONFLICT (tenant,project,revision) DO NOTHING RETURNING true INTO inserted;
     IF inserted IS NOT TRUE THEN
       SELECT * INTO existing FROM configuration_revision
        WHERE tenant=in_tenant AND project=in_project AND revision=in_revision;
       IF existing.canonical<>in_canonical OR existing.digest<>in_digest OR existing.parent IS NOT NULL
         THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='repository configuration identity conflict'; END IF;
     END IF;
     INSERT INTO repository_configuration_provenance
       (tenant,project,revision,digest,repository,repository_commit,path,name)
     VALUES (in_tenant,in_project,in_revision,in_digest,in_expected_repository,in_commit,in_path,in_name)
     ON CONFLICT (tenant,project,revision) DO NOTHING;
     SELECT * INTO provenance FROM repository_configuration_provenance
      WHERE tenant=in_tenant AND project=in_project AND revision=in_revision;
     IF provenance.digest<>in_digest OR provenance.repository<>in_expected_repository
        OR provenance.repository_commit<>in_commit OR provenance.path<>in_path OR provenance.name<>in_name
       THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='repository configuration identity conflict'; END IF;
     IF jsonb_typeof(paths)<>'object'
       THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='repository configuration identity conflict'; END IF;
     INSERT INTO repository_configuration_workload_path (tenant,project,revision,workload,path)
     SELECT in_tenant,in_project,in_revision,w.key,w.value FROM jsonb_each_text(paths) w
     ON CONFLICT (tenant,project,revision,workload) DO NOTHING;
     IF EXISTS (SELECT 1 FROM jsonb_each_text(paths) w
                  JOIN repository_configuration_workload_path s
                    ON s.tenant=in_tenant AND s.project=in_project
                   AND s.revision=in_revision AND s.workload=w.key
                 WHERE s.path<>w.value)
       THEN RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='repository configuration identity conflict'; END IF;
     PERFORM pg_advisory_xact_lock(hashtextextended(in_tenant||'/'||in_project,0));
     INSERT INTO repository_configuration_version (tenant,project,name,digest,number)
     SELECT in_tenant,in_project,in_name,in_digest,coalesce(max(number),0)+1
       FROM repository_configuration_version
      WHERE tenant=in_tenant AND project=in_project AND name=in_name
     ON CONFLICT (tenant,project,name,digest) DO NOTHING;
     IF inserted THEN
       PERFORM publish_project_notification(in_tenant,in_project,'Configuration',in_revision,NULL,NULL);
       RETURN 'Imported'; END IF;
     RETURN 'AlreadyImported';
   EXCEPTION WHEN unique_violation OR foreign_key_violation OR check_violation THEN
     RAISE EXCEPTION USING ERRCODE='P0001', MESSAGE='repository configuration identity conflict';
   END $$;


ALTER FUNCTION public.import_repository_configuration(in_tenant text, in_project text, in_expected_repository text, in_expected_recovery_epoch text, in_revision text, in_canonical text, in_digest text, in_commit text, in_path text, in_name text, in_workload_paths text, in_kind text, in_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.journal_entry_is_an_event() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE entry jsonb;
     BEGIN
       IF NEW.entry IS JSON OBJECT THEN
         entry := NEW.entry::jsonb;
       END IF;
       IF entry IS NULL
          OR (SELECT array_agg(key ORDER BY key) FROM jsonb_object_keys(entry) AS keys(key))
             IS DISTINCT FROM ARRAY['event', 'seq']::text[]
          OR entry->'seq' IS DISTINCT FROM to_jsonb(NEW.seq)
          OR decision_event_is_valid(entry->'event') IS NOT TRUE THEN
         RAISE EXCEPTION 'journal entry % is not its sequence and one ticket event', NEW.seq
           USING ERRCODE = 'check_violation';
       END IF;
       RETURN NEW;
     END $$;


ALTER FUNCTION public.journal_entry_is_an_event() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.legacy_event(command text) RETURNS jsonb
    LANGUAGE plpgsql IMMUTABLE
    AS $$
     BEGIN
       RETURN command::jsonb;
     EXCEPTION WHEN others THEN
       RETURN NULL;
     END $$;


ALTER FUNCTION public.legacy_event(command text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.list_project_connector_changes(in_tenant text, in_project text, in_before bigint, in_max bigint) RETURNS TABLE(change bigint, changed_at timestamp with time zone, authority_kind text, authority_subject text, name text, action text, kind text, settings jsonb)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT h.change, h.changed_at, h.authority_kind, h.authority_subject,
              h.name, h.action, h.kind, h.settings
         FROM project_connector_change h
        WHERE h.tenant=in_tenant AND h.project=in_project
          AND (in_before IS NULL OR h.change < in_before)
        ORDER BY h.change DESC
        LIMIT least(coalesce(in_max, 100), 100)
     $$;


ALTER FUNCTION public.list_project_connector_changes(in_tenant text, in_project text, in_before bigint, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.list_project_connectors(in_tenant text, in_project text) RETURNS TABLE(name text, kind text, settings jsonb, revision bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT c.name, c.kind, c.settings, c.revision
         FROM project_connector c
        WHERE c.tenant=in_tenant AND c.project=in_project
        ORDER BY c.name COLLATE "C"
        LIMIT 32
     $$;


ALTER FUNCTION public.list_project_connectors(in_tenant text, in_project text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.list_project_repository_bindings(in_tenant text, in_project text, in_max bigint) RETURNS TABLE(repository text, bound_at timestamp with time zone, landing_kind text, landing_mode text, landing_policy text, pipelines_writable boolean, pipelines_runnable boolean, retired_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     SELECT b.repository,b.bound_at,b.landing_kind,b.landing_mode,b.landing_policy,
            b.pipelines_writable,b.pipelines_runnable,b.retired_at
       FROM project_repository b
      WHERE b.tenant=in_tenant AND b.project=in_project
      ORDER BY b.bound_at,b.repository
      LIMIT least(coalesce(in_max,200),
                  200)
     $$;


ALTER FUNCTION public.list_project_repository_bindings(in_tenant text, in_project text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.list_repository_bindings(in_max bigint) RETURNS TABLE(tenant text, project text, repository text, bound_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     SELECT b.tenant,b.project,b.repository,b.bound_at FROM project_repository b
      WHERE b.retired_at IS NULL
      ORDER BY b.bound_at,b.tenant,b.project,b.repository
      LIMIT least(coalesce(in_max,1000),
                  1000)
     $$;


ALTER FUNCTION public.list_repository_bindings(in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.list_session_store_streams(in_tenant text, in_project text, in_session text, in_max bigint) RETURNS TABLE(stream text, batches bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT b.stream,count(*)::bigint
         FROM session_store_batch b
        WHERE b.tenant=in_tenant AND b.project=in_project AND b.session=in_session
        GROUP BY b.stream ORDER BY b.stream
        LIMIT least(coalesce(in_max,101),
                    101)
     $$;


ALTER FUNCTION public.list_session_store_streams(in_tenant text, in_project text, in_session text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.list_session_streams(in_secret_digest text, in_generation bigint, in_max bigint) RETURNS TABLE(stream text, batches bigint)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT b.stream,count(*)::bigint
         FROM session_attempt_binding(in_secret_digest,in_generation) k
         JOIN session_store_batch b ON b.tenant=k.tenant AND b.project=k.project
                                   AND b.session=k.session
        GROUP BY b.stream ORDER BY b.stream
        LIMIT least(coalesce(in_max,101),
                    101)
     $$;


ALTER FUNCTION public.list_session_streams(in_secret_digest text, in_generation bigint, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.lose_session_attempt(in_secret_digest text, in_generation bigint, in_evidence text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held text; ended boolean;
     BEGIN
       SELECT a.attempt INTO held FROM session_attempt a
        WHERE a.bearer_secret_digest=in_secret_digest;
       IF NOT FOUND THEN RETURN false; END IF;
       SELECT end_session_attempt(held,in_generation,in_evidence) INTO ended;
       RETURN ended;
     END $$;


ALTER FUNCTION public.lose_session_attempt(in_secret_digest text, in_generation bigint, in_evidence text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.lose_worker_attempt(in_secret_digest text, in_generation bigint, in_evidence text, in_credential text DEFAULT NULL::text, in_reason text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         DECLARE bound record;
         BEGIN
           SELECT a.tenant,a.project,a.execution INTO bound
             FROM execution_attempt a
            WHERE a.capability_secret_digest=in_secret_digest;
           IF NOT FOUND THEN RETURN false; END IF;
           PERFORM 1 FROM execution e
            WHERE e.tenant=bound.tenant AND e.project=bound.project
              AND e.execution=bound.execution FOR UPDATE;
           UPDATE execution_attempt a
              SET state='Lost',evidence=in_evidence,ended_at=now(),
                  lease_owner=NULL,lease_expires_at=NULL,
                  credential_absent=in_credential,
                  credential_absent_reason=in_reason
            WHERE a.capability_secret_digest=in_secret_digest
              AND a.generation=in_generation AND a.state IN ('Placing','Running')
              AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                     ORDER BY ordinal DESC LIMIT 1);
           IF NOT FOUND THEN RETURN false; END IF;
           UPDATE execution e SET retries_spent=e.retries_spent+1,
                                  placement_backoff_from=now()
            WHERE e.tenant=bound.tenant AND e.project=bound.project
              AND e.execution=bound.execution
              AND e.status NOT IN ('Terminal','Cancelled');
           RETURN FOUND;
         END $$;


ALTER FUNCTION public.lose_worker_attempt(in_secret_digest text, in_generation bigint, in_evidence text, in_credential text, in_reason text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.materialize_legacy_execution_requirement() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE configuration jsonb;
     BEGIN
       IF NEW.requirement_identity IS NOT NULL THEN RETURN NEW; END IF;
       SELECT canonical::jsonb INTO STRICT configuration FROM configuration_revision
         WHERE tenant=NEW.tenant AND project=NEW.project
           AND revision=NEW.configuration_revision AND digest=NEW.configuration_digest;
       NEW.requirement_identity=NEW.execution;
       NEW.requirement_value=jsonb_build_object('mode','Container','operatingSystem','Linux',
         'architecture','Amd64','image',configuration->>'image');
       NEW.requirement_digest=encode(sha256(convert_to(format(
         '{"mode":"Container","operatingSystem":"Linux","architecture":"Amd64","image":%s}',
         to_json(configuration->>'image')::text),'UTF8')),'hex');
       NEW.requirement_source='PlatformDefault';
       NEW.platform_default_version=1;
       RETURN NEW;
     END $$;


ALTER FUNCTION public.materialize_legacy_execution_requirement() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.member_scope_project(in_principal text) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT '@member-' || encode(sha256(convert_to(in_principal,'UTF8')),'hex')
     $$;


ALTER FUNCTION public.member_scope_project(in_principal text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.member_thread_limit(in_tenant text, in_project text, in_principal text) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT coalesce(
         (SELECT l.threads_max FROM member_thread_limit l
           WHERE l.tenant=in_tenant AND l.project=in_project
             AND l.principal=in_principal),
         10)
     $$;


ALTER FUNCTION public.member_thread_limit(in_tenant text, in_project text, in_principal text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.native_action_appends_a_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       BEGIN
         PERFORM append_project_change(
           NEW.tenant,NEW.project,'NativeAction',NEW.ticket::text);
         RETURN NULL;
       END $$;


ALTER FUNCTION public.native_action_appends_a_change() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.native_action_resolution_pairs_with_its_kind() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
       DECLARE asked text;
       BEGIN
         SELECT n.kind INTO asked FROM native_action n
          WHERE n.tenant = NEW.tenant AND n.project = NEW.project
            AND n.action = NEW.action;
         IF NOT ((asked = 'TicketEscalation' AND NEW.resolution IN ('Resume', 'Revoke'))
              OR (asked = 'EvaluationApproval' AND NEW.resolution IN ('Approve', 'Reject'))) THEN
           RAISE EXCEPTION '% is not an answer a % asks for', NEW.resolution, asked
             USING ERRCODE = 'integrity_constraint_violation';
         END IF;
         RETURN NEW;
       END $$;


ALTER FUNCTION public.native_action_resolution_pairs_with_its_kind() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.open_agent_session(in_tenant text, in_project text, in_session text, in_kind text, in_principal text, in_parent text, in_capabilities text[], in_credential_slot text, in_system_prompt text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held record; drawn record;
     BEGIN
       IF in_parent IS NOT NULL THEN RETURN 'Conflict'; END IF;
       SELECT s.kind,s.principal,s.capabilities,s.credential_slot,
              s.system_prompt,s.state
         INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.session=in_session
        FOR UPDATE;
       IF FOUND THEN
         RETURN CASE WHEN held.state='Open' AND held.kind=in_kind
                      AND held.principal=in_principal
                      AND held.capabilities IS NOT DISTINCT FROM in_capabilities
                      AND held.credential_slot=in_credential_slot
                      AND held.system_prompt IS NOT DISTINCT FROM in_system_prompt
                     THEN 'AlreadyOpen' ELSE 'Conflict' END;
       END IF;
       IF in_kind='Thread' THEN
         PERFORM pg_advisory_xact_lock(hashtextextended(
         'member-thread-open:' || in_tenant || '/' || in_project || '/' || in_principal, 0));
         IF (SELECT count(*) FROM agent_session s
            WHERE s.tenant=in_tenant AND s.project=in_project AND s.kind='Thread'
              AND s.principal=in_principal AND s.state='Open')>=member_thread_limit(in_tenant,in_project,in_principal) THEN
           RETURN 'Conflict';
         END IF;
       END IF;
       SELECT a.account,a.cluster INTO STRICT drawn FROM capacity_account a
        WHERE a.account=project_capacity_account(in_tenant,in_project);
       INSERT INTO agent_session
         (tenant,project,session,kind,principal,capabilities,
          credential_slot,account,cluster,system_prompt)
       VALUES(in_tenant,in_project,in_session,in_kind,in_principal,
              in_capabilities,in_credential_slot,drawn.account,drawn.cluster,
              in_system_prompt);
       RETURN 'Opened';
     END $$;


ALTER FUNCTION public.open_agent_session(in_tenant text, in_project text, in_session text, in_kind text, in_principal text, in_parent text, in_capabilities text[], in_credential_slot text, in_system_prompt text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.open_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_project text, in_session text, in_capabilities text[], in_agent_reference text, in_attempt text, in_assignment text, in_bearer text, in_secret_digest text, in_lease_secs bigint, in_backoff_secs bigint, in_held_max bigint, in_invocation jsonb, in_image text, in_launch jsonb, in_idle_secs bigint, in_host_capabilities text[]) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE kept record; numbered bigint; current text; named jsonb; routed text;
     BEGIN
       IF in_invocation IS NULL OR jsonb_typeof(in_invocation)<>'object'
          OR in_launch IS NULL OR jsonb_typeof(in_launch)<>'object' THEN
         RAISE EXCEPTION 'chat host session attempt % is opened without the invocation and launch its host fetches',
           in_attempt USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       PERFORM pg_advisory_xact_lock(hashtextextended(
         'chat-host-claim:' || in_tenant || '/' || in_owner, 0));
       SELECT h.credentials_named INTO named FROM chat_host h
        WHERE h.tenant=in_tenant AND h.owner=in_owner AND h.principal=in_principal
          AND (in_project=member_scope_project(in_owner)
               OR EXISTS(SELECT 1 FROM project p
                          WHERE p.tenant=h.tenant AND p.project=in_project
                            AND p.lifecycle='Active'));
       IF NOT FOUND THEN RETURN 'NotClaimable'; END IF;
       IF (SELECT count(*) FROM session_attempt h
            WHERE h.tenant=in_tenant AND h.holder_kind='ChatHost' AND h.pool=in_owner
              AND h.pool_principal=in_principal
              AND h.state IN ('Placing','Running'))>=in_held_max THEN
         RETURN 'PoolFull';
       END IF;
       SELECT s.state,s.kind,s.principal,s.capabilities,s.agent_reference,s.standing
         INTO kept FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.session=in_session
          FOR UPDATE;
       IF NOT FOUND THEN RETURN 'NotClaimable'; END IF;
       IF in_host_capabilities IS NOT NULL AND kept.kind<>'Thread' THEN
         RAISE EXCEPTION 'chat host session attempt % names its host''s capabilities for a session that is no thread',
           in_attempt USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       routed:=session_waiting_route(in_tenant,in_project,in_session);
       IF kept.state<>'Open'
          OR kept.kind NOT IN ('Thread','Inquiry')
          OR kept.principal IS DISTINCT FROM in_owner
          OR kept.capabilities IS DISTINCT FROM in_capabilities
          OR kept.agent_reference IS DISTINCT FROM in_agent_reference
          OR EXISTS(SELECT 1 FROM session_attempt a
                     WHERE a.tenant=in_tenant AND a.project=in_project
                       AND a.session=in_session
                       AND (a.state IN ('Placing','Running')
                            OR a.ended_at > now() - make_interval(
                                 secs => in_backoff_secs::double precision)))
          OR NOT (routed IS NOT DISTINCT FROM 'Pool'
                  OR (routed IS NULL AND kept.standing
                      AND EXISTS(SELECT 1 FROM (SELECT a.holder_kind,a.pool,a.pool_principal
                   FROM session_attempt a
                  WHERE a.tenant=in_tenant AND a.project=in_project
                    AND a.session=in_session
                  ORDER BY a.attempt_number DESC LIMIT 1) last
                WHERE last.holder_kind='ChatHost' AND last.pool=in_owner
                  AND last.pool_principal=in_principal)))
          OR agent_account_session_paused(in_owner,kept.kind,
               ARRAY(SELECT jsonb_array_elements_text(named->'Claude'))) THEN
         RETURN 'NotClaimable';
       END IF;
       SELECT r.epoch INTO current FROM recovery_epoch r ORDER BY r.ordinal DESC LIMIT 1;
       UPDATE agent_session s SET attempt_next=s.attempt_next+1
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.session=in_session
        RETURNING s.attempt_next-1 INTO numbered;
       INSERT INTO session_attempt
         (tenant,project,session,attempt,attempt_number,generation,recovery_epoch,
          state,lease_owner,lease_expires_at,bearer,bearer_secret_digest,invocation,
          idle_since,pool,pool_principal,holder_kind,idle_secs,idle_unbounded,
          assignment,image,launch,host_capabilities)
       VALUES(in_tenant,in_project,in_session,in_attempt,numbered,1,current,
              'Running',in_owner,
              now()+make_interval(secs => in_lease_secs::double precision),
              in_bearer,in_secret_digest,in_invocation,now(),
              in_owner,in_principal,'ChatHost',in_idle_secs,in_idle_secs IS NULL,
              in_assignment,in_image,in_launch,in_host_capabilities);
       RETURN 'Opened';
     END $$;


ALTER FUNCTION public.open_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_project text, in_session text, in_capabilities text[], in_agent_reference text, in_attempt text, in_assignment text, in_bearer text, in_secret_digest text, in_lease_secs bigint, in_backoff_secs bigint, in_held_max bigint, in_invocation jsonb, in_image text, in_launch jsonb, in_idle_secs bigint, in_host_capabilities text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.open_member_thread(in_tenant text, in_project text, in_principal text, in_session text, in_key text, in_credential_slot text, in_system_prompt text, in_model text, in_effort text) RETURNS TABLE(opened text, session text, threads_max bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held text; allowed bigint; drawn record;
     BEGIN
       PERFORM pg_advisory_xact_lock(hashtextextended(
         'member-thread-open:' || in_tenant || '/' || in_project || '/' || in_principal, 0));
       SELECT s.session INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.kind='Thread' AND s.principal=in_principal AND s.open_key=in_key;
       IF FOUND THEN
         RETURN QUERY SELECT 'AlreadyOpen'::text,held,NULL::bigint; RETURN;
       END IF;
       allowed := member_thread_limit(in_tenant,in_project,in_principal);
       IF (SELECT count(*) FROM agent_session s
            WHERE s.tenant=in_tenant AND s.project=in_project AND s.kind='Thread'
              AND s.principal=in_principal AND s.state='Open')>=allowed THEN
         RETURN QUERY SELECT 'ThreadLimitReached'::text,NULL::text,allowed; RETURN;
       END IF;
       SELECT a.account,a.cluster INTO STRICT drawn FROM capacity_account a
        WHERE a.account=project_capacity_account(in_tenant,in_project);
       INSERT INTO agent_session
         (tenant,project,session,kind,principal,capabilities,credential_slot,
          account,cluster,system_prompt,opened_after_sequence,open_key,
          model,effort)
       VALUES(in_tenant,in_project,in_session,'Thread',in_principal,
              ARRAY['RepositoryRead'::text, 'RunCommands'::text, 'ProjectRead'::text, 'DraftAuthor'::text, 'DraftOriginate'::text, 'TicketDispatch'::text, 'ThreadOffer'::text],
              in_credential_slot,
              drawn.account,drawn.cluster,in_system_prompt,
              coalesce((SELECT max(head.sequence) FROM project_change head),0),
              in_key,in_model,in_effort);
       RETURN QUERY SELECT 'Opened'::text,in_session,NULL::bigint;
     END $$;


ALTER FUNCTION public.open_member_thread(in_tenant text, in_project text, in_principal text, in_session text, in_key text, in_credential_slot text, in_system_prompt text, in_model text, in_effort text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.open_session_attempt(in_tenant text, in_project text, in_session text, in_epoch text, in_attempt text, in_bearer text, in_secret_digest text, in_lease_secs bigint, in_backoff_secs bigint, in_account_max bigint, in_cluster_max bigint, in_invocation jsonb) RETURNS TABLE(opened text, attempt text, generation bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held record; numbered bigint;
     BEGIN
       IF in_invocation IS NULL OR jsonb_typeof(in_invocation)<>'object' THEN
         RAISE EXCEPTION 'session attempt % is opened without an invocation, and its pod fetches the one recorded here',
           in_attempt USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF in_epoch<>(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1) THEN
         RETURN QUERY SELECT 'NotLaunchable'::text,NULL::text,NULL::bigint; RETURN;
       END IF;
       SELECT s.state,s.account,s.cluster INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND project=in_project AND session=in_session FOR UPDATE;
       IF NOT FOUND OR held.state<>'Open'
          OR EXISTS(SELECT 1 FROM session_attempt a
                     WHERE a.tenant=in_tenant AND project=in_project AND session=in_session AND a.state IN ('Placing','Running'))
          OR session_waiting_route(in_tenant,in_project,in_session) IS DISTINCT FROM 'InCluster' THEN
         RETURN QUERY SELECT 'NotLaunchable'::text,NULL::text,NULL::bigint; RETURN;
       END IF;
       IF EXISTS(SELECT 1 FROM session_attempt a
                  WHERE a.tenant=in_tenant AND project=in_project AND session=in_session
                    AND a.ended_at > now() - make_interval(
                          secs => in_backoff_secs::double precision)) THEN
         RETURN QUERY SELECT 'BackingOff'::text,NULL::text,NULL::bigint; RETURN;
       END IF;
       IF (SELECT count(*) FROM session_attempt a
             JOIN agent_session s ON s.tenant=a.tenant AND s.project=a.project
                                 AND s.session=a.session
            WHERE s.account=held.account AND a.state IN ('Placing','Running')
              AND a.pool IS NULL)>=in_account_max THEN
         RETURN QUERY SELECT 'AccountAtMaximum'::text,NULL::text,NULL::bigint; RETURN;
       END IF;
       IF (SELECT count(*) FROM session_attempt a
             JOIN agent_session s ON s.tenant=a.tenant AND s.project=a.project
                                 AND s.session=a.session
            WHERE s.cluster=held.cluster AND a.state IN ('Placing','Running')
              AND a.pool IS NULL)>=in_cluster_max THEN
         RETURN QUERY SELECT 'ClusterFull'::text,NULL::text,NULL::bigint; RETURN;
       END IF;
       UPDATE agent_session s SET attempt_next=s.attempt_next+1
        WHERE s.tenant=in_tenant AND project=in_project AND session=in_session RETURNING s.attempt_next-1 INTO numbered;
       INSERT INTO session_attempt
         (tenant,project,session,attempt,attempt_number,generation,recovery_epoch,
          state,lease_owner,lease_expires_at,bearer,bearer_secret_digest,invocation)
       VALUES(in_tenant,in_project,in_session,in_attempt,numbered,1,in_epoch,'Placing',
              in_attempt,now()+make_interval(secs => in_lease_secs::double precision),
              in_bearer,in_secret_digest,in_invocation);
       RETURN QUERY SELECT 'Opened'::text,in_attempt,1::bigint;
     END $$;


ALTER FUNCTION public.open_session_attempt(in_tenant text, in_project text, in_session text, in_epoch text, in_attempt text, in_bearer text, in_secret_digest text, in_lease_secs bigint, in_backoff_secs bigint, in_account_max bigint, in_cluster_max bigint, in_invocation jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.open_unscoped_thread(in_tenant text, in_principal text, in_session text, in_key text, in_credential_slot text, in_system_prompt text) RETURNS TABLE(opened text, session text, threads_max bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE reserved text; held text; allowed bigint;
     BEGIN
       reserved := member_scope_project(in_principal);
       PERFORM pg_advisory_xact_lock(hashtextextended(
         'member-thread-open:' || in_tenant || '/' || reserved || '/' || in_principal, 0));
       SELECT s.session INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=reserved
          AND s.kind='Thread' AND s.principal=in_principal AND s.open_key=in_key;
       IF FOUND THEN
         RETURN QUERY SELECT 'AlreadyOpen'::text,held,NULL::bigint; RETURN;
       END IF;
       allowed := member_thread_limit(in_tenant,reserved,in_principal);
       IF (SELECT count(*) FROM agent_session s
            WHERE s.tenant=in_tenant AND s.project=reserved AND s.kind='Thread'
              AND s.principal=in_principal AND s.state='Open')>=allowed THEN
         RETURN QUERY SELECT 'ThreadLimitReached'::text,NULL::text,allowed; RETURN;
       END IF;
       INSERT INTO agent_session
         (tenant,project,session,kind,principal,capabilities,credential_slot,
          account,cluster,system_prompt,opened_after_sequence,open_key,scope)
       VALUES(in_tenant,reserved,in_session,'Thread',in_principal,
              ARRAY['MemberRead']::text[],in_credential_slot,
              NULL,NULL,in_system_prompt,
              coalesce((SELECT max(head.sequence) FROM project_change head),0),
              in_key,'Member');
       RETURN QUERY SELECT 'Opened'::text,in_session,NULL::bigint;
     END $$;


ALTER FUNCTION public.open_unscoped_thread(in_tenant text, in_principal text, in_session text, in_key text, in_credential_slot text, in_system_prompt text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.owned_themes(in_principal text) RETURNS TABLE(theme bigint, document jsonb)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT t.theme, t.document FROM owned_theme t
        WHERE t.principal = in_principal
        ORDER BY t.theme
     $$;


ALTER FUNCTION public.owned_themes(in_principal text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.place_session_attempt(in_attempt text, in_generation bigint, in_placement text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       UPDATE session_attempt a
          SET state='Running',placement=in_placement,
              idle_since=CASE WHEN EXISTS(
                SELECT 1 FROM session_turn t
                 WHERE t.tenant=a.tenant AND t.project=a.project
                   AND t.session=a.session AND t.attempt=a.attempt
                   AND t.state='Claimed') THEN NULL ELSE now() END
        WHERE a.attempt=in_attempt AND a.generation=in_generation
          AND a.state='Placing' AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1);
       RETURN FOUND;
     END $$;


ALTER FUNCTION public.place_session_attempt(in_attempt text, in_generation bigint, in_placement text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.pool_session_assignments(in_tenant text, in_project text, in_pool text, in_principal text, in_assignments text[]) RETURNS SETOF text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.assignment FROM session_attempt a
        WHERE a.tenant=in_tenant AND a.project=in_project AND a.pool=in_pool
          AND a.pool_principal=in_principal AND a.assignment=ANY(in_assignments)
     $$;


ALTER FUNCTION public.pool_session_assignments(in_tenant text, in_project text, in_pool text, in_principal text, in_assignments text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.press_agent_account(in_principal text, in_agent text) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH pressed AS (
         INSERT INTO agent_account_press AS kept (principal, agent, pressed_at)
           SELECT in_principal, in_agent, now()
             FROM agent_account_pause(in_principal, in_agent) h
            WHERE 'limit' = ANY(h.reasons)
         ON CONFLICT (principal, agent) DO UPDATE
           SET pressed_at = EXCLUDED.pressed_at, spent_at = NULL
         RETURNING 1)
       SELECT EXISTS (SELECT 1 FROM pressed)
     $$;


ALTER FUNCTION public.press_agent_account(in_principal text, in_agent text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_active_work(in_tenant text, in_project text) RETURNS TABLE(queued bigint, admitted bigint, launching bigint, running bigint, cluster_slots_max bigint, cluster_active bigint, account_maximum bigint, account_active bigint, account_deficit bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT own.queued, own.admitted, own.launching, own.running,
              coalesce(c.slots_max, 0)::bigint, coalesce(clustered.active, 0),
              coalesce(a.maximum, 0)::bigint, coalesce(held.active, 0),
              greatest(coalesce(a.reserved, 0) - coalesce(held.active, 0), 0)::bigint
         FROM (SELECT count(*) FILTER (WHERE e.status = 'Queued' AND e.requirement_value IS NOT NULL)    AS queued,
                      count(*) FILTER (WHERE e.status = 'Admitted')  AS admitted,
                      count(*) FILTER (WHERE e.status = 'Launching'
                                         AND live.started_at IS NULL) AS launching,
                      count(*) FILTER (WHERE e.status = 'Running'
                                          OR (e.status = 'Launching'
                                              AND live.started_at IS NOT NULL)) AS running
                 FROM execution e
                 LEFT JOIN LATERAL (SELECT r.started_at FROM execution_attempt x
                     LEFT JOIN execution_run r ON r.tenant = x.tenant AND r.project = x.project
                      AND r.execution = x.execution AND r.attempt = x.attempt
                    WHERE x.tenant = e.tenant AND x.project = e.project
                      AND x.execution = e.execution AND x.state IN ('Placing','Running')
                    ORDER BY x.attempt_number DESC LIMIT 1) live ON true
                WHERE e.tenant = in_tenant AND e.project = in_project) own
         LEFT JOIN capacity_account a
                ON a.account = project_capacity_account(in_tenant, in_project)
         LEFT JOIN execution_cluster c ON c.cluster = a.cluster
         LEFT JOIN LATERAL (SELECT count(*) AS active FROM execution x
                             WHERE x.cluster = a.cluster
                               AND x.status IN ('Admitted','Launching','Running')) clustered ON true
         LEFT JOIN LATERAL (SELECT count(*) AS active FROM execution x
                             WHERE x.account = a.account
                               AND x.status IN ('Admitted','Launching','Running')) held ON true
     $$;


ALTER FUNCTION public.project_active_work(in_tenant text, in_project text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_capacity_account(in_tenant text, in_project text) RETURNS text
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
       SELECT octet_length(in_tenant)::text || ':' || in_tenant
           || octet_length(in_project)::text || ':' || in_project
     $$;


ALTER FUNCTION public.project_capacity_account(in_tenant text, in_project text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_change_retains(in_cursor bigint) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT in_cursor >= coalesce(min(sequence),in_cursor + 1) - 1 FROM project_change
     $$;


ALTER FUNCTION public.project_change_retains(in_cursor bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_creation_is_immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ BEGIN
         IF TG_OP='UPDATE' AND TG_TABLE_NAME='tenant'
            AND to_jsonb(NEW)-'display_name' = to_jsonb(OLD)-'display_name' THEN
           RETURN NEW;
         END IF;
         IF TG_OP='DELETE' THEN
           IF TG_TABLE_NAME='tenant' THEN
             IF NOT EXISTS(SELECT 1 FROM public.project p WHERE p.tenant=OLD.tenant) THEN
               RETURN OLD;
             END IF;
           ELSIF TG_TABLE_NAME='project_creation_grant' THEN
             IF EXISTS(SELECT 1 FROM public.project_creation_operation o
                         JOIN public.project p ON p.tenant=o.tenant AND p.project=o.project
                        WHERE o.operation=OLD.operation AND p.lifecycle='Deleting') THEN
               RETURN OLD;
             END IF;
           ELSIF EXISTS(SELECT 1 FROM public.project p
                 WHERE p.tenant=OLD.tenant AND p.project=OLD.project
                   AND p.lifecycle='Deleting') THEN
             RETURN OLD;
           END IF;
         END IF;
         RAISE EXCEPTION '% rows are immutable', TG_TABLE_NAME
           USING ERRCODE='integrity_constraint_violation'; END $$;


ALTER FUNCTION public.project_creation_is_immutable() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_deletion_holds(in_tenant text, in_project text) RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT array_remove(ARRAY[CASE WHEN EXISTS(SELECT 1 FROM public.journal_entry h WHERE h.tenant=p.tenant AND h.project=p.project) THEN 'ReleasedTicket' END,
           CASE WHEN EXISTS(SELECT 1 FROM public.execution h WHERE h.tenant=p.tenant AND h.project=p.project) THEN 'Execution' END,
           CASE WHEN EXISTS(SELECT 1 FROM public.agent_session h WHERE h.tenant=p.tenant AND h.project=p.project) THEN 'Session' END,
           CASE WHEN EXISTS(SELECT 1 FROM public.action_observation h WHERE h.tenant=p.tenant AND h.project=p.project) THEN 'ActionObservation' END]::text[], NULL)
           FROM public.project p
          WHERE p.tenant=in_tenant AND p.project=in_project
       $$;


ALTER FUNCTION public.project_deletion_holds(in_tenant text, in_project text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_draws_a_capacity_account() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       INSERT INTO capacity_account (account, cluster, reserved, maximum, policy_revision)
       VALUES (project_capacity_account(NEW.tenant, NEW.project), 'default', 1, 8, 1)
       ON CONFLICT (account) DO NOTHING;
       RETURN NULL;
     END $$;


ALTER FUNCTION public.project_draws_a_capacity_account() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_landing_queue_candidates(in_tenant text, in_project text) RETURNS TABLE(ticket bigint, phase text, brief text, rank bigint, holder_since timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH queued AS (
         SELECT d.ticket, d.brief, d.brief->>'repository' AS repository,
                CASE WHEN d.brief->'finalization'->>'mode' = 'PullRequestMerge'
                     THEN d.brief->'finalization'->>'target'
                     ELSE coalesce(d.brief->'finalization'->>'target',
                                   d.brief->>'branch')
                END AS target
           FROM ticket_definition d
          WHERE d.tenant = in_tenant AND d.project = in_project
            AND d.brief->>'landing' IN ('Serialized', 'Stacked')
            AND d.brief->'finalization'->>'mode' IN ('Push', 'PullRequestMerge')
       ), candidate AS (
         SELECT q.ticket, p.phase, q.brief, q.repository, q.target,
                ticket_finalization_rank(in_tenant, in_project, q.ticket) AS rank
           FROM queued q
           JOIN ticket_projection p
             ON p.tenant = in_tenant AND p.project = in_project
            AND p.ticket = q.ticket
          WHERE p.phase IN ('Work', 'Evaluation', 'Finalization')
       ), event AS (
         SELECT j.seq, j.entry::jsonb->'event' AS event
           FROM journal_entry j
          WHERE j.tenant = in_tenant AND j.project = in_project
            AND j.entry IS JSON OBJECT
       ), stop AS (
         SELECT e.seq,
                CASE e.event->>'type'
                  WHEN 'TicketRevoked' THEN e.event->'value'
                  ELSE e.event->'value'->'ticket'
                END AS ticket
           FROM event e
          WHERE e.event->>'type' IN (
                  'TicketRevoked', 'TicketFinalizationSucceeded',
                  'TicketFinalizationUnavailable',
                  'TicketEvaluationReworkStarted',
                  'TicketEvaluationFailureEscalated',
                  'TicketEvaluationBlocked', 'TicketWorkProcessFailed',
                  'TicketWorkExecutionUnavailable')
             OR (e.event->>'type' = 'TicketFinalizationNeedsWork'
                 AND EXISTS (
                   SELECT 1
                     FROM finalization_request f
                     JOIN finalization_attempt a
                       ON a.tenant = f.tenant AND a.project = f.project
                      AND a.request = f.request
                    WHERE f.tenant = in_tenant AND f.project = in_project
                      AND f.kind = 'RunFinalizer'
                      AND to_jsonb(f.ticket) = e.event->'value'->'ticket'
                      AND to_jsonb(f.work_cycle) = e.event->'value'->'workCycle'
                      AND to_jsonb(f.finalization_generation)
                          = e.event->'value'->'generation'
                      AND a.outcome = 'Failed'
                      AND (a.failure_kind IS NULL
                           OR a.failure_kind NOT IN ('RecheckRequired', 'Restack'))))
       )
       SELECT c.ticket, c.phase, c.brief::text, c.rank,
              (SELECT j.committed_at
                 FROM journal_entry j
                WHERE j.tenant = in_tenant AND j.project = in_project
                  AND c.rank IS NOT NULL
                  AND j.seq = greatest(c.rank, (
                        SELECT max(s.seq)
                          FROM queued q
                          CROSS JOIN LATERAL (
                            SELECT max(f.authorizing_seq) AS seq
                              FROM finalization_request f
                             WHERE f.tenant = in_tenant AND f.project = in_project
                               AND f.ticket = q.ticket AND f.kind = 'RunFinalizer'
                               AND (f.authorizing_seq, f.ticket) < (c.rank, c.ticket)) ahead
                          CROSS JOIN LATERAL (
                            SELECT min(t.seq) AS seq
                              FROM stop t
                             WHERE t.ticket = to_jsonb(q.ticket)
                               AND t.seq > ahead.seq) s
                         WHERE q.ticket <> c.ticket
                           AND q.repository = c.repository
                           AND q.target IS NOT DISTINCT FROM c.target)))
         FROM candidate c
     $$;


ALTER FUNCTION public.project_landing_queue_candidates(in_tenant text, in_project text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_notification_appends_a_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       PERFORM append_project_change(NEW.tenant,NEW.project,NEW.kind,NEW.resource);
       RETURN NULL;
     END $$;


ALTER FUNCTION public.project_notification_appends_a_change() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_repository_bind_operation_is_immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ BEGIN
         IF TG_OP='DELETE' AND EXISTS(SELECT 1 FROM public.project p
                 WHERE p.tenant=OLD.tenant AND p.project=OLD.project
                   AND p.lifecycle='Deleting') THEN RETURN OLD; END IF;
         RAISE EXCEPTION 'repository bind operations are immutable'
           USING ERRCODE='integrity_constraint_violation'; END $$;


ALTER FUNCTION public.project_repository_bind_operation_is_immutable() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_repository_is_immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ BEGIN
       IF TG_OP='UPDATE'
          AND to_jsonb(NEW)-'landing_kind'-'landing_mode'-'landing_policy'-'pipelines_writable'-'pipelines_runnable'-'retired_at'
            = to_jsonb(OLD)-'landing_kind'-'landing_mode'-'landing_policy'-'pipelines_writable'-'pipelines_runnable'-'retired_at'
         THEN RETURN NEW; END IF;
       IF TG_OP='DELETE' AND EXISTS(SELECT 1 FROM public.project p
                 WHERE p.tenant=OLD.tenant AND p.project=OLD.project
                   AND p.lifecycle='Deleting') THEN RETURN OLD; END IF;
       RAISE EXCEPTION 'repository bindings are immutable but for their landing, their pipelines and their retirement'
         USING ERRCODE='integrity_constraint_violation'; END $$;


ALTER FUNCTION public.project_repository_is_immutable() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.project_tenure_is_fenced() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     DECLARE
       was_live boolean;
       is_live  boolean;
     BEGIN
       IF NEW.fencing_epoch < OLD.fencing_epoch THEN
         RAISE EXCEPTION
           'project %/% would move its fencing epoch backwards, and a fence only advances',
           OLD.tenant, OLD.project
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       was_live := OLD.owner IS NOT NULL AND OLD.lease_expires_at > now();
       is_live  := NEW.owner IS NOT NULL AND NEW.lease_expires_at > now();
       IF is_live AND NEW.fencing_epoch = OLD.fencing_epoch
          AND NOT (was_live
                   AND NEW.owner = OLD.owner
                   AND NEW.recovery_epoch IS NOT DISTINCT FROM OLD.recovery_epoch)
       THEN
         RAISE EXCEPTION
           'project %/% would take a tenure without advancing its fencing epoch',
           OLD.tenant, OLD.project
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       RETURN NEW;
     END
     $$;`,
  `CREATE FUNCTION public.project_vacated(in_tenant text, in_project text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT EXISTS(SELECT 1 FROM public.project_vacancy v
                        WHERE v.tenant=in_tenant AND v.project=in_project)
       $$;


ALTER FUNCTION public.project_vacated(in_tenant text, in_project text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.public_ticket_command_is_valid(command jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $$
     BEGIN
       IF command IS NULL OR jsonb_typeof(command) <> 'object'
          OR jsonb_typeof(command->'version') <> 'number'
          OR command->>'version' <> '1' THEN
         RETURN false;
       END IF;
       IF command->>'command' = 'Decide' THEN
         RETURN NOT command ? 'event'
           AND decision_command_is_valid(command->'ticketCommand')
           AND command->'ticketCommand'->>'type' NOT IN ('CreateTicket', 'UpdateTicket');
       END IF;
       IF command->>'command' = 'ReleaseDraft' THEN
         RETURN command_integer(command->'ticket') AND (command->>'ticket')::numeric >= 1
           AND command_integer(command->'authoringVersion') AND (command->>'authoringVersion')::numeric >= 1
           AND jsonb_typeof(command->'configurationRevision')='string'
           AND length(command->>'configurationRevision') BETWEEN 1 AND 256;
       END IF;
       IF command->>'command' = 'UpdateTicket' THEN
         RETURN command_integer(command->'ticket') AND (command->>'ticket')::numeric >= 1
           AND command_integer(command->'expectedRevision')
           AND (command->>'expectedRevision')::numeric >= 1
           AND command_integer(command->'authoringVersion') AND (command->>'authoringVersion')::numeric >= 1
           AND jsonb_typeof(command->'configurationRevision')='string'
           AND length(command->>'configurationRevision') BETWEEN 1 AND 256;
       END IF;
       IF command->>'command' = 'ChangeTicketOverrides' THEN
         RETURN (command - ARRAY['version', 'command', 'ticket', 'action', 'authorizingSeq', 'overrides']) = '{}'::jsonb
           AND command_integer(command->'ticket') AND (command->>'ticket')::numeric >= 1
           AND jsonb_typeof(command->'action') = 'string'
           AND length(command->>'action') BETWEEN 1 AND 256
           AND command_integer(command->'authorizingSeq')
           AND (command->>'authorizingSeq')::numeric >= 1
           AND jsonb_typeof(command->'overrides') = 'object'
           AND length((command->'overrides')::text) <= 65536;
       END IF;
       RETURN command->>'command' = 'ResolveNativeAction'
         AND jsonb_typeof(command->'action') = 'string'
         AND length(command->>'action') BETWEEN 1 AND 256
         AND command_integer(command->'authorizingSeq')
         AND (command->>'authorizingSeq')::numeric >= 1
         AND command->>'resolution' IN ('Resume', 'Revoke', 'Approve', 'Reject')
         AND (command->'feedback' IS NULL
              OR (jsonb_typeof(command->'feedback') = 'string'
                  AND length(command->>'feedback') BETWEEN 1 AND 7922
                  AND command->>'feedback' ~ '\\S'
                  AND command->>'feedback' !~ '[[:cntrl:]]'));
     END $$;


ALTER FUNCTION public.public_ticket_command_is_valid(command jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.publish_project_notification(in_tenant text, in_project text, in_kind text, in_resource text, in_project_seq bigint, in_authoring_version bigint) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE allocated bigint; retention_max constant bigint := 1000;
     BEGIN
       UPDATE project SET notification_next=notification_next+1
        WHERE tenant=in_tenant AND project=in_project
        RETURNING notification_next-1 INTO allocated;
       IF allocated IS NULL THEN RAISE EXCEPTION 'notification project is absent'; END IF;
       INSERT INTO project_notification
         (tenant,project,ordinal,kind,resource,project_seq,authoring_version)
       VALUES (in_tenant,in_project,allocated,in_kind,in_resource,in_project_seq,in_authoring_version);
       DELETE FROM project_notification
        WHERE tenant=in_tenant AND project=in_project AND ordinal <= allocated-retention_max;
       RETURN allocated;
     END $$;


ALTER FUNCTION public.publish_project_notification(in_tenant text, in_project text, in_kind text, in_resource text, in_project_seq bigint, in_authoring_version bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.publish_session_live(in_tenant text, in_project text, in_session text, in_turn text, in_payloads text[]) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held boolean;
     BEGIN
       PERFORM pg_advisory_xact_lock_shared(hashtextextended('session-turn-live:'||in_turn,0));
       held:=EXISTS(SELECT 1 FROM session_turn t
                     WHERE t.tenant=in_tenant AND t.project=in_project
                       AND t.session=in_session AND t.state='Claimed'
                       AND t.turn=in_turn);
       PERFORM pg_notify('chuggy_session_live',listed.payload)
          FROM unnest(in_payloads) WITH ORDINALITY AS listed(payload,place)
         WHERE CASE WHEN held THEN true
                    ELSE listed.payload::jsonb#>>'{event,live}'='End' END
         ORDER BY listed.place;
       RETURN held;
     END $$;


ALTER FUNCTION public.publish_session_live(in_tenant text, in_project text, in_session text, in_turn text, in_payloads text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.rate_limited_tickets(in_losses_max bigint, in_rate_limits_max bigint, in_tickets_max integer) RETURNS TABLE(tenant text, project text, ticket bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.tenant, a.project, a.ticket
         FROM native_action a
         JOIN project p ON p.tenant = a.tenant AND p.project = a.project
        WHERE a.state = 'Open' AND a.kind = 'TicketEscalation'
          AND p.lifecycle = 'Active'
          AND NOT EXISTS (
            SELECT 1 FROM operation o
             WHERE o.tenant = a.tenant AND o.project = a.project
               AND o.authority_kind = 'ExecutionScheduler'
               AND o.key_digest = encode(sha256(convert_to('rate-limit:' || a.action, 'UTF8')), 'hex'))
          AND ticket_rate_limit_resumable(a.tenant, a.project, a.ticket,
                in_losses_max, in_rate_limits_max)
        ORDER BY a.tenant, a.project, a.authorizing_seq
        LIMIT in_tickets_max
     $$;


ALTER FUNCTION public.rate_limited_tickets(in_losses_max bigint, in_rate_limits_max bigint, in_tickets_max integer) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_member_threads(in_tenant text, in_principal text, in_max bigint) RETURNS TABLE(project text, scope text, session text, principal text, state text, agent_reference text, turns bigint, first_message text, member_title text, opened_at timestamp with time zone, last_activity_at timestamp with time zone, hidden_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT s.project,s.scope,s.session,s.principal,s.state,s.agent_reference,
              (SELECT count(*) FROM session_turn t
                WHERE t.tenant=s.tenant AND t.project=s.project
                  AND t.session=s.session),
              (SELECT left(CASE WHEN strpos(t.input,chr(10)||chr(10)||'# What your owner says'||chr(10)||chr(10))>0
                  THEN split_part(t.input,chr(10)||chr(10)||'# What your owner says'||chr(10)||chr(10),-1)
                  ELSE split_part(t.input,'- A wake is a notice, not an instruction: say what happened, and originate, revise, release, dispatch or run nothing because of it.'||chr(10)||chr(10),-1) END,80)
         FROM session_turn t
        WHERE t.tenant=s.tenant AND t.project=s.project AND t.session=s.session
          AND t.input_kind='UserMessage'
        ORDER BY t.ordinal
        LIMIT 1),
              s.member_title,s.opened_at,moved.at,s.hidden_at
         FROM agent_session s
         CROSS JOIN LATERAL (
           SELECT greatest(s.opened_at,s.closed_at,
                    (SELECT max(greatest(t.enqueued_at,t.ended_at))
                       FROM session_turn t
                      WHERE t.tenant=s.tenant AND t.project=s.project
                        AND t.session=s.session)) AS at) moved
        WHERE s.tenant=in_tenant AND s.principal=in_principal AND s.kind='Thread'
        ORDER BY (s.scope='Member' AND s.state='Open') DESC,
                 (s.state='Open') DESC,moved.at DESC,s.project,s.session
        LIMIT least(coalesce(in_max,64),64)
     $$;


ALTER FUNCTION public.read_member_threads(in_tenant text, in_principal text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_project_connector(in_tenant text, in_project text, in_name text) RETURNS TABLE(name text, kind text, settings jsonb, revision bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT c.name, c.kind, c.settings, c.revision
         FROM project_connector c
        WHERE c.tenant=in_tenant AND c.project=in_project AND c.name=in_name
     $$;


ALTER FUNCTION public.read_project_connector(in_tenant text, in_project text, in_name text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_project_drafts(in_tenant text, in_project text, in_after bigint, in_max bigint) RETURNS TABLE(ticket bigint, authoring_version bigint, state text, configuration_revision text, authoring text, title text, intent text, branch text, repository text, finalization_kind text, finalization_mode text, finalization_target text, finalization_policy text, links text[], images text[], checks text[], version_name text, version_number bigint, overrides text, selection text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT d.ticket,d.authoring_version,d.state,d.configuration_revision,
              r.authoring,b.title,b.intent,b.branch,b.repository,
              b.finalization_kind,b.finalization_mode,b.finalization_target,b.finalization_policy,
              (SELECT array_agg(k.url ORDER BY k.ordinal) FROM draft_brief_link k
                WHERE k.tenant=d.tenant AND k.project=d.project
                  AND k.ticket=d.ticket),
              (SELECT array_agg(i.artifact ORDER BY i.ordinal) FROM draft_brief_image i
                WHERE i.tenant=d.tenant AND i.project=d.project
                  AND i.ticket=d.ticket),
              (SELECT array_agg(c.command ORDER BY c.ordinal) FROM draft_brief_check c
                WHERE c.tenant=d.tenant AND c.project=d.project
                  AND c.ticket=d.ticket),
              v.name,v.number,r.overrides::text,r.selection::text
         FROM draft d
         JOIN draft_revision r USING (tenant,project,ticket,authoring_version)
         LEFT JOIN draft_brief b
           ON b.tenant=d.tenant AND b.project=d.project AND b.ticket=d.ticket
         LEFT JOIN repository_configuration_provenance p
           ON p.tenant=d.tenant AND p.project=d.project
          AND p.revision=d.configuration_revision
         LEFT JOIN repository_configuration_version v
           ON v.tenant=d.tenant AND v.project=d.project
          AND v.name=p.name AND v.digest=p.digest
        WHERE d.tenant=in_tenant AND d.project=in_project AND d.state='Draft'
          AND d.ticket>coalesce(in_after,0)
        ORDER BY d.ticket
        LIMIT least(coalesce(in_max,101),
                    101)
     $$;


ALTER FUNCTION public.read_project_drafts(in_tenant text, in_project text, in_after bigint, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_project_repository_binding(in_tenant text, in_project text, in_repository text) RETURNS TABLE(repository text, recovery_epoch text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     SELECT b.repository,b.recovery_epoch FROM project_repository b
      WHERE b.tenant=in_tenant AND b.project=in_project
        AND (in_repository IS NULL OR b.repository=in_repository)
        AND (in_repository IS NOT NULL OR b.retired_at IS NULL)
      ORDER BY b.bound_at,b.repository LIMIT 1
     $$;


ALTER FUNCTION public.read_project_repository_binding(in_tenant text, in_project text, in_repository text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_project_repository_landing(in_tenant text, in_project text, in_repository text) RETURNS TABLE(repository text, bound_at timestamp with time zone, landing_kind text, landing_mode text, landing_policy text, pipelines_writable boolean, pipelines_runnable boolean, retired_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     SELECT b.repository,b.bound_at,b.landing_kind,b.landing_mode,b.landing_policy,
            b.pipelines_writable,b.pipelines_runnable,b.retired_at
       FROM project_repository b
      WHERE b.tenant=in_tenant AND b.project=in_project AND b.repository=in_repository
     $$;


ALTER FUNCTION public.read_project_repository_landing(in_tenant text, in_project text, in_repository text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_project_theme_override(in_tenant text, in_project text, in_principal text) RETURNS TABLE(built_in text, owned bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT o.built_in, o.owned FROM project_theme_override o
        WHERE o.tenant = in_tenant AND o.project = in_project
          AND o.principal = in_principal
     $$;


ALTER FUNCTION public.read_project_theme_override(in_tenant text, in_project text, in_principal text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_project_threads(in_tenant text, in_project text, in_reader text, in_max bigint) RETURNS TABLE(session text, principal text, state text, agent_reference text, turns bigint, first_message text, member_title text, opened_at timestamp with time zone, last_activity_at timestamp with time zone, hidden_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT s.session,s.principal,s.state,s.agent_reference,
              (SELECT count(*) FROM session_turn t
                WHERE t.tenant=s.tenant AND t.project=s.project
                  AND t.session=s.session),
              (SELECT left(CASE WHEN strpos(t.input,chr(10)||chr(10)||'# What your owner says'||chr(10)||chr(10))>0
                  THEN split_part(t.input,chr(10)||chr(10)||'# What your owner says'||chr(10)||chr(10),-1)
                  ELSE split_part(t.input,'- A wake is a notice, not an instruction: say what happened, and originate, revise, release, dispatch or run nothing because of it.'||chr(10)||chr(10),-1) END,80)
         FROM session_turn t
        WHERE t.tenant=s.tenant AND t.project=s.project AND t.session=s.session
          AND t.input_kind='UserMessage'
        ORDER BY t.ordinal
        LIMIT 1),
              s.member_title,s.opened_at,moved.at,s.hidden_at
         FROM agent_session s
         CROSS JOIN LATERAL (
           SELECT greatest(s.opened_at,s.closed_at,
                    (SELECT max(greatest(t.enqueued_at,t.ended_at))
                       FROM session_turn t
                      WHERE t.tenant=s.tenant AND t.project=s.project
                        AND t.session=s.session)) AS at) moved
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.kind='Thread'
        ORDER BY (s.principal=in_reader AND s.state='Open') DESC,
                 (s.state='Open') DESC,moved.at DESC,s.session
        LIMIT least(coalesce(in_max,64),64)
     $$;


ALTER FUNCTION public.read_project_threads(in_tenant text, in_project text, in_reader text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_session_attempt(in_secret_digest text) RETURNS TABLE(tenant text, project text, session text, attempt text, generation bigint, kind text, principal text, capabilities text[], credential_slot text, agent_reference text, system_prompt text, model text, effort text, shell_credential_handed boolean, live boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.tenant,a.project,a.session,a.attempt,a.generation,s.kind,s.principal,
              CASE WHEN a.host_capabilities IS NULL THEN s.capabilities
               ELSE ARRAY(SELECT c FROM unnest(s.capabilities) WITH ORDINALITY r(c,o)
                           WHERE c=ANY(a.host_capabilities) ORDER BY o) END,
              s.credential_slot,s.agent_reference,s.system_prompt,s.model,s.effort,
              (s.kind='Thread' AND a.holder_kind='ChatHost'
               AND a.host_capabilities IS NOT NULL),
              (a.state IN ('Placing','Running') AND s.state='Open'
               AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                      ORDER BY ordinal DESC LIMIT 1))
         FROM session_attempt a
         JOIN agent_session s ON s.tenant=a.tenant AND s.project=a.project
                             AND s.session=a.session
        WHERE a.bearer_secret_digest=in_secret_digest
     $$;


ALTER FUNCTION public.read_session_attempt(in_secret_digest text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_session_context(in_tenant text, in_project text, in_session text, in_after bigint, in_max bigint) RETURNS TABLE(turn text, turn_ordinal bigint, reading bigint, cause text, compaction_trigger text, compaction_tokens_before bigint, compaction_tokens_after bigint, context_window jsonb, recorded_at timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH paged AS (
         SELECT f.turn_ordinal FROM session_turn_context f
          WHERE f.tenant=in_tenant AND f.project=in_project AND f.session=in_session
            AND f.reading=1 AND f.turn_ordinal>coalesce(in_after,0)
          ORDER BY f.turn_ordinal
          LIMIT least(coalesce(in_max,4),4))
       SELECT t.turn,c.turn_ordinal,c.reading,c.cause,c.compaction_trigger,
              c.compaction_tokens_before,c.compaction_tokens_after,
              c.context_window,c.recorded_at
         FROM paged p
         JOIN session_turn_context c
           ON c.tenant=in_tenant AND c.project=in_project AND c.session=in_session
          AND c.turn_ordinal=p.turn_ordinal
         JOIN session_turn t
           ON t.tenant=c.tenant AND t.project=c.project AND t.session=c.session
          AND t.ordinal=c.turn_ordinal
        ORDER BY c.turn_ordinal,c.reading
     $$;


ALTER FUNCTION public.read_session_context(in_tenant text, in_project text, in_session text, in_after bigint, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_session_opening(in_tenant text, in_project text, in_session text) RETURNS TABLE(system_prompt text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT s.system_prompt
         FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.session=in_session
     $$;


ALTER FUNCTION public.read_session_opening(in_tenant text, in_project text, in_session text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_session_store(in_secret_digest text, in_generation bigint, in_stream text, in_after bigint, in_limit bigint) RETURNS TABLE(session text, batch bigint, digest text, bytes bigint)
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT b.session,b.batch,b.digest,b.bytes
         FROM session_attempt_binding(in_secret_digest,in_generation) k
         JOIN session_store_batch b ON b.tenant=k.tenant AND b.project=k.project
                                   AND b.session=k.session
        WHERE b.stream=in_stream AND b.batch>coalesce(in_after,0)
        ORDER BY b.batch
        LIMIT least(coalesce(in_limit,8),
                    8)
     $$;


ALTER FUNCTION public.read_session_store(in_secret_digest text, in_generation bigint, in_stream text, in_after bigint, in_limit bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_session_store_batches(in_tenant text, in_project text, in_session text, in_stream text, in_after bigint, in_max bigint) RETURNS TABLE(stream text, batch bigint, digest text, bytes bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT b.stream,b.batch,b.digest,b.bytes
         FROM session_store_batch b
        WHERE b.tenant=in_tenant AND b.project=in_project AND b.session=in_session
          AND b.stream=in_stream AND b.batch>coalesce(in_after,0)
        ORDER BY b.batch
        LIMIT least(coalesce(in_max,8),
                    8)
     $$;


ALTER FUNCTION public.read_session_store_batches(in_tenant text, in_project text, in_session text, in_stream text, in_after bigint, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_session_task(in_secret_digest text) RETURNS TABLE(tenant text, project text, session text, attempt text, generation bigint, kind text, credential_slot text, live boolean, invocation jsonb, launch jsonb)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT a.tenant,a.project,a.session,a.attempt,a.generation,
                s.kind,s.credential_slot,
                (a.state IN ('Placing','Running') AND s.state='Open'
                 AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                        ORDER BY ordinal DESC LIMIT 1)),
                a.invocation,a.launch
           FROM session_attempt a
           JOIN agent_session s ON s.tenant=a.tenant AND s.project=a.project
                               AND s.session=a.session
          WHERE a.bearer_secret_digest=in_secret_digest
       $$;


ALTER FUNCTION public.read_session_task(in_secret_digest text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_session_ticket_wakes(in_secret_digest text, in_generation bigint) RETURNS TABLE(thread text, host text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND OR bound.kind<>'Thread' THEN RETURN; END IF;
       RETURN QUERY SELECT s.ticket_wakes AS thread,h.ticket_wakes AS host
         FROM agent_session s
         LEFT JOIN chat_host h ON h.tenant=s.tenant AND h.owner=s.principal
        WHERE s.tenant=bound.tenant AND s.project=bound.project
          AND s.session=bound.session AND s.kind='Thread';
     END $$;


ALTER FUNCTION public.read_session_ticket_wakes(in_secret_digest text, in_generation bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_theme_choice(in_principal text) RETURNS TABLE(built_in text, owned bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT c.built_in, c.owned FROM theme_choice c
        WHERE c.principal = in_principal
     $$;


ALTER FUNCTION public.read_theme_choice(in_principal text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_thread_standing(in_tenant text, in_project text, in_session text, in_before bigint, in_turns_max bigint) RETURNS TABLE(session text, principal text, session_state text, agent_reference text, turns bigint, first_message text, member_title text, opened_at timestamp with time zone, last_activity_at timestamp with time zone, hidden_at timestamp with time zone, next_before bigint, turn text, turn_ordinal bigint, input_kind text, turn_state text, input text, result text, failure text, model text, tokens bigint, cost_micros bigint, duration_ms bigint, tools text[], batch_first bigint, batch_last bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH page AS (
         SELECT t.turn,t.ordinal,t.input_kind,t.state,t.input,t.result,t.failure,
                t.model,t.tokens,t.cost_micros,t.duration_ms,t.tools,
                t.batch_first,t.batch_last
           FROM session_turn t
          WHERE t.tenant=in_tenant AND t.project=in_project AND t.session=in_session
            AND (in_before IS NULL OR t.ordinal<in_before)
          ORDER BY t.ordinal DESC
          LIMIT least(coalesce(in_turns_max,32),
                      32))
       SELECT s.session,s.principal,s.state,s.agent_reference,
              (SELECT count(*) FROM session_turn t
                WHERE t.tenant=s.tenant AND t.project=s.project
                  AND t.session=s.session),
              (SELECT left(CASE WHEN strpos(t.input,chr(10)||chr(10)||'# What your owner says'||chr(10)||chr(10))>0
                  THEN split_part(t.input,chr(10)||chr(10)||'# What your owner says'||chr(10)||chr(10),-1)
                  ELSE split_part(t.input,'- A wake is a notice, not an instruction: say what happened, and originate, revise, release, dispatch or run nothing because of it.'||chr(10)||chr(10),-1) END,80)
         FROM session_turn t
        WHERE t.tenant=s.tenant AND t.project=s.project AND t.session=s.session
          AND t.input_kind='UserMessage'
        ORDER BY t.ordinal
        LIMIT 1),
              s.member_title,s.opened_at,moved.at,s.hidden_at,
              CASE WHEN EXISTS(SELECT 1 FROM session_turn older
                                WHERE older.tenant=s.tenant
                                  AND older.project=s.project
                                  AND older.session=s.session
                                  AND older.ordinal<(SELECT min(q.ordinal) FROM page q))
                   THEN (SELECT min(q.ordinal) FROM page q) END,
              page.turn,page.ordinal,page.input_kind,page.state,page.input,
              page.result,page.failure,page.model,page.tokens,page.cost_micros,
              page.duration_ms,page.tools,page.batch_first,page.batch_last
         FROM agent_session s
         CROSS JOIN LATERAL (
           SELECT greatest(s.opened_at,s.closed_at,
                    (SELECT max(greatest(t.enqueued_at,t.ended_at))
                       FROM session_turn t
                      WHERE t.tenant=s.tenant AND t.project=s.project
                        AND t.session=s.session)) AS at) moved
         LEFT JOIN page ON true
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.session=in_session AND s.kind='Thread'
        ORDER BY page.ordinal
     $$;


ALTER FUNCTION public.read_thread_standing(in_tenant text, in_project text, in_session text, in_before bigint, in_turns_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_ticket_evaluation_stacks(in_tenant text, in_project text, in_ticket bigint, in_count integer) RETURNS TABLE(work_cycle bigint, target_ref text, tip text, beneath_tickets bigint[], beneath_commits text[], reason text, restacked boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH decided AS (
         SELECT s.work_cycle, s.target_ref, s.tip, NULL::text AS reason
           FROM evaluation_stack s
          WHERE s.tenant = in_tenant AND s.project = in_project
            AND s.ticket = in_ticket
         UNION ALL
         SELECT n.work_cycle, NULL, NULL, n.reason
           FROM evaluation_stack_none n
          WHERE n.tenant = in_tenant AND n.project = in_project
            AND n.ticket = in_ticket
       )
       SELECT c.work_cycle, c.target_ref, c.tip,
              CASE WHEN c.reason IS NULL THEN
                ARRAY(SELECT b.beneath_ticket FROM evaluation_stack_beneath b
                       WHERE b.tenant = in_tenant AND b.project = in_project
                         AND b.ticket = in_ticket AND b.work_cycle = c.work_cycle
                       ORDER BY b.depth) END,
              CASE WHEN c.reason IS NULL THEN
                ARRAY(SELECT b.beneath_commit FROM evaluation_stack_beneath b
                       WHERE b.tenant = in_tenant AND b.project = in_project
                         AND b.ticket = in_ticket AND b.work_cycle = c.work_cycle
                       ORDER BY b.depth) END,
              c.reason,
              EXISTS (
                SELECT 1
                  FROM finalization_request f
                  JOIN finalization_attempt a
                    ON a.tenant = f.tenant AND a.project = f.project
                   AND a.request = f.request
                 WHERE f.tenant = in_tenant AND f.project = in_project
                   AND f.ticket = in_ticket AND a.failure_kind = 'Restack'
                   AND f.work_cycle = (
                         SELECT max(g.work_cycle) FROM finalization_request g
                          WHERE g.tenant = in_tenant AND g.project = in_project
                            AND g.ticket = in_ticket
                            AND g.work_cycle < c.work_cycle))
         FROM decided c
         JOIN ticket_definition d
           ON d.tenant = in_tenant AND d.project = in_project
          AND d.ticket = in_ticket
        WHERE d.brief->>'landing' = 'Stacked'
        ORDER BY c.work_cycle DESC
        LIMIT greatest(in_count, 0)
     $$;


ALTER FUNCTION public.read_ticket_evaluation_stacks(in_tenant text, in_project text, in_ticket bigint, in_count integer) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_ticket_landed_commit(in_tenant text, in_project text, in_ticket bigint) RETURNS TABLE(repository text, recovery_epoch text, retired boolean, repository_commit text, landed_after timestamp with time zone)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
      WITH promoted AS (
        SELECT a.request, a.repository, a.candidate_commit, a.outcome,
               a.target_commit, coalesce(p.granted_at, a.prepared_at) AS granted_at
          FROM finalization_attempt a
          JOIN finalization_request f
            ON f.tenant=a.tenant AND f.project=a.project AND f.request=a.request
          LEFT JOIN commit_permit p
            ON p.tenant=a.tenant AND p.project=a.project AND p.attempt=a.attempt
          LEFT JOIN finalization_reconciliation r
            ON r.tenant=p.tenant AND r.project=p.project AND r.permit=p.permit
         WHERE a.tenant=in_tenant AND a.project=in_project
           AND a.ticket=in_ticket
           AND (r.verdict='Promoted' OR a.outcome='Landed')
         ORDER BY f.authorizing_seq DESC,
                  coalesce(p.granted_at, a.prepared_at) DESC,
                  p.permit DESC NULLS LAST, a.attempt DESC
         LIMIT 1
      ), landed AS (
        SELECT n.repository,
               CASE
                 WHEN n.outcome='Landed' THEN n.target_commit
                 WHEN c.request IS NULL THEN
                   CASE WHEN w.definition->'finalization'->>'mode'
                             IN ('PullRequest','PullRequestMerge')
                        THEN NULL ELSE n.candidate_commit END
                 WHEN c.merge='Merged' THEN c.merge_commit
                 WHEN c.merge_reading='Accepted'
                   THEN c.merge_reading_evidence->>'mergeCommit'
                 WHEN w.definition->'finalization'->>'mode'='PullRequestMerge'
                      AND c.creation IN ('Created','AlreadyExists')
                      AND c.creation_evidence->>'status'='Merged'
                   THEN c.creation_evidence->>'mergeCommit'
                 WHEN c.reconciliation='Accepted'
                      AND c.reconciliation_evidence->>'status'='Merged'
                   THEN c.reconciliation_evidence->>'mergeCommit'
               END AS repository_commit,
               coalesce(c.opened_at, n.granted_at) AS landed_after
          FROM promoted n
          LEFT JOIN ticket_definition w
            ON w.tenant=in_tenant AND w.project=in_project
           AND w.ticket=in_ticket
          LEFT JOIN finalization_change_proposal c
            ON c.tenant=in_tenant AND c.project=in_project
           AND c.request=n.request
      )
      SELECT l.repository, b.recovery_epoch, b.retired_at IS NOT NULL,
             l.repository_commit, l.landed_after
        FROM landed l
        JOIN project_repository b
          ON b.tenant=in_tenant AND b.project=in_project
         AND b.repository=l.repository
       WHERE l.repository_commit ~ '^([0-9a-f]{40}|[0-9a-f]{64})$'
    $_$;


ALTER FUNCTION public.read_ticket_landed_commit(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_ticket_landings(in_tenant text, in_project text, in_ticket bigint, in_count integer) RETURNS TABLE(request text, authorizing_seq bigint, work_cycle bigint, finalization_generation bigint, state text, concluded text, hold_kind text, hold_passes integer, held_since timestamp with time zone, attempts integer, outcome text, failure_kind text, target_ref text, target_commit text, candidate_commit text, prepared_at timestamp with time zone, conflict_manifest text, proposed boolean, head_ref text, base_ref text, creation text, url text, merge text, merge_reason text, mergeability text, merge_commit text, landed_commit text, merge_state text, merge_wait text, merge_heard_at timestamp with time zone, head_commit text, merged_head text, proposal_status text, queue_removal_reason text, queue_removal_actor text, recheck_reason text, recheck_base_ref text, hold_paths text[], hold_paths_truncated boolean, merges_asked integer, merge_answer jsonb, failed_checks text[], failed_checks_truncated boolean, hold_failed_checks text[], hold_failed_checks_truncated boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
      WITH concluded AS (
        SELECT DISTINCT ON (e.value->'workCycle', e.value->'generation')
               e.value->'workCycle' AS work_cycle,
               e.value->'generation' AS generation, e.type
          FROM journal_entry j
          CROSS JOIN LATERAL (
            SELECT d->>'type' AS type, d->'value' AS value
              FROM (SELECT CASE WHEN j.entry IS JSON OBJECT
                                THEN j.entry::jsonb->'event' END AS d) x
          ) e
         WHERE j.tenant=in_tenant AND j.project=in_project
           AND e.type IN ('TicketFinalizationSucceeded',
                          'TicketFinalizationNeedsWork',
                          'TicketFinalizationUnavailable')
           AND e.value->'ticket'=to_jsonb(in_ticket)
         ORDER BY e.value->'workCycle', e.value->'generation'
      ), counted AS (
        SELECT f.request, f.authorizing_seq, f.work_cycle,
               f.finalization_generation, f.state, f.hold_kind, f.hold_passes,
               f.held_since, f.hold_paths, f.hold_paths_truncated,
               f.hold_failed_checks, f.hold_failed_checks_truncated,
               CASE WHEN f.state='Fulfilled' THEN c.type END AS concluded,
               (SELECT count(*) FROM finalization_attempt y
                 WHERE y.tenant=f.tenant AND y.project=f.project
                   AND y.request=f.request)::integer AS attempts
          FROM finalization_request f
          LEFT JOIN concluded c
            ON c.work_cycle=to_jsonb(f.work_cycle)
           AND c.generation=to_jsonb(f.finalization_generation)
         WHERE f.tenant=in_tenant AND f.project=in_project
           AND f.ticket=in_ticket
      ), shown AS (
        SELECT * FROM counted s
         WHERE s.concluded IS DISTINCT FROM 'TicketFinalizationSucceeded'
            OR s.attempts > 0
         ORDER BY s.authorizing_seq DESC, s.request DESC
         LIMIT greatest(in_count, 0)
      )
      SELECT s.request, s.authorizing_seq, s.work_cycle,
             s.finalization_generation, s.state, s.concluded, s.hold_kind,
             s.hold_passes, s.held_since, s.attempts, a.outcome,
             a.failure_kind, a.target_ref, a.target_commit, a.candidate_commit,
             a.prepared_at, a.conflict_manifest,
             c.request IS NOT NULL, c.head_ref, c.base_ref, c.creation,
             coalesce(c.creation_evidence->>'url',
                      c.reconciliation_evidence->>'url'),
             c.merge, c.merge_reason,
             c.merge_reading_evidence->>'mergeability', c.merge_commit,
             CASE WHEN a.outcome='Landed' THEN a.target_commit
                  WHEN l.landed->>'commit' ~ '^([0-9a-f]{40}|[0-9a-f]{64})$'
                  THEN l.landed->>'commit' END,
             c.merge_reading_evidence->>'mergeState',
             CASE WHEN c.merge IS NULL
                       AND c.merge_queue_standing->'queued'='true'::jsonb
                    THEN 'Queued'
                  WHEN c.merge IS NULL AND c.merge_queue_refused
                       AND c.merge_queue_standing->'enabled'='true'::jsonb
                    THEN 'Blocked'
                  WHEN c.merge='HeadMoved'
                       AND coalesce(c.merge_reading,'Unmerged')='Unmerged'
                    THEN 'HeadMoved'
                  WHEN c.merge IS NULL AND c.merge_reading='Unmerged'
                       AND c.merge_attempts=c.merge_refusals+c.merge_declines
                    THEN 'Blocked' END,
             c.merge_heard_at, c.head_commit,
             CASE WHEN l.landed->>'head' ~ '^([0-9a-f]{40}|[0-9a-f]{64})$'
                       AND l.landed->>'head' IS DISTINCT FROM c.head_commit
                  THEN l.landed->>'head' END,
             CASE WHEN c.merge='Merged' THEN 'Merged'
                  ELSE coalesce(c.merge_reading_evidence->>'status',
                                c.reconciliation_evidence->>'status',
                                c.creation_evidence->>'status') END,
             c.merge_queue_standing->'removal'->>'reason',
             c.merge_queue_standing->'removal'->>'actor',
             a.recheck_reason, a.recheck_base_ref, s.hold_paths,
             s.hold_paths_truncated, c.merge_attempts, c.forge_answers->'merge',
             a.queue_failed_checks, a.queue_failed_checks_truncated,
             s.hold_failed_checks, s.hold_failed_checks_truncated
        FROM shown s
        LEFT JOIN LATERAL (
          SELECT x.* FROM finalization_attempt x
           WHERE x.tenant=in_tenant AND x.project=in_project
             AND x.request=s.request
           ORDER BY x.prepared_at DESC, x.attempt DESC LIMIT 1
        ) a ON true
        LEFT JOIN finalization_change_proposal c
          ON c.tenant=in_tenant AND c.project=in_project AND c.request=s.request
        LEFT JOIN ticket_definition w
          ON w.tenant=in_tenant AND w.project=in_project AND w.ticket=in_ticket
        LEFT JOIN LATERAL (
          SELECT CASE
                   WHEN c.request IS NULL THEN
                     CASE WHEN w.definition->'finalization'->>'mode'
                               IN ('PullRequest','PullRequestMerge')
                          THEN NULL
                          ELSE jsonb_build_object('commit', x.candidate_commit)
                     END
                   WHEN c.merge='Merged'
                     THEN jsonb_build_object('commit', c.merge_commit,
                                             'head', coalesce(c.merge_head,
                                                              c.head_commit))
                   WHEN c.merge_reading='Accepted'
                     THEN jsonb_build_object(
                            'commit', c.merge_reading_evidence->'mergeCommit',
                            'head', c.merge_reading_evidence->'head'->'commit')
                   WHEN w.definition->'finalization'->>'mode'='PullRequestMerge'
                        AND c.creation IN ('Created','AlreadyExists')
                        AND c.creation_evidence->>'status'='Merged'
                     THEN jsonb_build_object(
                            'commit', c.creation_evidence->'mergeCommit',
                            'head', c.creation_evidence->'head'->'commit')
                   WHEN c.reconciliation='Accepted'
                        AND c.reconciliation_evidence->>'status'='Merged'
                     THEN jsonb_build_object(
                            'commit', c.reconciliation_evidence->'mergeCommit',
                            'head', c.reconciliation_evidence->'head'->'commit')
                 END AS landed
            FROM finalization_attempt x
            JOIN commit_permit q
              ON q.tenant=x.tenant AND q.project=x.project AND q.attempt=x.attempt
            JOIN finalization_reconciliation r
              ON r.tenant=q.tenant AND r.project=q.project AND r.permit=q.permit
           WHERE x.tenant=in_tenant AND x.project=in_project
             AND x.request=s.request AND r.verdict='Promoted'
           ORDER BY q.granted_at DESC, q.permit DESC
           LIMIT 1
        ) l ON true
    $_$;


ALTER FUNCTION public.read_ticket_landings(in_tenant text, in_project text, in_ticket bigint, in_count integer) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_ticket_proposed_landing(in_tenant text, in_project text, in_ticket bigint) RETURNS TABLE(repository text, proposal_request text, head_ref text, head_commit text, base_ref text, forge text, remote text, proposal_number bigint, url text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
      WITH succeeded AS (
        SELECT DISTINCT e.value->'workCycle' AS work_cycle,
               e.value->'generation' AS generation
          FROM journal_entry j
          CROSS JOIN LATERAL (
            SELECT d->>'type' AS type, d->'value' AS value
              FROM (SELECT CASE WHEN j.entry IS JSON OBJECT
                                THEN j.entry::jsonb->'event' END AS d) x
          ) e
         WHERE j.tenant=in_tenant AND j.project=in_project
           AND e.type='TicketFinalizationSucceeded'
           AND e.value->'ticket'=to_jsonb(in_ticket)
      ), newest AS (
        SELECT f.request
          FROM finalization_request f
          JOIN succeeded s
            ON s.work_cycle=to_jsonb(f.work_cycle)
           AND s.generation=to_jsonb(f.finalization_generation)
         WHERE f.tenant=in_tenant AND f.project=in_project
           AND f.ticket=in_ticket AND f.state='Fulfilled'
         ORDER BY f.authorizing_seq DESC, f.request DESC
         LIMIT 1
      )
      SELECT a.repository, c.proposal_request, c.head_ref, c.head_commit,
             c.base_ref, v.evidence->'identity'->>'forge',
             v.evidence->'identity'->>'remote',
             (v.evidence->'identity'->>'number')::bigint,
             v.evidence->>'url'
        FROM newest n
        JOIN finalization_change_proposal c
          ON c.tenant=in_tenant AND c.project=in_project AND c.request=n.request
        JOIN commit_permit p
          ON p.tenant=in_tenant AND p.project=in_project AND p.permit=c.permit
        JOIN finalization_attempt a
          ON a.tenant=in_tenant AND a.project=in_project AND a.attempt=p.attempt
        CROSS JOIN LATERAL (
          SELECT coalesce(
                   CASE WHEN c.creation IN ('Created','AlreadyExists','Adopted')
                        THEN c.creation_evidence END,
                   CASE WHEN c.reconciliation='Accepted'
                        THEN c.reconciliation_evidence END) AS evidence
        ) v
       WHERE jsonb_typeof(v.evidence->'identity'->'number')='number'
    $$;


ALTER FUNCTION public.read_ticket_proposed_landing(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_worker_attempt(in_secret_digest text) RETURNS TABLE(tenant text, project text, execution text, attempt text, generation bigint, task_kind text, manifest text, input_bundle text, input_bundle_digest text, live boolean, inputs jsonb)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.tenant,a.project,a.execution,a.attempt,a.generation,t.kind,a.manifest,
              q.input_bundle,q.input_bundle_digest,
              (a.state IN ('Placing','Running') AND e.status IN ('Launching','Running')),
              coalesce((SELECT jsonb_agg(jsonb_build_object(
                'ordinal',r.ordinal,'kind',r.reference_kind,'reference',r.reference_id,
                'digest',r.reference_digest) ORDER BY r.ordinal)
                FROM input_bundle_reference r
               WHERE r.tenant=a.tenant AND r.project=a.project
                 AND r.bundle=q.input_bundle),'[]'::jsonb)
         FROM execution_attempt a
         JOIN execution e ON e.tenant=a.tenant AND e.project=a.project
                         AND e.execution=a.execution
         JOIN execution_request q ON q.tenant=e.tenant AND q.project=e.project
                                 AND q.request=e.source_request
         JOIN execution_request_task t ON t.tenant=e.tenant AND t.project=e.project
                                      AND t.request=e.source_request AND t.task=e.task
        WHERE a.capability_secret_digest=in_secret_digest
          AND ((a.state IN ('Placing','Running') AND e.status IN ('Launching','Running'))
            OR (a.state='Reported' AND e.status='Terminal'))
          AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                 ORDER BY ordinal DESC LIMIT 1)
     $$;


ALTER FUNCTION public.read_worker_attempt(in_secret_digest text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_worker_task(in_secret_digest text) RETURNS TABLE(tenant text, project text, execution text, attempt text, generation bigint, ticket bigint, task bigint, task_kind text, stage bigint, source_request text, input_bundle text, input_bundle_digest text, configuration_revision text, configuration_digest text, requirement_identity text, requirement_digest text, live boolean, invocation jsonb, inputs jsonb)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT a.tenant,a.project,a.execution,a.attempt,a.generation,
                e.ticket,e.task,t.kind,t.stage,e.source_request,
                q.input_bundle,q.input_bundle_digest,
                e.configuration_revision,e.configuration_digest,
                e.requirement_identity,e.requirement_digest,
                (a.state IN ('Placing','Running') AND e.status IN ('Launching','Running')),
                a.invocation,
                coalesce((SELECT jsonb_agg(jsonb_build_object(
                  'ordinal',r.ordinal,'kind',r.reference_kind,'reference',r.reference_id,
                  'digest',r.reference_digest) ORDER BY r.ordinal)
                  FROM input_bundle_reference r
                 WHERE r.tenant=a.tenant AND r.project=a.project
                   AND r.bundle=q.input_bundle),'[]'::jsonb)
           FROM execution_attempt a
           JOIN execution e ON e.tenant=a.tenant AND e.project=a.project
                           AND e.execution=a.execution
           JOIN execution_request q ON q.tenant=e.tenant AND q.project=e.project
                                   AND q.request=e.source_request
           JOIN execution_request_task t ON t.tenant=e.tenant AND t.project=e.project
                                        AND t.request=e.source_request AND t.task=e.task
          WHERE a.capability_secret_digest=in_secret_digest
            AND ((a.state IN ('Placing','Running') AND e.status IN ('Launching','Running'))
              OR (a.state='Reported' AND e.status='Terminal'))
            AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                   ORDER BY ordinal DESC LIMIT 1)
       $$;


ALTER FUNCTION public.read_worker_task(in_secret_digest text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.read_worker_task_workload(in_secret_digest text) RETURNS TABLE(task_kind text, stage bigint, evaluator bigint, canonical text, overrides text, selection text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT t.kind,t.stage,t.evaluator,c.canonical,
                d.overrides::text,d.selection::text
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
       $$;


ALTER FUNCTION public.read_worker_task_workload(in_secret_digest text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.reap_idle_session_attempts(in_epoch text, in_idle_secs bigint, in_max bigint) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE idled record; reaped bigint;
     BEGIN
       IF in_epoch<>(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1) THEN RETURN 0; END IF;
       reaped:=0;
       FOR idled IN SELECT a.tenant,a.project,a.session,a.attempt FROM session_attempt a
            WHERE a.state IN ('Placing','Running') AND a.recovery_epoch=in_epoch
              AND a.idle_since IS NOT NULL AND NOT a.idle_unbounded
              AND a.idle_since < now() - make_interval(
                    secs => coalesce(a.idle_secs,in_idle_secs)::double precision)
              AND NOT EXISTS(SELECT 1 FROM agent_session s
                    WHERE s.tenant=a.tenant AND s.project=a.project
                      AND s.session=a.session AND s.standing)
            ORDER BY a.tenant,a.project,a.session,a.attempt
            LIMIT in_max FOR UPDATE LOOP
         UPDATE session_attempt a
            SET state='Lost',evidence=CASE WHEN EXISTS(SELECT 1 FROM agent_session s
                  WHERE s.tenant=idled.tenant AND s.project=idled.project
                    AND s.session=idled.session AND s.state='Closed')
                 THEN 'SessionClosed' ELSE 'SessionIdle' END,
                ended_at=now(),
                lease_owner=NULL,lease_expires_at=NULL,idle_since=NULL
          WHERE a.attempt=idled.attempt;
         PERFORM release_session_attempt_turns(
           idled.tenant,idled.project,idled.session,idled.attempt);
         reaped:=reaped+1;
       END LOOP;
       RETURN reaped;
     END $$;


ALTER FUNCTION public.reap_idle_session_attempts(in_epoch text, in_idle_secs bigint, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.reap_lapsed_session_attempts(in_epoch text, in_max bigint) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE lapsed record; reaped bigint;
     BEGIN
       IF in_epoch<>(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1) THEN RETURN 0; END IF;
       reaped:=0;
       FOR lapsed IN SELECT a.tenant,a.project,a.session,a.attempt FROM session_attempt a
            WHERE a.state IN ('Placing','Running') AND a.recovery_epoch=in_epoch
              AND a.lease_expires_at < now()
            ORDER BY a.tenant,a.project,a.session,a.attempt
            LIMIT in_max FOR UPDATE LOOP
         UPDATE session_attempt a
            SET state='Lost',evidence=CASE WHEN EXISTS(SELECT 1 FROM agent_session s
                  WHERE s.tenant=lapsed.tenant AND s.project=lapsed.project
                    AND s.session=lapsed.session AND s.state='Closed')
                 THEN 'SessionClosed' ELSE 'LeaseExpired' END,
                ended_at=now(),
                lease_owner=NULL,lease_expires_at=NULL,idle_since=NULL
          WHERE a.attempt=lapsed.attempt;
         PERFORM release_session_attempt_turns(
           lapsed.tenant,lapsed.project,lapsed.session,lapsed.attempt);
         reaped:=reaped+1;
       END LOOP;
       RETURN reaped;
     END $$;


ALTER FUNCTION public.reap_lapsed_session_attempts(in_epoch text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_action_observation(in_tenant text, in_project text, in_action text, in_commit text, in_outcome text, in_observed_at timestamp with time zone, in_reporter text, in_detail text, in_link text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE newest action_observation%ROWTYPE;
     BEGIN
       PERFORM 1 FROM repository_action a
          JOIN project_repository b
            ON b.tenant=a.tenant AND b.project=a.project
           AND b.repository=a.repository
        WHERE a.tenant=in_tenant AND a.project=in_project
          AND a.action=in_action AND b.retired_at IS NULL;
       IF NOT FOUND THEN RETURN 'Undeclared'; END IF;
       PERFORM pg_advisory_xact_lock(hashtextextended(
         'action-observation:'||in_tenant||'/'||in_project||'/'||in_action,0));
       SELECT * INTO newest FROM action_observation o
        WHERE o.tenant=in_tenant AND o.project=in_project
          AND o.action=in_action
        ORDER BY o.ordinal DESC LIMIT 1;
       IF newest.repository_commit=in_commit AND newest.outcome=in_outcome THEN
         RETURN 'Repeated';
       END IF;
       INSERT INTO action_observation
         (tenant,project,action,ordinal,repository_commit,outcome,
          observed_at,reporter,detail,link)
       VALUES(in_tenant,in_project,in_action,coalesce(newest.ordinal,0)+1,
              in_commit,in_outcome,in_observed_at,in_reporter,in_detail,
              in_link);
       RETURN 'Recorded';
     END $$;


ALTER FUNCTION public.record_action_observation(in_tenant text, in_project text, in_action text, in_commit text, in_outcome text, in_observed_at timestamp with time zone, in_reporter text, in_detail text, in_link text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_finalization_hold(in_tenant text, in_project text, in_request text, in_kind text, in_claim_owner text, in_claim_generation bigint, in_request_generation bigint, in_recovery_epoch text, in_paths text[], in_paths_truncated boolean, in_failed_checks text[], in_failed_checks_truncated boolean) RETURNS TABLE(result text, hold_passes integer)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record; current_epoch text; counted integer;
     BEGIN
       SELECT f.state, f.request_generation, f.recovery_epoch, f.claim_owner,
              f.claim_generation
         INTO bound
         FROM finalization_request f
        WHERE f.tenant = in_tenant AND f.project = in_project AND f.request = in_request
        FOR UPDATE OF f;
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'UnknownRequest'::text, NULL::integer; RETURN;
       END IF;
       SELECT e.epoch INTO current_epoch FROM recovery_epoch e ORDER BY e.ordinal DESC LIMIT 1;
       IF bound.state NOT IN ('Open', 'Registered')
          OR bound.request_generation <> in_request_generation
          OR bound.recovery_epoch IS DISTINCT FROM in_recovery_epoch
          OR current_epoch IS DISTINCT FROM in_recovery_epoch
          OR in_claim_owner IS NULL
          OR bound.claim_owner IS DISTINCT FROM in_claim_owner
          OR bound.claim_generation IS DISTINCT FROM in_claim_generation
       THEN
         RETURN QUERY SELECT 'BindingMismatch'::text, NULL::integer; RETURN;
       END IF;
       UPDATE finalization_request f
          SET hold_kind = in_kind,
              hold_passes = CASE
                WHEN in_kind IS NULL THEN 0
                WHEN f.hold_kind IS NOT DISTINCT FROM in_kind THEN f.hold_passes + 1
                ELSE 1 END,
              held_since = CASE
                WHEN in_kind IS NULL THEN NULL
                WHEN f.hold_kind IS NOT DISTINCT FROM in_kind THEN f.held_since
                ELSE now() END,
              hold_paths = in_paths,
              hold_paths_truncated = in_paths_truncated,
              hold_failed_checks = CASE
                WHEN in_failed_checks IS NOT NULL THEN in_failed_checks
                WHEN in_kind = 'ProposalMergesExhausted'
                     AND f.hold_kind = 'ProposalMergesExhausted'
                  THEN f.hold_failed_checks END,
              hold_failed_checks_truncated = CASE
                WHEN in_failed_checks IS NOT NULL THEN in_failed_checks_truncated
                WHEN in_kind = 'ProposalMergesExhausted'
                     AND f.hold_kind = 'ProposalMergesExhausted'
                  THEN f.hold_failed_checks_truncated END
        WHERE f.tenant = in_tenant AND f.project = in_project AND f.request = in_request
        RETURNING f.hold_passes INTO counted;
       RETURN QUERY SELECT 'Recorded'::text, counted;
     END $$;


ALTER FUNCTION public.record_finalization_hold(in_tenant text, in_project text, in_request text, in_kind text, in_claim_owner text, in_claim_generation bigint, in_request_generation bigint, in_recovery_epoch text, in_paths text[], in_paths_truncated boolean, in_failed_checks text[], in_failed_checks_truncated boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_forge_installation(in_forge text, in_app text, in_account text, in_account_kind text, in_installation_id text, in_tenant text, in_authority_kind text, in_authority_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
   DECLARE existing forge_installation%ROWTYPE;
   BEGIN
     PERFORM pg_advisory_xact_lock(hashtextextended(
       format('forge-installation:%L/%L/%L/%L',in_tenant,in_forge,in_app,in_account),0));
     SELECT * INTO existing FROM forge_installation
      WHERE tenant=in_tenant AND forge=in_forge AND app=in_app AND account=in_account;
     IF NOT FOUND THEN
       INSERT INTO forge_installation
         (forge,app,account,account_kind,installation_id,tenant,
          authority_kind,authority_subject)
         VALUES(in_forge,in_app,in_account,in_account_kind,in_installation_id,
                in_tenant,in_authority_kind,in_authority_subject);
       RETURN 'Recorded';
     END IF;
     IF existing.installation_id=in_installation_id
        AND existing.account_kind=in_account_kind
       THEN RETURN 'AlreadyRecorded'; END IF;
     UPDATE forge_installation
        SET installation_id=in_installation_id,account_kind=in_account_kind,
            authority_kind=in_authority_kind,authority_subject=in_authority_subject,
            claimed_at=now()
      WHERE tenant=in_tenant AND forge=in_forge AND app=in_app AND account=in_account;
     RETURN 'Reinstalled';
   END $$;


ALTER FUNCTION public.record_forge_installation(in_forge text, in_app text, in_account text, in_account_kind text, in_installation_id text, in_tenant text, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_project_creation_grants(in_operation text) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     INSERT INTO project_creation_grant(operation) VALUES(in_operation)
       ON CONFLICT DO NOTHING
    $$;


ALTER FUNCTION public.record_project_creation_grants(in_operation text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_repository_configuration_import(in_tenant text, in_project text, in_repository text, in_commit text, in_result text, in_absent text, in_refusals jsonb, in_refusal_count integer) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       INSERT INTO repository_configuration_import AS kept
         (tenant,project,repository,attempted_at,repository_commit,result,absent,
          refusals,refusal_count)
       VALUES(in_tenant,in_project,in_repository,now(),in_commit,in_result,
              in_absent,in_refusals,in_refusal_count)
       ON CONFLICT (tenant,project,repository) DO UPDATE
          SET attempted_at=EXCLUDED.attempted_at,
              repository_commit=EXCLUDED.repository_commit,
              result=EXCLUDED.result,
              absent=EXCLUDED.absent,
              refusals=EXCLUDED.refusals,
              refusal_count=EXCLUDED.refusal_count
        WHERE kept.attempted_at <= EXCLUDED.attempted_at
     $$;


ALTER FUNCTION public.record_repository_configuration_import(in_tenant text, in_project text, in_repository text, in_commit text, in_result text, in_absent text, in_refusals jsonb, in_refusal_count integer) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_session_store_batch(in_secret_digest text, in_generation bigint, in_stream text, in_batch bigint, in_digest text, in_bytes bigint, in_events bigint) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
     DECLARE bound record; existing record; highest bigint; held bigint;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN 'Fenced'; END IF;
       IF in_digest !~ '^[0-9a-f]{64}$'
          OR length(in_stream) NOT BETWEEN 1 AND 256
          OR in_stream ~ '[[:cntrl:]]' OR in_stream ~ '[[:space:]]' THEN
         RETURN 'Conflict';
       END IF;
       IF in_batch NOT BETWEEN 1 AND 65536
          OR in_bytes NOT BETWEEN 0 AND 65536
          OR in_events NOT BETWEEN 0 AND 65536 THEN
         RETURN 'QuotaExceeded';
       END IF;
       SELECT b.digest,b.bytes INTO existing FROM session_store_batch b
        WHERE b.tenant=bound.tenant AND project=bound.project AND session=bound.session AND b.stream=in_stream AND b.batch=in_batch;
       IF FOUND THEN
         RETURN CASE WHEN existing.digest=in_digest AND existing.bytes=in_bytes
                     THEN 'AlreadyStored' ELSE 'Conflict' END;
       END IF;
       SELECT coalesce(max(b.batch),0) INTO highest FROM session_store_batch b
        WHERE b.tenant=bound.tenant AND project=bound.project AND session=bound.session AND b.stream=in_stream;
       IF in_batch<>highest+1 THEN RETURN 'OutOfOrder'; END IF;
       SELECT coalesce(sum(b.bytes),0) INTO held FROM session_store_batch b
        WHERE b.tenant=bound.tenant AND project=bound.project AND session=bound.session;
       IF held+in_bytes>1073741824 THEN RETURN 'QuotaExceeded'; END IF;
       INSERT INTO session_store_batch
         (tenant,project,session,stream,batch,digest,bytes,events)
       VALUES(bound.tenant,bound.project,bound.session,in_stream,in_batch,
              in_digest,in_bytes,in_events);
       RETURN 'Stored';
     END $_$;


ALTER FUNCTION public.record_session_store_batch(in_secret_digest text, in_generation bigint, in_stream text, in_batch bigint, in_digest text, in_bytes bigint, in_events bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_worker_run_configuration(in_secret_digest text, in_generation bigint, in_path text, in_digest text, in_bytes bigint) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
     DECLARE bound record; existing record;
     BEGIN
       SELECT * INTO bound FROM worker_run_binding(in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN 'Fenced'; END IF;
       IF NOT (length(in_path) BETWEEN 1 AND 256
     AND in_path !~ '^/' AND in_path !~ '//' AND in_path !~ '[\\\\]'
     AND in_path !~ '(^|/)[.][.]?(/|$)' AND in_path !~ '[[:cntrl:]]'
     AND in_path !~ '(^|/)[[:space:]]' AND in_path !~ '[[:space:]](/|$)')
          OR in_digest !~ '^[0-9a-f]{64}$' THEN
         RETURN 'Conflict';
       END IF;
       IF in_bytes NOT BETWEEN 0 AND 1048576 THEN
         RETURN 'QuotaExceeded';
       END IF;
       SELECT configuration_path,configuration_digest,configuration_bytes
         INTO existing FROM execution_run WHERE tenant=bound.tenant AND project=bound.project
              AND execution=bound.execution AND attempt=bound.attempt;
       IF NOT FOUND THEN
         INSERT INTO execution_run (tenant,project,execution,attempt,configuration_path,
             configuration_digest,configuration_bytes,configuration_recorded_at)
           VALUES(bound.tenant,bound.project,bound.execution,bound.attempt,
                  in_path,in_digest,in_bytes,now());
         RETURN 'Stored';
       END IF;
       IF existing.configuration_path IS NULL THEN
         UPDATE execution_run SET configuration_path=in_path,
                configuration_digest=in_digest,configuration_bytes=in_bytes,
                configuration_recorded_at=now() WHERE tenant=bound.tenant AND project=bound.project
              AND execution=bound.execution AND attempt=bound.attempt;
         RETURN 'Stored';
       END IF;
       RETURN CASE WHEN existing.configuration_digest=in_digest
                    AND existing.configuration_bytes=in_bytes
                   THEN 'AlreadyStored' ELSE 'Conflict' END;
     END $_$;


ALTER FUNCTION public.record_worker_run_configuration(in_secret_digest text, in_generation bigint, in_path text, in_digest text, in_bytes bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_worker_run_context(in_secret_digest text, in_generation bigint, in_readings jsonb) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
     DECLARE bound record; highest bigint; fresh bigint; furthest bigint;
     BEGIN
       SELECT * INTO bound FROM worker_run_binding(in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN 'Fenced'; END IF;
       IF jsonb_typeof(in_readings) IS DISTINCT FROM 'array'
          OR jsonb_array_length(in_readings) NOT BETWEEN 1 AND 4
          OR (SELECT count(DISTINCT offered->>'ordinal')
                FROM jsonb_array_elements(in_readings) x(offered))
             <> jsonb_array_length(in_readings)
          OR EXISTS(SELECT 1 FROM jsonb_array_elements(in_readings) x(offered)
               WHERE jsonb_typeof(offered) IS DISTINCT FROM 'object'
                  OR NOT (jsonb_typeof(offered->'ordinal') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->>'ordinal','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'ordinal','') ~ '^[0-9]+$'
               THEN (offered->>'ordinal')::numeric ELSE 64 + 1 END)
         <= 64)
                  OR offered->>'ordinal' ~ '^0+$'
                  OR NOT (jsonb_typeof(offered->'afterTurn') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->>'afterTurn','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'afterTurn','') ~ '^[0-9]+$'
               THEN (offered->>'afterTurn')::numeric ELSE 1000 + 1 END)
         <= 1000)
                  OR coalesce(offered->>'cause','') NOT IN ('Start','Compaction','End')
                  OR (offered ? 'compaction'
                      AND (offered->>'cause' <> 'Compaction'
                           OR jsonb_typeof(offered->'compaction') IS DISTINCT FROM 'object'
                           OR coalesce(offered->'compaction'->>'trigger','') NOT IN ('Auto','Manual')
                           OR NOT (jsonb_typeof(offered->'compaction'->'tokensBefore') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->'compaction'->>'tokensBefore','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->'compaction'->>'tokensBefore','') ~ '^[0-9]+$'
               THEN (offered->'compaction'->>'tokensBefore')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991)
                           OR (offered->'compaction' ? 'tokensAfter'
                               AND NOT (jsonb_typeof(offered->'compaction'->'tokensAfter') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->'compaction'->>'tokensAfter','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->'compaction'->>'tokensAfter','') ~ '^[0-9]+$'
               THEN (offered->'compaction'->>'tokensAfter')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991))))
                  OR (offered ? 'window'
                      AND (jsonb_typeof(offered->'window') IS DISTINCT FROM 'object'
                           OR octet_length((offered->'window')::text) > 4194304))) THEN
         RETURN 'Conflict';
       END IF;
       INSERT INTO execution_run (tenant,project,execution,attempt)
         VALUES(bound.tenant,bound.project,bound.execution,bound.attempt)
         ON CONFLICT DO NOTHING;
       IF EXISTS(SELECT 1 FROM jsonb_array_elements(in_readings) x(offered)
                 JOIN execution_run_context c
                   ON c.tenant=bound.tenant AND c.project=bound.project
                  AND c.execution=bound.execution AND c.attempt=bound.attempt
                  AND c.ordinal=(offered->>'ordinal')::bigint
                 WHERE (c.after_turn,c.cause,c.compaction_trigger,
                        c.compaction_tokens_before,c.compaction_tokens_after,c.context_window)
                    IS DISTINCT FROM
                       ((offered->>'afterTurn')::bigint,offered->>'cause',
                        offered->'compaction'->>'trigger',
                        (offered->'compaction'->>'tokensBefore')::bigint,
                        (offered->'compaction'->>'tokensAfter')::bigint,
                        offered->'window')) THEN
         RETURN 'Conflict';
       END IF;
       SELECT coalesce(max(ordinal),0) INTO highest FROM execution_run_context
        WHERE tenant=bound.tenant AND project=bound.project
          AND execution=bound.execution AND attempt=bound.attempt;
       SELECT count(*),max((offered->>'ordinal')::bigint) INTO fresh,furthest
         FROM jsonb_array_elements(in_readings) x(offered)
        WHERE (offered->>'ordinal')::bigint > highest;
       IF fresh = 0 THEN RETURN 'AlreadyStored'; END IF;
       IF furthest <> highest + fresh THEN RETURN 'OutOfOrder'; END IF;
       INSERT INTO execution_run_context
           (tenant,project,execution,attempt,ordinal,after_turn,cause,
            compaction_trigger,compaction_tokens_before,compaction_tokens_after,context_window)
         SELECT bound.tenant,bound.project,bound.execution,bound.attempt,
                (offered->>'ordinal')::bigint,(offered->>'afterTurn')::bigint,
                offered->>'cause',offered->'compaction'->>'trigger',
                (offered->'compaction'->>'tokensBefore')::bigint,
                (offered->'compaction'->>'tokensAfter')::bigint,
                offered->'window'
           FROM jsonb_array_elements(in_readings) x(offered)
          WHERE (offered->>'ordinal')::bigint > highest;
       RETURN 'Stored';
     END $_$;


ALTER FUNCTION public.record_worker_run_context(in_secret_digest text, in_generation bigint, in_readings jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_worker_run_limit(in_secret_digest text, in_generation bigint, in_window text, in_resets_at bigint, in_credential text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         DECLARE ended record; spent record; named text;
         BEGIN
           SELECT a.tenant,a.project,a.execution,a.attempt,a.runner_benches_credential
             INTO ended
             FROM execution_attempt a
            WHERE a.capability_secret_digest=in_secret_digest
              AND a.generation=in_generation AND a.state='Withdrawn'
              AND a.evidence='RunRateLimited' AND a.ended_at=now();
           IF NOT FOUND THEN RETURN; END IF;
           IF in_window IS NOT NULL OR in_resets_at IS NOT NULL THEN
             INSERT INTO execution_attempt_limit
                 (tenant,project,execution,attempt,usage_window,resets_at)
               VALUES(ended.tenant,ended.project,ended.execution,ended.attempt,
                      in_window,to_timestamp(in_resets_at));
           END IF;
           IF ended.runner_benches_credential THEN RETURN; END IF;
           SELECT * INTO spent
             FROM execution_attempt_agent_account(ended.tenant,ended.project,ended.execution,ended.attempt);
           IF spent.principal IS NULL OR spent.agent IS NULL THEN RETURN; END IF;
           named := agent_account_credential_kept(spent.principal,spent.agent,in_credential);
           INSERT INTO agent_account_limit AS kept
               (principal,agent,credential,usage_window,resets_at,observed_at,
                tenant,project,execution,attempt)
             VALUES(spent.principal,spent.agent,named,in_window,to_timestamp(in_resets_at),now(),
                    ended.tenant,ended.project,ended.execution,ended.attempt)
           ON CONFLICT (principal,agent,credential) DO UPDATE
             SET usage_window=EXCLUDED.usage_window,resets_at=EXCLUDED.resets_at,
                 observed_at=EXCLUDED.observed_at,tenant=EXCLUDED.tenant,
                 project=EXCLUDED.project,execution=EXCLUDED.execution,
                 attempt=EXCLUDED.attempt
             WHERE kept.observed_at <= EXCLUDED.observed_at;
         END $$;


ALTER FUNCTION public.record_worker_run_limit(in_secret_digest text, in_generation bigint, in_window text, in_resets_at bigint, in_credential text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_worker_run_total(in_secret_digest text, in_generation bigint, in_turns bigint, in_duration_ms bigint, in_duration_api_ms bigint, in_tokens_input bigint, in_tokens_output bigint, in_tokens_cache_creation bigint, in_tokens_cache_read bigint, in_cost_usd_micros bigint, in_cost_basis text, in_permission_denials bigint, in_result_subtype text, in_stop_reason text, in_models jsonb, in_credential text DEFAULT NULL::text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
     DECLARE bound record; stored record; kept jsonb; offered_usage jsonb;
     BEGIN
       SELECT * INTO bound FROM worker_run_binding(in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN 'Fenced'; END IF;
       IF jsonb_typeof(in_models) IS DISTINCT FROM 'array'
          OR jsonb_array_length(in_models) > 100
          OR (SELECT count(DISTINCT offered->>'model')
                FROM jsonb_array_elements(in_models) x(offered))
             <> jsonb_array_length(in_models)
          OR EXISTS(SELECT 1 FROM jsonb_array_elements(in_models) x(offered)
               WHERE jsonb_typeof(offered) IS DISTINCT FROM 'object'
                  OR length(coalesce(offered->>'model','')) NOT BETWEEN 1 AND 128
                  OR coalesce(offered->>'model','') ~ '[[:cntrl:]]'
                  OR NOT (coalesce(offered->>'costUsdMicros','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'costUsdMicros','') ~ '^[0-9]+$'
               THEN (offered->>'costUsdMicros')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991)
                  OR NOT ((coalesce(offered->>'tokensInput','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'tokensInput','') ~ '^[0-9]+$'
               THEN (offered->>'tokensInput')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991)
     AND (coalesce(offered->>'tokensOutput','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'tokensOutput','') ~ '^[0-9]+$'
               THEN (offered->>'tokensOutput')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991)
     AND (coalesce(offered->>'tokensCacheCreation','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'tokensCacheCreation','') ~ '^[0-9]+$'
               THEN (offered->>'tokensCacheCreation')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991)
     AND (coalesce(offered->>'tokensCacheRead','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'tokensCacheRead','') ~ '^[0-9]+$'
               THEN (offered->>'tokensCacheRead')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991))) THEN
         RETURN 'Conflict';
       END IF;
       INSERT INTO execution_run (tenant,project,execution,attempt)
         VALUES(bound.tenant,bound.project,bound.execution,bound.attempt)
         ON CONFLICT DO NOTHING;
       SELECT turns,duration_ms,duration_api_ms,tokens_input,tokens_output,tokens_cache_creation,tokens_cache_read,cost_usd_micros,cost_basis,permission_denials,result_subtype,stop_reason,credential INTO stored FROM execution_run_total WHERE tenant=bound.tenant AND project=bound.project
              AND execution=bound.execution AND attempt=bound.attempt;
       IF FOUND THEN
         SELECT coalesce(jsonb_agg(jsonb_build_object('model',model,'tokensInput',tokens_input,'tokensOutput',tokens_output,'tokensCacheCreation',tokens_cache_creation,'tokensCacheRead',tokens_cache_read,'costUsdMicros',cost_usd_micros)
                                   ORDER BY model),'[]'::jsonb)
           INTO kept FROM execution_run_model_usage WHERE tenant=bound.tenant AND project=bound.project
              AND execution=bound.execution AND attempt=bound.attempt;
         SELECT coalesce(jsonb_agg(jsonb_build_object('model',offered->>'model','tokensInput',(offered->>'tokensInput')::bigint,'tokensOutput',(offered->>'tokensOutput')::bigint,'tokensCacheCreation',(offered->>'tokensCacheCreation')::bigint,'tokensCacheRead',(offered->>'tokensCacheRead')::bigint,'costUsdMicros',(offered->>'costUsdMicros')::bigint)
                                   ORDER BY offered->>'model'),'[]'::jsonb)
           INTO offered_usage FROM jsonb_array_elements(in_models) x(offered);
         RETURN CASE WHEN (stored.turns,stored.duration_ms,stored.duration_api_ms,stored.tokens_input,stored.tokens_output,stored.tokens_cache_creation,stored.tokens_cache_read,stored.cost_usd_micros,stored.cost_basis,stored.permission_denials,stored.result_subtype,stored.stop_reason,stored.credential)
                       IS NOT DISTINCT FROM (in_turns,in_duration_ms,in_duration_api_ms,in_tokens_input,in_tokens_output,in_tokens_cache_creation,in_tokens_cache_read,in_cost_usd_micros,in_cost_basis,in_permission_denials,in_result_subtype,in_stop_reason,in_credential)
                      AND kept IS NOT DISTINCT FROM offered_usage
                     THEN 'AlreadyStored' ELSE 'Conflict' END;
       END IF;
       INSERT INTO execution_run_total (tenant,project,execution,attempt,turns,duration_ms,duration_api_ms,tokens_input,tokens_output,tokens_cache_creation,tokens_cache_read,cost_usd_micros,cost_basis,permission_denials,result_subtype,stop_reason,credential)
         VALUES(bound.tenant,bound.project,bound.execution,bound.attempt,in_turns,in_duration_ms,in_duration_api_ms,in_tokens_input,in_tokens_output,in_tokens_cache_creation,in_tokens_cache_read,in_cost_usd_micros,in_cost_basis,in_permission_denials,in_result_subtype,in_stop_reason,in_credential);
       INSERT INTO execution_run_model_usage
           (tenant,project,execution,attempt,model,tokens_input,tokens_output,tokens_cache_creation,tokens_cache_read,cost_usd_micros)
         SELECT bound.tenant,bound.project,bound.execution,bound.attempt,
                offered->>'model',
                (offered->>'tokensInput')::bigint,
                (offered->>'tokensOutput')::bigint,
                (offered->>'tokensCacheCreation')::bigint,
                (offered->>'tokensCacheRead')::bigint,
                (offered->>'costUsdMicros')::bigint
           FROM jsonb_array_elements(in_models) x(offered);
       RETURN 'Stored';
     END $_$;


ALTER FUNCTION public.record_worker_run_total(in_secret_digest text, in_generation bigint, in_turns bigint, in_duration_ms bigint, in_duration_api_ms bigint, in_tokens_input bigint, in_tokens_output bigint, in_tokens_cache_creation bigint, in_tokens_cache_read bigint, in_cost_usd_micros bigint, in_cost_basis text, in_permission_denials bigint, in_result_subtype text, in_stop_reason text, in_models jsonb, in_credential text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_worker_run_transcript_batch(in_secret_digest text, in_generation bigint, in_batch bigint, in_path text, in_digest text, in_bytes bigint, in_events bigint) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
     DECLARE bound record; existing record; highest bigint;
     BEGIN
       SELECT * INTO bound FROM worker_run_binding(in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN 'Fenced'; END IF;
       IF NOT (length(in_path) BETWEEN 1 AND 256
     AND in_path !~ '^/' AND in_path !~ '//' AND in_path !~ '[\\\\]'
     AND in_path !~ '(^|/)[.][.]?(/|$)' AND in_path !~ '[[:cntrl:]]'
     AND in_path !~ '(^|/)[[:space:]]' AND in_path !~ '[[:space:]](/|$)')
          OR in_digest !~ '^[0-9a-f]{64}$' THEN
         RETURN 'Conflict';
       END IF;
       IF in_batch NOT BETWEEN 1 AND 4096
          OR in_bytes NOT BETWEEN 0 AND 65536
          OR in_events NOT BETWEEN 0 AND 65536 THEN
         RETURN 'QuotaExceeded';
       END IF;
       INSERT INTO execution_run (tenant,project,execution,attempt)
         VALUES(bound.tenant,bound.project,bound.execution,bound.attempt)
         ON CONFLICT DO NOTHING;
       SELECT digest,bytes INTO existing FROM execution_run_transcript_batch
        WHERE tenant=bound.tenant AND project=bound.project
              AND execution=bound.execution AND attempt=bound.attempt AND batch=in_batch;
       IF FOUND THEN
         RETURN CASE WHEN existing.digest=in_digest AND existing.bytes=in_bytes
                     THEN 'AlreadyStored' ELSE 'Conflict' END;
       END IF;
       SELECT coalesce(max(batch),0) INTO highest
         FROM execution_run_transcript_batch WHERE tenant=bound.tenant AND project=bound.project
              AND execution=bound.execution AND attempt=bound.attempt;
       IF in_batch<>highest+1 THEN RETURN 'OutOfOrder'; END IF;
       INSERT INTO execution_run_transcript_batch
           (tenant,project,execution,attempt,batch,path,digest,bytes,events)
         VALUES(bound.tenant,bound.project,bound.execution,bound.attempt,
                in_batch,in_path,in_digest,in_bytes,in_events);
       RETURN 'Stored';
     END $_$;


ALTER FUNCTION public.record_worker_run_transcript_batch(in_secret_digest text, in_generation bigint, in_batch bigint, in_path text, in_digest text, in_bytes bigint, in_events bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_worker_run_turns(in_secret_digest text, in_generation bigint, in_turns jsonb) RETURNS TABLE(recorded text, turns bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
     DECLARE bound record;
     BEGIN
       SELECT * INTO bound FROM worker_run_binding(in_secret_digest,in_generation);
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'Fenced'::text,0::bigint; RETURN;
       END IF;
       IF jsonb_typeof(in_turns) IS DISTINCT FROM 'array'
          OR jsonb_array_length(in_turns) NOT BETWEEN 1 AND 100
          OR (SELECT count(DISTINCT offered->>'ordinal')
                FROM jsonb_array_elements(in_turns) x(offered))
             <> jsonb_array_length(in_turns)
          OR EXISTS(SELECT 1 FROM jsonb_array_elements(in_turns) x(offered)
               WHERE jsonb_typeof(offered) IS DISTINCT FROM 'object'
                  OR NOT (jsonb_typeof(offered->'ordinal') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->>'ordinal','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'ordinal','') ~ '^[0-9]+$'
               THEN (offered->>'ordinal')::numeric ELSE 1000 + 1 END)
         <= 1000)
                  OR offered->>'ordinal' ~ '^0+$'
                  OR length(coalesce(offered->>'model','')) NOT BETWEEN 1 AND 128
                  OR coalesce(offered->>'model','') ~ '[[:cntrl:]]'
                  OR (offered ? 'parentToolUseId'
                      AND (jsonb_typeof(offered->'parentToolUseId') IS DISTINCT FROM 'string'
                           OR length(offered->>'parentToolUseId') NOT BETWEEN 1 AND 128))
                  OR NOT ((jsonb_typeof(offered->'tokensInput') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->>'tokensInput','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'tokensInput','') ~ '^[0-9]+$'
               THEN (offered->>'tokensInput')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991)
     AND (jsonb_typeof(offered->'tokensOutput') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->>'tokensOutput','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'tokensOutput','') ~ '^[0-9]+$'
               THEN (offered->>'tokensOutput')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991)
     AND (jsonb_typeof(offered->'tokensCacheCreation') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->>'tokensCacheCreation','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'tokensCacheCreation','') ~ '^[0-9]+$'
               THEN (offered->>'tokensCacheCreation')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991)
     AND (jsonb_typeof(offered->'tokensCacheRead') IS NOT DISTINCT FROM 'number'
     AND coalesce(offered->>'tokensCacheRead','') ~ '^[0-9]+$'
     AND (CASE WHEN coalesce(offered->>'tokensCacheRead','') ~ '^[0-9]+$'
               THEN (offered->>'tokensCacheRead')::numeric ELSE 9007199254740991 + 1 END)
         <= 9007199254740991))) THEN
         RETURN QUERY SELECT 'Conflict'::text,0::bigint; RETURN;
       END IF;
       INSERT INTO execution_run (tenant,project,execution,attempt)
         VALUES(bound.tenant,bound.project,bound.execution,bound.attempt)
         ON CONFLICT DO NOTHING;
       IF EXISTS(SELECT 1 FROM jsonb_array_elements(in_turns) x(offered)
                 JOIN execution_run_turn t
                   ON t.tenant=bound.tenant AND t.project=bound.project
                  AND t.execution=bound.execution AND t.attempt=bound.attempt
                  AND t.ordinal=(offered->>'ordinal')::bigint
                 WHERE (t.model,t.tokens_input,t.tokens_output,t.tokens_cache_creation,t.tokens_cache_read,t.parent_tool_use_id)
                    IS DISTINCT FROM
                       (offered->>'model',(offered->>'tokensInput')::bigint,(offered->>'tokensOutput')::bigint,(offered->>'tokensCacheCreation')::bigint,(offered->>'tokensCacheRead')::bigint,offered->>'parentToolUseId')) THEN
         RETURN QUERY SELECT 'Conflict'::text,0::bigint; RETURN;
       END IF;
       INSERT INTO execution_run_turn
           (tenant,project,execution,attempt,ordinal,model,tokens_input,tokens_output,tokens_cache_creation,tokens_cache_read,parent_tool_use_id)
         SELECT bound.tenant,bound.project,bound.execution,bound.attempt,
                (offered->>'ordinal')::bigint,offered->>'model',
                (offered->>'tokensInput')::bigint,
                (offered->>'tokensOutput')::bigint,
                (offered->>'tokensCacheCreation')::bigint,
                (offered->>'tokensCacheRead')::bigint,
                offered->>'parentToolUseId'
           FROM jsonb_array_elements(in_turns) x(offered)
         ON CONFLICT DO NOTHING;
       RETURN QUERY SELECT 'Recorded'::text,coalesce(max(ordinal),0)::bigint
         FROM execution_run_turn WHERE tenant=bound.tenant AND project=bound.project
              AND execution=bound.execution AND attempt=bound.attempt;
     END $_$;


ALTER FUNCTION public.record_worker_run_turns(in_secret_digest text, in_generation bigint, in_turns jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.record_worker_run_usage(in_secret_digest text, in_generation bigint, in_usage jsonb, in_credential text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         DECLARE bound record; spent record; named text;
         BEGIN
           SELECT * INTO bound FROM worker_run_binding(in_secret_digest,in_generation);
           IF NOT FOUND THEN RETURN; END IF;
           SELECT * INTO spent
             FROM execution_attempt_agent_account(bound.tenant,bound.project,bound.execution,bound.attempt);
           IF spent.principal IS NULL OR spent.agent IS NULL THEN RETURN; END IF;
           IF in_usage IS NULL OR in_usage='{}'::jsonb THEN RETURN; END IF;
           named := agent_account_credential_kept(spent.principal,spent.agent,in_credential);
           INSERT INTO agent_account_usage AS kept
               (principal,agent,credential,usage_window,utilization,resets_at,observed_at,
                tenant,project,execution,attempt)
             SELECT spent.principal,spent.agent,named,offered.key,
                    (offered.value->>'utilization')::double precision,
                    to_timestamp((offered.value->>'resetsAt')::double precision),
                    least(to_timestamp((offered.value->>'observedAt')::double precision),now()),
                    bound.tenant,bound.project,bound.execution,bound.attempt
               FROM jsonb_each(in_usage) offered
           ON CONFLICT (principal,agent,credential,usage_window) DO UPDATE
             SET utilization=EXCLUDED.utilization,resets_at=EXCLUDED.resets_at,
                 observed_at=EXCLUDED.observed_at,tenant=EXCLUDED.tenant,
                 project=EXCLUDED.project,execution=EXCLUDED.execution,
                 attempt=EXCLUDED.attempt
             WHERE kept.observed_at < EXCLUDED.observed_at;
         END $$;


ALTER FUNCTION public.record_worker_run_usage(in_secret_digest text, in_generation bigint, in_usage jsonb, in_credential text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.refuse_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text, in_evidence text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT h.project,h.session,h.attempt,h.generation INTO bound
         FROM chat_host_session_attempt_holding(in_tenant,in_owner,in_principal) h
        WHERE h.assignment=in_assignment;
       IF NOT FOUND THEN RETURN false; END IF;
       UPDATE session_attempt a
          SET state='Lost',evidence='PlacementDenied',pool_refusal=in_evidence,
              ended_at=now(),lease_owner=NULL,lease_expires_at=NULL,idle_since=NULL
        WHERE a.attempt=bound.attempt AND a.generation=bound.generation
          AND a.state IN ('Placing','Running');
       IF NOT FOUND THEN RETURN false; END IF;
       PERFORM release_session_attempt_turns(in_tenant,bound.project,bound.session,bound.attempt);
       RETURN true;
     END $$;


ALTER FUNCTION public.refuse_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text, in_evidence text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.release_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT h.project,h.session,h.attempt,h.generation INTO bound
         FROM chat_host_session_attempt_holding(in_tenant,in_owner,in_principal) h
        WHERE h.assignment=in_assignment;
       IF NOT FOUND THEN RETURN false; END IF;
       UPDATE session_attempt a
          SET state='Withdrawn',evidence='PlacementUnavailable',ended_at=now(),
              lease_owner=NULL,lease_expires_at=NULL,idle_since=NULL
        WHERE a.attempt=bound.attempt AND a.generation=bound.generation
          AND a.state IN ('Placing','Running');
       IF NOT FOUND THEN RETURN false; END IF;
       UPDATE session_turn t
          SET state='Queued',attempt=NULL,claim_generation=NULL,claimed_at=NULL
        WHERE t.tenant=in_tenant AND t.project=bound.project
          AND t.session=bound.session AND t.attempt=bound.attempt
          AND t.state='Claimed';
       RETURN true;
     END $$;


ALTER FUNCTION public.release_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.release_draft_fenced(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_digest text, in_commit boolean) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE current draft%ROWTYPE;
     BEGIN
       SELECT d.* INTO current FROM draft d JOIN configuration_revision c
         ON c.tenant=d.tenant AND c.project=d.project AND c.revision=d.configuration_revision
        WHERE d.tenant=in_tenant AND d.project=in_project AND d.ticket=in_ticket
          AND c.digest=in_digest FOR UPDATE OF d;
       IF NOT FOUND OR current.state <> 'Draft' OR current.authoring_version <> in_expected
          OR current.configuration_revision <> in_configuration THEN RETURN false; END IF;
       IF in_commit THEN UPDATE draft SET state='Released', released_authoring_version=in_expected
         WHERE tenant=in_tenant AND project=in_project AND ticket=in_ticket; END IF;
       RETURN true;
     END $$;


ALTER FUNCTION public.release_draft_fenced(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_digest text, in_commit boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.release_personal_execution_assignment(in_tenant text, in_owner text, in_principal text, in_assignment text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT a.project,a.execution INTO bound FROM execution_attempt a
        WHERE a.tenant=in_tenant AND a.assignment=in_assignment;
       IF NOT FOUND THEN RETURN false; END IF;
       PERFORM 1 FROM execution e
        WHERE e.tenant=in_tenant AND e.project=bound.project
          AND e.execution=bound.execution
          FOR UPDATE;
       UPDATE execution_attempt a
          SET state='Withdrawn',evidence='PlacementUnavailable',ended_at=now(),
              lease_owner=NULL,lease_expires_at=NULL,capability_secret_digest=NULL
        WHERE a.tenant=in_tenant AND a.project=bound.project
          AND a.assignment=in_assignment AND a.personal AND a.pool=in_owner
          AND a.pool_principal=in_principal AND a.state='Placing'
          AND EXISTS(SELECT 1 FROM personal_runner r
                       JOIN personal_runner_project l
                         ON l.tenant=r.tenant AND l.owner=r.owner
                      WHERE r.tenant=a.tenant AND r.owner=in_owner
                        AND r.principal=in_principal AND l.project=a.project)
          AND a.lease_expires_at>now() AND a.pool_refusal IS NULL
          AND a.recovery_epoch=(SELECT r.epoch FROM recovery_epoch r ORDER BY r.ordinal DESC LIMIT 1);
       RETURN FOUND;
     END $$;


ALTER FUNCTION public.release_personal_execution_assignment(in_tenant text, in_owner text, in_principal text, in_assignment text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.release_session_attempt_turns(in_tenant text, in_project text, in_session text, in_attempt text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       UPDATE session_turn t
          SET attempts_spent=t.attempts_spent+1,
              attempt=NULL,claim_generation=NULL,claimed_at=NULL,
              state=CASE WHEN t.attempts_spent+1>=3
                         THEN 'Failed' ELSE 'Queued' END,
              failure=CASE WHEN t.attempts_spent+1>=3
                           THEN 'AttemptLost' ELSE NULL END,
              ended_at=CASE WHEN t.attempts_spent+1>=3
                            THEN now() ELSE NULL END
        WHERE t.tenant=in_tenant AND project=in_project AND session=in_session AND t.attempt=in_attempt AND t.state='Claimed';
     END $$;


ALTER FUNCTION public.release_session_attempt_turns(in_tenant text, in_project text, in_session text, in_attempt text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.released_ticket_is_valid(value jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $$
     DECLARE item jsonb; entry jsonb; place bigint; stages jsonb; dependencies jsonb;
     BEGIN
       IF jsonb_typeof(value) IS DISTINCT FROM 'object'
          OR NOT command_reference(value->'id')
          OR NOT command_reference(value->'content')
          OR NOT command_reference(value->'finalizationConfiguration')
          OR NOT command_task_definition(value->'workConfiguration')
          OR jsonb_typeof(value->'dependencies') IS DISTINCT FROM 'array'
          OR jsonb_typeof(value->'evaluationPlan') IS DISTINCT FROM 'object'
          OR jsonb_typeof(value->'evaluationPlan'->'stages')
             IS DISTINCT FROM 'array' THEN
         RETURN false;
       END IF;
       dependencies := value->'dependencies';
       stages := value->'evaluationPlan'->'stages';
       IF (SELECT count(*) FROM jsonb_array_elements(dependencies)) <>
          (SELECT count(DISTINCT element)
             FROM jsonb_array_elements(dependencies) AS elements(element)) THEN
         RETURN false;
       END IF;
       FOR item IN SELECT element FROM jsonb_array_elements(dependencies) AS elements(element) LOOP
         IF NOT command_reference(item) THEN RETURN false; END IF;
       END LOOP;
       FOR item, place IN
         SELECT element, ordinality
           FROM jsonb_array_elements(stages) WITH ORDINALITY AS elements(element, ordinality)
       LOOP
         IF jsonb_typeof(item) <> 'object'
            OR NOT command_reference(item->'key')
            OR jsonb_typeof(item->'evaluators') IS DISTINCT FROM 'array' THEN
           RETURN false;
         END IF;
         IF (item->>'key')::bigint <> place
            OR jsonb_array_length(item->'evaluators') < 1 THEN
           RETURN false;
         END IF;
         FOR entry IN SELECT element
               FROM jsonb_array_elements(item->'evaluators') AS elements(element) LOOP
           IF jsonb_typeof(entry) <> 'object'
              OR NOT command_reference(entry->'key')
              OR NOT command_task_definition(entry->'task') THEN
             RETURN false;
           END IF;
         END LOOP;
         IF (SELECT count(DISTINCT element->'key')
               FROM jsonb_array_elements(item->'evaluators') AS elements(element))
            <> jsonb_array_length(item->'evaluators') THEN
           RETURN false;
         END IF;
       END LOOP;
       RETURN true;
     END $$;


ALTER FUNCTION public.released_ticket_is_valid(value jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.remove_project_connector(in_tenant text, in_project text, in_name text, in_expected_revision bigint, in_authority_kind text, in_authority_subject text) RETURNS TABLE(outcome text, connector_revision bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE standing bigint;
     BEGIN
       PERFORM pg_advisory_xact_lock(hashtextextended(
         'project-connector:' || in_tenant || '/' || in_project, 0));
       SELECT c.revision INTO standing FROM project_connector c
        WHERE c.tenant=in_tenant AND c.project=in_project AND c.name=in_name;
       IF standing IS NULL OR in_expected_revision IS DISTINCT FROM standing THEN
         RETURN QUERY SELECT 'Stale'::text, standing; RETURN;
       END IF;
       DELETE FROM project_connector c
        WHERE c.tenant=in_tenant AND c.project=in_project AND c.name=in_name;
       INSERT INTO project_connector_change(tenant,project,authority_kind,
           authority_subject,name,action)
         VALUES(in_tenant,in_project,in_authority_kind,in_authority_subject,
           in_name,'Removed');
       RETURN QUERY SELECT 'Removed'::text, standing;
     END $$;


ALTER FUNCTION public.remove_project_connector(in_tenant text, in_project text, in_name text, in_expected_revision bigint, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.rename_member_thread(in_tenant text, in_project text, in_session text, in_title text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       PERFORM 1 FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.session=in_session
          AND s.kind='Thread'
        FOR UPDATE;
       IF NOT FOUND THEN RETURN 'NoThread'; END IF;
       UPDATE agent_session s
          SET member_title=nullif(btrim(coalesce(in_title,''),E' \t\r
'),'')
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.session=in_session;
       RETURN 'Renamed';
     END $$;


ALTER FUNCTION public.rename_member_thread(in_tenant text, in_project text, in_session text, in_title text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.renew_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text, in_lease_secs bigint) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       IF in_lease_secs <= 0 THEN RETURN false; END IF;
       UPDATE session_attempt a
          SET lease_expires_at=now()+make_interval(secs => in_lease_secs::double precision)
        WHERE a.attempt=(SELECT h.attempt
                           FROM chat_host_session_attempt_holding(in_tenant,in_owner,in_principal) h
                          WHERE h.assignment=in_assignment)
          AND a.state IN ('Placing','Running') AND a.lease_expires_at>now();
       RETURN FOUND;
     END $$;


ALTER FUNCTION public.renew_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text, in_lease_secs bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.report_session_standing(in_secret_digest text, in_generation bigint, in_standing boolean) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record; held text;
     BEGIN
       IF in_standing IS NULL THEN
         RAISE EXCEPTION 'a thread is reported neither standing nor not'
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN RETURN 'Fenced'; END IF;
       IF bound.kind<>'Thread' OR NOT EXISTS(SELECT 1 FROM session_attempt a
            WHERE a.attempt=bound.attempt AND a.holder_kind='ChatHost') THEN
         RETURN 'NotChatHostThread';
       END IF;
       SELECT s.state INTO held FROM agent_session s
        WHERE s.tenant=bound.tenant AND s.project=bound.project
          AND s.session=bound.session
          FOR UPDATE;
       IF held<>'Open' THEN RETURN 'Fenced'; END IF;
       UPDATE agent_session s SET standing=in_standing
        WHERE s.tenant=bound.tenant AND s.project=bound.project
          AND s.session=bound.session AND s.standing<>in_standing;
       RETURN 'Recorded';
     END $$;


ALTER FUNCTION public.report_session_standing(in_secret_digest text, in_generation bigint, in_standing boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.reserve_worker_artifact(in_secret_digest text, in_path text, in_digest text, in_bytes bigint) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
       DECLARE bound record; existing record; used record;
       BEGIN
         SELECT a.tenant,a.project,a.execution,a.attempt,a.state,a.recovery_epoch,e.status
           INTO bound FROM execution_attempt a
           JOIN execution e ON e.tenant=a.tenant AND e.project=a.project
                           AND e.execution=a.execution
          WHERE a.capability_secret_digest=in_secret_digest FOR UPDATE OF a;
         IF NOT FOUND OR bound.state NOT IN ('Placing','Running')
            OR bound.status NOT IN ('Launching','Running')
            OR bound.recovery_epoch<>(SELECT epoch FROM recovery_epoch
                                      ORDER BY ordinal DESC LIMIT 1) THEN
           RETURN 'Fenced';
         END IF;
         IF length(in_path) NOT BETWEEN 1 AND 256
            OR in_path ~ '^/' OR in_path ~ '//' OR in_path ~ '[\\\\]'
            OR in_path ~ '(^|/)[.][.]?(/|$)' OR in_path ~ '[[:cntrl:]]'
            OR in_path ~ '(^|/)[[:space:]]' OR in_path ~ '[[:space:]](/|$)'
            OR in_digest !~ '^[0-9a-f]{64}$'
            OR in_bytes NOT BETWEEN 0 AND 1073741824 THEN
           RETURN 'Conflict';
         END IF;
         SELECT digest,bytes INTO existing FROM worker_artifact_reservation
          WHERE tenant=bound.tenant AND project=bound.project
            AND execution=bound.execution AND attempt=bound.attempt AND path=in_path;
         IF FOUND THEN
           RETURN CASE WHEN existing.digest=in_digest AND existing.bytes=in_bytes
                       THEN 'Reserved' ELSE 'Conflict' END;
         END IF;
         SELECT count(*)::bigint AS artifacts,coalesce(sum(bytes),0)::bigint AS bytes
           INTO used FROM worker_artifact_reservation
          WHERE tenant=bound.tenant AND project=bound.project
            AND execution=bound.execution AND attempt=bound.attempt;
         IF used.artifacts+1>256
            OR used.bytes+in_bytes>5368709120 THEN
           RETURN 'QuotaExceeded';
         END IF;
         INSERT INTO worker_artifact_reservation
           (tenant,project,execution,attempt,path,digest,bytes)
         VALUES(bound.tenant,bound.project,bound.execution,bound.attempt,
                in_path,in_digest,in_bytes);
         RETURN 'Reserved';
       END $_$;


ALTER FUNCTION public.reserve_worker_artifact(in_secret_digest text, in_path text, in_digest text, in_bytes bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.result_digest_fold(in_digest text) RETURNS bigint
    LANGUAGE sql IMMUTABLE STRICT
    AS $$
       SELECT ('x' || substr(in_digest, 1, 13))
              ::bit(52)::bigint + 1
     $$;


ALTER FUNCTION public.result_digest_fold(in_digest text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.retire_agent_account_credential(in_principal text, in_agent text, in_credential text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         DECLARE readings integer; limits integer;
         BEGIN
           PERFORM pg_advisory_xact_lock(hashtextextended(
             'agent-account-credential:' || in_principal || '/' || in_agent, 0));
           IF NOT EXISTS(SELECT 1 FROM agent_account_usage u
                          WHERE u.principal=in_principal AND u.agent=in_agent
                            AND u.credential=in_credential)
              AND NOT EXISTS(SELECT 1 FROM agent_account_limit l
                              WHERE l.principal=in_principal AND l.agent=in_agent
                                AND l.credential=in_credential) THEN
             RETURN 'NotHeld';
           END IF;
           IF NOT EXISTS(SELECT 1 FROM agent_account_credential_off o
                          WHERE o.principal=in_principal AND o.agent=in_agent
                            AND o.credential=in_credential)
              AND (EXISTS(SELECT 1 FROM personal_runner r
                           WHERE r.owner=in_principal AND r.last_polled_at>now()-make_interval(secs=>120)
                             AND COALESCE(r.credentials_named->in_agent ? in_credential,false))
                   OR EXISTS(SELECT 1 FROM chat_host h
                              WHERE h.owner=in_principal AND h.last_polled_at>now()-make_interval(secs=>120)
                                AND COALESCE(h.credentials_named->in_agent ? in_credential,false))) THEN
             RETURN 'CredentialInUse';
           END IF;
           DELETE FROM agent_account_usage u
            WHERE u.principal=in_principal AND u.agent=in_agent
              AND u.credential=in_credential;
           GET DIAGNOSTICS readings = ROW_COUNT;
           DELETE FROM agent_account_limit l
            WHERE l.principal=in_principal AND l.agent=in_agent
              AND l.credential=in_credential;
           GET DIAGNOSTICS limits = ROW_COUNT;
           IF readings + limits = 0 THEN
             RAISE EXCEPTION 'retire_agent_account_credential: a held credential deleted no row';
           END IF;
           RETURN 'Retired';
         END $$;


ALTER FUNCTION public.retire_agent_account_credential(in_principal text, in_agent text, in_credential text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.retire_project_repository(in_tenant text, in_project text, in_repository text) RETURNS TABLE(outcome text, repository text, bound_at timestamp with time zone, landing_kind text, landing_mode text, landing_policy text, pipelines_writable boolean, pipelines_runnable boolean, retired_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
   DECLARE standing project_repository%ROWTYPE;
   BEGIN
     SELECT * INTO standing FROM project_repository b
      WHERE b.tenant=in_tenant AND b.project=in_project
        AND b.repository=in_repository FOR UPDATE;
     IF NOT FOUND THEN
       RETURN QUERY SELECT 'NotBound',NULL::text,NULL::timestamptz,
         NULL::text,NULL::text,NULL::text,NULL::boolean,NULL::boolean,
         NULL::timestamptz; RETURN;
     END IF;
     IF standing.retired_at IS NULL THEN
       UPDATE project_repository b SET retired_at=now()
        WHERE b.tenant=in_tenant AND b.project=in_project
          AND b.repository=in_repository
        RETURNING b.retired_at INTO standing.retired_at;
     END IF;
     RETURN QUERY SELECT 'Retired',standing.repository,standing.bound_at,
       standing.landing_kind,standing.landing_mode,standing.landing_policy,
       standing.pipelines_writable,standing.pipelines_runnable,
       standing.retired_at;
   END $$;


ALTER FUNCTION public.retire_project_repository(in_tenant text, in_project text, in_repository text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.revise_draft(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_finalization_kind text DEFAULT NULL::text, in_finalization_policy text DEFAULT NULL::text) RETURNS TABLE(result text, authoring_version bigint, state text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE current draft%ROWTYPE; next_version bigint; kind text; mode text; policy text;
       target text; phase text;
     BEGIN
       SELECT * INTO current FROM draft WHERE tenant=in_tenant AND project=in_project AND ticket=in_ticket FOR UPDATE;
       IF NOT FOUND THEN RETURN QUERY SELECT 'NotFound',NULL::bigint,NULL::text; RETURN; END IF;
       IF current.state = 'Released' THEN
         SELECT p.phase INTO phase FROM ticket_projection p
          WHERE p.tenant=in_tenant AND p.project=in_project AND p.ticket=in_ticket;
       END IF;
       IF current.state <> 'Draft' AND NOT (current.state = 'Released' AND phase IS NOT DISTINCT FROM 'Pending')
         THEN RETURN QUERY SELECT 'NotDraft',current.authoring_version,current.state; RETURN; END IF;
       IF current.authoring_version <> in_expected THEN RETURN QUERY SELECT 'Stale',current.authoring_version,current.state; RETURN; END IF;
       IF NOT EXISTS (SELECT 1 FROM configuration_revision WHERE tenant=in_tenant AND project=in_project AND revision=in_configuration)
         THEN RETURN QUERY SELECT 'ConfigurationNotFound',current.authoring_version,current.state; RETURN; END IF;
       IF in_repository IS NOT NULL AND NOT EXISTS (SELECT 1 FROM project_repository
            WHERE tenant=in_tenant AND project=in_project AND repository=in_repository
              AND retired_at IS NULL)
         THEN RETURN QUERY SELECT 'RepositoryNotBound',current.authoring_version,current.state; RETURN; END IF;
       IF in_finalization_kind IS NULL
          AND (in_finalization_mode IS NOT NULL OR in_finalization_policy IS NOT NULL) THEN
         RAISE EXCEPTION 'draft finalization: a mode or a policy names the kind it belongs to'
           USING ERRCODE = 'invalid_parameter_value';
       END IF;
       kind := in_finalization_kind; mode := in_finalization_mode; policy := in_finalization_policy;
       IF kind IS NULL THEN
         SELECT b.landing_kind,b.landing_mode,b.landing_policy INTO kind,mode,policy
           FROM project_repository b
          WHERE b.tenant=in_tenant AND b.project=in_project AND b.repository=in_repository;
       END IF;
       IF kind IS NULL THEN kind := 'GitMerge'; mode := 'Push'; policy := 'Direct'; END IF;
       target := in_finalization_target;
       IF (kind = 'PullRequest' OR mode IS NOT DISTINCT FROM 'PullRequestMerge') AND in_branch IS NULL THEN
         RETURN QUERY SELECT 'LandingUnbranched',current.authoring_version,current.state; RETURN;
       END IF;
       next_version := current.authoring_version+1;
       INSERT INTO draft_revision (tenant,project,ticket,authoring_version,configuration_revision,authoring,overrides,selection,authority_kind,authority_subject)
         VALUES (in_tenant,in_project,in_ticket,next_version,in_configuration,in_authoring,in_overrides::jsonb,in_selection::jsonb,in_kind,in_subject);
       INSERT INTO draft_brief (tenant,project,ticket,title,intent,branch,finalization_kind,finalization_mode,finalization_target,finalization_policy,repository)
         VALUES (in_tenant,in_project,in_ticket,in_title,in_intent,in_branch,kind,mode,target,policy,in_repository)
         ON CONFLICT (tenant,project,ticket) DO UPDATE SET title=EXCLUDED.title,intent=EXCLUDED.intent,
           branch=EXCLUDED.branch,repository=EXCLUDED.repository,
           finalization_kind=EXCLUDED.finalization_kind,finalization_mode=EXCLUDED.finalization_mode,
           finalization_target=EXCLUDED.finalization_target,finalization_policy=EXCLUDED.finalization_policy;
       DELETE FROM draft_brief_link
        WHERE tenant=in_tenant AND project=in_project AND ticket=in_ticket;
       INSERT INTO draft_brief_link (tenant,project,ticket,ordinal,url)
         SELECT in_tenant,in_project,in_ticket,link.ordinal,link.url
           FROM unnest(in_links) WITH ORDINALITY AS link(url,ordinal);
       DELETE FROM draft_brief_image
        WHERE tenant=in_tenant AND project=in_project AND ticket=in_ticket;
       INSERT INTO draft_brief_image (tenant,project,ticket,ordinal,artifact)
         SELECT in_tenant,in_project,in_ticket,image.ordinal,image.artifact
           FROM unnest(in_images) WITH ORDINALITY AS image(artifact,ordinal);
       DELETE FROM draft_brief_check
        WHERE tenant=in_tenant AND project=in_project AND ticket=in_ticket;
       INSERT INTO draft_brief_check (tenant,project,ticket,ordinal,command)
         SELECT in_tenant,in_project,in_ticket,line.ordinal,line.command
           FROM unnest(in_checks) WITH ORDINALITY AS line(command,ordinal);
       UPDATE draft SET authoring_version=next_version,configuration_revision=in_configuration
        WHERE tenant=in_tenant AND project=in_project AND ticket=in_ticket;
       PERFORM publish_project_notification(in_tenant,in_project,'Draft',in_ticket::text,NULL,next_version);
       RETURN QUERY SELECT 'Revised',next_version,current.state;
     END $$;


ALTER FUNCTION public.revise_draft(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_finalization_kind text, in_finalization_policy text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.runner_lost_tickets(in_losses_max bigint, in_tickets_max integer) RETURNS TABLE(tenant text, project text, ticket bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.tenant, a.project, a.ticket
         FROM native_action a
         JOIN project p ON p.tenant = a.tenant AND p.project = a.project
        WHERE a.state = 'Open' AND a.kind = 'TicketEscalation'
          AND p.lifecycle = 'Active'
          AND NOT EXISTS (
            SELECT 1 FROM operation o
             WHERE o.tenant = a.tenant AND o.project = a.project
               AND o.authority_kind = 'ExecutionScheduler'
               AND o.key_digest = encode(sha256(convert_to('runner-loss:' || a.action, 'UTF8')), 'hex'))
          AND EXISTS (
            SELECT 1 FROM ticket_runner_loss(a.tenant, a.project, a.ticket) l
             WHERE l.losses < in_losses_max)
        ORDER BY a.tenant, a.project, a.authorizing_seq
        LIMIT in_tickets_max
     $$;


ALTER FUNCTION public.runner_lost_tickets(in_losses_max bigint, in_tickets_max integer) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.save_epic(in_tenant text, in_project text, in_kind text, in_epic bigint, in_expected bigint, in_title text, in_summary text, in_description text, in_visibility text, in_tickets bigint[], in_actor_kind text, in_actor_subject text) RETURNS TABLE(result_outcome text, result_epic bigint, result_revision bigint, result_current bigint, result_unknown bigint[])
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE found_epic epic%ROWTYPE;
               members bigint[];
               kept_summary text;
               unknown bigint[];
               saved bigint;
               revised bigint;
               prior_members bigint[] := '{}';
               touched bigint;
       BEGIN
         IF in_kind NOT IN ('Create','Revise') THEN
           RAISE EXCEPTION 'save_epic: unknown kind %', in_kind
             USING ERRCODE = 'invalid_parameter_value';
         END IF;
         PERFORM 1 FROM project p WHERE p.tenant=in_tenant AND p.project=in_project FOR UPDATE;
         IF NOT FOUND THEN
           RAISE EXCEPTION 'save_epic: no project %/%', in_tenant, in_project
             USING ERRCODE = 'foreign_key_violation';
         END IF;
         members := ARRAY(SELECT DISTINCT t FROM unnest(in_tickets) AS t ORDER BY t);
         kept_summary := CASE WHEN btrim(coalesce(in_summary, ''), E'\\t\\n\\u000b\\f\\r \\u00a0\\u1680\\u2000\\u2001\\u2002\\u2003\\u2004\\u2005\\u2006\\u2007\\u2008\\u2009\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff') = '' THEN NULL ELSE in_summary END;
         IF in_kind = 'Revise' THEN
           SELECT * INTO found_epic FROM epic e WHERE e.tenant=in_tenant AND e.project=in_project AND e.number=in_epic;
           IF NOT FOUND THEN
             RETURN QUERY SELECT 'MissingEpic', NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint[];
             RETURN;
           END IF;
           IF in_expected IS DISTINCT FROM found_epic.revision THEN
             RETURN QUERY SELECT 'StaleRevision', NULL::bigint, NULL::bigint, found_epic.revision, NULL::bigint[];
             RETURN;
           END IF;
           prior_members := ARRAY(SELECT m.ticket FROM epic_ticket m
                                   WHERE m.tenant=in_tenant AND m.project=in_project AND m.epic=in_epic
                                   ORDER BY m.ticket);
           IF found_epic.visibility = 'Archived' AND in_visibility = 'Archived'
              AND prior_members IS DISTINCT FROM members THEN
             RETURN QUERY SELECT 'ArchivedEpic', NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint[];
             RETURN;
           END IF;
         END IF;
         IF btrim(coalesce(in_title, ''), E'\\t\\n\\u000b\\f\\r \\u00a0\\u1680\\u2000\\u2001\\u2002\\u2003\\u2004\\u2005\\u2006\\u2007\\u2008\\u2009\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000\\ufeff') = '' THEN
           RETURN QUERY SELECT 'EmptyTitle', NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint[];
           RETURN;
         END IF;
         IF length(in_title) > 200 THEN
           RETURN QUERY SELECT 'LongTitle', NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint[];
           RETURN;
         END IF;
         IF length(coalesce(kept_summary, '')) > 600 THEN
           RETURN QUERY SELECT 'LongSummary', NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint[];
           RETURN;
         END IF;
         IF cardinality(members) > 100 THEN
           RETURN QUERY SELECT 'ManyTickets', NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint[];
           RETURN;
         END IF;
         IF octet_length('{"description":' || to_json(in_description)::text
              || CASE WHEN kept_summary IS NULL THEN '' ELSE ',"summary":' || to_json(kept_summary)::text END
              || ',"tickets":[' || array_to_string(members, ',')
              || '],"title":' || to_json(in_title)::text
              || ',"visibility":' || to_json(in_visibility)::text || '}')
            > 65536 THEN
           RETURN QUERY SELECT 'LargeContent', NULL::bigint, NULL::bigint, NULL::bigint, NULL::bigint[];
           RETURN;
         END IF;
         unknown := ARRAY(SELECT t FROM unnest(members) AS t
                           WHERE NOT EXISTS (SELECT 1 FROM ticket_projection p
                                              WHERE p.tenant=in_tenant AND p.project=in_project
                                                AND p.ticket=t)
                             AND NOT EXISTS (SELECT 1 FROM draft d
                                              WHERE d.tenant=in_tenant AND d.project=in_project
                                                AND d.ticket=t AND d.state<>'Deleted')
                           ORDER BY t);
         IF cardinality(unknown) > 0 THEN
           RETURN QUERY SELECT 'UnknownTickets', NULL::bigint, NULL::bigint, NULL::bigint, unknown;
           RETURN;
         END IF;
         IF in_kind = 'Create' THEN
           saved := coalesce((SELECT max(e.number) FROM epic e WHERE e.tenant=in_tenant AND e.project=in_project), 0) + 1;
           revised := 1;
           INSERT INTO epic(tenant,project,number,revision,title,summary,description,visibility)
             VALUES(in_tenant,in_project,saved,revised,in_title,kept_summary,in_description,in_visibility);
         ELSE
           saved := in_epic;
           revised := found_epic.revision + 1;
           UPDATE epic e SET revision=revised,title=in_title,summary=kept_summary,
                             description=in_description,visibility=in_visibility
            WHERE e.tenant=in_tenant AND e.project=in_project AND e.number=saved;
           DELETE FROM epic_ticket m
            WHERE m.tenant=in_tenant AND m.project=in_project AND m.epic=saved;
         END IF;
         INSERT INTO epic_ticket(tenant,project,epic,ticket)
           SELECT in_tenant,in_project,saved,t FROM unnest(members) AS t;
         INSERT INTO epic_change(tenant,project,epic,revision,actor_kind,actor_subject,
                                 title,summary,description,visibility,tickets)
           VALUES(in_tenant,in_project,saved,revised,in_actor_kind,in_actor_subject,
                  in_title,kept_summary,in_description,in_visibility,members);
         FOR touched IN
           SELECT t FROM unnest(members || prior_members) AS t
            WHERE EXISTS (SELECT 1 FROM ticket_projection p
                           WHERE p.tenant=in_tenant AND p.project=in_project AND p.ticket=t)
              AND (in_kind = 'Create'
                   OR found_epic.title IS DISTINCT FROM in_title
                   OR found_epic.visibility IS DISTINCT FROM in_visibility
                   OR NOT (t = ANY(members) AND t = ANY(prior_members)))
            GROUP BY t ORDER BY t
         LOOP
           PERFORM publish_project_notification(in_tenant,in_project,'Ticket',touched::text,NULL,NULL);
         END LOOP;
         RETURN QUERY SELECT 'Saved', saved, revised, NULL::bigint, NULL::bigint[];
       END $$;


ALTER FUNCTION public.save_epic(in_tenant text, in_project text, in_kind text, in_epic bigint, in_expected bigint, in_title text, in_summary text, in_description text, in_visibility text, in_tickets bigint[], in_actor_kind text, in_actor_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_attempt_binding(in_secret_digest text, in_generation bigint) RETURNS TABLE(tenant text, project text, session text, attempt text, kind text, principal text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT a.tenant,a.project,a.session,a.attempt,a.generation,
              a.state AS attempt_state,a.recovery_epoch,s.state AS session_state,
              s.kind,s.principal
         INTO bound FROM session_attempt a
         JOIN agent_session s ON s.tenant=a.tenant AND s.project=a.project
                             AND s.session=a.session
        WHERE a.bearer_secret_digest=in_secret_digest FOR UPDATE OF a;
       IF NOT FOUND OR bound.attempt_state NOT IN ('Placing','Running')
          OR bound.session_state<>'Open' OR bound.generation<>in_generation
          OR bound.recovery_epoch<>(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1) THEN
         RETURN;
       END IF;
       RETURN QUERY SELECT bound.tenant,bound.project,bound.session,bound.attempt,
                           bound.kind,bound.principal;
     END $$;


ALTER FUNCTION public.session_attempt_binding(in_secret_digest text, in_generation bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_attempt_cleanup_completed(in_attempt text, in_generation bigint) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       UPDATE session_attempt a SET cleanup_completed_at=now()
        WHERE a.attempt=in_attempt AND a.generation=in_generation
          AND a.state NOT IN ('Placing','Running') AND a.cleanup_completed_at IS NULL;
       RETURN FOUND;
     END $$;


ALTER FUNCTION public.session_attempt_cleanup_completed(in_attempt text, in_generation bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_attempt_is_fenced() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       IF OLD.state NOT IN ('Placing','Running') THEN
         IF OLD.cleanup_completed_at IS NULL AND NEW.cleanup_completed_at IS NOT NULL
            AND (to_jsonb(NEW) - 'cleanup_completed_at')
                IS NOT DISTINCT FROM (to_jsonb(OLD) - 'cleanup_completed_at') THEN
           RETURN NEW;
         END IF;
         RAISE EXCEPTION 'session attempt % is already %, and a finished attempt is written once',
           OLD.attempt, OLD.state USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF (NEW.tenant,NEW.project,NEW.session,NEW.attempt,NEW.attempt_number,
           NEW.recovery_epoch,NEW.bearer,NEW.bearer_secret_digest)
          IS DISTINCT FROM
          (OLD.tenant,OLD.project,OLD.session,OLD.attempt,OLD.attempt_number,
           OLD.recovery_epoch,OLD.bearer,OLD.bearer_secret_digest) THEN
         RAISE EXCEPTION 'session attempt % would change the identity or epoch it was issued under',
           OLD.attempt USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF NEW.generation < OLD.generation THEN
         RAISE EXCEPTION 'session attempt % would move its generation backwards', OLD.attempt
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       IF OLD.state = 'Running' AND NEW.state = 'Placing' THEN
         RAISE EXCEPTION 'session attempt % would return to placement after running', OLD.attempt
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       RETURN NEW;
     END $$;`,
  `CREATE FUNCTION public.session_attempt_turn_failure(in_attempt text) RETURNS TABLE(failure text, closed boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT (SELECT t.failure FROM session_turn t
     WHERE t.tenant=a.tenant AND t.project=a.project AND t.session=a.session
       AND t.state IN ('Answered','Failed') AND t.ended_at>=a.opened_at
     ORDER BY t.ended_at DESC,t.ordinal DESC LIMIT 1),
              s.state='Closed'
         FROM session_attempt a
         JOIN agent_session s ON s.tenant=a.tenant AND s.project=a.project
                             AND s.session=a.session
        WHERE a.attempt=in_attempt
     $$;


ALTER FUNCTION public.session_attempt_turn_failure(in_attempt text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_attempts_awaiting_cleanup(in_max bigint) RETURNS TABLE(tenant text, project text, session text, attempt text, generation bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.tenant,a.project,a.session,a.attempt,a.generation FROM session_attempt a
        WHERE a.state NOT IN ('Placing','Running') AND a.placement IS NOT NULL
          AND a.pool IS NULL AND a.cleanup_completed_at IS NULL
        ORDER BY a.tenant,a.project,a.session,a.attempt
        LIMIT in_max
     $$;


ALTER FUNCTION public.session_attempts_awaiting_cleanup(in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_attempts_awaiting_observation(in_epoch text, in_max bigint) RETURNS TABLE(tenant text, project text, session text, attempt text, generation bigint)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT a.tenant,a.project,a.session,a.attempt,a.generation
         FROM session_attempt a
        WHERE a.state='Running' AND a.placement IS NOT NULL AND a.pool IS NULL
          AND a.recovery_epoch=in_epoch AND in_epoch=(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1)
        ORDER BY a.tenant,a.project,a.session,a.attempt
        LIMIT in_max
     $$;


ALTER FUNCTION public.session_attempts_awaiting_observation(in_epoch text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_bearer_turn_failure(in_secret_digest text, in_generation bigint) RETURNS TABLE(failure text, closed boolean)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT ending.failure,ending.closed FROM session_attempt a
        CROSS JOIN LATERAL session_attempt_turn_failure(a.attempt) ending
        WHERE a.bearer_secret_digest=in_secret_digest
          AND a.generation=in_generation
          AND a.state IN ('Placing','Running')
          AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                 ORDER BY ordinal DESC LIMIT 1)
     $$;


ALTER FUNCTION public.session_bearer_turn_failure(in_secret_digest text, in_generation bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_route(in_tenant text, in_project text, in_kind text) RETURNS TABLE(route text, source text)
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE overridden text; published text; placed text;
     BEGIN
       IF in_kind IS DISTINCT FROM 'Thread' THEN
         RAISE EXCEPTION 'session kind % has no route', in_kind
           USING ERRCODE = 'invalid_parameter_value';
       END IF;
       IF left(in_project,1)='@' THEN
         RETURN QUERY SELECT 'Pool'::text,'Default'::text; RETURN;
       END IF;
       SELECT r.project_routes #>> ARRAY[in_tenant,in_project,'Thread'],
              r.thread_route
         INTO overridden,published FROM session_routing r;
       IF overridden IS NOT NULL THEN
         RETURN QUERY SELECT overridden,'Override'::text; RETURN;
       END IF;
       SELECT p.thread_route INTO placed FROM project_session_placement p
        WHERE p.tenant=in_tenant AND p.project=in_project;
       IF placed IS NOT NULL THEN
         RETURN QUERY SELECT placed,'Project'::text; RETURN;
       END IF;
       RETURN QUERY SELECT coalesce(published,'InCluster'),'Default'::text;
     END $$;


ALTER FUNCTION public.session_route(in_tenant text, in_project text, in_kind text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_runner_standing(in_tenant text, in_project text, in_member text, in_polled_secs_max bigint) RETURNS TABLE(member_standing text, inquiry_standing text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH host AS (
         SELECT coalesce(h.last_polled_at > now() - make_interval(
                  secs => in_polled_secs_max::double precision), false) AS live
           FROM chat_host h
          WHERE h.tenant=in_tenant AND h.owner=in_member)
       SELECT (SELECT CASE WHEN bool_or(live) THEN 'Live'
                           WHEN count(*)>0 THEN 'Offline'
                           ELSE 'Unregistered' END FROM host),
              (SELECT CASE WHEN bool_or(live) THEN 'Live'
                           WHEN count(*)>0 THEN 'Offline'
                           ELSE 'Unregistered' END FROM host)
     $$;


ALTER FUNCTION public.session_runner_standing(in_tenant text, in_project text, in_member text, in_polled_secs_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_state_appends_a_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       PERFORM append_project_change(NEW.tenant,NEW.project,'Session',
         jsonb_build_object('session',NEW.session,'kind',NEW.kind,
                           'state',NEW.state)::text);
       RETURN NULL;
     END $$;


ALTER FUNCTION public.session_state_appends_a_change() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_store_batch_appends_a_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE named text;
     BEGIN
       SELECT s.kind INTO named FROM agent_session s
        WHERE s.tenant=NEW.tenant AND s.project=NEW.project
          AND s.session=NEW.session;
       PERFORM append_project_change(NEW.tenant,NEW.project,'Session',
         jsonb_build_object('session',NEW.session,'kind',named,
                           'stream',NEW.stream,'batch',NEW.batch)::text);
       RETURN NULL;
     END $$;


ALTER FUNCTION public.session_store_batch_appends_a_change() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_store_is_immutable() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
     BEGIN
       RAISE EXCEPTION
         'store batch % of stream % is written once, and a transcript that could be edited is not a memory',
         OLD.batch, OLD.stream USING ERRCODE = 'integrity_constraint_violation';
     END $$;`,
  `CREATE FUNCTION public.session_turn_appends_a_change() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE named text;
     BEGIN
       SELECT s.kind INTO named FROM agent_session s
        WHERE s.tenant=NEW.tenant AND s.project=NEW.project
          AND s.session=NEW.session;
       PERFORM append_project_change(NEW.tenant,NEW.project,'Session',
         jsonb_build_object('session',NEW.session,'kind',named,
                           'turn',NEW.turn)::text);
       RETURN NULL;
     END $$;


ALTER FUNCTION public.session_turn_appends_a_change() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_turn_claimable_since(in_tenant text, in_project text, in_session text) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT greatest(h.enqueued_at,h.released_at,
                (SELECT max(e.ended_at) FROM session_turn e
                  WHERE e.tenant=h.tenant AND e.project=h.project
                    AND e.session=h.session AND e.ordinal<h.ordinal))
         FROM session_turn h
        WHERE h.tenant=in_tenant AND h.project=in_project
          AND h.session=in_session AND h.state='Queued'
        ORDER BY h.ordinal LIMIT 1
     $$;


ALTER FUNCTION public.session_turn_claimable_since(in_tenant text, in_project text, in_session text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_turn_context_is_immutable() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       RAISE EXCEPTION
         'the context readings of session % are written once, with the answer that carried them',
         OLD.session USING ERRCODE = 'integrity_constraint_violation';
     END $$;`,
  `CREATE FUNCTION public.session_turn_release_stamped() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     BEGIN
       NEW.released_at := now();
       RETURN NEW;
     END $$;


ALTER FUNCTION public.session_turn_release_stamped() OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_turn_stopped(in_secret_digest text, in_generation bigint, in_turn text) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT CASE WHEN t.state='Abandoned' AND t.failure='TurnStopped'
                   THEN 'Stopped'
                   WHEN t.state='Claimed' THEN 'Held'
                   END
         FROM session_attempt a
         JOIN session_turn t ON t.tenant=a.tenant AND t.project=a.project
                            AND t.session=a.session AND t.turn=in_turn
        WHERE a.bearer_secret_digest=in_secret_digest
          AND a.generation=in_generation
          AND a.state IN ('Placing','Running')
     $$;


ALTER FUNCTION public.session_turn_stopped(in_secret_digest text, in_generation bigint, in_turn text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.session_waiting_route(in_tenant text, in_project text, in_session text) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT t.route FROM session_turn t
        WHERE t.tenant=in_tenant AND t.project=in_project
          AND t.session=in_session AND t.state='Queued'
        ORDER BY t.ordinal LIMIT 1
     $$;


ALTER FUNCTION public.session_waiting_route(in_tenant text, in_project text, in_session text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.sessions_awaiting_placement(in_epoch text, in_max bigint) RETURNS TABLE(tenant text, project text, session text, kind text, principal text, agent_reference text, capabilities text[], credential_slot text, account text, cluster text, state text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT s.tenant,s.project,s.session,s.kind,s.principal,
              s.agent_reference,s.capabilities,s.credential_slot,s.account,s.cluster,s.state
         FROM agent_session s
        WHERE s.state='Open'
          AND in_epoch=(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1)
          AND session_waiting_route(s.tenant,s.project,s.session)='InCluster'
          AND NOT EXISTS(SELECT 1 FROM session_attempt a
                      WHERE a.tenant=s.tenant AND a.project=s.project
                        AND a.session=s.session AND a.state IN ('Placing','Running'))
        ORDER BY s.tenant,s.project,s.session
        LIMIT in_max
     $$;


ALTER FUNCTION public.sessions_awaiting_placement(in_epoch text, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.set_member_thread_limit(in_tenant text, in_project text, in_principal text, in_threads_max bigint, in_authority_kind text, in_authority_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE standing bigint;
     BEGIN
       PERFORM 1 FROM project p
        WHERE p.tenant=in_tenant AND p.project=in_project;
       IF NOT FOUND THEN RETURN 'NotFound'; END IF;
       SELECT l.threads_max INTO standing FROM member_thread_limit l
        WHERE l.tenant=in_tenant AND l.project=in_project
          AND l.principal=in_principal FOR UPDATE;
       IF FOUND AND standing=in_threads_max THEN RETURN 'Unchanged'; END IF;
       INSERT INTO member_thread_limit
         (tenant,project,principal,threads_max,set_by_kind,set_by_subject,set_at)
         VALUES (in_tenant,in_project,in_principal,in_threads_max,
                 in_authority_kind,in_authority_subject,now())
         ON CONFLICT (tenant,project,principal) DO UPDATE
           SET threads_max=EXCLUDED.threads_max,
               set_by_kind=EXCLUDED.set_by_kind,
               set_by_subject=EXCLUDED.set_by_subject,
               set_at=EXCLUDED.set_at;
       RETURN 'Written';
     END $$;


ALTER FUNCTION public.set_member_thread_limit(in_tenant text, in_project text, in_principal text, in_threads_max bigint, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.set_project_execution_placement(in_tenant text, in_project text, in_work text, in_evaluation text, in_authority_kind text, in_authority_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE standing project_execution_placement%ROWTYPE;
     BEGIN
       PERFORM 1 FROM project p
        WHERE p.tenant=in_tenant AND p.project=in_project;
       IF NOT FOUND THEN RETURN 'NotFound'; END IF;
       SELECT * INTO standing FROM project_execution_placement x
        WHERE x.tenant=in_tenant AND x.project=in_project FOR UPDATE;
       IF FOUND AND standing.work_route=in_work
          AND standing.evaluation_route=in_evaluation THEN
         RETURN 'Unchanged';
       END IF;
       INSERT INTO project_execution_placement
         (tenant,project,work_route,evaluation_route,
          set_by_kind,set_by_subject,set_at)
         VALUES (in_tenant,in_project,in_work,in_evaluation,
                 in_authority_kind,in_authority_subject,now())
         ON CONFLICT (tenant,project) DO UPDATE
           SET work_route=EXCLUDED.work_route,
               evaluation_route=EXCLUDED.evaluation_route,
               set_by_kind=EXCLUDED.set_by_kind,
               set_by_subject=EXCLUDED.set_by_subject,
               set_at=EXCLUDED.set_at;
       RETURN 'Written';
     END $$;


ALTER FUNCTION public.set_project_execution_placement(in_tenant text, in_project text, in_work text, in_evaluation text, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.set_project_image(in_tenant text, in_project text, in_role text, in_artifact text, in_authority_kind text, in_authority_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE standing text;
       BEGIN
         PERFORM 1 FROM project p
          WHERE p.tenant=in_tenant AND p.project=in_project FOR KEY SHARE;
         IF NOT FOUND THEN RETURN 'NotFound'; END IF;
         SELECT i.artifact INTO standing FROM project_image i
          WHERE i.tenant=in_tenant AND i.project=in_project
            AND i.role=in_role FOR UPDATE;
         IF standing IS NOT DISTINCT FROM in_artifact THEN
           RETURN 'Unchanged';
         END IF;
         INSERT INTO project_image
           (tenant,project,role,artifact,set_by_kind,set_by_subject,set_at)
           VALUES (in_tenant,in_project,in_role,in_artifact,
                   in_authority_kind,in_authority_subject,now())
           ON CONFLICT (tenant,project,role) DO UPDATE
             SET artifact=EXCLUDED.artifact,
                 set_by_kind=EXCLUDED.set_by_kind,
                 set_by_subject=EXCLUDED.set_by_subject,
                 set_at=EXCLUDED.set_at;
         RETURN 'Written';
       END
     $$;


ALTER FUNCTION public.set_project_image(in_tenant text, in_project text, in_role text, in_artifact text, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.set_project_repository_landing(in_tenant text, in_project text, in_repository text, in_expected_kind text, in_expected_mode text, in_expected_policy text, in_kind text, in_mode text, in_policy text, in_expected_pipelines_writable boolean, in_pipelines_writable boolean, in_expected_pipelines_runnable boolean, in_pipelines_runnable boolean) RETURNS TABLE(outcome text, repository text, bound_at timestamp with time zone, landing_kind text, landing_mode text, landing_policy text, pipelines_writable boolean, pipelines_runnable boolean, retired_at timestamp with time zone)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
   DECLARE standing project_repository%ROWTYPE;
   BEGIN
     IF (in_expected_pipelines_runnable IS NULL) <> (in_pipelines_runnable IS NULL) THEN
       RAISE EXCEPTION 'repository landing: pipeline runs are written as read and as wanted, or not at all'
         USING ERRCODE = 'invalid_parameter_value';
     END IF;
     SELECT * INTO standing FROM project_repository b
      WHERE b.tenant=in_tenant AND b.project=in_project
        AND b.repository=in_repository FOR UPDATE;
     IF NOT FOUND THEN
       RETURN QUERY SELECT 'NotBound',NULL::text,NULL::timestamptz,
         NULL::text,NULL::text,NULL::text,NULL::boolean,NULL::boolean,
         NULL::timestamptz; RETURN;
     END IF;
     IF ((standing.landing_kind,standing.landing_mode,standing.landing_policy)
           IS DISTINCT FROM (in_expected_kind,in_expected_mode,in_expected_policy)
         AND (standing.landing_kind,standing.landing_mode,standing.landing_policy)
           IS DISTINCT FROM (in_kind,in_mode,in_policy))
        OR (standing.pipelines_writable<>in_expected_pipelines_writable
            AND standing.pipelines_writable<>in_pipelines_writable)
        OR (in_pipelines_runnable IS NOT NULL
            AND standing.pipelines_runnable<>in_expected_pipelines_runnable
            AND standing.pipelines_runnable<>in_pipelines_runnable) THEN
       RETURN QUERY SELECT 'LandingMoved',standing.repository,standing.bound_at,
         standing.landing_kind,standing.landing_mode,standing.landing_policy,
         standing.pipelines_writable,standing.pipelines_runnable,
         standing.retired_at; RETURN;
     END IF;
     UPDATE project_repository b
        SET landing_kind=in_kind,landing_mode=in_mode,landing_policy=in_policy,
            pipelines_writable=in_pipelines_writable,
            pipelines_runnable=coalesce(in_pipelines_runnable,standing.pipelines_runnable)
      WHERE b.tenant=in_tenant AND b.project=in_project
        AND b.repository=in_repository;
     RETURN QUERY SELECT 'Written',standing.repository,standing.bound_at,
       in_kind,in_mode,in_policy,in_pipelines_writable,
       coalesce(in_pipelines_runnable,standing.pipelines_runnable),
       standing.retired_at;
   END $$;


ALTER FUNCTION public.set_project_repository_landing(in_tenant text, in_project text, in_repository text, in_expected_kind text, in_expected_mode text, in_expected_policy text, in_kind text, in_mode text, in_policy text, in_expected_pipelines_writable boolean, in_pipelines_writable boolean, in_expected_pipelines_runnable boolean, in_pipelines_runnable boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.set_project_session_placement(in_tenant text, in_project text, in_thread text, in_lead text, in_lead_offering text, in_authority_kind text, in_authority_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE standing text;
     BEGIN
       PERFORM 1 FROM project p
        WHERE p.tenant=in_tenant AND p.project=in_project;
       IF NOT FOUND THEN RETURN 'NotFound'; END IF;
       SELECT x.thread_route INTO standing FROM project_session_placement x
        WHERE x.tenant=in_tenant AND x.project=in_project FOR UPDATE;
       IF FOUND AND standing=in_thread THEN RETURN 'Unchanged'; END IF;
       INSERT INTO project_session_placement
         (tenant,project,thread_route,set_by_kind,set_by_subject,set_at)
         VALUES (in_tenant,in_project,in_thread,
                 in_authority_kind,in_authority_subject,now())
         ON CONFLICT (tenant,project) DO UPDATE
           SET thread_route=EXCLUDED.thread_route,
               set_by_kind=EXCLUDED.set_by_kind,
               set_by_subject=EXCLUDED.set_by_subject,
               set_at=EXCLUDED.set_at;
       RETURN 'Written';
     END $$;


ALTER FUNCTION public.set_project_session_placement(in_tenant text, in_project text, in_thread text, in_lead text, in_lead_offering text, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.set_project_theme(in_tenant text, in_project text, in_document jsonb, in_authority_kind text, in_authority_subject text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE standing jsonb;
       BEGIN
         PERFORM 1 FROM project p
          WHERE p.tenant=in_tenant AND p.project=in_project FOR KEY SHARE;
         IF NOT FOUND THEN RETURN 'NotFound'; END IF;
         SELECT t.document INTO standing FROM project_theme t
          WHERE t.tenant=in_tenant AND t.project=in_project FOR UPDATE;
         IF standing IS NOT DISTINCT FROM in_document THEN
           RETURN 'Unchanged';
         END IF;
         INSERT INTO project_theme
           (tenant,project,document,set_by_kind,set_by_subject,set_at)
           VALUES (in_tenant,in_project,in_document,
                   in_authority_kind,in_authority_subject,now())
           ON CONFLICT (tenant,project) DO UPDATE
             SET document=EXCLUDED.document,
                 set_by_kind=EXCLUDED.set_by_kind,
                 set_by_subject=EXCLUDED.set_by_subject,
                 set_at=EXCLUDED.set_at;
         RETURN 'Written';
       END
     $$;


ALTER FUNCTION public.set_project_theme(in_tenant text, in_project text, in_document jsonb, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.set_session_capabilities(in_tenant text, in_project text, in_session text, in_capabilities text[]) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held text[];
     BEGIN
       SELECT s.capabilities INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.session=in_session
        FOR UPDATE;
       IF NOT FOUND THEN RETURN 'NoSession'; END IF;
       IF held IS NOT DISTINCT FROM in_capabilities THEN RETURN 'Unchanged'; END IF;
       UPDATE agent_session s SET capabilities=in_capabilities
        WHERE s.tenant=in_tenant AND s.project=in_project AND s.session=in_session;
       RETURN 'Set';
     END $$;


ALTER FUNCTION public.set_session_capabilities(in_tenant text, in_project text, in_session text, in_capabilities text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.stop_thread_turn(in_tenant text, in_project text, in_principal text, in_session text, in_turn text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held record; stored record;
     BEGIN
       SELECT s.principal,s.state INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.session=in_session AND s.kind='Thread';
       IF NOT FOUND THEN RETURN 'NoThread'; END IF;
       IF held.principal<>in_principal THEN RETURN 'NotYourThread'; END IF;
       IF held.state<>'Open' THEN RETURN 'Closed'; END IF;
       PERFORM pg_advisory_xact_lock(hashtextextended('session-turn-live:'||in_turn,0));
       SELECT t.state,t.released_at INTO stored FROM session_turn t
        WHERE t.tenant=in_tenant AND t.project=in_project
          AND t.session=in_session AND t.turn=in_turn FOR UPDATE;
       IF NOT FOUND THEN RETURN 'NoTurn'; END IF;
       IF stored.state NOT IN ('Queued','Claimed') THEN
         RETURN 'AlreadyEnded';
       END IF;
       UPDATE session_turn t
          SET state='Abandoned',ended_at=now(),
              failure=CASE WHEN stored.state='Queued'
                            AND stored.released_at IS NULL
                           THEN 'TurnStoppedQueued' ELSE 'TurnStopped' END,
              attempt=NULL,claim_generation=NULL,claimed_at=NULL
        WHERE t.tenant=in_tenant AND t.project=in_project
          AND t.session=in_session AND t.turn=in_turn;
       PERFORM pg_notify('chuggy_session_live',jsonb_build_object(
         'tenant',in_tenant,'project',in_project,'session',in_session,
         'turn',in_turn,'ordinal',0,
         'event',jsonb_build_object('live','End'))::text);
       RETURN 'Stopped';
     END $$;


ALTER FUNCTION public.stop_thread_turn(in_tenant text, in_project text, in_principal text, in_session text, in_turn text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.store_worker_result_report(in_secret_digest text, in_manifest text, in_report text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       BEGIN
         INSERT INTO execution_result_report(tenant,project,manifest,report)
           SELECT r.tenant,r.project,r.manifest,in_report
             FROM execution_attempt a
             JOIN execution_result r
               ON r.tenant=a.tenant AND r.project=a.project
              AND r.attempt=a.attempt AND r.manifest=in_manifest
            WHERE a.capability_secret_digest=in_secret_digest
              AND r.schema_version>=3
           ON CONFLICT DO NOTHING;
         IF FOUND THEN RETURN true; END IF;
         RETURN EXISTS(
           SELECT 1 FROM execution_attempt a
           JOIN execution_result_report r
             ON r.tenant=a.tenant AND r.project=a.project
            AND r.manifest=in_manifest AND r.report=in_report
           WHERE a.capability_secret_digest=in_secret_digest);
       END $$;


ALTER FUNCTION public.store_worker_result_report(in_secret_digest text, in_manifest text, in_report text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.submit_finalization_result(in_tenant text, in_project text, in_request text, in_attempt text, in_outcome text, in_failure_kind text, in_request_generation bigint, in_recovery_epoch text, in_operation text, in_authority_subject text) RETURNS TABLE(result text, operation text, ordinal bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record; project_lifecycle text; project_generation bigint;
       next_ordinal bigint; command_value jsonb; current_epoch text;
       scoped_digest text; settled text;
     BEGIN
       IF in_outcome NOT IN ('FinalizationSucceeded', 'FinalizationFailed',
           'FinalizationNeedsWork', 'FinalizationResultUnavailable') THEN
         RAISE EXCEPTION 'finalization outcome % is not one this boundary submits', in_outcome
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       scoped_digest := encode(sha256(convert_to('finalization:' || in_request, 'UTF8')), 'hex');
       SELECT f.ticket, f.state, f.request_generation, f.recovery_epoch, f.kind,
              f.hold_kind,
              a.attempt, a.outcome AS attempt_outcome, a.failure_kind,
              p.state AS permit_state, r.verdict,
              w.definition->'finalization'->>'mode' AS landing
         INTO bound
         FROM finalization_request f
         LEFT JOIN ticket_definition w
           ON w.tenant = f.tenant AND w.project = f.project AND w.ticket = f.ticket
         LEFT JOIN finalization_attempt a
           ON a.tenant = f.tenant AND a.project = f.project
              AND a.request = f.request AND a.attempt = in_attempt
         LEFT JOIN commit_permit p
           ON p.tenant = a.tenant AND p.project = a.project AND p.attempt = a.attempt
         LEFT JOIN finalization_reconciliation r
           ON r.tenant = p.tenant AND r.project = p.project AND r.permit = p.permit
        WHERE f.tenant = in_tenant AND f.project = in_project AND f.request = in_request
        FOR UPDATE OF f;
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'UnknownRequest'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       SELECT o.operation INTO settled FROM operation o
        WHERE o.tenant = in_tenant AND o.project = in_project
          AND o.authority_kind = 'Finalizer' AND o.key_digest = scoped_digest;
       IF FOUND THEN
         RETURN QUERY SELECT 'AlreadySubmitted'::text, settled,
           (SELECT d.ordinal FROM decision_input d
             WHERE d.tenant = in_tenant AND d.project = in_project
               AND d.input_kind = 'Operation' AND d.input_id = settled);
         RETURN;
       END IF;
       SELECT e.epoch INTO current_epoch FROM recovery_epoch e ORDER BY e.ordinal DESC LIMIT 1;
       IF bound.state NOT IN ('Open', 'Registered')
          OR bound.request_generation <> in_request_generation
          OR bound.recovery_epoch IS DISTINCT FROM in_recovery_epoch
          OR current_epoch IS DISTINCT FROM in_recovery_epoch
          OR (bound.attempt IS NULL
            AND in_outcome <> 'FinalizationResultUnavailable'
            AND NOT (in_attempt IS NULL
              AND bound.landing IS NOT DISTINCT FROM 'None'))
          OR NOT (
            (in_outcome IN ('FinalizationFailed', 'FinalizationNeedsWork')
              AND bound.kind = 'RunFinalizer'
              AND bound.attempt_outcome = 'Failed'
              AND bound.failure_kind IS NOT DISTINCT FROM in_failure_kind)
            OR (in_outcome = 'FinalizationSucceeded'
              AND bound.kind = 'RunFinalizer'
              AND in_failure_kind IS NULL
              AND bound.attempt_outcome = 'Prepared'
              AND bound.permit_state IS NOT DISTINCT FROM 'Concluded'
              AND bound.verdict IS NOT DISTINCT FROM 'Promoted')
            OR (in_outcome = 'FinalizationSucceeded'
              AND bound.kind = 'RunFinalizer'
              AND in_failure_kind IS NULL
              AND in_attempt IS NULL
              AND bound.landing IS NOT DISTINCT FROM 'None')
            OR (in_outcome = 'FinalizationSucceeded'
              AND bound.kind = 'RunFinalizer'
              AND in_failure_kind IS NULL
              AND bound.attempt_outcome = 'Landed'
              AND bound.permit_state IS NULL)
            OR (in_outcome = 'FinalizationResultUnavailable'
              AND bound.kind = 'RunFinalizer'
              AND in_attempt IS NULL
              AND bound.hold_kind IS NOT NULL
              AND bound.hold_kind IS NOT DISTINCT FROM in_failure_kind))
       THEN
         RETURN QUERY SELECT 'BindingMismatch'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       SELECT p.lifecycle, p.lifecycle_generation
         INTO STRICT project_lifecycle, project_generation
         FROM project p WHERE p.tenant = in_tenant AND p.project = in_project FOR UPDATE;
       IF project_lifecycle = 'Retention' THEN
         RETURN QUERY SELECT 'NotAdmitted'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       command_value := jsonb_build_object('version', 1,
         'command', 'SubmitFinalizationResult', 'request', in_request,
         'requestGeneration', in_request_generation,
         'recoveryEpoch', in_recovery_epoch, 'outcome', in_outcome)
         || CASE WHEN in_attempt IS NULL THEN '{}'::jsonb
                 ELSE jsonb_build_object('attempt', in_attempt) END
         || CASE WHEN in_outcome = 'FinalizationResultUnavailable'
                 THEN jsonb_build_object('kind', in_failure_kind)
                 ELSE '{}'::jsonb END;
       IF ticket_command_is_valid(command_value) IS NOT TRUE THEN
         RAISE EXCEPTION 'the finalization result this boundary built is not one the mailbox admits'
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       UPDATE project p SET ingress_next = p.ingress_next + 1
        WHERE p.tenant = in_tenant AND p.project = in_project
        RETURNING p.ingress_next - 1 INTO next_ordinal;
       INSERT INTO operation
         (tenant, project, operation, authority_kind, authority_subject, admission,
          key_version, key_digest, payload_digest, command, command_tag)
       VALUES (in_tenant, in_project, in_operation, 'Finalizer',
          in_authority_subject, 'CorrectnessReducing', 'finalizer-v1',
          scoped_digest,
          encode(sha256(convert_to(command_value::text, 'UTF8')), 'hex'),
          command_value::text, 'ReportFinalizationResult');
       INSERT INTO decision_input
         (tenant, project, ordinal, input_kind, input_id, base_priority, lifecycle_generation)
       VALUES (in_tenant, in_project, next_ordinal, 'Operation', in_operation,
          'Completion', project_generation);
       INSERT INTO project_readiness (tenant, project, ready, generation)
       VALUES (in_tenant, in_project, true, 1)
       ON CONFLICT (tenant, project) DO UPDATE
         SET ready = true, generation = project_readiness.generation + 1;
       RETURN QUERY SELECT 'Submitted'::text, in_operation, next_ordinal;
     END $$;


ALTER FUNCTION public.submit_finalization_result(in_tenant text, in_project text, in_request text, in_attempt text, in_outcome text, in_failure_kind text, in_request_generation bigint, in_recovery_epoch text, in_operation text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.submit_rate_limit_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) RETURNS TABLE(result text, operation text, ordinal bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE desk record; command_text text; desk_key text; payload text;
         accepted record;
       BEGIN
         PERFORM 1 FROM project p
          WHERE p.tenant = in_tenant AND p.project = in_project FOR UPDATE;
         SELECT a.action, a.authorizing_seq INTO desk
           FROM native_action a
          WHERE a.tenant = in_tenant AND a.project = in_project
            AND a.ticket = in_ticket AND a.state = 'Open'
            AND a.kind = 'TicketEscalation';
         IF NOT FOUND OR NOT ticket_rate_limit_resumable(in_tenant,
              in_project, in_ticket, in_losses_max, in_rate_limits_max) THEN
           RETURN QUERY SELECT 'NotResumable'::text, NULL::text, NULL::bigint;
           RETURN;
         END IF;
         command_text := jsonb_build_object('version', 1,
           'command', 'ResolveNativeAction', 'action', desk.action,
           'authorizingSeq', desk.authorizing_seq, 'resolution', 'Resume')::text;
         desk_key := encode(sha256(convert_to('rate-limit:' || desk.action, 'UTF8')), 'hex');
         payload := encode(sha256(convert_to(command_text, 'UTF8')), 'hex');
         SELECT * INTO accepted FROM accept_operation(
           in_tenant, in_project, in_operation, 'ExecutionScheduler',
           in_authority_subject, 'scheduler-v1', desk_key, payload,
           ARRAY[desk_key], ARRAY[payload], command_text,
           in_ordinary_soft_limit, in_hard_limit, NULL);
         RETURN QUERY SELECT accepted.result::text, accepted.operation::text,
           accepted.ordinal::bigint;
       END
     $$;


ALTER FUNCTION public.submit_rate_limit_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.submit_runner_loss_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) RETURNS TABLE(result text, operation text, ordinal bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE desk record; lost record; command_text text; desk_key text;
         payload text; accepted record;
       BEGIN
         PERFORM 1 FROM project p
          WHERE p.tenant = in_tenant AND p.project = in_project FOR UPDATE;
         SELECT a.action, a.authorizing_seq INTO desk
           FROM native_action a
          WHERE a.tenant = in_tenant AND a.project = in_project
            AND a.ticket = in_ticket AND a.state = 'Open'
            AND a.kind = 'TicketEscalation';
         IF NOT FOUND THEN
           RETURN QUERY SELECT 'NotResumable'::text, NULL::text, NULL::bigint;
           RETURN;
         END IF;
         SELECT * INTO lost
           FROM ticket_runner_loss(in_tenant, in_project, in_ticket);
         IF NOT FOUND OR lost.losses >= in_losses_max THEN
           RETURN QUERY SELECT 'NotResumable'::text, NULL::text, NULL::bigint;
           RETURN;
         END IF;
         command_text := jsonb_build_object('version', 1,
           'command', 'ResolveNativeAction', 'action', desk.action,
           'authorizingSeq', desk.authorizing_seq, 'resolution', 'Resume')::text;
         desk_key := encode(sha256(convert_to('runner-loss:' || desk.action, 'UTF8')), 'hex');
         payload := encode(sha256(convert_to(command_text, 'UTF8')), 'hex');
         SELECT * INTO accepted FROM accept_operation(
           in_tenant, in_project, in_operation, 'ExecutionScheduler',
           in_authority_subject, 'scheduler-v1', desk_key, payload,
           ARRAY[desk_key], ARRAY[payload], command_text,
           in_ordinary_soft_limit, in_hard_limit, NULL);
         RETURN QUERY SELECT accepted.result::text, accepted.operation::text,
           accepted.ordinal::bigint;
       END
     $$;


ALTER FUNCTION public.submit_runner_loss_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.submit_stack_invalidation(in_tenant text, in_project text, in_ticket bigint, in_work_cycle bigint, in_recovery_epoch text, in_operation text, in_authority_subject text) RETURNS TABLE(result text, operation text, ordinal bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE project_lifecycle text; project_generation bigint; project_head bigint;
       next_ordinal bigint; command_value jsonb; current_epoch text;
       scoped_digest text; settled text;
     BEGIN
       scoped_digest := encode(sha256(convert_to(
         'stack-invalidation:' || in_ticket::text || ':' || in_work_cycle::text, 'UTF8')), 'hex');
       SELECT p.lifecycle, p.lifecycle_generation, p.head
         INTO project_lifecycle, project_generation, project_head
         FROM project p WHERE p.tenant = in_tenant AND p.project = in_project FOR UPDATE;
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'UnknownStack'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       SELECT o.operation INTO settled FROM operation o
        WHERE o.tenant = in_tenant AND o.project = in_project
          AND o.authority_kind = 'Finalizer' AND o.key_digest = scoped_digest;
       IF FOUND THEN
         RETURN QUERY SELECT 'AlreadySubmitted'::text, settled,
           (SELECT d.ordinal FROM decision_input d
             WHERE d.tenant = in_tenant AND d.project = in_project
               AND d.input_kind = 'Operation' AND d.input_id = settled);
         RETURN;
       END IF;
       SELECT e.epoch INTO current_epoch FROM recovery_epoch e ORDER BY e.ordinal DESC LIMIT 1;
       IF current_epoch IS DISTINCT FROM in_recovery_epoch THEN
         RETURN QUERY SELECT 'BindingMismatch'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       IF NOT EXISTS (SELECT 1 FROM evaluation_stack s
                       WHERE s.tenant = in_tenant AND s.project = in_project
                         AND s.ticket = in_ticket AND s.work_cycle = in_work_cycle) THEN
         RETURN QUERY SELECT 'UnknownStack'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       IF NOT EXISTS (SELECT 1 FROM ticket_projection t
                       WHERE t.tenant = in_tenant AND t.project = in_project
                         AND t.ticket = in_ticket AND t.phase = 'Evaluation') THEN
         RETURN QUERY SELECT 'NotEvaluating'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       IF in_work_cycle IS DISTINCT FROM (
            SELECT max(t.cycle)
              FROM execution e
              JOIN execution_request_task t
                ON t.tenant = e.tenant AND t.project = e.project
                   AND t.request = e.source_request AND t.task = e.task
              JOIN execution_result r
                ON r.tenant = e.tenant AND r.project = e.project
                   AND r.execution = e.execution
             WHERE e.tenant = in_tenant AND e.project = in_project
               AND e.ticket = in_ticket AND t.kind = 'Work'
               AND e.status = 'Terminal' AND e.outcome = 'Passed'
               AND r.verdict = 'Pass')
          OR NOT EXISTS (
            SELECT 1
              FROM execution_request q
              JOIN execution_request_task xt
                ON xt.tenant = q.tenant AND xt.project = q.project
                   AND xt.request = q.request
             WHERE q.tenant = in_tenant AND q.project = in_project
               AND q.ticket = in_ticket AND xt.kind = 'Evaluation'
               AND xt.cycle = in_work_cycle) THEN
         RETURN QUERY SELECT 'StaleCycle'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       IF project_lifecycle = 'Retention' THEN
         RETURN QUERY SELECT 'NotAdmitted'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       command_value := jsonb_build_object('version', 1,
         'command', 'SubmitStackInvalidation', 'ticket', in_ticket,
         'workCycle', in_work_cycle, 'evidence', project_head);
       IF ticket_command_is_valid(command_value) IS NOT TRUE THEN
         RAISE EXCEPTION 'the stack invalidation this boundary built is not one the mailbox admits'
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       INSERT INTO evaluation_stack_dead (tenant, project, ticket, work_cycle, observed_seq)
       VALUES (in_tenant, in_project, in_ticket, in_work_cycle, project_head)
       ON CONFLICT DO NOTHING;
       UPDATE project p SET ingress_next = p.ingress_next + 1
        WHERE p.tenant = in_tenant AND p.project = in_project
        RETURNING p.ingress_next - 1 INTO next_ordinal;
       INSERT INTO operation
         (tenant, project, operation, authority_kind, authority_subject, admission,
          key_version, key_digest, payload_digest, command, command_tag)
       VALUES (in_tenant, in_project, in_operation, 'Finalizer',
          in_authority_subject, 'CorrectnessReducing', 'finalizer-v1',
          scoped_digest,
          encode(sha256(convert_to(command_value::text, 'UTF8')), 'hex'),
          command_value::text, 'InvalidateEvaluation');
       INSERT INTO decision_input
         (tenant, project, ordinal, input_kind, input_id, base_priority, lifecycle_generation)
       VALUES (in_tenant, in_project, next_ordinal, 'Operation', in_operation,
          'Completion', project_generation);
       INSERT INTO project_readiness (tenant, project, ready, generation)
       VALUES (in_tenant, in_project, true, 1)
       ON CONFLICT (tenant, project) DO UPDATE
         SET ready = true, generation = project_readiness.generation + 1;
       RETURN QUERY SELECT 'Submitted'::text, in_operation, next_ordinal;
     END $$;


ALTER FUNCTION public.submit_stack_invalidation(in_tenant text, in_project text, in_ticket bigint, in_work_cycle bigint, in_recovery_epoch text, in_operation text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.submit_task_completion(in_tenant text, in_project text, in_execution text, in_ticket bigint, in_task bigint, in_source_effect integer, in_outcome text, in_manifest text, in_manifest_digest text, in_reason text, in_operation text, in_authority_subject text) RETURNS TABLE(result text, operation text, ordinal bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record; observed record; project_lifecycle text;
       project_generation bigint; next_ordinal bigint; command_value jsonb;
       identity jsonb; report jsonb; released jsonb; definition jsonb;
       obligation jsonb; produced jsonb; accepted bigint;
       context_reference bigint; failure jsonb;
     BEGIN
       IF in_outcome NOT IN ('Passed', 'Failed', 'Blocked', 'ProcessFailed') THEN
         RAISE EXCEPTION 'completion outcome % is not one this boundary submits', in_outcome
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       SELECT e.ticket, e.task, e.status, e.completion_operation, q.effect_position,
              r.manifest, r.digest, r.verdict,
              t.kind AS task_kind, t.cycle, t.stage, t.generation, t.evaluator
         INTO bound
         FROM execution e
         JOIN execution_request q
           ON q.tenant = e.tenant AND q.project = e.project AND q.request = e.source_request
         JOIN execution_request_task t
           ON t.tenant = e.tenant AND t.project = e.project
          AND t.request = e.source_request AND t.task = e.task
         LEFT JOIN execution_result r
           ON r.tenant = e.tenant AND r.project = e.project AND r.execution = e.execution
        WHERE e.tenant = in_tenant AND e.project = in_project AND e.execution = in_execution
        FOR UPDATE OF e;
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'UnknownExecution'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       IF bound.completion_operation IS NOT NULL THEN
         RETURN QUERY SELECT 'AlreadySubmitted'::text, bound.completion_operation::text,
           (SELECT d.ordinal FROM decision_input d
             WHERE d.tenant = in_tenant AND d.project = in_project
               AND d.input_kind = 'Operation' AND d.input_id = bound.completion_operation);
         RETURN;
       END IF;
       IF bound.status IN ('Terminal', 'Cancelled')
          OR bound.ticket <> in_ticket OR bound.task <> in_task
          OR bound.effect_position <> in_source_effect
          OR (in_outcome = 'Blocked') <> (in_manifest IS NULL)
          OR (in_outcome = 'Blocked') <> (in_reason IS NOT NULL)
          OR (in_reason IS NOT NULL AND in_reason NOT IN ('ExecutionPolicyDenied', 'TicketConfigIncompatible', 'ExecutionProfileUnavailable', 'RuntimeVersionUnsupported', 'RequiredCapabilityUnavailable', 'RequiredMemoryUnavailable', 'EvaluatedTreeNotExpected'))
          OR (in_manifest IS NOT NULL
              AND (bound.manifest IS DISTINCT FROM in_manifest
                   OR bound.digest IS DISTINCT FROM in_manifest_digest))
          OR (in_outcome <> 'Blocked'
              AND (bound.verdict IS NULL
                   OR (in_outcome = 'Passed') <> (bound.verdict = 'Pass')))
       THEN
         RETURN QUERY SELECT 'BindingMismatch'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       SELECT p.lifecycle, p.lifecycle_generation
         INTO STRICT project_lifecycle, project_generation
         FROM project p WHERE p.tenant = in_tenant AND p.project = in_project FOR UPDATE;
       IF project_lifecycle = 'Retention' THEN
         RETURN QUERY SELECT 'NotAdmitted'::text, NULL::text, NULL::bigint; RETURN;
       END IF;
       IF bound.task_kind = 'Work' THEN
         identity := jsonb_build_object('type', 'WorkTask', 'value',
           jsonb_build_object('ticket', bound.ticket, 'cycle', bound.cycle));
       ELSE
         identity := jsonb_build_object('type', 'EvaluationTask', 'value',
           jsonb_build_object('ticket', bound.ticket, 'workCycle', bound.cycle,
             'stage', bound.stage, 'generation', bound.generation,
             'evaluator', bound.evaluator));
       END IF;
       failure := jsonb_build_object('task', identity,
         'evidence', bound.task);
       IF in_outcome = 'Blocked' THEN
         report := jsonb_build_object('type', 'TerminalFailureReport', 'value',
           jsonb_build_object('ticket', bound.ticket,
             'failure', failure, 'kind', 'ExecutionUnavailableFailure'));
       ELSIF in_outcome = 'ProcessFailed'
          OR (bound.task_kind = 'Work' AND bound.verdict <> 'Pass') THEN
         report := jsonb_build_object('type', 'TerminalFailureReport', 'value',
           jsonb_build_object('ticket', bound.ticket,
             'failure', failure, 'kind', 'ProcessFailure'));
       ELSE
         SELECT CASE WHEN journalled.entry->'event'->>'type' = 'TicketCreated'
                     THEN journalled.entry->'event'->'value'
                     ELSE journalled.entry->'event'->'value'->'definition' END
           INTO released
           FROM journal_entry j
           CROSS JOIN LATERAL (SELECT CASE WHEN j.entry IS JSON OBJECT
                                           THEN j.entry::jsonb END AS entry) AS journalled
          WHERE j.tenant = in_tenant AND j.project = in_project
            AND ((journalled.entry->'event'->>'type' = 'TicketCreated'
                  AND journalled.entry->'event'->'value'->'id' = to_jsonb(bound.ticket))
              OR (journalled.entry->'event'->>'type' = 'TicketUpdated'
                  AND journalled.entry->'event'->'value'->'ticket' = to_jsonb(bound.ticket)))
          ORDER BY journalled.entry->'seq' DESC
          LIMIT 1;
         IF bound.task_kind = 'Work' THEN
           definition := released->'workConfiguration';
           context_reference := bound.cycle;
         ELSE
           SELECT evaluators.evaluator->'task' INTO definition
             FROM jsonb_array_elements(released->'evaluationPlan'->'stages')
                    AS stages(stage),
                  jsonb_array_elements(stages.stage->'evaluators')
                    AS evaluators(evaluator)
            WHERE (stages.stage->>'key')::bigint = bound.stage
              AND (evaluators.evaluator->>'key')::bigint = bound.evaluator;
           SELECT result_digest_fold(w.digest) INTO context_reference
             FROM execution e2
             JOIN execution_request_task t2
               ON t2.tenant = e2.tenant AND t2.project = e2.project
              AND t2.request = e2.source_request AND t2.task = e2.task
             JOIN execution_result w
               ON w.tenant = e2.tenant AND w.project = e2.project
              AND w.execution = e2.execution
            WHERE e2.tenant = in_tenant AND e2.project = in_project
              AND e2.ticket = bound.ticket
              AND t2.kind = 'Work' AND t2.cycle = bound.cycle
              AND w.verdict = 'Pass'
            LIMIT 1;
           IF NOT FOUND THEN
             RETURN QUERY SELECT 'WorkResultUnrecorded'::text, NULL::text, NULL::bigint;
             RETURN;
           END IF;
         END IF;
         obligation := jsonb_build_object(
           'task', identity,
           'definition', definition,
           'contextRef', context_reference);
         produced := jsonb_build_object('obligation', obligation,
           'resultRef', result_digest_fold(bound.digest));
         IF bound.task_kind = 'Evaluation' THEN
           report := jsonb_build_object('type', 'EvaluationResultReport', 'value',
             jsonb_build_object('ticket', bound.ticket, 'result', produced,
               'verdict', CASE WHEN bound.verdict = 'Pass'
                 THEN 'EvaluatorPass' ELSE 'EvaluatorFail' END));
         ELSE
           SELECT s.repository, s.commit, s.ref INTO observed
             FROM execution_result_source s
            WHERE s.tenant = in_tenant AND s.project = in_project
              AND s.manifest = bound.manifest;
           IF FOUND THEN
             accepted := result_digest_fold(observed.commit);
             INSERT INTO ticket_source
               (tenant, project, ticket, source, repository, commit, ref)
             VALUES (in_tenant, in_project, bound.ticket, accepted,
               observed.repository, observed.commit, observed.ref)
             ON CONFLICT (tenant, project, ticket, source) DO NOTHING;
           ELSIF EXISTS (SELECT FROM ticket_source t
                          WHERE t.tenant = in_tenant AND t.project = in_project
                            AND t.ticket = bound.ticket AND t.repository IS NOT NULL) THEN
             RETURN QUERY SELECT 'SourceUnrecorded'::text, NULL::text, NULL::bigint;
             RETURN;
           ELSE
             SELECT t.source INTO accepted FROM ticket_source t
              WHERE t.tenant = in_tenant AND t.project = in_project
                AND t.ticket = bound.ticket LIMIT 1;
           END IF;
           report := jsonb_build_object('type', 'WorkResultReport', 'value',
             jsonb_build_object('ticket', bound.ticket, 'result', produced,
               'acceptedSourceRef', accepted));
         END IF;
       END IF;
       command_value := jsonb_build_object('version', 1, 'command', 'Decide',
         'ticketCommand', jsonb_build_object('type', 'ReportTaskTerminal', 'value', report));
       IF ticket_command_is_valid(command_value) IS NOT TRUE THEN
         RAISE EXCEPTION 'the completion this boundary built is not one the mailbox admits'
           USING ERRCODE = 'integrity_constraint_violation';
       END IF;
       UPDATE project p SET ingress_next = p.ingress_next + 1
        WHERE p.tenant = in_tenant AND p.project = in_project
        RETURNING p.ingress_next - 1 INTO next_ordinal;
       INSERT INTO operation
         (tenant, project, operation, authority_kind, authority_subject, admission,
          key_version, key_digest, payload_digest, command, command_tag)
       VALUES (in_tenant, in_project, in_operation, 'ExecutionScheduler',
          in_authority_subject, 'CorrectnessReducing', 'scheduler-v1',
          encode(sha256(convert_to('execution:' || in_execution, 'UTF8')), 'hex'),
          encode(sha256(convert_to(command_value::text, 'UTF8')), 'hex'),
          command_value::text, 'ReportTaskTerminal');
       INSERT INTO decision_input
         (tenant, project, ordinal, input_kind, input_id, base_priority, lifecycle_generation)
       VALUES (in_tenant, in_project, next_ordinal, 'Operation', in_operation,
          'Completion', project_generation);
       INSERT INTO project_readiness (tenant, project, ready, generation)
       VALUES (in_tenant, in_project, true, 1)
       ON CONFLICT (tenant, project) DO UPDATE
         SET ready = true, generation = project_readiness.generation + 1;
       UPDATE execution
          SET status = 'Terminal',
              outcome = in_outcome,
              blocked_reason = in_reason,
              result_manifest = in_manifest, completion_operation = in_operation,
              terminal_at = now()
        WHERE tenant = in_tenant AND project = in_project AND execution = in_execution;
       RETURN QUERY SELECT 'Submitted'::text, in_operation, next_ordinal;
     END $$;


ALTER FUNCTION public.submit_task_completion(in_tenant text, in_project text, in_execution text, in_ticket bigint, in_task bigint, in_source_effect integer, in_outcome text, in_manifest text, in_manifest_digest text, in_reason text, in_operation text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_operation text) RETURNS TABLE(terminalized text, outcome text, operation text, incident text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       BEGIN
         RETURN QUERY SELECT * FROM submit_worker_result(
           in_secret_digest,in_generation,in_manifest,in_schema,in_digest,in_verdict,
           in_artifacts,NULL::jsonb,in_operation);
       END $$;


ALTER FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_operation text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_source jsonb, in_operation text) RETURNS TABLE(terminalized text, outcome text, operation text, incident text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
       DECLARE bound record; next_manifest bigint; submitted record; incident_id text;
         settled_outcome text; submitted_artifact jsonb; project_lifecycle text;
       BEGIN
         IF in_source IS NOT NULL AND (
              in_verdict<>'Pass'
              OR CASE WHEN jsonb_typeof(in_artifacts)='array' THEN EXISTS(
                   SELECT 1 FROM jsonb_array_elements(in_artifacts) x(artifact)
                    WHERE artifact->>'role'='Handoff') ELSE true END
              OR jsonb_typeof(in_source) IS DISTINCT FROM 'object'
              OR (SELECT array_agg(key ORDER BY key) FROM jsonb_object_keys(in_source) key)
                 IS DISTINCT FROM ARRAY['base','commit','ref','repository']::text[]
              OR length(coalesce(in_source->>'repository','')) NOT BETWEEN 1 AND 256
              OR length(coalesce(in_source->>'ref','')) NOT BETWEEN 1 AND 256
              OR coalesce(in_source->>'commit','') !~ '^([0-9a-f]{40}|[0-9a-f]{64})$'
              OR coalesce(in_source->>'base','') !~ '^([0-9a-f]{40}|[0-9a-f]{64})$'
              OR NOT EXISTS (
                SELECT 1 FROM execution_attempt a
                JOIN execution e
                  ON e.tenant=a.tenant AND e.project=a.project AND e.execution=a.execution
                JOIN execution_request q
                  ON q.tenant=e.tenant AND q.project=e.project AND q.request=e.source_request
                JOIN input_bundle_reference b
                  ON b.tenant=q.tenant AND b.project=q.project AND b.bundle=q.input_bundle
                     AND b.reference_kind='TargetCommit'
               WHERE a.capability_secret_digest=in_secret_digest
                 AND b.reference_id=in_source->>'base')) THEN
           SELECT a.tenant,a.project,a.execution,a.attempt INTO bound
             FROM execution_attempt a WHERE a.capability_secret_digest=in_secret_digest;
           IF NOT FOUND THEN
             RETURN QUERY SELECT 'Fenced'::text,NULL::text,NULL::text,NULL::text; RETURN;
           END IF;
           incident_id='incident-'||gen_random_uuid()::text;
           INSERT INTO scheduler_incident(tenant,project,incident,kind,execution,attempt,evidence)
             VALUES(bound.tenant,bound.project,incident_id,'ConflictingResult',bound.execution,
                    bound.attempt,'ForeignManifest');
           RETURN QUERY SELECT 'Conflicting'::text,NULL::text,NULL::text,incident_id; RETURN;
         END IF;
         SELECT a.tenant,a.project,a.execution,e.source_request INTO bound
           FROM execution_attempt a
           JOIN execution e ON e.tenant=a.tenant AND e.project=a.project
                           AND e.execution=a.execution
          WHERE a.capability_secret_digest=in_secret_digest;
         IF NOT FOUND THEN
           RETURN QUERY SELECT 'Fenced'::text,NULL::text,NULL::text,NULL::text; RETURN;
         END IF;
         PERFORM 1 FROM execution_request q
          WHERE q.tenant=bound.tenant AND q.project=bound.project
            AND q.request=bound.source_request FOR UPDATE;
         SELECT a.tenant,a.project,a.execution,a.attempt,a.manifest,a.state,a.recovery_epoch,
                e.status,e.outcome,e.result_manifest,e.completion_operation,e.ticket,e.task,
                e.source_request,q.effect_position
           INTO bound FROM execution_attempt a
           JOIN execution e ON e.tenant=a.tenant AND e.project=a.project
                           AND e.execution=a.execution
           JOIN execution_request q ON q.tenant=e.tenant AND q.project=e.project
                                   AND q.request=e.source_request
          WHERE a.capability_secret_digest=in_secret_digest
          FOR UPDATE OF e;
         IF NOT FOUND OR bound.recovery_epoch<>(SELECT epoch FROM recovery_epoch
                                                ORDER BY ordinal DESC LIMIT 1)
            OR bound.state NOT IN ('Placing','Running','Reported') THEN
           RETURN QUERY SELECT 'Fenced'::text,NULL::text,NULL::text,NULL::text; RETURN;
         END IF;
         IF bound.status='Cancelled' THEN
           RETURN QUERY SELECT 'Cancelled'::text,NULL::text,NULL::text,NULL::text; RETURN;
         END IF;
         IF bound.status='Terminal' THEN
           IF bound.result_manifest=in_manifest AND EXISTS(
             SELECT 1 FROM execution_result r WHERE r.tenant=bound.tenant
              AND r.project=bound.project AND r.manifest=in_manifest AND r.digest=in_digest) THEN
             RETURN QUERY SELECT 'AlreadyTerminal'::text,bound.outcome::text,
                                 bound.completion_operation::text,NULL::text; RETURN;
           END IF;
           incident_id='incident-'||gen_random_uuid()::text;
           INSERT INTO scheduler_incident(tenant,project,incident,kind,execution,attempt,evidence)
             VALUES(bound.tenant,bound.project,incident_id,'ConflictingResult',bound.execution,
                    bound.attempt,'ConflictingResult');
           RETURN QUERY SELECT 'Conflicting'::text,NULL::text,NULL::text,incident_id; RETURN;
         END IF;
         IF bound.manifest<>in_manifest OR in_generation IS DISTINCT FROM (
              SELECT generation FROM execution_attempt WHERE capability_secret_digest=in_secret_digest)
            OR in_verdict NOT IN ('Pass','Fail') THEN
           incident_id='incident-'||gen_random_uuid()::text;
           INSERT INTO scheduler_incident(tenant,project,incident,kind,execution,attempt,evidence)
             VALUES(bound.tenant,bound.project,incident_id,'ConflictingResult',bound.execution,
                    bound.attempt,'ForeignManifest');
           RETURN QUERY SELECT 'Conflicting'::text,NULL::text,NULL::text,incident_id; RETURN;
         END IF;
         IF jsonb_typeof(in_artifacts) IS DISTINCT FROM 'array' THEN
           incident_id='incident-'||gen_random_uuid()::text;
           INSERT INTO scheduler_incident(tenant,project,incident,kind,execution,attempt,evidence)
             VALUES(bound.tenant,bound.project,incident_id,'ConflictingResult',bound.execution,
                    bound.attempt,'ForeignManifest');
           RETURN QUERY SELECT 'Conflicting'::text,NULL::text,NULL::text,incident_id; RETURN;
         END IF;
         IF jsonb_array_length(in_artifacts)>256
            OR EXISTS(SELECT 1 FROM jsonb_array_elements(in_artifacts) x(artifact)
              WHERE jsonb_typeof(artifact) IS DISTINCT FROM 'object'
                 OR artifact->>'role' NOT IN ('Handoff','Diagnostic')
                 OR NOT (coalesce(artifact->>'ordinal','') ~ '^[0-9]+$')
                 OR CASE WHEN coalesce(artifact->>'ordinal','') ~ '^[0-9]+$'
                         THEN (artifact->>'ordinal')::numeric NOT BETWEEN 1 AND 256
                         ELSE true END
                 OR length(coalesce(artifact->>'path','')) NOT BETWEEN 1 AND 256
                 OR coalesce(artifact->>'path','') ~ '^/'
                 OR coalesce(artifact->>'path','') ~ '//'
                 OR coalesce(artifact->>'path','') ~ '[\\\\]'
                 OR coalesce(artifact->>'path','') ~ '(^|/)[.][.]?(/|$)'
                 OR coalesce(artifact->>'path','') ~ '[[:cntrl:]]'
                 OR coalesce(artifact->>'path','') ~ '(^|/)[[:space:]]'
                 OR coalesce(artifact->>'path','') ~ '[[:space:]](/|$)'
                 OR coalesce(artifact->>'digest','') !~ '^[0-9a-f]{64}$'
                 OR NOT (coalesce(artifact->>'bytes','') ~ '^[0-9]+$')
                 OR CASE WHEN coalesce(artifact->>'bytes','') ~ '^[0-9]+$'
                         THEN (artifact->>'bytes')::numeric NOT BETWEEN 0 AND 1073741824
                         ELSE true END)
            OR (SELECT count(DISTINCT artifact->>'ordinal')
                  FROM jsonb_array_elements(in_artifacts) x(artifact))
               <>jsonb_array_length(in_artifacts)
            OR (SELECT count(DISTINCT artifact->>'path')
                  FROM jsonb_array_elements(in_artifacts) x(artifact))
               <>jsonb_array_length(in_artifacts)
            OR (SELECT coalesce(sum(CASE
                    WHEN coalesce(artifact->>'bytes','') ~ '^[0-9]+$'
                    THEN (artifact->>'bytes')::numeric
                    ELSE 5368709121 END),0)
                  FROM jsonb_array_elements(in_artifacts) x(artifact))>5368709120 THEN
           incident_id='incident-'||gen_random_uuid()::text;
           INSERT INTO scheduler_incident(tenant,project,incident,kind,execution,attempt,evidence)
             VALUES(bound.tenant,bound.project,incident_id,'ConflictingResult',bound.execution,
                    bound.attempt,'ForeignManifest');
           RETURN QUERY SELECT 'Conflicting'::text,NULL::text,NULL::text,incident_id; RETURN;
         END IF;
         IF EXISTS(SELECT 1 FROM jsonb_array_elements(in_artifacts) x(artifact)
              WHERE NOT EXISTS(SELECT 1 FROM worker_artifact_reservation r
                WHERE r.tenant=bound.tenant AND r.project=bound.project
                  AND r.execution=bound.execution AND r.attempt=bound.attempt
                  AND r.path=artifact->>'path' AND r.digest=artifact->>'digest'
                  AND r.bytes=(artifact->>'bytes')::bigint)) THEN
           incident_id='incident-'||gen_random_uuid()::text;
           INSERT INTO scheduler_incident(tenant,project,incident,kind,execution,attempt,evidence)
             VALUES(bound.tenant,bound.project,incident_id,'ConflictingResult',bound.execution,
                    bound.attempt,'ForeignManifest');
           RETURN QUERY SELECT 'Conflicting'::text,NULL::text,NULL::text,incident_id; RETURN;
         END IF;
         SELECT lifecycle INTO STRICT project_lifecycle FROM project
          WHERE tenant=bound.tenant AND project=bound.project FOR UPDATE;
         IF project_lifecycle='Retention' THEN
           RETURN QUERY SELECT 'NotAdmitted'::text,NULL::text,NULL::text,NULL::text; RETURN;
         END IF;
         UPDATE execution_attempt SET state='Reported',ended_at=now(),lease_owner=NULL,
              lease_expires_at=NULL WHERE capability_secret_digest=in_secret_digest
              AND state IN ('Placing','Running');
         IF NOT FOUND THEN
           RETURN QUERY SELECT 'Fenced'::text,NULL::text,NULL::text,NULL::text; RETURN;
         END IF;
         UPDATE project SET manifest_next=manifest_next+1
          WHERE tenant=bound.tenant AND project=bound.project
          RETURNING manifest_next-1 INTO next_manifest;
         INSERT INTO execution_result(tenant,project,manifest,execution,attempt,manifest_ordinal,
                                      schema_version,digest,verdict)
           VALUES(bound.tenant,bound.project,in_manifest,bound.execution,bound.attempt,next_manifest,
                  in_schema,in_digest,in_verdict);
         FOR submitted_artifact IN SELECT value FROM jsonb_array_elements(in_artifacts) LOOP
           INSERT INTO execution_result_artifact(tenant,project,manifest,ordinal,role,path,digest,bytes)
             VALUES(bound.tenant,bound.project,in_manifest,(submitted_artifact->>'ordinal')::integer,
                    submitted_artifact->>'role',submitted_artifact->>'path',submitted_artifact->>'digest',
                    (submitted_artifact->>'bytes')::bigint);
         END LOOP;
         IF in_source IS NOT NULL THEN
           INSERT INTO execution_result_source
             (tenant,project,manifest,repository,ref,commit,base,expected_base)
             SELECT bound.tenant,bound.project,in_manifest,in_source->>'repository',
                    in_source->>'ref',in_source->>'commit',in_source->>'base',b.reference_id
               FROM execution_request q
               JOIN input_bundle_reference b
                 ON b.tenant=q.tenant AND b.project=q.project AND b.bundle=q.input_bundle
                    AND b.reference_kind='TargetCommit'
              WHERE q.tenant=bound.tenant AND q.project=bound.project
                AND q.request=bound.source_request;
         END IF;
         settled_outcome=CASE in_verdict WHEN 'Pass' THEN 'Passed' ELSE 'Failed' END;
         SELECT result,s.operation INTO submitted FROM submit_task_completion(
           bound.tenant,bound.project,bound.execution,bound.ticket,bound.task,bound.effect_position,
           settled_outcome,in_manifest,in_digest,NULL,in_operation,'chuggy_worker_plane') s;
         IF submitted.result NOT IN ('Submitted','AlreadySubmitted') THEN
           RAISE EXCEPTION 'worker completion binding was refused: %',submitted.result
             USING ERRCODE='integrity_constraint_violation';
         END IF;
         UPDATE execution_request q SET state='Fulfilled'
          WHERE q.tenant=bound.tenant AND q.project=bound.project AND q.request=bound.source_request
            AND q.state='Registered' AND NOT EXISTS(SELECT 1 FROM execution e
              WHERE e.tenant=q.tenant AND e.project=q.project AND e.source_request=q.request
                AND e.status NOT IN ('Terminal','Cancelled'));
         RETURN QUERY SELECT CASE submitted.result WHEN 'Submitted' THEN 'Terminalized'
                           ELSE 'AlreadyTerminal' END,settled_outcome,submitted.operation,NULL::text;
       END $_$;


ALTER FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_source jsonb, in_operation text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_source jsonb, in_operation text, in_evaluated_tree text) RETURNS TABLE(terminalized text, outcome text, operation text, incident text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         DECLARE bound record; expected text; submitted record; project_lifecycle text;
           must_block boolean := false;
         BEGIN
           SELECT e.tenant,e.project,e.source_request INTO bound
             FROM execution_attempt a
             JOIN execution e ON e.tenant=a.tenant AND e.project=a.project
                             AND e.execution=a.execution
            WHERE a.capability_secret_digest=in_secret_digest;
           IF FOUND THEN
             SELECT b.reference_id INTO expected
               FROM execution_request q
               JOIN input_bundle_reference b
                 ON b.tenant=q.tenant AND b.project=q.project AND b.bundle=q.input_bundle
                    AND b.reference_kind='ExpectedTree'
              WHERE q.tenant=bound.tenant AND q.project=bound.project
                AND q.request=bound.source_request;
             must_block := expected IS NOT NULL
               AND expected IS DISTINCT FROM in_evaluated_tree;
           END IF;
           IF must_block THEN
             PERFORM 1 FROM execution_request q
              WHERE q.tenant=bound.tenant AND q.project=bound.project
                AND q.request=bound.source_request FOR UPDATE;
             SELECT a.tenant,a.project,a.execution,a.attempt,a.manifest,a.state,a.generation,
                    a.recovery_epoch,e.status,e.ticket,e.task,e.source_request,
                    q.effect_position
               INTO bound FROM execution_attempt a
               JOIN execution e ON e.tenant=a.tenant AND e.project=a.project
                               AND e.execution=a.execution
               JOIN execution_request q ON q.tenant=e.tenant AND q.project=e.project
                                       AND q.request=e.source_request
              WHERE a.capability_secret_digest=in_secret_digest
              FOR UPDATE OF e;
             IF NOT FOUND THEN
               must_block := false;
             ELSE
               must_block := bound.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                                    ORDER BY ordinal DESC LIMIT 1)
                 AND bound.state IN ('Placing','Running')
                 AND bound.status NOT IN ('Terminal','Cancelled')
                 AND bound.manifest IS NOT DISTINCT FROM in_manifest
                 AND bound.generation IS NOT DISTINCT FROM in_generation;
             END IF;
           END IF;
           IF must_block THEN
             SELECT lifecycle INTO STRICT project_lifecycle FROM project
              WHERE tenant=bound.tenant AND project=bound.project FOR UPDATE;
             must_block := project_lifecycle<>'Retention';
           END IF;
           IF must_block THEN
             UPDATE execution_attempt SET state='Reported',ended_at=now(),lease_owner=NULL,
                  lease_expires_at=NULL WHERE capability_secret_digest=in_secret_digest
                  AND state IN ('Placing','Running');
             must_block := FOUND;
           END IF;
           IF NOT must_block THEN
             RETURN QUERY SELECT * FROM submit_worker_result(
               in_secret_digest,in_generation,in_manifest,in_schema,in_digest,in_verdict,
               in_artifacts,in_source,in_operation);
             RETURN;
           END IF;
           SELECT s.result,s.operation INTO submitted FROM submit_task_completion(
             bound.tenant,bound.project,bound.execution,bound.ticket,bound.task,
             bound.effect_position,'Blocked',NULL,NULL,'EvaluatedTreeNotExpected',
             in_operation,'chuggy_worker_plane') s;
           IF submitted.result NOT IN ('Submitted','AlreadySubmitted') THEN
             RAISE EXCEPTION 'worker completion binding was refused: %',submitted.result
               USING ERRCODE='integrity_constraint_violation';
           END IF;
           UPDATE execution_request q SET state='Fulfilled'
            WHERE q.tenant=bound.tenant AND q.project=bound.project
              AND q.request=bound.source_request
              AND q.state='Registered' AND NOT EXISTS(SELECT 1 FROM execution e
                WHERE e.tenant=q.tenant AND e.project=q.project
                  AND e.source_request=q.request
                  AND e.status NOT IN ('Terminal','Cancelled'));
           RETURN QUERY SELECT CASE submitted.result WHEN 'Submitted' THEN 'Terminalized'
                             ELSE 'AlreadyTerminal' END,'Blocked'::text,
                             submitted.operation,NULL::text;
         END $$;


ALTER FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_source jsonb, in_operation text, in_evaluated_tree text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.sweep_project_change(in_limit bigint) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE removed bigint; cutoff bigint;
       retention_max constant bigint := 100000;
     BEGIN
       IF in_limit IS NULL OR in_limit < 1 THEN
         RAISE EXCEPTION 'a change sweep removes at least one row or is not a sweep'
           USING ERRCODE = 'invalid_parameter_value';
       END IF;
       SELECT sequence INTO cutoff FROM project_change
        ORDER BY sequence DESC OFFSET retention_max LIMIT 1;
       IF cutoff IS NULL THEN RETURN 0; END IF;
       DELETE FROM project_change
        WHERE sequence IN (SELECT stale.sequence FROM project_change AS stale
                            WHERE stale.sequence <= cutoff
                            ORDER BY stale.sequence LIMIT in_limit);
       GET DIAGNOSTICS removed = ROW_COUNT;
       RETURN removed;
     END $$;


ALTER FUNCTION public.sweep_project_change(in_limit bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.take_ticket(in_tenant text, in_project text, in_ticket bigint, in_kind text, in_actor_kind text, in_actor_subject text) RETURNS TABLE(result_outcome text, result_owner text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       DECLARE found_phase text;
               taker text;
               current_owner text;
       BEGIN
         IF in_kind IS NULL OR in_kind NOT IN ('Take','Return') THEN
           RAISE EXCEPTION 'take_ticket: unknown kind %', in_kind
             USING ERRCODE = 'invalid_parameter_value';
         END IF;
         PERFORM 1 FROM project p WHERE p.tenant=in_tenant AND p.project=in_project FOR UPDATE;
         IF NOT FOUND THEN
           RAISE EXCEPTION 'take_ticket: no project %/%', in_tenant, in_project
             USING ERRCODE = 'foreign_key_violation';
         END IF;
         SELECT t.phase INTO found_phase FROM ticket_projection t
          WHERE t.tenant=in_tenant AND t.project=in_project AND t.ticket=in_ticket;
         IF NOT FOUND THEN
           IF EXISTS (SELECT 1 FROM draft d
                       WHERE d.tenant=in_tenant AND d.project=in_project
                         AND d.ticket=in_ticket AND d.state='Draft') THEN
             RETURN QUERY SELECT 'Unreleased', NULL::text;
           ELSE
             RETURN QUERY SELECT 'MissingTicket', NULL::text;
           END IF;
           RETURN;
         END IF;
         IF found_phase = 'Done' THEN
           RETURN QUERY SELECT 'TicketDone', NULL::text;
           RETURN;
         END IF;
         IF found_phase = 'Revoked' THEN
           RETURN QUERY SELECT 'TicketRevoked', NULL::text;
           RETURN;
         END IF;
         taker := ticket_taker(in_tenant,in_project,in_ticket);
         current_owner := ticket_owner(in_tenant,in_project,in_ticket);
         IF in_kind = 'Take' AND current_owner IS NOT DISTINCT FROM in_actor_subject THEN
           RETURN QUERY SELECT 'AlreadyOwner', current_owner;
           RETURN;
         END IF;
         IF in_kind = 'Return' AND taker IS DISTINCT FROM in_actor_subject THEN
           RETURN QUERY SELECT 'NotTaker', NULL::text;
           RETURN;
         END IF;
         INSERT INTO ticket_take(tenant,project,ticket,number,kind,actor_kind,actor_subject)
           VALUES(in_tenant,in_project,in_ticket,
                  coalesce((SELECT max(k.number) FROM ticket_take k
                             WHERE k.tenant=in_tenant AND k.project=in_project
                               AND k.ticket=in_ticket), 0) + 1,
                  in_kind,in_actor_kind,in_actor_subject);
         RETURN QUERY SELECT CASE in_kind WHEN 'Take' THEN 'Taken' ELSE 'Returned' END,
                             ticket_owner(in_tenant,in_project,in_ticket);
       END $$;


ALTER FUNCTION public.take_ticket(in_tenant text, in_project text, in_ticket bigint, in_kind text, in_actor_kind text, in_actor_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.task_identity_is_valid(task jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
       SELECT CASE task->>'type'
         WHEN 'WorkTask' THEN
           command_reference(task->'value'->'ticket')
           AND command_reference(task->'value'->'cycle')
         WHEN 'EvaluationTask' THEN
           command_reference(task->'value'->'ticket')
           AND command_reference(task->'value'->'workCycle')
           AND command_reference(task->'value'->'stage')
           AND command_reference(task->'value'->'generation')
           AND command_reference(task->'value'->'evaluator')
         ELSE false
       END
     $$;


ALTER FUNCTION public.task_identity_is_valid(task jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.task_report_is_valid(report jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
       SELECT command_reference(report->'value'->'ticket') AND CASE report->>'type'
         WHEN 'WorkResultReport' THEN
           validated_task_result_is_valid(report->'value'->'result')
           AND command_reference(report->'value'->'acceptedSourceRef')
         WHEN 'EvaluationResultReport' THEN
           validated_task_result_is_valid(report->'value'->'result')
           AND COALESCE(report->'value'->>'verdict', '') IN ('EvaluatorPass', 'EvaluatorFail')
         WHEN 'TerminalFailureReport' THEN
           task_identity_is_valid(report->'value'->'failure'->'task')
           AND command_reference(report->'value'->'failure'->'evidence')
           AND COALESCE(report->'value'->>'kind', '')
             IN ('ProcessFailure', 'ExecutionUnavailableFailure')
         ELSE false
       END
     $$;


ALTER FUNCTION public.task_report_is_valid(report jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.tenant_deletion_holds(in_tenant text) RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         SELECT array_remove(ARRAY[CASE WHEN EXISTS(SELECT 1 FROM public.project h WHERE h.tenant=in_tenant) THEN 'Project' END,
CASE WHEN EXISTS(SELECT 1 FROM public.personal_runner h WHERE h.tenant=in_tenant) THEN 'PersonalRunner' END,
CASE WHEN EXISTS(SELECT 1 FROM public.chat_host h WHERE h.tenant=in_tenant) THEN 'ChatHost' END,
CASE WHEN EXISTS(SELECT 1 FROM public.agent_session h WHERE h.tenant=in_tenant) THEN 'Session' END]::text[], NULL)
       $$;


ALTER FUNCTION public.tenant_deletion_holds(in_tenant text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.tenant_display_name_given() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$ BEGIN
         NEW.display_name := coalesce(NEW.display_name, NEW.tenant);
         RETURN NEW; END $$;`,
  `CREATE FUNCTION public.thread_chat_host_capabilities(in_tenant text, in_project text, in_session text) RETURNS text[]
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT CASE WHEN a.host_capabilities IS NULL THEN s.capabilities
               ELSE ARRAY(SELECT c FROM unnest(s.capabilities) WITH ORDINALITY r(c,o)
                           WHERE c=ANY(a.host_capabilities) ORDER BY o) END
         FROM agent_session s
         JOIN session_attempt a ON a.tenant=s.tenant AND a.project=s.project
                               AND a.session=s.session
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.session=in_session AND s.kind='Thread'
          AND a.holder_kind='ChatHost' AND a.state IN ('Placing','Running')
        ORDER BY a.attempt_number DESC
        LIMIT 1
     $$;


ALTER FUNCTION public.thread_chat_host_capabilities(in_tenant text, in_project text, in_session text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.thread_job_wake_view(in_secret_digest text, in_generation bigint, in_polled_secs_max bigint) RETURNS TABLE(verdict text, tenant text, project text, session text, principal text, route text, runner text, inquiry_runner text, standing_rules text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN verdict := 'Fenced'; RETURN NEXT; RETURN; END IF;
       IF bound.kind<>'Thread' OR NOT EXISTS(SELECT 1 FROM session_attempt a
            WHERE a.attempt=bound.attempt AND a.holder_kind='ChatHost') THEN
         verdict := 'NotChatHostThread'; RETURN NEXT; RETURN;
       END IF;
       RETURN QUERY
         SELECT 'Viewed'::text,bound.tenant,bound.project,bound.session,
                bound.principal,routed.route,runners.member_standing,
                runners.inquiry_standing,settings.thread_standing_rules
           FROM session_route(bound.tenant,bound.project,'Thread') routed
          CROSS JOIN session_runner_standing(bound.tenant,bound.project,
                       bound.principal,in_polled_secs_max) runners
           LEFT JOIN selector_project_settings settings
             ON settings.tenant=bound.tenant AND settings.project=bound.project;
     END $$;


ALTER FUNCTION public.thread_job_wake_view(in_secret_digest text, in_generation bigint, in_polled_secs_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.thread_jobs_standing(in_tenant text, in_project text, in_session text) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT s.standing FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.session=in_session AND s.kind='Thread'
     $$;


ALTER FUNCTION public.thread_jobs_standing(in_tenant text, in_project text, in_session text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.thread_ticket_wakes(in_tenant text, in_project text, in_session text) RETURNS TABLE(thread text, host text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT s.ticket_wakes AS thread,h.ticket_wakes AS host
         FROM agent_session s
         LEFT JOIN chat_host h ON h.tenant=s.tenant AND h.owner=s.principal
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.session=in_session AND s.kind='Thread'
     $$;


ALTER FUNCTION public.thread_ticket_wakes(in_tenant text, in_project text, in_session text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.thread_wake_candidates(in_after bigint, in_max bigint) RETURNS TABLE(sequence bigint, tenant text, project text, kind text, resource text, reason text, principal text, session text)
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT c.sequence,c.tenant,c.project,c.kind,c.resource,c.wake_reason,
              s.principal,s.session
         FROM project_change c
         JOIN draft d
           ON d.tenant=c.tenant AND d.project=c.project
          AND d.ticket::text=c.resource
         JOIN agent_session s
           ON s.tenant=d.tenant AND s.project=d.project
          AND s.session=d.origin_session
          AND s.kind='Thread' AND s.state='Open'
          AND c.sequence>s.opened_after_sequence
        WHERE c.sequence>coalesce(in_after,0)
          AND c.wake_reason IS NOT NULL
        ORDER BY c.sequence,s.session
        LIMIT least(coalesce(in_max,64),
                    64)
     $$;


ALTER FUNCTION public.thread_wake_candidates(in_after bigint, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_command_is_valid(command jsonb) RETURNS boolean
    LANGUAGE plpgsql IMMUTABLE
    AS $$
       BEGIN
         IF command IS NULL OR jsonb_typeof(command) <> 'object' THEN
           RETURN false;
         END IF;
         IF command->>'command' = 'SubmitStackInvalidation' THEN
           RETURN (command - ARRAY['version', 'command', 'ticket', 'workCycle', 'evidence']) = '{}'::jsonb
             AND jsonb_typeof(command->'version') = 'number'
             AND command->>'version' = '1'
             AND command_integer(command->'ticket')
             AND (command->>'ticket')::numeric >= 1
             AND command_integer(command->'workCycle')
             AND (command->>'workCycle')::numeric >= 1
             AND command_integer(command->'evidence')
             AND (command->>'evidence')::numeric >= 1;
         END IF;
         IF command->>'command' = 'SubmitFinalizationResult' THEN
           RETURN jsonb_typeof(command->'version') = 'number'
             AND command->>'version' = '1'
             AND jsonb_typeof(command->'request') = 'string'
             AND length(command->>'request') BETWEEN 1 AND 256
             AND (command->'attempt' IS NULL
               OR (jsonb_typeof(command->'attempt') = 'string'
                 AND length(command->>'attempt') BETWEEN 1 AND 256))
             AND command_integer(command->'requestGeneration')
             AND (command->>'requestGeneration')::numeric >= 1
             AND jsonb_typeof(command->'recoveryEpoch') = 'string'
             AND length(command->>'recoveryEpoch') BETWEEN 1 AND 256
             AND command->>'outcome' IN ('FinalizationSucceeded', 'FinalizationFailed',
               'FinalizationNeedsWork', 'FinalizationResultUnavailable')
             AND (command->'kind' IS NOT NULL)
               = (command->>'outcome' = 'FinalizationResultUnavailable')
             AND (command->'kind' IS NULL
               OR (jsonb_typeof(command->'kind') = 'string'
                 AND length(command->>'kind') BETWEEN 1 AND 256));
         END IF;
         RETURN public_ticket_command_is_valid(command)
           AND (command->>'command' <> 'Decide'
             OR command->'ticketCommand'->>'type' NOT IN ('ReportFinalizationResult', 'DispatchTicket'));
       END $$;


ALTER FUNCTION public.ticket_command_is_valid(command jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_cycle_beneath_landed(in_tenant text, in_project text, in_ticket bigint, in_work_cycle bigint) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         WITH stack AS (
           SELECT s.repository, s.target_ref, s.tip,
                  (SELECT count(*)::integer FROM evaluation_stack_beneath b
                    WHERE b.tenant = s.tenant AND b.project = s.project
                      AND b.ticket = s.ticket AND b.work_cycle = s.work_cycle) AS height
             FROM evaluation_stack s
            WHERE s.tenant = in_tenant AND s.project = in_project
              AND s.ticket = in_ticket AND s.work_cycle = in_work_cycle
         ), landed AS (
           SELECT l.landing_depth, l.landing_ticket, l.landing_accepted
             FROM stack k
            CROSS JOIN LATERAL evaluation_stack_landings(
              in_tenant, in_project, k.repository, k.target_ref, k.tip, k.height) l
         )
         SELECT CASE
           WHEN NOT EXISTS (SELECT 1 FROM stack) THEN 'Unstacked'
           WHEN (SELECT count(*) FROM landed) = (SELECT height FROM stack)
            AND (SELECT count(*)
                   FROM evaluation_stack_beneath b
                   JOIN landed l
                     ON l.landing_depth = b.depth AND l.landing_ticket = b.beneath_ticket
                    AND l.landing_accepted = b.beneath_commit
                  WHERE b.tenant = in_tenant AND b.project = in_project
                    AND b.ticket = in_ticket AND b.work_cycle = in_work_cycle)
                = (SELECT height FROM stack)
           THEN 'Landed'
           ELSE 'NotLanded'
         END
       $$;


ALTER FUNCTION public.ticket_cycle_beneath_landed(in_tenant text, in_project text, in_ticket bigint, in_work_cycle bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_finalization_rank(in_tenant text, in_project text, in_ticket bigint) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT min(f.authorizing_seq)
         FROM finalization_request f
        WHERE f.tenant = in_tenant AND f.project = in_project
          AND f.ticket = in_ticket AND f.kind = 'RunFinalizer'
          AND NOT EXISTS (
            SELECT 1
              FROM finalization_request g
              JOIN finalization_attempt a
                ON a.tenant = g.tenant AND a.project = g.project
               AND a.request = g.request
             WHERE g.tenant = in_tenant AND g.project = in_project
               AND g.ticket = in_ticket AND g.kind = 'RunFinalizer'
               AND g.authorizing_seq >= f.authorizing_seq
               AND a.outcome = 'Failed'
               AND (a.failure_kind IS NULL
                    OR a.failure_kind NOT IN ('RecheckRequired', 'Restack')))
          AND NOT EXISTS (
            SELECT 1 FROM journal_entry j
             WHERE j.tenant = in_tenant AND j.project = in_project
               AND j.seq > f.authorizing_seq
               AND CASE (CASE WHEN j.entry IS JSON OBJECT
                              THEN j.entry::jsonb->'event'->>'type' END)
                     WHEN 'TicketEvaluationReworkStarted'
                       THEN j.entry::jsonb->'event'->'value'->'ticket'
                            = to_jsonb(in_ticket)
                     WHEN 'TicketWorkResumed'
                       THEN j.entry::jsonb->'event'->'value'
                            = to_jsonb(in_ticket)
                     WHEN 'TicketEvaluationResumed'
                       THEN j.entry::jsonb->'event'->'value'
                            = to_jsonb(in_ticket)
                     WHEN 'TicketFinalizationResumed'
                       THEN j.entry::jsonb->'event'->'value'
                            = to_jsonb(in_ticket)
                     ELSE false
                   END)
     $$;


ALTER FUNCTION public.ticket_finalization_rank(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_owner(in_tenant text, in_project text, in_ticket bigint) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
      SELECT coalesce(ticket_taker(in_tenant,in_project,in_ticket),
               (SELECT r.authority_subject FROM draft_revision r
                 WHERE r.tenant=in_tenant AND r.project=in_project AND r.ticket=in_ticket
                   AND r.authoring_version=1 AND r.authority_kind='Member'))
    $$;


ALTER FUNCTION public.ticket_owner(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_rate_limit_resumable(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH ran AS (
         SELECT e.execution, e.task, e.source_request, e.outcome,
                t.kind, t.stage, t.evaluator, c.attempt, c.ended_at,
                COALESCE(e.status = 'Terminal' AND c.state = 'Lost'
                  AND c.evidence IN ('RunFailed', 'LeaseExpired', 'Fenced'),
                  false) AS lost,
                COALESCE(e.status = 'Terminal' AND e.outcome = 'ProcessFailed'
                  AND e.retries_spent = 0 AND c.claimed_at IS NOT NULL AND c.state = 'Withdrawn'
                  AND c.evidence = 'RunRateLimited',
                  false) AS limited
           FROM execution e
           JOIN execution_request_task t
             ON t.tenant = e.tenant AND t.project = e.project
            AND t.request = e.source_request AND t.task = e.task
           LEFT JOIN LATERAL (
             SELECT a.attempt, a.claimed_at, a.state, a.evidence, a.ended_at
               FROM execution_attempt a
              WHERE a.tenant = e.tenant AND a.project = e.project
                AND a.execution = e.execution AND a.pool IS NOT NULL
              ORDER BY a.attempt_number DESC
              LIMIT 1) c ON true
          WHERE e.tenant = in_tenant AND e.project = in_project
            AND e.ticket = in_ticket
       ),
       waiting AS (
         SELECT w.* FROM ran w
          WHERE w.outcome IS DISTINCT FROM 'Passed'
            AND w.source_request = (
              SELECT q.request FROM execution_request q
               WHERE q.tenant = in_tenant AND q.project = in_project
                 AND q.ticket = in_ticket
                 AND q.kind IN ('SpawnWork', 'SpawnEvaluation')
               ORDER BY q.authorizing_seq DESC, q.effect_position DESC
               LIMIT 1)
       ),
       counted AS (
         SELECT w.execution, w.attempt, w.ended_at, w.lost, w.limited,
                (SELECT count(*) FROM ran r
                  WHERE r.kind = w.kind
                    AND r.stage IS NOT DISTINCT FROM w.stage
                    AND r.evaluator IS NOT DISTINCT FROM w.evaluator AND r.lost
                    AND r.task <= w.task
                    AND r.task > COALESCE((
                      SELECT max(b.task) FROM ran b
                       WHERE b.kind = w.kind
                         AND b.stage IS NOT DISTINCT FROM w.stage
                         AND b.evaluator IS NOT DISTINCT FROM w.evaluator
                         AND b.task < w.task AND NOT b.lost), 0)) AS losses,
                (SELECT count(*) FROM ran r
                  WHERE r.kind = w.kind
                    AND r.stage IS NOT DISTINCT FROM w.stage
                    AND r.evaluator IS NOT DISTINCT FROM w.evaluator AND r.limited
                    AND r.task <= w.task
                    AND r.task > COALESCE((
                      SELECT max(b.task) FROM ran b
                       WHERE b.kind = w.kind
                         AND b.stage IS NOT DISTINCT FROM w.stage
                         AND b.evaluator IS NOT DISTINCT FROM w.evaluator
                         AND b.task < w.task AND NOT b.lost AND NOT b.limited), 0)) AS limits
           FROM waiting w
       ),
       held AS (
         SELECT c.lost, c.limited, c.losses, c.limits,
                CASE WHEN c.limited THEN CASE WHEN s.principal IS NULL OR s.agent IS NULL
                  THEN c.ended_at + interval '1 hour'
                ELSE (SELECT CASE WHEN bool_or(p.paused_until IS NULL OR p.admitted_by_press)
                                    THEN NULL
                                  ELSE min(p.paused_until) END
                        FROM (SELECT h.paused_until, h.admitted_by_press
                                FROM agent_account_pause(s.principal, s.agent) h
                              UNION ALL
                              SELECT n.paused_until, n.admitted_by_press
                                FROM (SELECT r.credentials_named->s.agent AS named
              FROM personal_runner r
              JOIN personal_runner_project l
                ON l.tenant = r.tenant AND l.owner = r.owner
               AND l.project = in_project
              JOIN execution x
                ON x.tenant = in_tenant AND x.project = in_project
               AND x.execution = c.execution
             WHERE r.tenant = in_tenant AND r.owner = s.principal
               AND x.owner = r.owner
               AND r.credentials_named->s.agent IS NOT NULL) k
                               CROSS JOIN LATERAL agent_account_named_pause(
                                       s.principal, s.agent,
                                       ARRAY(SELECT jsonb_array_elements_text(k.named))) n) p)
                END END AS until
           FROM counted c
           LEFT JOIN LATERAL execution_attempt_agent_account(in_tenant, in_project,
                  c.execution, c.attempt) s ON c.limited
       )
       SELECT EXISTS (
                SELECT 1 FROM ticket_projection t
                 WHERE t.tenant = in_tenant AND t.project = in_project
                   AND t.ticket = in_ticket
                   AND t.escalation IN ('WorkFailureEscalated', 'EvaluationBlockedEscalated'))
          AND EXISTS (SELECT 1 FROM held h WHERE h.limited)
          AND NOT EXISTS (
                SELECT 1 FROM held h
                 WHERE NOT COALESCE(
                   (h.lost AND h.losses < in_losses_max)
                   OR (h.limited AND h.limits < in_rate_limits_max
                       AND (h.until IS NULL OR h.until <= now())),
                   false))
     $$;


ALTER FUNCTION public.ticket_rate_limit_resumable(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_run_step_failure(in_tenant text, in_project text, in_ticket bigint) RETURNS TABLE(execution text, attempt text, evidence text, error_bytes bigint, credential_absent text, credential_absent_reason text)
    LANGUAGE sql STABLE SECURITY DEFINER ROWS 1
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT e.execution, c.attempt, c.evidence, k.bytes,
              c.credential_absent, c.credential_absent_reason
         FROM execution e
         JOIN LATERAL (
           SELECT a.attempt, a.state, a.evidence,
                  a.credential_absent, a.credential_absent_reason
             FROM execution_attempt a
            WHERE a.tenant = e.tenant AND a.project = e.project
              AND a.execution = e.execution AND a.state <> 'Superseded'
            ORDER BY a.attempt_number DESC
            LIMIT 1) c ON true
         LEFT JOIN worker_artifact_reservation k
           ON k.tenant = e.tenant AND k.project = e.project
          AND k.execution = e.execution AND k.attempt = c.attempt
          AND k.path = '.chuggy/worker-error.txt'
        WHERE e.tenant = in_tenant AND e.project = in_project
          AND e.ticket = in_ticket
          AND e.status = 'Terminal'
          AND e.outcome IS DISTINCT FROM 'Passed'
          AND c.state = 'Lost'
          AND c.evidence IN ('RunCloneFailed', 'RunSetupFailed',
            'RunCommitFailed', 'RunPushFailed', 'RunTimedOut', 'RunDiskLow',
            'RunCredentialAbsent')
          AND e.source_request = (
            SELECT q.request FROM execution_request q
             WHERE q.tenant = in_tenant AND q.project = in_project
               AND q.ticket = in_ticket
               AND q.kind IN ('SpawnWork', 'SpawnEvaluation')
             ORDER BY q.authorizing_seq DESC, q.effect_position DESC
             LIMIT 1)
          AND EXISTS (
            SELECT 1 FROM ticket_projection t
             WHERE t.tenant = in_tenant AND t.project = in_project
               AND t.ticket = in_ticket
               AND t.escalation IN ('WorkFailureEscalated', 'EvaluationBlockedEscalated'))
        ORDER BY e.task DESC
        LIMIT 1
     $$;


ALTER FUNCTION public.ticket_run_step_failure(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_runner_loss(in_tenant text, in_project text, in_ticket bigint) RETURNS TABLE(execution text, attempt text, runner text, personal boolean, evidence text, error_bytes bigint, losses bigint, resumed bigint)
    LANGUAGE sql STABLE SECURITY DEFINER ROWS 1
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH resumes AS (
         SELECT d.decided_seq AS seq
           FROM native_action a
           JOIN operation o
             ON o.tenant = a.tenant AND o.project = a.project
            AND o.authority_kind = 'ExecutionScheduler'
            AND o.key_digest = encode(sha256(convert_to('runner-loss:' || a.action, 'UTF8')), 'hex')
           JOIN decision_input d
             ON d.tenant = o.tenant AND d.project = o.project
            AND d.input_kind = 'Operation' AND d.input_id = o.operation
            AND d.state = 'Journaled'
          WHERE a.tenant = in_tenant AND a.project = in_project
            AND a.ticket = in_ticket AND a.kind = 'TicketEscalation'
       ),
       ran AS (
         SELECT e.execution, e.task, e.source_request, e.outcome,
                t.kind, t.stage, t.evaluator,
                q.authorizing_seq IN (SELECT r.seq FROM resumes r) AS resumed,
                c.attempt, c.pool AS runner, c.personal, c.evidence,
                COALESCE(e.status = 'Terminal' AND c.state = 'Lost'
                  AND c.evidence IN ('RunFailed', 'LeaseExpired', 'Fenced'),
                  false) AS lost
           FROM execution e
           JOIN execution_request q
             ON q.tenant = e.tenant AND q.project = e.project
            AND q.request = e.source_request
           JOIN execution_request_task t
             ON t.tenant = e.tenant AND t.project = e.project
            AND t.request = e.source_request AND t.task = e.task
           LEFT JOIN LATERAL (
             SELECT a.attempt, a.pool, a.personal, a.state, a.evidence
               FROM execution_attempt a
              WHERE a.tenant = e.tenant AND a.project = e.project
                AND a.execution = e.execution AND a.pool IS NOT NULL
              ORDER BY a.attempt_number DESC
              LIMIT 1) c ON true
          WHERE e.tenant = in_tenant AND e.project = in_project
            AND e.ticket = in_ticket
       ),
       waiting AS (
         SELECT w.* FROM ran w
          WHERE w.outcome IS DISTINCT FROM 'Passed'
            AND w.source_request = (
              SELECT q.request FROM execution_request q
               WHERE q.tenant = in_tenant AND q.project = in_project
                 AND q.ticket = in_ticket
                 AND q.kind IN ('SpawnWork', 'SpawnEvaluation')
               ORDER BY q.authorizing_seq DESC, q.effect_position DESC
               LIMIT 1)
       ),
       runs AS (
         SELECT w.execution, w.task, w.attempt, w.runner, w.personal, w.evidence,
                count(*) AS losses, count(*) FILTER (WHERE r.resumed) AS resumed
           FROM waiting w
           JOIN ran r
             ON r.kind = w.kind
            AND r.stage IS NOT DISTINCT FROM w.stage
            AND r.evaluator IS NOT DISTINCT FROM w.evaluator
            AND r.task <= w.task
            AND r.task > COALESCE((
              SELECT max(b.task) FROM ran b
               WHERE b.kind = w.kind
                 AND b.stage IS NOT DISTINCT FROM w.stage
                 AND b.evaluator IS NOT DISTINCT FROM w.evaluator
                 AND b.task < w.task AND NOT b.lost), 0)
          WHERE w.lost
          GROUP BY w.execution, w.task, w.attempt, w.runner, w.personal, w.evidence
       )
       SELECT r.execution, r.attempt, r.runner, r.personal, r.evidence, k.bytes,
              max(r.losses) OVER (), max(r.resumed) OVER ()
         FROM runs r
         LEFT JOIN worker_artifact_reservation k
           ON k.tenant = in_tenant AND k.project = in_project
          AND k.execution = r.execution AND k.attempt = r.attempt
          AND k.path = '.chuggy/worker-error.txt'
        WHERE NOT EXISTS (SELECT 1 FROM waiting w WHERE NOT w.lost)
          AND EXISTS (
            SELECT 1 FROM ticket_projection t
             WHERE t.tenant = in_tenant AND t.project = in_project
               AND t.ticket = in_ticket
               AND t.escalation IN ('WorkFailureEscalated', 'EvaluationBlockedEscalated'))
        ORDER BY r.task DESC
        LIMIT 1
     $$;


ALTER FUNCTION public.ticket_runner_loss(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_stacked_failures(in_tenant text, in_project text, in_ticket bigint) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT count(*)
         FROM journal_entry j
         JOIN evaluation_stack s
           ON s.tenant = j.tenant AND s.project = j.project
          AND s.ticket = in_ticket AND s.work_cycle = CASE WHEN j.entry IS JSON OBJECT
                       AND j.entry::jsonb->'event'->>'type' = 'TicketEvaluationReworkStarted'
                       AND j.entry::jsonb->'event'->'value'->'ticket' = to_jsonb(in_ticket)
                  THEN coalesce(
                    j.entry::jsonb#>>'{event,value,report,value,result,obligation,task,value,workCycle}',
                    j.entry::jsonb#>>'{event,value,report,value,failure,task,value,workCycle}')::bigint
                  END
        WHERE j.tenant = in_tenant AND j.project = in_project
     $$;


ALTER FUNCTION public.ticket_stacked_failures(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_taker(in_tenant text, in_project text, in_ticket bigint) RETURNS text
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
      SELECT CASE WHEN k.kind = 'Take' THEN k.actor_subject END
        FROM ticket_take k
       WHERE k.tenant=in_tenant AND k.project=in_project AND k.ticket=in_ticket
       ORDER BY k.number DESC LIMIT 1
    $$;


ALTER FUNCTION public.ticket_taker(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_updated_dependencies(in_tenant text, in_project text, in_ticket bigint) RETURNS TABLE(deps jsonb)
    LANGUAGE sql STABLE ROWS 1
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       SELECT (CASE WHEN j.entry IS JSON OBJECT
                    THEN j.entry::jsonb->'event'->'value'->'definition'->'dependencies' END)
         FROM journal_entry j
        WHERE j.tenant = in_tenant AND j.project = in_project
          AND (CASE WHEN j.entry IS JSON OBJECT
                    THEN j.entry::jsonb->'event'->>'type' END) = 'TicketUpdated'
          AND (CASE WHEN j.entry IS JSON OBJECT
                    THEN j.entry::jsonb->'event'->'value'->'ticket' END) = to_jsonb(in_ticket)
        ORDER BY j.seq DESC
        LIMIT 1
     $$;


ALTER FUNCTION public.ticket_updated_dependencies(in_tenant text, in_project text, in_ticket bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.ticket_usage_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint) RETURNS TABLE(paused_until timestamp with time zone, off boolean)
    LANGUAGE sql STABLE SECURITY DEFINER ROWS 1
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH ran AS (
         SELECT e.execution, e.task, e.source_request, e.outcome,
                t.kind, t.stage, t.evaluator, c.attempt, c.ended_at,
                COALESCE(e.status = 'Terminal' AND c.state = 'Lost'
                  AND c.evidence IN ('RunFailed', 'LeaseExpired', 'Fenced'),
                  false) AS lost,
                COALESCE(e.status = 'Terminal' AND e.outcome = 'ProcessFailed'
                  AND e.retries_spent = 0 AND c.claimed_at IS NOT NULL AND c.state = 'Withdrawn'
                  AND c.evidence = 'RunRateLimited',
                  false) AS limited
           FROM execution e
           JOIN execution_request_task t
             ON t.tenant = e.tenant AND t.project = e.project
            AND t.request = e.source_request AND t.task = e.task
           LEFT JOIN LATERAL (
             SELECT a.attempt, a.claimed_at, a.state, a.evidence, a.ended_at
               FROM execution_attempt a
              WHERE a.tenant = e.tenant AND a.project = e.project
                AND a.execution = e.execution AND a.pool IS NOT NULL
              ORDER BY a.attempt_number DESC
              LIMIT 1) c ON true
          WHERE e.tenant = in_tenant AND e.project = in_project
            AND e.ticket = in_ticket
       ),
       waiting AS (
         SELECT w.* FROM ran w
          WHERE w.outcome IS DISTINCT FROM 'Passed'
            AND w.source_request = (
              SELECT q.request FROM execution_request q
               WHERE q.tenant = in_tenant AND q.project = in_project
                 AND q.ticket = in_ticket
                 AND q.kind IN ('SpawnWork', 'SpawnEvaluation')
               ORDER BY q.authorizing_seq DESC, q.effect_position DESC
               LIMIT 1)
       ),
       counted AS (
         SELECT w.execution, w.attempt, w.ended_at, w.lost, w.limited,
                (SELECT count(*) FROM ran r
                  WHERE r.kind = w.kind
                    AND r.stage IS NOT DISTINCT FROM w.stage
                    AND r.evaluator IS NOT DISTINCT FROM w.evaluator AND r.lost
                    AND r.task <= w.task
                    AND r.task > COALESCE((
                      SELECT max(b.task) FROM ran b
                       WHERE b.kind = w.kind
                         AND b.stage IS NOT DISTINCT FROM w.stage
                         AND b.evaluator IS NOT DISTINCT FROM w.evaluator
                         AND b.task < w.task AND NOT b.lost), 0)) AS losses,
                (SELECT count(*) FROM ran r
                  WHERE r.kind = w.kind
                    AND r.stage IS NOT DISTINCT FROM w.stage
                    AND r.evaluator IS NOT DISTINCT FROM w.evaluator AND r.limited
                    AND r.task <= w.task
                    AND r.task > COALESCE((
                      SELECT max(b.task) FROM ran b
                       WHERE b.kind = w.kind
                         AND b.stage IS NOT DISTINCT FROM w.stage
                         AND b.evaluator IS NOT DISTINCT FROM w.evaluator
                         AND b.task < w.task AND NOT b.lost AND NOT b.limited), 0)) AS limits
           FROM waiting w
       ),
       held AS (
         SELECT c.lost, c.limited, c.losses, c.limits,
                CASE WHEN NOT c.limited THEN NULL
                     WHEN s.principal IS NULL OR s.agent IS NULL
                       THEN c.ended_at + interval '1 hour'
                     ELSE u.until END AS until,
                COALESCE(u.off, false) AS off
           FROM counted c
           LEFT JOIN LATERAL execution_attempt_agent_account(in_tenant, in_project,
                  c.execution, c.attempt) s ON c.limited
           LEFT JOIN LATERAL (SELECT CASE WHEN bool_or(p.paused_until IS NULL OR p.admitted_by_press)
                         THEN NULL
                       ELSE min(p.paused_until) END AS until,
                  COALESCE(NOT bool_or(p.paused_until IS NULL OR p.admitted_by_press)
                           AND bool_and(p.reasons = '{off}'::text[]), false) AS off
             FROM (SELECT h.paused_until, h.reasons, h.admitted_by_press
                     FROM agent_account_pause(s.principal, s.agent) h
                   UNION ALL
                   SELECT n.paused_until, n.reasons, n.admitted_by_press
                     FROM (SELECT r.credentials_named->s.agent AS named
              FROM personal_runner r
              JOIN personal_runner_project l
                ON l.tenant = r.tenant AND l.owner = r.owner
               AND l.project = in_project
              JOIN execution x
                ON x.tenant = in_tenant AND x.project = in_project
               AND x.execution = c.execution
             WHERE r.tenant = in_tenant AND r.owner = s.principal
               AND x.owner = r.owner
               AND r.credentials_named->s.agent IS NOT NULL) k
                    CROSS JOIN LATERAL agent_account_named_pause(
                            s.principal, s.agent,
                            ARRAY(SELECT jsonb_array_elements_text(k.named))) n) p) u
             ON c.limited AND s.principal IS NOT NULL AND s.agent IS NOT NULL
       )
       SELECT CASE WHEN bool_or(h.limited AND h.off) THEN NULL
                   ELSE max(h.until) FILTER (WHERE h.until > now()) END,
              bool_or(h.limited AND h.off)
         FROM held h
        WHERE EXISTS (
                SELECT 1 FROM ticket_projection t
                  JOIN project p ON p.tenant = t.tenant AND p.project = t.project
                 WHERE t.tenant = in_tenant AND t.project = in_project
                   AND t.ticket = in_ticket
                   AND p.lifecycle = 'Active'
                   AND t.escalation IN ('WorkFailureEscalated', 'EvaluationBlockedEscalated'))
       HAVING bool_or(h.limited)
          AND bool_and((h.lost AND h.losses < in_losses_max)
                       OR (h.limited AND h.limits < in_rate_limits_max))
     $$;


ALTER FUNCTION public.ticket_usage_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.turn_off_agent_account_credential(in_principal text, in_agent text, in_credential text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         BEGIN
           PERFORM pg_advisory_xact_lock(hashtextextended(
             'agent-account-credential:' || in_principal || '/' || in_agent, 0));
           IF EXISTS(SELECT 1 FROM agent_account_credential_off o
                      WHERE o.principal=in_principal AND o.agent=in_agent
                        AND o.credential=in_credential) THEN
             RETURN 'Off';
           END IF;
           IF (SELECT count(*) FROM agent_account_credential_off o
                WHERE o.principal=in_principal AND o.agent=in_agent)
              >= 16 THEN
             RETURN 'OffFull';
           END IF;
           INSERT INTO agent_account_credential_off(principal,agent,credential)
             VALUES(in_principal,in_agent,in_credential);
           RETURN 'Off';
         END $$;


ALTER FUNCTION public.turn_off_agent_account_credential(in_principal text, in_agent text, in_credential text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.turn_on_agent_account_credential(in_principal text, in_agent text, in_credential text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
         BEGIN
           PERFORM pg_advisory_xact_lock(hashtextextended(
             'agent-account-credential:' || in_principal || '/' || in_agent, 0));
           DELETE FROM agent_account_credential_off o
            WHERE o.principal=in_principal AND o.agent=in_agent
              AND o.credential=in_credential;
           IF FOUND THEN RETURN 'On'; END IF;
           RETURN 'NotOff';
         END $$;


ALTER FUNCTION public.turn_on_agent_account_credential(in_principal text, in_agent text, in_credential text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.update_draft_fenced(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_digest text, in_commit boolean) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE current draft%ROWTYPE;
     BEGIN
       SELECT d.* INTO current FROM draft d JOIN configuration_revision c
         ON c.tenant=d.tenant AND c.project=d.project AND c.revision=d.configuration_revision
        WHERE d.tenant=in_tenant AND d.project=in_project AND d.ticket=in_ticket
          AND c.digest=in_digest FOR UPDATE OF d;
       IF NOT FOUND OR current.state <> 'Released' OR current.authoring_version <> in_expected
          OR current.configuration_revision <> in_configuration THEN RETURN false; END IF;
       IF in_commit THEN UPDATE draft SET released_authoring_version=in_expected
         WHERE tenant=in_tenant AND project=in_project AND ticket=in_ticket; END IF;
       RETURN true;
     END $$;


ALTER FUNCTION public.update_draft_fenced(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_digest text, in_commit boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.update_selector_project_thread_settings(in_tenant text, in_project text, expected_revision bigint, new_north_star text, new_thread_standing_rules text, new_thread_model text, new_thread_effort text, in_administrator_kind text, in_administrator_subject text) RETURNS TABLE(revision bigint, north_star text, thread_standing_rules text, thread_model text, thread_effort text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE written bigint; standing bigint;
     BEGIN
       PERFORM pg_advisory_xact_lock(hashtextextended(
         'selector-settings:'||length(in_tenant)||':'||in_tenant||in_project,0));
       SELECT settings.revision INTO standing FROM selector_project_settings settings
         WHERE settings.tenant=in_tenant AND settings.project=in_project;
       IF coalesce(standing,0)<>expected_revision THEN RETURN; END IF;
       IF expected_revision=0 THEN
         INSERT INTO selector_project_settings
           (tenant,project,revision,north_star,thread_standing_rules,
            thread_model,thread_effort)
           VALUES (in_tenant,in_project,1,new_north_star,new_thread_standing_rules,
            new_thread_model,new_thread_effort)
           RETURNING selector_project_settings.revision INTO written;
       ELSE
         UPDATE selector_project_settings SET revision=selector_project_settings.revision+1,
           north_star=new_north_star,thread_standing_rules=new_thread_standing_rules,
           thread_model=new_thread_model,thread_effort=new_thread_effort,
           updated_at=now()
         WHERE tenant=in_tenant AND project=in_project
           AND selector_project_settings.revision=expected_revision
         RETURNING selector_project_settings.revision INTO written;
       END IF;
       IF written IS NULL THEN RETURN; END IF;
       INSERT INTO selector_project_settings_history
         (tenant,project,revision,north_star,thread_standing_rules,
          thread_model,thread_effort,administrator_kind,administrator_subject)
         SELECT settings.tenant,settings.project,settings.revision,settings.north_star,
           settings.thread_standing_rules,settings.thread_model,settings.thread_effort,
           in_administrator_kind,in_administrator_subject
           FROM selector_project_settings settings
          WHERE settings.tenant=in_tenant AND settings.project=in_project;
       RETURN QUERY
  SELECT settings.revision,settings.north_star,settings.thread_standing_rules,
         settings.thread_model,settings.thread_effort
    FROM selector_project_settings settings
   WHERE settings.tenant=in_tenant AND settings.project=in_project
     AND settings.revision=written;
     END $$;


ALTER FUNCTION public.update_selector_project_thread_settings(in_tenant text, in_project text, expected_revision bigint, new_north_star text, new_thread_standing_rules text, new_thread_model text, new_thread_effort text, in_administrator_kind text, in_administrator_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.validated_task_result_is_valid(result jsonb) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    AS $$
       SELECT task_identity_is_valid(result->'obligation'->'task')
          AND command_task_definition(result->'obligation'->'definition')
          AND command_reference(result->'obligation'->'contextRef')
          AND command_reference(result->'resultRef')
     $$;


ALTER FUNCTION public.validated_task_result_is_valid(result jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.wake_member_thread(in_tenant text, in_project text, in_session text, in_turn text, in_input text, in_route text) RETURNS TABLE(enqueued text, ordinal bigint, session text)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE held record; standing bigint; queued bigint; answered record;
     BEGIN
       SELECT s.session,s.state INTO held FROM agent_session s
        WHERE s.tenant=in_tenant AND s.project=in_project
          AND s.session=in_session AND s.kind='Thread'
        FOR UPDATE;
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'NoThread'::text,NULL::bigint,NULL::text; RETURN;
       END IF;
       IF held.state<>'Open' THEN
         RETURN QUERY SELECT 'Closed'::text,NULL::bigint,held.session; RETURN;
       END IF;
       SELECT t.ordinal INTO standing FROM session_turn t
        WHERE t.tenant=in_tenant AND t.project=in_project
          AND t.session=held.session AND t.turn=in_turn;
       IF FOUND THEN
         RETURN QUERY SELECT 'AlreadyWoken'::text,standing,held.session; RETURN;
       END IF;
       SELECT count(*) INTO queued FROM session_turn t
        WHERE t.tenant=in_tenant AND t.project=in_project
          AND t.session=held.session AND t.state='Queued';
       IF queued>=8 THEN
         RETURN QUERY SELECT 'Backlogged'::text,NULL::bigint,held.session; RETURN;
       END IF;
       SELECT * INTO answered FROM enqueue_session_turn(
         in_tenant,in_project,held.session,in_turn,'Wake',in_input,in_route);
       RETURN QUERY SELECT CASE answered.enqueued
                             WHEN 'Enqueued' THEN 'Woken'
                             WHEN 'AlreadyEnqueued' THEN 'AlreadyWoken'
                             ELSE answered.enqueued END,
                          answered.ordinal,held.session;
     END $$;


ALTER FUNCTION public.wake_member_thread(in_tenant text, in_project text, in_session text, in_turn text, in_input text, in_route text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.wake_thread_job(in_secret_digest text, in_generation bigint, in_turn text, in_input text, in_route text) RETURNS TABLE(verdict text, ordinal bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT * INTO bound FROM session_attempt_binding(
         in_secret_digest,in_generation);
       IF NOT FOUND THEN verdict := 'Fenced'; RETURN NEXT; RETURN; END IF;
       IF bound.kind<>'Thread' OR NOT EXISTS(SELECT 1 FROM session_attempt a
            WHERE a.attempt=bound.attempt AND a.holder_kind='ChatHost') THEN
         verdict := 'NotChatHostThread'; RETURN NEXT; RETURN;
       END IF;
       RETURN QUERY
         SELECT woken.enqueued,woken.ordinal
           FROM wake_member_thread(bound.tenant,bound.project,bound.session,
                                   in_turn,in_input,in_route) woken;
     END $$;


ALTER FUNCTION public.wake_thread_job(in_secret_digest text, in_generation bigint, in_turn text, in_input text, in_route text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.withdraw_session_attempt(in_secret_digest text, in_generation bigint) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT a.tenant,a.project,a.session,a.attempt INTO bound
         FROM session_attempt a
        WHERE a.bearer_secret_digest=in_secret_digest FOR UPDATE;
       IF NOT FOUND THEN RETURN false; END IF;
       UPDATE session_attempt a
          SET state='Withdrawn',evidence='AgentRateLimited',ended_at=now(),
              lease_owner=NULL,lease_expires_at=NULL,idle_since=NULL
        WHERE a.attempt=bound.attempt AND a.generation=in_generation
          AND a.state IN ('Placing','Running')
          AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                 ORDER BY ordinal DESC LIMIT 1);
       IF NOT FOUND THEN RETURN false; END IF;
       UPDATE session_turn t
          SET state='Queued',attempt=NULL,claim_generation=NULL,claimed_at=NULL
        WHERE t.tenant=bound.tenant AND t.project=bound.project
          AND t.session=bound.session AND t.attempt=bound.attempt
          AND t.state='Claimed';
       RETURN true;
     END $$;


ALTER FUNCTION public.withdraw_session_attempt(in_secret_digest text, in_generation bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.withdraw_unserved_pool_turns(in_epoch text, in_dwell_secs bigint, in_max bigint) RETURNS bigint
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE dwelt record; withdrawn bigint;
     BEGIN
       IF in_epoch<>(SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1) THEN RETURN 0; END IF;
       withdrawn:=0;
       FOR dwelt IN SELECT s.tenant,s.project,s.session FROM agent_session s
            WHERE s.state='Open'
              AND session_waiting_route(s.tenant,s.project,s.session)='Pool'
              AND NOT EXISTS(SELECT 1 FROM session_attempt a
                              WHERE a.tenant=s.tenant AND a.project=s.project
                                AND a.session=s.session
                                AND a.state IN ('Placing','Running'))
              AND session_turn_claimable_since(s.tenant,s.project,s.session)
                    < now() - make_interval(secs => in_dwell_secs::double precision)
            ORDER BY session_turn_claimable_since(s.tenant,s.project,s.session),
                     s.tenant,s.project,s.session
            LIMIT in_max LOOP
         PERFORM 1 FROM agent_session s
          WHERE s.tenant=dwelt.tenant AND s.project=dwelt.project
            AND s.session=dwelt.session
            FOR UPDATE;
         UPDATE session_turn t
            SET state='Abandoned',failure='TurnWithdrawn',ended_at=now()
          WHERE t.tenant=dwelt.tenant AND t.project=dwelt.project
            AND t.session=dwelt.session AND t.route='Pool'
            AND t.state='Queued'
            AND t.turn=(SELECT h.turn FROM session_turn h
                         WHERE h.tenant=dwelt.tenant AND h.project=dwelt.project
                           AND h.session=dwelt.session AND h.state='Queued'
                         ORDER BY h.ordinal LIMIT 1)
            AND EXISTS(SELECT 1 FROM agent_session s
                        WHERE s.tenant=dwelt.tenant AND s.project=dwelt.project
                          AND s.session=dwelt.session AND s.state='Open')
            AND NOT EXISTS(SELECT 1 FROM session_attempt a
                            WHERE a.tenant=dwelt.tenant AND a.project=dwelt.project
                              AND a.session=dwelt.session
                              AND a.state IN ('Placing','Running'))
            AND session_turn_claimable_since(dwelt.tenant,dwelt.project,dwelt.session)
                  < now() - make_interval(secs => in_dwell_secs::double precision);
         IF FOUND THEN withdrawn:=withdrawn+1; END IF;
       END LOOP;
       RETURN withdrawn;
     END $$;


ALTER FUNCTION public.withdraw_unserved_pool_turns(in_epoch text, in_dwell_secs bigint, in_max bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.withdraw_worker_attempt(in_secret_digest text, in_generation bigint, in_evidence text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT a.tenant,a.project,a.execution INTO bound
         FROM execution_attempt a
        WHERE a.capability_secret_digest=in_secret_digest;
       IF NOT FOUND THEN RETURN false; END IF;
       PERFORM 1 FROM execution e
        WHERE e.tenant=bound.tenant AND e.project=bound.project
          AND e.execution=bound.execution FOR UPDATE;
       UPDATE execution_attempt a
          SET state='Withdrawn',evidence=in_evidence,ended_at=now(),
              lease_owner=NULL,lease_expires_at=NULL
        WHERE a.capability_secret_digest=in_secret_digest
          AND a.generation=in_generation AND a.state IN ('Placing','Running')
          AND a.recovery_epoch=(SELECT epoch FROM recovery_epoch
                                 ORDER BY ordinal DESC LIMIT 1);
       IF NOT FOUND THEN RETURN false; END IF;
       UPDATE execution e SET placement_backoff_from=now()
        WHERE e.tenant=bound.tenant AND e.project=bound.project
          AND e.execution=bound.execution
          AND e.status NOT IN ('Terminal','Cancelled');
       RETURN FOUND;
     END $$;


ALTER FUNCTION public.withdraw_worker_attempt(in_secret_digest text, in_generation bigint, in_evidence text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.worker_pool_agent_offered(in_agent text, in_capabilities text[], in_agents_advertised boolean) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog'
    AS $$
       SELECT in_agent IS NULL OR NOT in_agents_advertised
         OR 'Agent:' || in_agent = ANY(in_capabilities)
     $$;


ALTER FUNCTION public.worker_pool_agent_offered(in_agent text, in_capabilities text[], in_agents_advertised boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.worker_pool_inventory_matches(in_requirement jsonb, in_capabilities text[]) RETURNS boolean
    LANGUAGE sql IMMUTABLE
    SET search_path TO 'pg_catalog'
    AS $$
       SELECT CASE
         WHEN in_requirement->>'mode' = 'Container' THEN
           'Platform:' || (in_requirement->>'operatingSystem') || ':' || (in_requirement->>'architecture')
             = ANY(in_capabilities)
         WHEN in_requirement->>'mode' IN ('Capability', 'ContainerCapability') THEN
           'Platform:' || (in_requirement->>'operatingSystem') || ':' || (in_requirement->>'architecture')
             = ANY(in_capabilities)
           AND ARRAY(SELECT jsonb_array_elements_text(in_requirement->'capabilities')) <@ in_capabilities
         ELSE false END
     $$;


ALTER FUNCTION public.worker_pool_inventory_matches(in_requirement jsonb, in_capabilities text[]) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.worker_run_binding(in_secret_digest text, in_generation bigint) RETURNS TABLE(tenant text, project text, execution text, attempt text, ticket bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE bound record;
     BEGIN
       SELECT a.tenant,a.project,a.execution,a.attempt,a.generation,a.state,
              a.recovery_epoch,e.status,e.ticket INTO bound
         FROM execution_attempt a
         JOIN execution e ON e.tenant=a.tenant AND e.project=a.project
                         AND e.execution=a.execution
        WHERE a.capability_secret_digest=in_secret_digest FOR UPDATE OF a;
       IF NOT FOUND OR bound.state NOT IN ('Placing','Running')
          OR bound.status NOT IN ('Launching','Running')
          OR bound.generation<>in_generation
          OR bound.recovery_epoch<>(SELECT epoch FROM recovery_epoch
                                     ORDER BY ordinal DESC LIMIT 1) THEN
         RETURN;
       END IF;
       RETURN QUERY SELECT bound.tenant,bound.project,bound.execution,
                           bound.attempt,bound.ticket;
     END $$;


ALTER FUNCTION public.worker_run_binding(in_secret_digest text, in_generation bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.write_agent_account_setting(in_principal text, in_agent text, in_five_hour_percent smallint, in_seven_day_percent smallint, in_pauses_threads boolean) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       INSERT INTO agent_account_setting AS kept
           (principal, agent, five_hour_percent, seven_day_percent, pauses_threads)
         VALUES (in_principal, in_agent, in_five_hour_percent, in_seven_day_percent,
                 in_pauses_threads)
       ON CONFLICT (principal, agent) DO UPDATE
         SET five_hour_percent = EXCLUDED.five_hour_percent,
             seven_day_percent = EXCLUDED.seven_day_percent,
             pauses_threads = EXCLUDED.pauses_threads
     $$;


ALTER FUNCTION public.write_agent_account_setting(in_principal text, in_agent text, in_five_hour_percent smallint, in_seven_day_percent smallint, in_pauses_threads boolean) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.write_owned_theme(in_principal text, in_theme bigint, in_document jsonb) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       WITH written AS (
         UPDATE owned_theme SET document = in_document
          WHERE principal = in_principal AND theme = in_theme
         RETURNING 1)
       SELECT EXISTS (SELECT FROM written)
     $$;


ALTER FUNCTION public.write_owned_theme(in_principal text, in_theme bigint, in_document jsonb) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.write_project_connector(in_tenant text, in_project text, in_name text, in_kind text, in_settings jsonb, in_expected_revision bigint, in_authority_kind text, in_authority_subject text) RETURNS TABLE(outcome text, connector_revision bigint)
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
     DECLARE standing bigint;
     BEGIN
       PERFORM 1 FROM project p
        WHERE p.tenant=in_tenant AND p.project=in_project FOR KEY SHARE;
       IF NOT FOUND THEN
         RETURN QUERY SELECT 'ProjectAbsent'::text, NULL::bigint; RETURN;
       END IF;
       PERFORM pg_advisory_xact_lock(hashtextextended(
         'project-connector:' || in_tenant || '/' || in_project, 0));
       SELECT c.revision INTO standing FROM project_connector c
        WHERE c.tenant=in_tenant AND c.project=in_project AND c.name=in_name;
       IF in_expected_revision IS DISTINCT FROM standing THEN
         RETURN QUERY SELECT 'Stale'::text, standing; RETURN;
       END IF;
       IF standing IS NULL THEN
         IF (SELECT count(*) FROM project_connector c
              WHERE c.tenant=in_tenant AND c.project=in_project) >= 32 THEN
           RETURN QUERY SELECT 'LimitReached'::text, NULL::bigint; RETURN;
         END IF;
         INSERT INTO project_connector(tenant,project,name,kind,settings,revision)
           VALUES(in_tenant,in_project,in_name,in_kind,in_settings,1);
         INSERT INTO project_connector_change(tenant,project,authority_kind,
             authority_subject,name,action,kind,settings)
           VALUES(in_tenant,in_project,in_authority_kind,in_authority_subject,
             in_name,'Created',in_kind,in_settings);
         RETURN QUERY SELECT 'Created'::text, 1::bigint; RETURN;
       END IF;
       UPDATE project_connector c
          SET kind=in_kind, settings=in_settings, revision=standing+1
        WHERE c.tenant=in_tenant AND c.project=in_project AND c.name=in_name;
       INSERT INTO project_connector_change(tenant,project,authority_kind,
           authority_subject,name,action,kind,settings)
         VALUES(in_tenant,in_project,in_authority_kind,in_authority_subject,
           in_name,'Changed',in_kind,in_settings);
       RETURN QUERY SELECT 'Changed'::text, standing+1;
     END $$;


ALTER FUNCTION public.write_project_connector(in_tenant text, in_project text, in_name text, in_kind text, in_settings jsonb, in_expected_revision bigint, in_authority_kind text, in_authority_subject text) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.write_project_theme_override(in_tenant text, in_project text, in_principal text, in_built_in text, in_owned bigint) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       BEGIN
         IF in_built_in IS NULL AND in_owned IS NULL THEN
           DELETE FROM project_theme_override
            WHERE tenant = in_tenant AND project = in_project
              AND principal = in_principal;
           RETURN 'Chosen';
         END IF;
         PERFORM FROM project p
           WHERE p.tenant = in_tenant AND p.project = in_project
           FOR KEY SHARE;
         IF NOT FOUND THEN RETURN 'NotFound'; END IF;
         IF in_owned IS NOT NULL THEN
           PERFORM FROM owned_theme
             WHERE principal = in_principal AND theme = in_owned
             FOR KEY SHARE;
           IF NOT FOUND THEN RETURN 'ThemeNotFound'; END IF;
         END IF;
         INSERT INTO project_theme_override(tenant, project, principal, built_in, owned)
           VALUES (in_tenant, in_project, in_principal, in_built_in, in_owned)
         ON CONFLICT (tenant, project, principal) DO UPDATE
           SET built_in = EXCLUDED.built_in, owned = EXCLUDED.owned;
         RETURN 'Chosen';
       END
     $$;


ALTER FUNCTION public.write_project_theme_override(in_tenant text, in_project text, in_principal text, in_built_in text, in_owned bigint) OWNER TO chuggy_boundary_owner;`,
  `CREATE FUNCTION public.write_theme_choice(in_principal text, in_built_in text, in_owned bigint) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
       BEGIN
         IF in_built_in IS NULL AND in_owned IS NULL THEN
           DELETE FROM theme_choice WHERE principal = in_principal;
           RETURN true;
         END IF;
         IF in_owned IS NOT NULL THEN
           PERFORM FROM owned_theme
             WHERE principal = in_principal AND theme = in_owned
             FOR KEY SHARE;
           IF NOT FOUND THEN RETURN false; END IF;
         END IF;
         INSERT INTO theme_choice(principal, built_in, owned)
           VALUES (in_principal, in_built_in, in_owned)
         ON CONFLICT (principal) DO UPDATE
           SET built_in = EXCLUDED.built_in, owned = EXCLUDED.owned;
         RETURN true;
       END
     $$;


ALTER FUNCTION public.write_theme_choice(in_principal text, in_built_in text, in_owned bigint) OWNER TO chuggy_boundary_owner;`,
];
