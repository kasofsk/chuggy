export const baselinePrivileges: readonly string[] = [
  `GRANT USAGE ON SCHEMA public TO chuggy_boundary_owner;
GRANT USAGE ON SCHEMA public TO chuggy_scheduler;
GRANT USAGE ON SCHEMA public TO chuggy_finalizer;
GRANT USAGE ON SCHEMA public TO chuggy_worker_plane;
GRANT USAGE ON SCHEMA public TO chuggy_pool_plane;
GRANT USAGE ON SCHEMA public TO chuggy_access_plane;
GRANT USAGE ON SCHEMA public TO chuggy_metrics_plane;
GRANT USAGE ON SCHEMA public TO chuggy_agreement_plane;`,
  `REVOKE ALL ON FUNCTION public.accept_dispatch_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text, in_key_version text, in_key_digest text, in_payload_digest text, in_retained_key_digests text[], in_retained_payload_digests text[], in_command text, in_ordinary_soft_limit bigint, in_hard_limit bigint, in_via_session text, in_via_token text, in_via_token_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.accept_dispatch_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text, in_key_version text, in_key_digest text, in_payload_digest text, in_retained_key_digests text[], in_retained_payload_digests text[], in_command text, in_ordinary_soft_limit bigint, in_hard_limit bigint, in_via_session text, in_via_token text, in_via_token_name text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.accept_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text, in_key_version text, in_key_digest text, in_payload_digest text, in_retained_key_digests text[], in_retained_payload_digests text[], in_command text, in_ordinary_soft_limit bigint, in_hard_limit bigint, in_via_session text, in_via_token text, in_via_token_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.accept_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text, in_key_version text, in_key_digest text, in_payload_digest text, in_retained_key_digests text[], in_retained_payload_digests text[], in_command text, in_ordinary_soft_limit bigint, in_hard_limit bigint, in_via_session text, in_via_token text, in_via_token_name text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.advance_thread_wake_cursor(in_sequence bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.advance_thread_wake_cursor(in_sequence bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.agent_account_credential_holds(in_principal text, in_agent text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.agent_account_credential_kept(in_principal text, in_agent text, in_credential text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.agent_account_credential_pause(in_principal text, in_agent text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.agent_account_credential_standing(in_principal text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.agent_account_credential_standing(in_principal text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.agent_account_named_credential_pauses(in_principal text, in_agent text, in_credentials text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.agent_account_named_credential_pauses(in_principal text, in_agent text, in_credentials text[]) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.agent_account_named_pause(in_principal text, in_agent text, in_credentials text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.agent_account_named_pause(in_principal text, in_agent text, in_credentials text[]) TO chuggy_pool_plane;
GRANT ALL ON FUNCTION public.agent_account_named_pause(in_principal text, in_agent text, in_credentials text[]) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.agent_account_pause(in_principal text, in_agent text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.agent_account_pause(in_principal text, in_agent text) TO chuggy_pool_plane;
GRANT ALL ON FUNCTION public.agent_account_pause(in_principal text, in_agent text) TO chuggy_api;
GRANT ALL ON FUNCTION public.agent_account_pause(in_principal text, in_agent text) TO chuggy_metrics_plane;`,
  `REVOKE ALL ON FUNCTION public.agent_account_pause_holding(in_principal text, in_agent text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.agent_account_session_paused(in_principal text, in_kind text, in_credentials text[]) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.agent_account_settings(in_principal text, in_agent text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.agent_account_standing(in_principal text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.agent_account_standing(in_principal text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.agent_session_is_written_once() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.answer_evaluation_approval(in_tenant text, in_project text, in_operation text, in_manifest text, in_completion text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.answer_evaluation_approval(in_tenant text, in_project text, in_operation text, in_manifest text, in_completion text, in_authority_subject text) TO chuggy_ticket_service;`,
  `REVOKE ALL ON FUNCTION public.answer_session_turn(in_secret_digest text, in_generation bigint, in_turn text, in_result text, in_batch_first bigint, in_batch_last bigint, in_model text, in_tokens bigint, in_cost_micros bigint, in_duration_ms bigint, in_tools text[], in_readings jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.answer_session_turn(in_secret_digest text, in_generation bigint, in_turn text, in_result text, in_batch_first bigint, in_batch_last bigint, in_model text, in_tokens bigint, in_cost_micros bigint, in_duration_ms bigint, in_tools text[], in_readings jsonb) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.append_project_change(in_tenant text, in_project text, in_kind text, in_resource text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.append_project_change(in_tenant text, in_project text, in_kind text, in_resource text) TO chuggy_scheduler;
GRANT ALL ON FUNCTION public.append_project_change(in_tenant text, in_project text, in_kind text, in_resource text) TO chuggy_ticket_service;`,
  `REVOKE ALL ON FUNCTION public.append_project_change(in_tenant text, in_project text, in_kind text, in_resource text, in_wake_reason text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.authenticate_session_bearer(in_secret_digest text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.authenticate_session_bearer(in_secret_digest text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.bind_project_repository(in_tenant text, in_project text, in_repository text, in_recovery_epoch text, in_operation text, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bind_project_repository(in_tenant text, in_project text, in_repository text, in_recovery_epoch text, in_operation text, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.bind_session_reference(in_secret_digest text, in_generation bigint, in_reference text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.bind_session_reference(in_secret_digest text, in_generation bigint, in_reference text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.cancel_pending_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.cancel_pending_operation(in_tenant text, in_project text, in_operation text, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.chat_host_session_assignments(in_tenant text, in_owner text, in_principal text, in_assignments text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.chat_host_session_assignments(in_tenant text, in_owner text, in_principal text, in_assignments text[]) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.chat_host_session_attempt_held(in_tenant text, in_owner text, in_principal text, in_assignment text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.chat_host_session_attempt_held(in_tenant text, in_owner text, in_principal text, in_assignment text) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.chat_host_session_attempt_holding(in_tenant text, in_owner text, in_principal text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.chat_host_session_images(in_tenant text, in_owner text, in_principal text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.chat_host_session_images(in_tenant text, in_owner text, in_principal text, in_max bigint) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.chat_host_sessions_awaiting_claim(in_tenant text, in_owner text, in_principal text, in_backoff_secs bigint, in_max bigint, in_member_scope boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.chat_host_sessions_awaiting_claim(in_tenant text, in_owner text, in_principal text, in_backoff_secs bigint, in_max bigint, in_member_scope boolean) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.chat_host_threads_closed(in_tenant text, in_owner text, in_principal text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.chat_host_threads_closed(in_tenant text, in_owner text, in_principal text, in_max bigint) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.choose_session_ticket_wakes(in_secret_digest text, in_generation bigint, in_thread text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.choose_session_ticket_wakes(in_secret_digest text, in_generation bigint, in_thread text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.claim_session_turn(in_secret_digest text, in_generation bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.claim_session_turn(in_secret_digest text, in_generation bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.close_agent_session(in_tenant text, in_project text, in_session text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.close_member_thread(in_tenant text, in_project text, in_session text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.close_member_thread(in_tenant text, in_project text, in_session text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.command_integer(value jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.command_reference(value jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.command_task_definition(definition jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.commit_permit_concludes_once() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.configuration_following_candidates(in_tenant text, in_project text, in_repository text, in_commit text, in_authority_subject text, in_after bigint, in_max integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.configuration_following_candidates(in_tenant text, in_project text, in_repository text, in_commit text, in_authority_subject text, in_after bigint, in_max integer) TO chuggy_configuration_importer;`,
  `REVOKE ALL ON FUNCTION public.create_configuration_revision(in_tenant text, in_project text, in_revision text, in_parent text, in_canonical text, in_digest text, in_kind text, in_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_configuration_revision(in_tenant text, in_project text, in_revision text, in_parent text, in_canonical text, in_digest text, in_kind text, in_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.create_draft(in_tenant text, in_project text, in_configuration text, in_configuration_digest text, in_expected_head bigint, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_origin_session text, in_finalization_kind text, in_finalization_policy text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_draft(in_tenant text, in_project text, in_configuration text, in_configuration_digest text, in_expected_head bigint, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_origin_session text, in_finalization_kind text, in_finalization_policy text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.create_draft_in_epic(in_tenant text, in_project text, in_configuration text, in_configuration_digest text, in_expected_head bigint, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_origin_session text, in_finalization_kind text, in_finalization_policy text, in_epic bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_draft_in_epic(in_tenant text, in_project text, in_configuration text, in_configuration_digest text, in_expected_head bigint, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_origin_session text, in_finalization_kind text, in_finalization_policy text, in_epic bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.create_owned_theme(in_principal text, in_document jsonb, in_themes_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_owned_theme(in_principal text, in_document jsonb, in_themes_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.create_project(in_tenant text, in_project text, in_name text, in_standing text, in_tenant_reserved boolean, in_operation text, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.create_project(in_tenant text, in_project text, in_name text, in_standing text, in_tenant_reserved boolean, in_operation text, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.decision_command_is_valid(command jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.decision_event_is_valid(event jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.decision_refusal_is_valid(code text, refusal text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.decision_refusal_is_valid(code text, refusal text) TO chuggy_ticket_service;`,
  `REVOKE ALL ON FUNCTION public.delete_draft(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_kind text, in_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_draft(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_kind text, in_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.delete_owned_theme(in_principal text, in_theme bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_owned_theme(in_principal text, in_theme bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.delete_unrun_project(in_tenant text, in_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_unrun_project(in_tenant text, in_project text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.delete_unrun_tenant(in_tenant text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.delete_unrun_tenant(in_tenant text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.durable_row_is_written_once() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.end_session_attempt(in_attempt text, in_generation bigint, in_evidence text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.end_session_attempt(in_attempt text, in_generation bigint, in_evidence text) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.end_unlisted_chat_host_session_attempts(in_tenant text, in_owner text, in_principal text, in_listed text[], in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.end_unlisted_chat_host_session_attempts(in_tenant text, in_owner text, in_principal text, in_listed text[], in_max bigint) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.enqueue_session_turn(in_tenant text, in_project text, in_session text, in_turn text, in_input_kind text, in_input text, in_route text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.enqueue_thread_message(in_tenant text, in_project text, in_principal text, in_session text, in_turn text, in_input text, in_route text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enqueue_thread_message(in_tenant text, in_project text, in_principal text, in_session text, in_turn text, in_input text, in_route text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.enqueue_thread_offer_reply(in_tenant text, in_project text, in_principal text, in_session text, in_turn text, in_input text, in_route text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.enqueue_thread_offer_reply(in_tenant text, in_project text, in_principal text, in_session text, in_turn text, in_input text, in_route text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.evaluation_approval_closes() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.evaluation_approval_left() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.evaluation_approval_opens() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.evaluation_stack_landings(in_tenant text, in_project text, in_repository text, in_target text, in_tip text, in_limit integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.evaluation_stack_landings(in_tenant text, in_project text, in_repository text, in_target text, in_tip text, in_limit integer) TO chuggy_finalizer;`,
  `REVOKE ALL ON FUNCTION public.execution_appends_a_change() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_attempt_agent_account(in_tenant text, in_project text, in_execution text, in_attempt text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_attempt_is_fenced() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_attempt_started(in_tenant text, in_project text, in_execution text, in_attempt text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.execution_attempt_started(in_tenant text, in_project text, in_execution text, in_attempt text) TO chuggy_pool_plane;
GRANT ALL ON FUNCTION public.execution_attempt_started(in_tenant text, in_project text, in_execution text, in_attempt text) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.execution_backlog(in_tenant text, in_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.execution_backlog(in_tenant text, in_project text) TO chuggy_api;
GRANT ALL ON FUNCTION public.execution_backlog(in_tenant text, in_project text) TO chuggy_ticket_service;`,
  `REVOKE ALL ON FUNCTION public.execution_between_stages(in_cluster text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.execution_between_stages(in_cluster text) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.execution_moves_legally() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_result_artifact_appends_a_change() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_result_is_immutable() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_result_reporter_is_unfenced() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_run_appends_a_change() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_run_evidence_is_immutable() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_run_is_written_once() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.execution_status_move_is_legal(before text, after text, requirement_named boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.execution_status_move_is_legal(before text, after text, requirement_named boolean) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.execution_ticket_registered(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.execution_ticket_registered(in_tenant text, in_project text, in_ticket bigint) TO chuggy_pool_plane;
GRANT ALL ON FUNCTION public.execution_ticket_registered(in_tenant text, in_project text, in_ticket bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.fail_session_turn(in_secret_digest text, in_generation bigint, in_turn text, in_failure text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fail_session_turn(in_secret_digest text, in_generation bigint, in_turn text, in_failure text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.fence_chat_host_attempts(in_tenant text, in_owner text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fence_chat_host_attempts(in_tenant text, in_owner text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.fence_old_epoch_session_attempts(in_epoch text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fence_old_epoch_session_attempts(in_epoch text, in_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.fence_personal_runner_attempts(in_tenant text, in_owner text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fence_personal_runner_attempts(in_tenant text, in_owner text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.fill_project_vacancy(in_tenant text, in_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.fill_project_vacancy(in_tenant text, in_project text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.finalization_change_proposal_is_written_once() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.finalization_reconciliation_concludes_once() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.follow_configuration_revision(in_tenant text, in_project text, in_ticket bigint, in_expected_revision bigint, in_configuration text, in_program text, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.follow_configuration_revision(in_tenant text, in_project text, in_ticket bigint, in_expected_revision bigint, in_configuration text, in_program text, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) TO chuggy_configuration_importer;`,
  `REVOKE ALL ON FUNCTION public.heartbeat_session_attempt(in_secret_digest text, in_generation bigint, in_lease_secs bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.heartbeat_session_attempt(in_secret_digest text, in_generation bigint, in_lease_secs bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.heartbeat_worker_attempt(in_secret_digest text, in_generation bigint, in_lease_secs bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.heartbeat_worker_attempt(in_secret_digest text, in_generation bigint, in_lease_secs bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.hide_member_thread(in_tenant text, in_project text, in_session text, in_hidden boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.hide_member_thread(in_tenant text, in_project text, in_session text, in_hidden boolean) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.import_repository_actions(in_tenant text, in_project text, in_expected_repository text, in_expected_recovery_epoch text, in_commit text, in_actions text[], in_names text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.import_repository_actions(in_tenant text, in_project text, in_expected_repository text, in_expected_recovery_epoch text, in_commit text, in_actions text[], in_names text[]) TO chuggy_configuration_importer;`,
  `REVOKE ALL ON FUNCTION public.import_repository_configuration(in_tenant text, in_project text, in_expected_repository text, in_expected_recovery_epoch text, in_revision text, in_canonical text, in_digest text, in_commit text, in_path text, in_name text, in_workload_paths text, in_kind text, in_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.import_repository_configuration(in_tenant text, in_project text, in_expected_repository text, in_expected_recovery_epoch text, in_revision text, in_canonical text, in_digest text, in_commit text, in_path text, in_name text, in_workload_paths text, in_kind text, in_subject text) TO chuggy_api;
GRANT ALL ON FUNCTION public.import_repository_configuration(in_tenant text, in_project text, in_expected_repository text, in_expected_recovery_epoch text, in_revision text, in_canonical text, in_digest text, in_commit text, in_path text, in_name text, in_workload_paths text, in_kind text, in_subject text) TO chuggy_configuration_importer;`,
  `REVOKE ALL ON FUNCTION public.journal_entry_is_an_event() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.legacy_event(command text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.list_project_connector_changes(in_tenant text, in_project text, in_before bigint, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.list_project_connector_changes(in_tenant text, in_project text, in_before bigint, in_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.list_project_connectors(in_tenant text, in_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.list_project_connectors(in_tenant text, in_project text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.list_project_repository_bindings(in_tenant text, in_project text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.list_project_repository_bindings(in_tenant text, in_project text, in_max bigint) TO chuggy_api;
GRANT ALL ON FUNCTION public.list_project_repository_bindings(in_tenant text, in_project text, in_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.list_repository_bindings(in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.list_repository_bindings(in_max bigint) TO chuggy_configuration_importer;`,
  `REVOKE ALL ON FUNCTION public.list_session_store_streams(in_tenant text, in_project text, in_session text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.list_session_store_streams(in_tenant text, in_project text, in_session text, in_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.list_session_streams(in_secret_digest text, in_generation bigint, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.list_session_streams(in_secret_digest text, in_generation bigint, in_max bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.lose_session_attempt(in_secret_digest text, in_generation bigint, in_evidence text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.lose_session_attempt(in_secret_digest text, in_generation bigint, in_evidence text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.lose_worker_attempt(in_secret_digest text, in_generation bigint, in_evidence text, in_credential text, in_reason text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.lose_worker_attempt(in_secret_digest text, in_generation bigint, in_evidence text, in_credential text, in_reason text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.materialize_legacy_execution_requirement() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.member_scope_project(in_principal text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.member_thread_limit(in_tenant text, in_project text, in_principal text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.member_thread_limit(in_tenant text, in_project text, in_principal text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.native_action_appends_a_change() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.native_action_resolution_pairs_with_its_kind() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.open_agent_session(in_tenant text, in_project text, in_session text, in_kind text, in_principal text, in_parent text, in_capabilities text[], in_credential_slot text, in_system_prompt text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.open_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_project text, in_session text, in_capabilities text[], in_agent_reference text, in_attempt text, in_assignment text, in_bearer text, in_secret_digest text, in_lease_secs bigint, in_backoff_secs bigint, in_held_max bigint, in_invocation jsonb, in_image text, in_launch jsonb, in_idle_secs bigint, in_host_capabilities text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.open_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_project text, in_session text, in_capabilities text[], in_agent_reference text, in_attempt text, in_assignment text, in_bearer text, in_secret_digest text, in_lease_secs bigint, in_backoff_secs bigint, in_held_max bigint, in_invocation jsonb, in_image text, in_launch jsonb, in_idle_secs bigint, in_host_capabilities text[]) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.open_member_thread(in_tenant text, in_project text, in_principal text, in_session text, in_key text, in_credential_slot text, in_system_prompt text, in_model text, in_effort text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.open_member_thread(in_tenant text, in_project text, in_principal text, in_session text, in_key text, in_credential_slot text, in_system_prompt text, in_model text, in_effort text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.open_session_attempt(in_tenant text, in_project text, in_session text, in_epoch text, in_attempt text, in_bearer text, in_secret_digest text, in_lease_secs bigint, in_backoff_secs bigint, in_account_max bigint, in_cluster_max bigint, in_invocation jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.open_session_attempt(in_tenant text, in_project text, in_session text, in_epoch text, in_attempt text, in_bearer text, in_secret_digest text, in_lease_secs bigint, in_backoff_secs bigint, in_account_max bigint, in_cluster_max bigint, in_invocation jsonb) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.open_unscoped_thread(in_tenant text, in_principal text, in_session text, in_key text, in_credential_slot text, in_system_prompt text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.open_unscoped_thread(in_tenant text, in_principal text, in_session text, in_key text, in_credential_slot text, in_system_prompt text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.owned_themes(in_principal text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.owned_themes(in_principal text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.place_session_attempt(in_attempt text, in_generation bigint, in_placement text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.place_session_attempt(in_attempt text, in_generation bigint, in_placement text) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.pool_session_assignments(in_tenant text, in_project text, in_pool text, in_principal text, in_assignments text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.pool_session_assignments(in_tenant text, in_project text, in_pool text, in_principal text, in_assignments text[]) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.press_agent_account(in_principal text, in_agent text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.press_agent_account(in_principal text, in_agent text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.project_active_work(in_tenant text, in_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.project_active_work(in_tenant text, in_project text) TO chuggy_api;
GRANT ALL ON FUNCTION public.project_active_work(in_tenant text, in_project text) TO chuggy_ticket_service;`,
  `REVOKE ALL ON FUNCTION public.project_capacity_account(in_tenant text, in_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.project_capacity_account(in_tenant text, in_project text) TO chuggy_ticket_service;
GRANT ALL ON FUNCTION public.project_capacity_account(in_tenant text, in_project text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.project_change_retains(in_cursor bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.project_change_retains(in_cursor bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.project_deletion_holds(in_tenant text, in_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.project_deletion_holds(in_tenant text, in_project text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.project_draws_a_capacity_account() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.project_landing_queue_candidates(in_tenant text, in_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.project_landing_queue_candidates(in_tenant text, in_project text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.project_notification_appends_a_change() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.project_vacated(in_tenant text, in_project text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.project_vacated(in_tenant text, in_project text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.public_ticket_command_is_valid(command jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.publish_project_notification(in_tenant text, in_project text, in_kind text, in_resource text, in_project_seq bigint, in_authoring_version bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.publish_project_notification(in_tenant text, in_project text, in_kind text, in_resource text, in_project_seq bigint, in_authoring_version bigint) TO chuggy_ticket_service;`,
  `REVOKE ALL ON FUNCTION public.publish_session_live(in_tenant text, in_project text, in_session text, in_turn text, in_payloads text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.publish_session_live(in_tenant text, in_project text, in_session text, in_turn text, in_payloads text[]) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.rate_limited_tickets(in_losses_max bigint, in_rate_limits_max bigint, in_tickets_max integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rate_limited_tickets(in_losses_max bigint, in_rate_limits_max bigint, in_tickets_max integer) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.read_member_threads(in_tenant text, in_principal text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_member_threads(in_tenant text, in_principal text, in_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_project_connector(in_tenant text, in_project text, in_name text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_project_connector(in_tenant text, in_project text, in_name text) TO chuggy_api;
GRANT ALL ON FUNCTION public.read_project_connector(in_tenant text, in_project text, in_name text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.read_project_drafts(in_tenant text, in_project text, in_after bigint, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_project_drafts(in_tenant text, in_project text, in_after bigint, in_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_project_repository_binding(in_tenant text, in_project text, in_repository text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_project_repository_binding(in_tenant text, in_project text, in_repository text) TO chuggy_api;
GRANT ALL ON FUNCTION public.read_project_repository_binding(in_tenant text, in_project text, in_repository text) TO chuggy_ticket_service;
GRANT ALL ON FUNCTION public.read_project_repository_binding(in_tenant text, in_project text, in_repository text) TO chuggy_scheduler;
GRANT ALL ON FUNCTION public.read_project_repository_binding(in_tenant text, in_project text, in_repository text) TO chuggy_configuration_importer;
GRANT ALL ON FUNCTION public.read_project_repository_binding(in_tenant text, in_project text, in_repository text) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.read_project_repository_landing(in_tenant text, in_project text, in_repository text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_project_repository_landing(in_tenant text, in_project text, in_repository text) TO chuggy_api;
GRANT ALL ON FUNCTION public.read_project_repository_landing(in_tenant text, in_project text, in_repository text) TO chuggy_worker_plane;
GRANT ALL ON FUNCTION public.read_project_repository_landing(in_tenant text, in_project text, in_repository text) TO chuggy_finalizer;`,
  `REVOKE ALL ON FUNCTION public.read_project_theme_override(in_tenant text, in_project text, in_principal text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_project_theme_override(in_tenant text, in_project text, in_principal text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_project_threads(in_tenant text, in_project text, in_reader text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_project_threads(in_tenant text, in_project text, in_reader text, in_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_session_attempt(in_secret_digest text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_session_attempt(in_secret_digest text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.read_session_context(in_tenant text, in_project text, in_session text, in_after bigint, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_session_context(in_tenant text, in_project text, in_session text, in_after bigint, in_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_session_opening(in_tenant text, in_project text, in_session text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_session_opening(in_tenant text, in_project text, in_session text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_session_store(in_secret_digest text, in_generation bigint, in_stream text, in_after bigint, in_limit bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_session_store(in_secret_digest text, in_generation bigint, in_stream text, in_after bigint, in_limit bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.read_session_store_batches(in_tenant text, in_project text, in_session text, in_stream text, in_after bigint, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_session_store_batches(in_tenant text, in_project text, in_session text, in_stream text, in_after bigint, in_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_session_task(in_secret_digest text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_session_task(in_secret_digest text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.read_session_ticket_wakes(in_secret_digest text, in_generation bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_session_ticket_wakes(in_secret_digest text, in_generation bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.read_theme_choice(in_principal text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_theme_choice(in_principal text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_thread_standing(in_tenant text, in_project text, in_session text, in_before bigint, in_turns_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_thread_standing(in_tenant text, in_project text, in_session text, in_before bigint, in_turns_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_ticket_evaluation_stacks(in_tenant text, in_project text, in_ticket bigint, in_count integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_ticket_evaluation_stacks(in_tenant text, in_project text, in_ticket bigint, in_count integer) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_ticket_landed_commit(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_ticket_landed_commit(in_tenant text, in_project text, in_ticket bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_ticket_landings(in_tenant text, in_project text, in_ticket bigint, in_count integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_ticket_landings(in_tenant text, in_project text, in_ticket bigint, in_count integer) TO chuggy_api;
GRANT ALL ON FUNCTION public.read_ticket_landings(in_tenant text, in_project text, in_ticket bigint, in_count integer) TO chuggy_ticket_service;
GRANT ALL ON FUNCTION public.read_ticket_landings(in_tenant text, in_project text, in_ticket bigint, in_count integer) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.read_ticket_proposed_landing(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_ticket_proposed_landing(in_tenant text, in_project text, in_ticket bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.read_worker_attempt(in_secret_digest text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_worker_attempt(in_secret_digest text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.read_worker_task(in_secret_digest text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_worker_task(in_secret_digest text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.read_worker_task_workload(in_secret_digest text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.read_worker_task_workload(in_secret_digest text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.reap_idle_session_attempts(in_epoch text, in_idle_secs bigint, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reap_idle_session_attempts(in_epoch text, in_idle_secs bigint, in_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.reap_lapsed_session_attempts(in_epoch text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reap_lapsed_session_attempts(in_epoch text, in_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.record_action_observation(in_tenant text, in_project text, in_action text, in_commit text, in_outcome text, in_observed_at timestamp with time zone, in_reporter text, in_detail text, in_link text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_action_observation(in_tenant text, in_project text, in_action text, in_commit text, in_outcome text, in_observed_at timestamp with time zone, in_reporter text, in_detail text, in_link text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.record_finalization_hold(in_tenant text, in_project text, in_request text, in_kind text, in_claim_owner text, in_claim_generation bigint, in_request_generation bigint, in_recovery_epoch text, in_paths text[], in_paths_truncated boolean, in_failed_checks text[], in_failed_checks_truncated boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_finalization_hold(in_tenant text, in_project text, in_request text, in_kind text, in_claim_owner text, in_claim_generation bigint, in_request_generation bigint, in_recovery_epoch text, in_paths text[], in_paths_truncated boolean, in_failed_checks text[], in_failed_checks_truncated boolean) TO chuggy_finalizer;`,
  `REVOKE ALL ON FUNCTION public.record_forge_installation(in_forge text, in_app text, in_account text, in_account_kind text, in_installation_id text, in_tenant text, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_forge_installation(in_forge text, in_app text, in_account text, in_account_kind text, in_installation_id text, in_tenant text, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.record_project_creation_grants(in_operation text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_project_creation_grants(in_operation text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.record_repository_configuration_import(in_tenant text, in_project text, in_repository text, in_commit text, in_result text, in_absent text, in_refusals jsonb, in_refusal_count integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_repository_configuration_import(in_tenant text, in_project text, in_repository text, in_commit text, in_result text, in_absent text, in_refusals jsonb, in_refusal_count integer) TO chuggy_api;
GRANT ALL ON FUNCTION public.record_repository_configuration_import(in_tenant text, in_project text, in_repository text, in_commit text, in_result text, in_absent text, in_refusals jsonb, in_refusal_count integer) TO chuggy_configuration_importer;`,
  `REVOKE ALL ON FUNCTION public.record_session_store_batch(in_secret_digest text, in_generation bigint, in_stream text, in_batch bigint, in_digest text, in_bytes bigint, in_events bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_session_store_batch(in_secret_digest text, in_generation bigint, in_stream text, in_batch bigint, in_digest text, in_bytes bigint, in_events bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.record_worker_run_configuration(in_secret_digest text, in_generation bigint, in_path text, in_digest text, in_bytes bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_worker_run_configuration(in_secret_digest text, in_generation bigint, in_path text, in_digest text, in_bytes bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.record_worker_run_context(in_secret_digest text, in_generation bigint, in_readings jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_worker_run_context(in_secret_digest text, in_generation bigint, in_readings jsonb) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.record_worker_run_limit(in_secret_digest text, in_generation bigint, in_window text, in_resets_at bigint, in_credential text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_worker_run_limit(in_secret_digest text, in_generation bigint, in_window text, in_resets_at bigint, in_credential text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.record_worker_run_total(in_secret_digest text, in_generation bigint, in_turns bigint, in_duration_ms bigint, in_duration_api_ms bigint, in_tokens_input bigint, in_tokens_output bigint, in_tokens_cache_creation bigint, in_tokens_cache_read bigint, in_cost_usd_micros bigint, in_cost_basis text, in_permission_denials bigint, in_result_subtype text, in_stop_reason text, in_models jsonb, in_credential text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_worker_run_total(in_secret_digest text, in_generation bigint, in_turns bigint, in_duration_ms bigint, in_duration_api_ms bigint, in_tokens_input bigint, in_tokens_output bigint, in_tokens_cache_creation bigint, in_tokens_cache_read bigint, in_cost_usd_micros bigint, in_cost_basis text, in_permission_denials bigint, in_result_subtype text, in_stop_reason text, in_models jsonb, in_credential text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.record_worker_run_transcript_batch(in_secret_digest text, in_generation bigint, in_batch bigint, in_path text, in_digest text, in_bytes bigint, in_events bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_worker_run_transcript_batch(in_secret_digest text, in_generation bigint, in_batch bigint, in_path text, in_digest text, in_bytes bigint, in_events bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.record_worker_run_turns(in_secret_digest text, in_generation bigint, in_turns jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_worker_run_turns(in_secret_digest text, in_generation bigint, in_turns jsonb) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.record_worker_run_usage(in_secret_digest text, in_generation bigint, in_usage jsonb, in_credential text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.record_worker_run_usage(in_secret_digest text, in_generation bigint, in_usage jsonb, in_credential text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.refuse_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text, in_evidence text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.refuse_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text, in_evidence text) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.release_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.release_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.release_draft_fenced(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_digest text, in_commit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.release_draft_fenced(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_digest text, in_commit boolean) TO chuggy_ticket_service;`,
  `REVOKE ALL ON FUNCTION public.release_personal_execution_assignment(in_tenant text, in_owner text, in_principal text, in_assignment text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.release_personal_execution_assignment(in_tenant text, in_owner text, in_principal text, in_assignment text) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.release_session_attempt_turns(in_tenant text, in_project text, in_session text, in_attempt text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.released_ticket_is_valid(value jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.remove_project_connector(in_tenant text, in_project text, in_name text, in_expected_revision bigint, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.remove_project_connector(in_tenant text, in_project text, in_name text, in_expected_revision bigint, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.rename_member_thread(in_tenant text, in_project text, in_session text, in_title text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.rename_member_thread(in_tenant text, in_project text, in_session text, in_title text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.renew_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text, in_lease_secs bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.renew_chat_host_session_attempt(in_tenant text, in_owner text, in_principal text, in_assignment text, in_lease_secs bigint) TO chuggy_pool_plane;`,
  `REVOKE ALL ON FUNCTION public.report_session_standing(in_secret_digest text, in_generation bigint, in_standing boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.report_session_standing(in_secret_digest text, in_generation bigint, in_standing boolean) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.reserve_worker_artifact(in_secret_digest text, in_path text, in_digest text, in_bytes bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.reserve_worker_artifact(in_secret_digest text, in_path text, in_digest text, in_bytes bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.result_digest_fold(in_digest text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.retire_agent_account_credential(in_principal text, in_agent text, in_credential text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.retire_agent_account_credential(in_principal text, in_agent text, in_credential text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.retire_project_repository(in_tenant text, in_project text, in_repository text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.retire_project_repository(in_tenant text, in_project text, in_repository text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.revise_draft(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_finalization_kind text, in_finalization_policy text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.revise_draft(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_authoring text, in_title text, in_intent text, in_links text[], in_images text[], in_checks text[], in_branch text, in_finalization_mode text, in_finalization_target text, in_repository text, in_overrides text, in_selection text, in_kind text, in_subject text, in_finalization_kind text, in_finalization_policy text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.runner_lost_tickets(in_losses_max bigint, in_tickets_max integer) FROM PUBLIC;
GRANT ALL ON FUNCTION public.runner_lost_tickets(in_losses_max bigint, in_tickets_max integer) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.save_epic(in_tenant text, in_project text, in_kind text, in_epic bigint, in_expected bigint, in_title text, in_summary text, in_description text, in_visibility text, in_tickets bigint[], in_actor_kind text, in_actor_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.save_epic(in_tenant text, in_project text, in_kind text, in_epic bigint, in_expected bigint, in_title text, in_summary text, in_description text, in_visibility text, in_tickets bigint[], in_actor_kind text, in_actor_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.session_attempt_binding(in_secret_digest text, in_generation bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_attempt_binding(in_secret_digest text, in_generation bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.session_attempt_cleanup_completed(in_attempt text, in_generation bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_attempt_cleanup_completed(in_attempt text, in_generation bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.session_attempt_is_fenced() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.session_attempt_turn_failure(in_attempt text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_attempt_turn_failure(in_attempt text) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.session_attempts_awaiting_cleanup(in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_attempts_awaiting_cleanup(in_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.session_attempts_awaiting_observation(in_epoch text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_attempts_awaiting_observation(in_epoch text, in_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.session_bearer_turn_failure(in_secret_digest text, in_generation bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_bearer_turn_failure(in_secret_digest text, in_generation bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.session_route(in_tenant text, in_project text, in_kind text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_route(in_tenant text, in_project text, in_kind text) TO chuggy_api;
GRANT ALL ON FUNCTION public.session_route(in_tenant text, in_project text, in_kind text) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.session_runner_standing(in_tenant text, in_project text, in_member text, in_polled_secs_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_runner_standing(in_tenant text, in_project text, in_member text, in_polled_secs_max bigint) TO chuggy_api;
GRANT ALL ON FUNCTION public.session_runner_standing(in_tenant text, in_project text, in_member text, in_polled_secs_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.session_state_appends_a_change() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.session_store_batch_appends_a_change() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.session_store_is_immutable() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.session_turn_appends_a_change() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.session_turn_claimable_since(in_tenant text, in_project text, in_session text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.session_turn_context_is_immutable() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.session_turn_release_stamped() FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.session_turn_stopped(in_secret_digest text, in_generation bigint, in_turn text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.session_turn_stopped(in_secret_digest text, in_generation bigint, in_turn text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.session_waiting_route(in_tenant text, in_project text, in_session text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.sessions_awaiting_placement(in_epoch text, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sessions_awaiting_placement(in_epoch text, in_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.set_member_thread_limit(in_tenant text, in_project text, in_principal text, in_threads_max bigint, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_member_thread_limit(in_tenant text, in_project text, in_principal text, in_threads_max bigint, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.set_project_execution_placement(in_tenant text, in_project text, in_work text, in_evaluation text, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_project_execution_placement(in_tenant text, in_project text, in_work text, in_evaluation text, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.set_project_image(in_tenant text, in_project text, in_role text, in_artifact text, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_project_image(in_tenant text, in_project text, in_role text, in_artifact text, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.set_project_repository_landing(in_tenant text, in_project text, in_repository text, in_expected_kind text, in_expected_mode text, in_expected_policy text, in_kind text, in_mode text, in_policy text, in_expected_pipelines_writable boolean, in_pipelines_writable boolean, in_expected_pipelines_runnable boolean, in_pipelines_runnable boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_project_repository_landing(in_tenant text, in_project text, in_repository text, in_expected_kind text, in_expected_mode text, in_expected_policy text, in_kind text, in_mode text, in_policy text, in_expected_pipelines_writable boolean, in_pipelines_writable boolean, in_expected_pipelines_runnable boolean, in_pipelines_runnable boolean) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.set_project_session_placement(in_tenant text, in_project text, in_thread text, in_lead text, in_lead_offering text, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_project_session_placement(in_tenant text, in_project text, in_thread text, in_lead text, in_lead_offering text, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.set_project_theme(in_tenant text, in_project text, in_document jsonb, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.set_project_theme(in_tenant text, in_project text, in_document jsonb, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.set_session_capabilities(in_tenant text, in_project text, in_session text, in_capabilities text[]) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.stop_thread_turn(in_tenant text, in_project text, in_principal text, in_session text, in_turn text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.stop_thread_turn(in_tenant text, in_project text, in_principal text, in_session text, in_turn text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.store_worker_result_report(in_secret_digest text, in_manifest text, in_report text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.store_worker_result_report(in_secret_digest text, in_manifest text, in_report text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.submit_finalization_result(in_tenant text, in_project text, in_request text, in_attempt text, in_outcome text, in_failure_kind text, in_request_generation bigint, in_recovery_epoch text, in_operation text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.submit_finalization_result(in_tenant text, in_project text, in_request text, in_attempt text, in_outcome text, in_failure_kind text, in_request_generation bigint, in_recovery_epoch text, in_operation text, in_authority_subject text) TO chuggy_finalizer;`,
  `REVOKE ALL ON FUNCTION public.submit_rate_limit_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.submit_rate_limit_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.submit_runner_loss_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.submit_runner_loss_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_operation text, in_authority_subject text, in_ordinary_soft_limit bigint, in_hard_limit bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.submit_stack_invalidation(in_tenant text, in_project text, in_ticket bigint, in_work_cycle bigint, in_recovery_epoch text, in_operation text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.submit_stack_invalidation(in_tenant text, in_project text, in_ticket bigint, in_work_cycle bigint, in_recovery_epoch text, in_operation text, in_authority_subject text) TO chuggy_finalizer;`,
  `REVOKE ALL ON FUNCTION public.submit_task_completion(in_tenant text, in_project text, in_execution text, in_ticket bigint, in_task bigint, in_source_effect integer, in_outcome text, in_manifest text, in_manifest_digest text, in_reason text, in_operation text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.submit_task_completion(in_tenant text, in_project text, in_execution text, in_ticket bigint, in_task bigint, in_source_effect integer, in_outcome text, in_manifest text, in_manifest_digest text, in_reason text, in_operation text, in_authority_subject text) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_operation text) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_source jsonb, in_operation text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_source jsonb, in_operation text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_source jsonb, in_operation text, in_evaluated_tree text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.submit_worker_result(in_secret_digest text, in_generation bigint, in_manifest text, in_schema integer, in_digest text, in_verdict text, in_artifacts jsonb, in_source jsonb, in_operation text, in_evaluated_tree text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.sweep_project_change(in_limit bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.sweep_project_change(in_limit bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.take_ticket(in_tenant text, in_project text, in_ticket bigint, in_kind text, in_actor_kind text, in_actor_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.take_ticket(in_tenant text, in_project text, in_ticket bigint, in_kind text, in_actor_kind text, in_actor_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.task_identity_is_valid(task jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.task_report_is_valid(report jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.tenant_deletion_holds(in_tenant text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.tenant_deletion_holds(in_tenant text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.thread_chat_host_capabilities(in_tenant text, in_project text, in_session text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.thread_chat_host_capabilities(in_tenant text, in_project text, in_session text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.thread_job_wake_view(in_secret_digest text, in_generation bigint, in_polled_secs_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.thread_job_wake_view(in_secret_digest text, in_generation bigint, in_polled_secs_max bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.thread_jobs_standing(in_tenant text, in_project text, in_session text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.thread_jobs_standing(in_tenant text, in_project text, in_session text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.thread_ticket_wakes(in_tenant text, in_project text, in_session text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.thread_ticket_wakes(in_tenant text, in_project text, in_session text) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.thread_wake_candidates(in_after bigint, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.thread_wake_candidates(in_after bigint, in_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.ticket_command_is_valid(command jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.ticket_cycle_beneath_landed(in_tenant text, in_project text, in_ticket bigint, in_work_cycle bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_cycle_beneath_landed(in_tenant text, in_project text, in_ticket bigint, in_work_cycle bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.ticket_finalization_rank(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_finalization_rank(in_tenant text, in_project text, in_ticket bigint) TO chuggy_finalizer;`,
  `REVOKE ALL ON FUNCTION public.ticket_owner(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_owner(in_tenant text, in_project text, in_ticket bigint) TO chuggy_api;
GRANT ALL ON FUNCTION public.ticket_owner(in_tenant text, in_project text, in_ticket bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.ticket_rate_limit_resumable(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.ticket_run_step_failure(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_run_step_failure(in_tenant text, in_project text, in_ticket bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.ticket_runner_loss(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_runner_loss(in_tenant text, in_project text, in_ticket bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.ticket_stacked_failures(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_stacked_failures(in_tenant text, in_project text, in_ticket bigint) TO chuggy_finalizer;`,
  `REVOKE ALL ON FUNCTION public.ticket_taker(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_taker(in_tenant text, in_project text, in_ticket bigint) TO chuggy_api;
GRANT ALL ON FUNCTION public.ticket_taker(in_tenant text, in_project text, in_ticket bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.ticket_updated_dependencies(in_tenant text, in_project text, in_ticket bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_updated_dependencies(in_tenant text, in_project text, in_ticket bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.ticket_usage_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.ticket_usage_resume(in_tenant text, in_project text, in_ticket bigint, in_losses_max bigint, in_rate_limits_max bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.turn_off_agent_account_credential(in_principal text, in_agent text, in_credential text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.turn_off_agent_account_credential(in_principal text, in_agent text, in_credential text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.turn_on_agent_account_credential(in_principal text, in_agent text, in_credential text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.turn_on_agent_account_credential(in_principal text, in_agent text, in_credential text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.update_draft_fenced(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_digest text, in_commit boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.update_draft_fenced(in_tenant text, in_project text, in_ticket bigint, in_expected bigint, in_configuration text, in_digest text, in_commit boolean) TO chuggy_ticket_service;`,
  `REVOKE ALL ON FUNCTION public.update_selector_project_thread_settings(in_tenant text, in_project text, expected_revision bigint, new_north_star text, new_thread_standing_rules text, new_thread_model text, new_thread_effort text, in_administrator_kind text, in_administrator_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.update_selector_project_thread_settings(in_tenant text, in_project text, expected_revision bigint, new_north_star text, new_thread_standing_rules text, new_thread_model text, new_thread_effort text, in_administrator_kind text, in_administrator_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.validated_task_result_is_valid(result jsonb) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.wake_member_thread(in_tenant text, in_project text, in_session text, in_turn text, in_input text, in_route text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.wake_member_thread(in_tenant text, in_project text, in_session text, in_turn text, in_input text, in_route text) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.wake_thread_job(in_secret_digest text, in_generation bigint, in_turn text, in_input text, in_route text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.wake_thread_job(in_secret_digest text, in_generation bigint, in_turn text, in_input text, in_route text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.withdraw_session_attempt(in_secret_digest text, in_generation bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.withdraw_session_attempt(in_secret_digest text, in_generation bigint) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.withdraw_unserved_pool_turns(in_epoch text, in_dwell_secs bigint, in_max bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.withdraw_unserved_pool_turns(in_epoch text, in_dwell_secs bigint, in_max bigint) TO chuggy_scheduler;`,
  `REVOKE ALL ON FUNCTION public.withdraw_worker_attempt(in_secret_digest text, in_generation bigint, in_evidence text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.withdraw_worker_attempt(in_secret_digest text, in_generation bigint, in_evidence text) TO chuggy_worker_plane;`,
  `REVOKE ALL ON FUNCTION public.worker_pool_agent_offered(in_agent text, in_capabilities text[], in_agents_advertised boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.worker_pool_agent_offered(in_agent text, in_capabilities text[], in_agents_advertised boolean) TO chuggy_pool_plane;
GRANT ALL ON FUNCTION public.worker_pool_agent_offered(in_agent text, in_capabilities text[], in_agents_advertised boolean) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.worker_pool_inventory_matches(in_requirement jsonb, in_capabilities text[]) FROM PUBLIC;
GRANT ALL ON FUNCTION public.worker_pool_inventory_matches(in_requirement jsonb, in_capabilities text[]) TO chuggy_pool_plane;
GRANT ALL ON FUNCTION public.worker_pool_inventory_matches(in_requirement jsonb, in_capabilities text[]) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.worker_run_binding(in_secret_digest text, in_generation bigint) FROM PUBLIC;`,
  `REVOKE ALL ON FUNCTION public.write_agent_account_setting(in_principal text, in_agent text, in_five_hour_percent smallint, in_seven_day_percent smallint, in_pauses_threads boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.write_agent_account_setting(in_principal text, in_agent text, in_five_hour_percent smallint, in_seven_day_percent smallint, in_pauses_threads boolean) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.write_owned_theme(in_principal text, in_theme bigint, in_document jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION public.write_owned_theme(in_principal text, in_theme bigint, in_document jsonb) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.write_project_connector(in_tenant text, in_project text, in_name text, in_kind text, in_settings jsonb, in_expected_revision bigint, in_authority_kind text, in_authority_subject text) FROM PUBLIC;
GRANT ALL ON FUNCTION public.write_project_connector(in_tenant text, in_project text, in_name text, in_kind text, in_settings jsonb, in_expected_revision bigint, in_authority_kind text, in_authority_subject text) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.write_project_theme_override(in_tenant text, in_project text, in_principal text, in_built_in text, in_owned bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.write_project_theme_override(in_tenant text, in_project text, in_principal text, in_built_in text, in_owned bigint) TO chuggy_api;`,
  `REVOKE ALL ON FUNCTION public.write_theme_choice(in_principal text, in_built_in text, in_owned bigint) FROM PUBLIC;
GRANT ALL ON FUNCTION public.write_theme_choice(in_principal text, in_built_in text, in_owned bigint) TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.access_token TO chuggy_api;
GRANT SELECT,DELETE ON TABLE public.access_token TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.action_observation TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.action_observation TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.action_observation TO chuggy_boundary_owner;`,
  `GRANT SELECT(project) ON TABLE public.action_observation TO chuggy_api;
GRANT SELECT(project) ON TABLE public.action_observation TO chuggy_boundary_owner;`,
  `GRANT SELECT(action) ON TABLE public.action_observation TO chuggy_api;`,
  `GRANT SELECT(ordinal) ON TABLE public.action_observation TO chuggy_api;`,
  `GRANT SELECT(repository_commit) ON TABLE public.action_observation TO chuggy_api;`,
  `GRANT SELECT(outcome) ON TABLE public.action_observation TO chuggy_api;`,
  `GRANT SELECT(observed_at) ON TABLE public.action_observation TO chuggy_api;`,
  `GRANT SELECT(received_at) ON TABLE public.action_observation TO chuggy_api;`,
  `GRANT SELECT(detail) ON TABLE public.action_observation TO chuggy_api;`,
  `GRANT SELECT(link) ON TABLE public.action_observation TO chuggy_api;`,
  `GRANT SELECT,INSERT,UPDATE ON TABLE public.admitted_worker TO chuggy_scheduler;
GRANT SELECT ON TABLE public.admitted_worker TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.agent_account_credential_off TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.agent_account_limit TO chuggy_boundary_owner;`,
  `GRANT SELECT(principal) ON TABLE public.agent_account_limit TO chuggy_metrics_plane;`,
  `GRANT SELECT(agent) ON TABLE public.agent_account_limit TO chuggy_metrics_plane;`,
  `GRANT SELECT,INSERT,UPDATE ON TABLE public.agent_account_press TO chuggy_boundary_owner;`,
  `GRANT SELECT(principal) ON TABLE public.agent_account_press TO chuggy_pool_plane;`,
  `GRANT SELECT(agent) ON TABLE public.agent_account_press TO chuggy_pool_plane;`,
  `GRANT SELECT(spent_at),UPDATE(spent_at) ON TABLE public.agent_account_press TO chuggy_pool_plane;`,
  `GRANT SELECT,INSERT,UPDATE ON TABLE public.agent_account_setting TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.agent_account_usage TO chuggy_boundary_owner;`,
  `GRANT SELECT(principal) ON TABLE public.agent_account_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(agent) ON TABLE public.agent_account_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT,INSERT ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.agent_session TO chuggy_metrics_plane;
GRANT SELECT(tenant) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT SELECT(project) ON TABLE public.agent_session TO chuggy_metrics_plane;
GRANT SELECT(project) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT SELECT(session) ON TABLE public.agent_session TO chuggy_metrics_plane;`,
  `GRANT SELECT(kind) ON TABLE public.agent_session TO chuggy_metrics_plane;`,
  `GRANT SELECT(principal) ON TABLE public.agent_session TO chuggy_metrics_plane;`,
  `GRANT UPDATE(agent_reference) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT UPDATE(capabilities) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT UPDATE(state) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT UPDATE(turn_next) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT UPDATE(attempt_next) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT UPDATE(closed_at) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT UPDATE(system_prompt) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT UPDATE(member_title) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT UPDATE(hidden_at) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT SELECT(scope) ON TABLE public.agent_session TO chuggy_metrics_plane;`,
  `GRANT UPDATE(standing) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT UPDATE(ticket_wakes) ON TABLE public.agent_session TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.capacity_account TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.capacity_account TO chuggy_scheduler;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.chat_host TO chuggy_api;`,
  `GRANT SELECT(tenant) ON TABLE public.chat_host TO chuggy_pool_plane;
GRANT SELECT(tenant) ON TABLE public.chat_host TO chuggy_boundary_owner;`,
  `GRANT SELECT(owner) ON TABLE public.chat_host TO chuggy_pool_plane;
GRANT SELECT(owner) ON TABLE public.chat_host TO chuggy_boundary_owner;`,
  `GRANT SELECT(principal) ON TABLE public.chat_host TO chuggy_pool_plane;
GRANT SELECT(principal) ON TABLE public.chat_host TO chuggy_boundary_owner;`,
  `GRANT UPDATE(last_polled_at) ON TABLE public.chat_host TO chuggy_pool_plane;
GRANT SELECT(last_polled_at) ON TABLE public.chat_host TO chuggy_boundary_owner;`,
  `GRANT SELECT(runner_package),UPDATE(runner_package) ON TABLE public.chat_host TO chuggy_pool_plane;`,
  `GRANT SELECT(runner_version),UPDATE(runner_version) ON TABLE public.chat_host TO chuggy_pool_plane;`,
  `GRANT SELECT(credentials_named),UPDATE(credentials_named) ON TABLE public.chat_host TO chuggy_pool_plane;
GRANT SELECT(credentials_named) ON TABLE public.chat_host TO chuggy_boundary_owner;`,
  `GRANT SELECT(session_capabilities),UPDATE(session_capabilities) ON TABLE public.chat_host TO chuggy_pool_plane;`,
  `GRANT SELECT(ticket_wakes),UPDATE(ticket_wakes) ON TABLE public.chat_host TO chuggy_pool_plane;
GRANT SELECT(ticket_wakes) ON TABLE public.chat_host TO chuggy_boundary_owner;`,
  `GRANT SELECT ON TABLE public.commit_permit TO chuggy_boundary_owner;
GRANT SELECT,INSERT ON TABLE public.commit_permit TO chuggy_finalizer;`,
  `GRANT UPDATE(state) ON TABLE public.commit_permit TO chuggy_finalizer;`,
  `GRANT UPDATE(concluded_at) ON TABLE public.commit_permit TO chuggy_finalizer;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.configuration_revision TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.configuration_revision TO chuggy_api;
GRANT SELECT ON TABLE public.configuration_revision TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.configuration_revision TO chuggy_scheduler;
GRANT SELECT ON TABLE public.configuration_revision TO chuggy_finalizer;`,
  `GRANT SELECT(tenant) ON TABLE public.configuration_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.configuration_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT(revision) ON TABLE public.configuration_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT(canonical) ON TABLE public.configuration_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.decision_input TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.decision_input TO chuggy_ticket_service;`,
  `GRANT SELECT(tenant) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT SELECT(ordinal) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT SELECT(input_kind) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT SELECT(input_id) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT SELECT(lifecycle_generation) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT UPDATE(state) ON TABLE public.decision_input TO chuggy_boundary_owner;
GRANT UPDATE(state) ON TABLE public.decision_input TO chuggy_ticket_service;
GRANT SELECT(state) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT UPDATE(decided_seq) ON TABLE public.decision_input TO chuggy_ticket_service;
GRANT SELECT(decided_seq) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT UPDATE(outcome_code) ON TABLE public.decision_input TO chuggy_ticket_service;
GRANT SELECT(outcome_code) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT UPDATE(refused_head) ON TABLE public.decision_input TO chuggy_ticket_service;
GRANT SELECT(refused_head) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT UPDATE(refused_lifecycle_generation) ON TABLE public.decision_input TO chuggy_ticket_service;
GRANT SELECT(refused_lifecycle_generation) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT UPDATE(terminal_at) ON TABLE public.decision_input TO chuggy_boundary_owner;
GRANT UPDATE(terminal_at) ON TABLE public.decision_input TO chuggy_ticket_service;`,
  `GRANT UPDATE(settled_authority_kind) ON TABLE public.decision_input TO chuggy_boundary_owner;
GRANT UPDATE(settled_authority_kind) ON TABLE public.decision_input TO chuggy_ticket_service;`,
  `GRANT UPDATE(settled_authority_subject) ON TABLE public.decision_input TO chuggy_boundary_owner;
GRANT UPDATE(settled_authority_subject) ON TABLE public.decision_input TO chuggy_ticket_service;`,
  `GRANT UPDATE(deferred_passes) ON TABLE public.decision_input TO chuggy_ticket_service;`,
  `GRANT UPDATE(refusal) ON TABLE public.decision_input TO chuggy_ticket_service;
GRANT SELECT(refusal) ON TABLE public.decision_input TO chuggy_api;`,
  `GRANT SELECT ON TABLE public.deployment_authoring_policy TO chuggy_api;
GRANT SELECT,INSERT ON TABLE public.deployment_authoring_policy TO chuggy_ticket_service;`,
  `GRANT UPDATE(domain_configuration) ON TABLE public.deployment_authoring_policy TO chuggy_ticket_service;`,
  `GRANT SELECT ON TABLE public.dispatch_candidate TO chuggy_api;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dispatch_candidate TO chuggy_ticket_service;
GRANT SELECT,DELETE ON TABLE public.dispatch_candidate TO chuggy_boundary_owner;`,
  `GRANT SELECT ON TABLE public.dispatch_candidate_dependency TO chuggy_api;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dispatch_candidate_dependency TO chuggy_ticket_service;
GRANT SELECT,DELETE ON TABLE public.dispatch_candidate_dependency TO chuggy_boundary_owner;`,
  `GRANT SELECT ON TABLE public.dispatch_view TO chuggy_api;
GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.dispatch_view TO chuggy_ticket_service;
GRANT SELECT,DELETE ON TABLE public.dispatch_view TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.draft TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.draft TO chuggy_api;
GRANT SELECT ON TABLE public.draft TO chuggy_ticket_service;`,
  `GRANT UPDATE(authoring_version) ON TABLE public.draft TO chuggy_boundary_owner;`,
  `GRANT UPDATE(state) ON TABLE public.draft TO chuggy_boundary_owner;`,
  `GRANT UPDATE(configuration_revision) ON TABLE public.draft TO chuggy_boundary_owner;`,
  `GRANT UPDATE(released_authoring_version) ON TABLE public.draft TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.draft_brief TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.draft_brief TO chuggy_api;
GRANT SELECT ON TABLE public.draft_brief TO chuggy_ticket_service;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.draft_brief_check TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.draft_brief_check TO chuggy_api;
GRANT SELECT ON TABLE public.draft_brief_check TO chuggy_ticket_service;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.draft_brief_image TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.draft_brief_image TO chuggy_api;
GRANT SELECT ON TABLE public.draft_brief_image TO chuggy_ticket_service;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.draft_brief_link TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.draft_brief_link TO chuggy_api;
GRANT SELECT ON TABLE public.draft_brief_link TO chuggy_ticket_service;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.draft_revision TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.draft_revision TO chuggy_api;
GRANT SELECT ON TABLE public.draft_revision TO chuggy_ticket_service;`,
  `GRANT SELECT(tenant) ON TABLE public.draft_revision TO chuggy_scheduler;
GRANT SELECT(tenant) ON TABLE public.draft_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.draft_revision TO chuggy_scheduler;
GRANT SELECT(project) ON TABLE public.draft_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT(ticket) ON TABLE public.draft_revision TO chuggy_scheduler;
GRANT SELECT(ticket) ON TABLE public.draft_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT(authoring_version) ON TABLE public.draft_revision TO chuggy_scheduler;
GRANT SELECT(authoring_version) ON TABLE public.draft_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT(authority_kind) ON TABLE public.draft_revision TO chuggy_scheduler;
GRANT SELECT(authority_kind) ON TABLE public.draft_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT(authority_subject) ON TABLE public.draft_revision TO chuggy_scheduler;
GRANT SELECT(authority_subject) ON TABLE public.draft_revision TO chuggy_metrics_plane;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.epic TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.epic TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.epic_change TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.epic_change TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.epic_ticket TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.epic_ticket TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.evaluation_stack TO chuggy_finalizer;
GRANT SELECT ON TABLE public.evaluation_stack TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.evaluation_stack TO chuggy_ticket_service;`,
  `GRANT SELECT,INSERT ON TABLE public.evaluation_stack_beneath TO chuggy_finalizer;
GRANT SELECT ON TABLE public.evaluation_stack_beneath TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.evaluation_stack_beneath TO chuggy_boundary_owner;`,
  `GRANT SELECT ON TABLE public.evaluation_stack_dead TO chuggy_finalizer;
GRANT SELECT ON TABLE public.evaluation_stack_dead TO chuggy_ticket_service;
GRANT SELECT,INSERT ON TABLE public.evaluation_stack_dead TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.evaluation_stack_none TO chuggy_finalizer;
GRANT SELECT ON TABLE public.evaluation_stack_none TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.evaluation_stack_none TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.evaluation_stack_removal TO chuggy_finalizer;`,
  `GRANT SELECT ON TABLE public.execution TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT ON TABLE public.execution TO chuggy_finalizer;`,
  `GRANT INSERT(tenant) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(tenant) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.execution TO chuggy_ticket_service;
GRANT SELECT(tenant) ON TABLE public.execution TO chuggy_pool_plane;
GRANT SELECT(tenant) ON TABLE public.execution TO chuggy_metrics_plane;
GRANT SELECT(tenant) ON TABLE public.execution TO chuggy_boundary_owner;`,
  `GRANT INSERT(project) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(project) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(project) ON TABLE public.execution TO chuggy_ticket_service;
GRANT SELECT(project) ON TABLE public.execution TO chuggy_pool_plane;
GRANT SELECT(project) ON TABLE public.execution TO chuggy_metrics_plane;
GRANT SELECT(project) ON TABLE public.execution TO chuggy_boundary_owner;`,
  `GRANT INSERT(execution) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(execution) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(execution) ON TABLE public.execution TO chuggy_pool_plane;
GRANT SELECT(execution) ON TABLE public.execution TO chuggy_metrics_plane;`,
  `GRANT INSERT(ticket) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(ticket) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(ticket) ON TABLE public.execution TO chuggy_ticket_service;
GRANT SELECT(ticket) ON TABLE public.execution TO chuggy_metrics_plane;
GRANT SELECT(ticket) ON TABLE public.execution TO chuggy_pool_plane;`,
  `GRANT INSERT(task) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(task) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(task) ON TABLE public.execution TO chuggy_ticket_service;
GRANT SELECT(task) ON TABLE public.execution TO chuggy_metrics_plane;`,
  `GRANT INSERT(source_request) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(source_request) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(source_request) ON TABLE public.execution TO chuggy_ticket_service;
GRANT SELECT(source_request) ON TABLE public.execution TO chuggy_metrics_plane;`,
  `GRANT INSERT(account) ON TABLE public.execution TO chuggy_scheduler;`,
  `GRANT INSERT(cluster) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(cluster) ON TABLE public.execution TO chuggy_api;`,
  `GRANT INSERT(configuration_revision) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(configuration_revision) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(configuration_revision) ON TABLE public.execution TO chuggy_metrics_plane;`,
  `GRANT INSERT(configuration_digest) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(configuration_digest) ON TABLE public.execution TO chuggy_api;`,
  `GRANT INSERT(requirement_identity) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(requirement_identity) ON TABLE public.execution TO chuggy_api;`,
  `GRANT INSERT(requirement_value) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(requirement_value) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(requirement_value) ON TABLE public.execution TO chuggy_pool_plane;`,
  `GRANT INSERT(requirement_digest) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(requirement_digest) ON TABLE public.execution TO chuggy_api;`,
  `GRANT INSERT(requirement_source) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(requirement_source) ON TABLE public.execution TO chuggy_api;`,
  `GRANT INSERT(platform_default_version) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(platform_default_version) ON TABLE public.execution TO chuggy_api;`,
  `GRANT UPDATE(status) ON TABLE public.execution TO chuggy_boundary_owner;
GRANT UPDATE(status) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(status) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(status) ON TABLE public.execution TO chuggy_pool_plane;`,
  `GRANT UPDATE(outcome) ON TABLE public.execution TO chuggy_boundary_owner;
GRANT SELECT(outcome) ON TABLE public.execution TO chuggy_api;`,
  `GRANT UPDATE(blocked_reason) ON TABLE public.execution TO chuggy_boundary_owner;
GRANT SELECT(blocked_reason) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(blocked_reason) ON TABLE public.execution TO chuggy_ticket_service;`,
  `GRANT UPDATE(result_manifest) ON TABLE public.execution TO chuggy_boundary_owner;
GRANT SELECT(result_manifest) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(result_manifest) ON TABLE public.execution TO chuggy_ticket_service;`,
  `GRANT UPDATE(completion_operation) ON TABLE public.execution TO chuggy_boundary_owner;
GRANT SELECT(completion_operation) ON TABLE public.execution TO chuggy_ticket_service;`,
  `GRANT UPDATE(attempt_next) ON TABLE public.execution TO chuggy_scheduler;`,
  `GRANT UPDATE(retries_spent) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(retries_spent) ON TABLE public.execution TO chuggy_api;
GRANT UPDATE(retries_spent) ON TABLE public.execution TO chuggy_boundary_owner;`,
  `GRANT UPDATE(placement_backoff_from) ON TABLE public.execution TO chuggy_scheduler;
GRANT UPDATE(placement_backoff_from) ON TABLE public.execution TO chuggy_boundary_owner;
GRANT UPDATE(placement_backoff_from) ON TABLE public.execution TO chuggy_pool_plane;`,
  `GRANT SELECT(registered_at) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(registered_at) ON TABLE public.execution TO chuggy_pool_plane;`,
  `GRANT UPDATE(terminal_at) ON TABLE public.execution TO chuggy_boundary_owner;
GRANT UPDATE(terminal_at) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(terminal_at) ON TABLE public.execution TO chuggy_api;`,
  `GRANT SELECT(placement) ON TABLE public.execution TO chuggy_pool_plane;
GRANT INSERT(placement) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(placement) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(placement) ON TABLE public.execution TO chuggy_metrics_plane;`,
  `GRANT INSERT(owner) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(owner) ON TABLE public.execution TO chuggy_pool_plane;
GRANT SELECT(owner) ON TABLE public.execution TO chuggy_api;
GRANT SELECT(owner) ON TABLE public.execution TO chuggy_metrics_plane;`,
  `GRANT INSERT(cpu_millis) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(cpu_millis) ON TABLE public.execution TO chuggy_pool_plane;
GRANT SELECT(cpu_millis) ON TABLE public.execution TO chuggy_api;`,
  `GRANT INSERT(memory_mib) ON TABLE public.execution TO chuggy_scheduler;
GRANT SELECT(memory_mib) ON TABLE public.execution TO chuggy_pool_plane;
GRANT SELECT(memory_mib) ON TABLE public.execution TO chuggy_api;`,
  `GRANT INSERT(workload_digest) ON TABLE public.execution TO chuggy_scheduler;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_attempt TO chuggy_scheduler;
GRANT SELECT ON TABLE public.execution_attempt TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_attempt TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(tenant) ON TABLE public.execution_attempt TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.execution_attempt TO chuggy_api;
GRANT SELECT(project) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(project) ON TABLE public.execution_attempt TO chuggy_metrics_plane;`,
  `GRANT SELECT(execution) ON TABLE public.execution_attempt TO chuggy_api;
GRANT SELECT(execution) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(execution) ON TABLE public.execution_attempt TO chuggy_metrics_plane;`,
  `GRANT SELECT(attempt) ON TABLE public.execution_attempt TO chuggy_api;
GRANT SELECT(attempt) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(attempt) ON TABLE public.execution_attempt TO chuggy_metrics_plane;`,
  `GRANT SELECT(attempt_number) ON TABLE public.execution_attempt TO chuggy_api;`,
  `GRANT UPDATE(generation) ON TABLE public.execution_attempt TO chuggy_scheduler;
GRANT SELECT(generation) ON TABLE public.execution_attempt TO chuggy_api;
GRANT SELECT(generation) ON TABLE public.execution_attempt TO chuggy_pool_plane;`,
  `GRANT SELECT(recovery_epoch) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(recovery_epoch) ON TABLE public.execution_attempt TO chuggy_api;`,
  `GRANT UPDATE(state) ON TABLE public.execution_attempt TO chuggy_scheduler;
GRANT SELECT(state) ON TABLE public.execution_attempt TO chuggy_api;
GRANT UPDATE(state) ON TABLE public.execution_attempt TO chuggy_boundary_owner;
GRANT SELECT(state) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(state) ON TABLE public.execution_attempt TO chuggy_metrics_plane;`,
  `GRANT UPDATE(lease_owner) ON TABLE public.execution_attempt TO chuggy_scheduler;
GRANT UPDATE(lease_owner) ON TABLE public.execution_attempt TO chuggy_boundary_owner;
GRANT SELECT(lease_owner),UPDATE(lease_owner) ON TABLE public.execution_attempt TO chuggy_pool_plane;`,
  `GRANT UPDATE(lease_expires_at) ON TABLE public.execution_attempt TO chuggy_scheduler;
GRANT UPDATE(lease_expires_at) ON TABLE public.execution_attempt TO chuggy_boundary_owner;
GRANT SELECT(lease_expires_at),UPDATE(lease_expires_at) ON TABLE public.execution_attempt TO chuggy_pool_plane;`,
  `GRANT UPDATE(workload) ON TABLE public.execution_attempt TO chuggy_scheduler;`,
  `GRANT UPDATE(evidence) ON TABLE public.execution_attempt TO chuggy_scheduler;
GRANT UPDATE(evidence) ON TABLE public.execution_attempt TO chuggy_boundary_owner;
GRANT SELECT(evidence) ON TABLE public.execution_attempt TO chuggy_api;
GRANT SELECT(evidence) ON TABLE public.execution_attempt TO chuggy_pool_plane;`,
  `GRANT SELECT(opened_at) ON TABLE public.execution_attempt TO chuggy_api;
GRANT SELECT(opened_at) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(opened_at) ON TABLE public.execution_attempt TO chuggy_metrics_plane;`,
  `GRANT UPDATE(ended_at) ON TABLE public.execution_attempt TO chuggy_scheduler;
GRANT SELECT(ended_at) ON TABLE public.execution_attempt TO chuggy_api;
GRANT UPDATE(ended_at) ON TABLE public.execution_attempt TO chuggy_boundary_owner;
GRANT SELECT(ended_at) ON TABLE public.execution_attempt TO chuggy_metrics_plane;`,
  `GRANT UPDATE(capability_secret_digest) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT UPDATE(capability_secret_digest) ON TABLE public.execution_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(cleanup_completed_at) ON TABLE public.execution_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(pool),UPDATE(pool) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(pool) ON TABLE public.execution_attempt TO chuggy_api;`,
  `GRANT SELECT(assignment),UPDATE(assignment) ON TABLE public.execution_attempt TO chuggy_pool_plane;`,
  `GRANT SELECT(pool_refusal),UPDATE(pool_refusal) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(pool_refusal) ON TABLE public.execution_attempt TO chuggy_api;`,
  `GRANT UPDATE(invocation) ON TABLE public.execution_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(invoked) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(invoked) ON TABLE public.execution_attempt TO chuggy_api;`,
  `GRANT SELECT(pool_principal),UPDATE(pool_principal) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(pool_principal) ON TABLE public.execution_attempt TO chuggy_api;`,
  `GRANT SELECT(personal),UPDATE(personal) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(personal) ON TABLE public.execution_attempt TO chuggy_metrics_plane;
GRANT SELECT(personal) ON TABLE public.execution_attempt TO chuggy_api;`,
  `GRANT UPDATE(pool_refusal_fault) ON TABLE public.execution_attempt TO chuggy_pool_plane;`,
  `GRANT SELECT(runtime) ON TABLE public.execution_attempt TO chuggy_pool_plane;`,
  `GRANT SELECT(claimed_at),UPDATE(claimed_at) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(claimed_at) ON TABLE public.execution_attempt TO chuggy_api;
GRANT SELECT(claimed_at) ON TABLE public.execution_attempt TO chuggy_metrics_plane;`,
  `GRANT SELECT(agent) ON TABLE public.execution_attempt TO chuggy_pool_plane;
GRANT SELECT(agent) ON TABLE public.execution_attempt TO chuggy_api;`,
  `GRANT SELECT(runner_benches_credential),UPDATE(runner_benches_credential) ON TABLE public.execution_attempt TO chuggy_pool_plane;`,
  `GRANT UPDATE(credential_absent) ON TABLE public.execution_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(credential_absent_reason) ON TABLE public.execution_attempt TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_attempt_limit TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.execution_attempt_limit TO chuggy_pool_plane;`,
  `GRANT SELECT ON TABLE public.execution_cluster TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.execution_cluster TO chuggy_scheduler;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_request TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.execution_request TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.execution_request TO chuggy_scheduler;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_request TO chuggy_finalizer;`,
  `GRANT SELECT(project) ON TABLE public.execution_request TO chuggy_finalizer;`,
  `GRANT SELECT(request) ON TABLE public.execution_request TO chuggy_finalizer;`,
  `GRANT SELECT(ticket) ON TABLE public.execution_request TO chuggy_finalizer;`,
  `GRANT UPDATE(state) ON TABLE public.execution_request TO chuggy_scheduler;
GRANT UPDATE(state) ON TABLE public.execution_request TO chuggy_boundary_owner;`,
  `GRANT UPDATE(claim_owner) ON TABLE public.execution_request TO chuggy_scheduler;`,
  `GRANT UPDATE(claim_generation) ON TABLE public.execution_request TO chuggy_scheduler;`,
  `GRANT UPDATE(claim_expires_at) ON TABLE public.execution_request TO chuggy_scheduler;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_request_task TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.execution_request_task TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.execution_request_task TO chuggy_scheduler;
GRANT SELECT ON TABLE public.execution_request_task TO chuggy_finalizer;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_request_task TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.execution_request_task TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.execution_request_task TO chuggy_api;
GRANT SELECT(project) ON TABLE public.execution_request_task TO chuggy_metrics_plane;`,
  `GRANT SELECT(request) ON TABLE public.execution_request_task TO chuggy_api;
GRANT SELECT(request) ON TABLE public.execution_request_task TO chuggy_metrics_plane;`,
  `GRANT SELECT(task) ON TABLE public.execution_request_task TO chuggy_api;
GRANT SELECT(task) ON TABLE public.execution_request_task TO chuggy_metrics_plane;`,
  `GRANT SELECT(kind) ON TABLE public.execution_request_task TO chuggy_api;
GRANT SELECT(kind) ON TABLE public.execution_request_task TO chuggy_metrics_plane;`,
  `GRANT SELECT(stage) ON TABLE public.execution_request_task TO chuggy_api;
GRANT SELECT(stage) ON TABLE public.execution_request_task TO chuggy_metrics_plane;`,
  `GRANT SELECT(cycle) ON TABLE public.execution_request_task TO chuggy_api;`,
  `GRANT SELECT(generation) ON TABLE public.execution_request_task TO chuggy_api;`,
  `GRANT SELECT(evaluator) ON TABLE public.execution_request_task TO chuggy_api;
GRANT SELECT(evaluator) ON TABLE public.execution_request_task TO chuggy_metrics_plane;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_result TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.execution_result TO chuggy_scheduler;
GRANT SELECT ON TABLE public.execution_result TO chuggy_finalizer;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_result TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.execution_result TO chuggy_ticket_service;
GRANT INSERT(tenant) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT SELECT(project) ON TABLE public.execution_result TO chuggy_api;
GRANT SELECT(project) ON TABLE public.execution_result TO chuggy_ticket_service;
GRANT INSERT(project) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT SELECT(manifest) ON TABLE public.execution_result TO chuggy_api;
GRANT SELECT(manifest) ON TABLE public.execution_result TO chuggy_ticket_service;
GRANT INSERT(manifest) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT INSERT(execution) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT SELECT(attempt) ON TABLE public.execution_result TO chuggy_api;
GRANT INSERT(attempt) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT INSERT(manifest_ordinal) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT SELECT(schema_version) ON TABLE public.execution_result TO chuggy_api;
GRANT INSERT(schema_version) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT SELECT(digest) ON TABLE public.execution_result TO chuggy_api;
GRANT SELECT(digest) ON TABLE public.execution_result TO chuggy_ticket_service;
GRANT INSERT(digest) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT SELECT(verdict) ON TABLE public.execution_result TO chuggy_api;
GRANT SELECT(verdict) ON TABLE public.execution_result TO chuggy_ticket_service;
GRANT INSERT(verdict) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT SELECT(recorded_at) ON TABLE public.execution_result TO chuggy_api;
GRANT INSERT(recorded_at) ON TABLE public.execution_result TO chuggy_scheduler;`,
  `GRANT SELECT(action) ON TABLE public.execution_result TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_result_artifact TO chuggy_scheduler;
GRANT SELECT ON TABLE public.execution_result_artifact TO chuggy_finalizer;
GRANT INSERT ON TABLE public.execution_result_artifact TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_result_artifact TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.execution_result_artifact TO chuggy_api;`,
  `GRANT SELECT(manifest) ON TABLE public.execution_result_artifact TO chuggy_api;`,
  `GRANT SELECT(ordinal) ON TABLE public.execution_result_artifact TO chuggy_api;`,
  `GRANT SELECT(role) ON TABLE public.execution_result_artifact TO chuggy_api;`,
  `GRANT SELECT(path) ON TABLE public.execution_result_artifact TO chuggy_api;`,
  `GRANT SELECT(digest) ON TABLE public.execution_result_artifact TO chuggy_api;`,
  `GRANT SELECT(bytes) ON TABLE public.execution_result_artifact TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_result_report TO chuggy_boundary_owner;
GRANT SELECT,INSERT ON TABLE public.execution_result_report TO chuggy_scheduler;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_result_report TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.execution_result_report TO chuggy_api;`,
  `GRANT SELECT(manifest) ON TABLE public.execution_result_report TO chuggy_api;`,
  `GRANT SELECT(report) ON TABLE public.execution_result_report TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_result_source TO chuggy_boundary_owner;
GRANT SELECT,INSERT ON TABLE public.execution_result_source TO chuggy_scheduler;
GRANT SELECT ON TABLE public.execution_result_source TO chuggy_finalizer;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_result_source TO chuggy_ticket_service;`,
  `GRANT SELECT(project) ON TABLE public.execution_result_source TO chuggy_ticket_service;`,
  `GRANT SELECT(manifest) ON TABLE public.execution_result_source TO chuggy_ticket_service;`,
  `GRANT SELECT(repository) ON TABLE public.execution_result_source TO chuggy_ticket_service;`,
  `GRANT SELECT(ref) ON TABLE public.execution_result_source TO chuggy_ticket_service;`,
  `GRANT SELECT(commit) ON TABLE public.execution_result_source TO chuggy_ticket_service;`,
  `GRANT SELECT(base) ON TABLE public.execution_result_source TO chuggy_ticket_service;`,
  `GRANT SELECT,INSERT,UPDATE ON TABLE public.execution_routing TO chuggy_scheduler;
GRANT SELECT ON TABLE public.execution_routing TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_run TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_run TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.execution_run TO chuggy_api;`,
  `GRANT SELECT(execution) ON TABLE public.execution_run TO chuggy_api;`,
  `GRANT SELECT(attempt) ON TABLE public.execution_run TO chuggy_api;`,
  `GRANT SELECT(started_at) ON TABLE public.execution_run TO chuggy_api;`,
  `GRANT UPDATE(configuration_path) ON TABLE public.execution_run TO chuggy_boundary_owner;
GRANT SELECT(configuration_path) ON TABLE public.execution_run TO chuggy_api;`,
  `GRANT UPDATE(configuration_digest) ON TABLE public.execution_run TO chuggy_boundary_owner;
GRANT SELECT(configuration_digest) ON TABLE public.execution_run TO chuggy_api;`,
  `GRANT UPDATE(configuration_bytes) ON TABLE public.execution_run TO chuggy_boundary_owner;
GRANT SELECT(configuration_bytes) ON TABLE public.execution_run TO chuggy_api;`,
  `GRANT UPDATE(configuration_recorded_at) ON TABLE public.execution_run TO chuggy_boundary_owner;
GRANT SELECT(configuration_recorded_at) ON TABLE public.execution_run TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_run_context TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(execution) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(attempt) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(ordinal) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(after_turn) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(cause) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(compaction_trigger) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(compaction_tokens_before) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(compaction_tokens_after) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(context_window) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT(recorded_at) ON TABLE public.execution_run_context TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_run_model_usage TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(project) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(execution) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(execution) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(attempt) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(attempt) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(model) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(model) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(tokens_input) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(tokens_input) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(tokens_output) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(tokens_output) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(tokens_cache_creation) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(tokens_cache_creation) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(tokens_cache_read) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(tokens_cache_read) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT(cost_usd_micros) ON TABLE public.execution_run_model_usage TO chuggy_api;
GRANT SELECT(cost_usd_micros) ON TABLE public.execution_run_model_usage TO chuggy_metrics_plane;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_run_total TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_run_total TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.execution_run_total TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.execution_run_total TO chuggy_api;
GRANT SELECT(project) ON TABLE public.execution_run_total TO chuggy_metrics_plane;`,
  `GRANT SELECT(execution) ON TABLE public.execution_run_total TO chuggy_api;
GRANT SELECT(execution) ON TABLE public.execution_run_total TO chuggy_metrics_plane;`,
  `GRANT SELECT(attempt) ON TABLE public.execution_run_total TO chuggy_api;
GRANT SELECT(attempt) ON TABLE public.execution_run_total TO chuggy_metrics_plane;`,
  `GRANT SELECT(turns) ON TABLE public.execution_run_total TO chuggy_api;
GRANT SELECT(turns) ON TABLE public.execution_run_total TO chuggy_metrics_plane;`,
  `GRANT SELECT(duration_ms) ON TABLE public.execution_run_total TO chuggy_api;
GRANT SELECT(duration_ms) ON TABLE public.execution_run_total TO chuggy_metrics_plane;`,
  `GRANT SELECT(duration_api_ms) ON TABLE public.execution_run_total TO chuggy_api;
GRANT SELECT(duration_api_ms) ON TABLE public.execution_run_total TO chuggy_metrics_plane;`,
  `GRANT SELECT(tokens_input) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(tokens_output) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(tokens_cache_creation) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(tokens_cache_read) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(cost_usd_micros) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(cost_basis) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(permission_denials) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(result_subtype) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(stop_reason) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(recorded_at) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT(credential) ON TABLE public.execution_run_total TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_run_transcript_batch TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT(execution) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT(attempt) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT(batch) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT(path) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT(digest) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT(bytes) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT(events) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT(recorded_at) ON TABLE public.execution_run_transcript_batch TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.execution_run_turn TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(execution) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(attempt) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(ordinal) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(model) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(tokens_input) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(tokens_output) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(tokens_cache_creation) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(tokens_cache_read) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(recorded_at) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT SELECT(parent_tool_use_id) ON TABLE public.execution_run_turn TO chuggy_api;`,
  `GRANT INSERT(tenant) ON TABLE public.execution_verdict_carry TO chuggy_scheduler;
GRANT SELECT(tenant) ON TABLE public.execution_verdict_carry TO chuggy_api;`,
  `GRANT INSERT(project) ON TABLE public.execution_verdict_carry TO chuggy_scheduler;
GRANT SELECT(project) ON TABLE public.execution_verdict_carry TO chuggy_api;`,
  `GRANT INSERT(execution) ON TABLE public.execution_verdict_carry TO chuggy_scheduler;
GRANT SELECT(execution) ON TABLE public.execution_verdict_carry TO chuggy_api;`,
  `GRANT INSERT(source_execution) ON TABLE public.execution_verdict_carry TO chuggy_scheduler;
GRANT SELECT(source_execution) ON TABLE public.execution_verdict_carry TO chuggy_api;`,
  `GRANT SELECT ON TABLE public.finalization_attempt TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.finalization_attempt TO chuggy_boundary_owner;
GRANT SELECT,INSERT ON TABLE public.finalization_attempt TO chuggy_finalizer;`,
  `GRANT SELECT(tenant) ON TABLE public.finalization_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(project) ON TABLE public.finalization_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(attempt) ON TABLE public.finalization_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(failure_kind) ON TABLE public.finalization_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(proposal_base_ref) ON TABLE public.finalization_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(proposal_base_commit) ON TABLE public.finalization_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(queue_group_commit) ON TABLE public.finalization_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(queue_failed_checks) ON TABLE public.finalization_attempt TO chuggy_scheduler;`,
  `GRANT SELECT(queue_failed_checks_truncated) ON TABLE public.finalization_attempt TO chuggy_scheduler;`,
  `GRANT SELECT ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT INSERT(tenant) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(tenant) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(project) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(project) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(request) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(request) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(permit) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(permit) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(proposal_request) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(proposal_request) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(head_ref) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(head_ref) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(head_commit) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(head_commit) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(base_ref) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(base_ref) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(base_commit) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(base_commit) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(title) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT INSERT(body) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(creation) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(creation) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(creation_contradiction) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(creation_evidence) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(creation_evidence) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(reconciliation) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(reconciliation) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(reconciliation_contradiction) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(reconciliation_evidence) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(reconciliation_evidence) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT INSERT(attempts),UPDATE(attempts) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(refusals) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(declines) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(reconciliations) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT SELECT(opened_at) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_reason) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_reason) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_commit) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_commit) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_reading) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_reading) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_reading_contradiction) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(merge_reading_evidence) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_reading_evidence) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_attempts) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_attempts) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_refusals) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_refusals) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_declines) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_declines) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_readings) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(merge_heard_at) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_heard_at) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_head) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_head) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_updates) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(merge_update_declines) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(merge_update_unread) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(merge_queue_standing) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_queue_standing) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_queue_unread) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(merge_queue_refused) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(merge_queue_refused) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT UPDATE(merge_queue_entered) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(merge_queue_requeued_after_ms) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;`,
  `GRANT UPDATE(forge_answers) ON TABLE public.finalization_change_proposal TO chuggy_finalizer;
GRANT SELECT(forge_answers) ON TABLE public.finalization_change_proposal TO chuggy_boundary_owner;`,
  `GRANT SELECT ON TABLE public.finalization_reconciliation TO chuggy_boundary_owner;
GRANT SELECT,INSERT ON TABLE public.finalization_reconciliation TO chuggy_finalizer;`,
  `GRANT UPDATE(verdict) ON TABLE public.finalization_reconciliation TO chuggy_finalizer;`,
  `GRANT UPDATE(observed_commit) ON TABLE public.finalization_reconciliation TO chuggy_finalizer;`,
  `GRANT UPDATE(reconciled_at) ON TABLE public.finalization_reconciliation TO chuggy_finalizer;`,
  `GRANT UPDATE(declined) ON TABLE public.finalization_reconciliation TO chuggy_finalizer;`,
  `GRANT SELECT,INSERT ON TABLE public.finalization_request TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.finalization_request TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.finalization_request TO chuggy_finalizer;`,
  `GRANT SELECT(tenant) ON TABLE public.finalization_request TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.finalization_request TO chuggy_api;`,
  `GRANT SELECT(authorizing_seq) ON TABLE public.finalization_request TO chuggy_api;`,
  `GRANT SELECT(ticket) ON TABLE public.finalization_request TO chuggy_api;`,
  `GRANT UPDATE(state) ON TABLE public.finalization_request TO chuggy_ticket_service;
GRANT UPDATE(state) ON TABLE public.finalization_request TO chuggy_boundary_owner;
GRANT UPDATE(state) ON TABLE public.finalization_request TO chuggy_finalizer;`,
  `GRANT UPDATE(claim_owner) ON TABLE public.finalization_request TO chuggy_finalizer;`,
  `GRANT UPDATE(claim_generation) ON TABLE public.finalization_request TO chuggy_finalizer;`,
  `GRANT UPDATE(claim_expires_at) ON TABLE public.finalization_request TO chuggy_finalizer;`,
  `GRANT UPDATE(recovery_epoch) ON TABLE public.finalization_request TO chuggy_finalizer;`,
  `GRANT UPDATE(hold_kind) ON TABLE public.finalization_request TO chuggy_boundary_owner;
GRANT SELECT(hold_kind) ON TABLE public.finalization_request TO chuggy_api;`,
  `GRANT UPDATE(hold_passes) ON TABLE public.finalization_request TO chuggy_boundary_owner;
GRANT SELECT(hold_passes) ON TABLE public.finalization_request TO chuggy_api;`,
  `GRANT UPDATE(held_since) ON TABLE public.finalization_request TO chuggy_boundary_owner;
GRANT SELECT(held_since) ON TABLE public.finalization_request TO chuggy_api;`,
  `GRANT UPDATE(hold_paths) ON TABLE public.finalization_request TO chuggy_boundary_owner;`,
  `GRANT UPDATE(hold_paths_truncated) ON TABLE public.finalization_request TO chuggy_boundary_owner;`,
  `GRANT UPDATE(hold_failed_checks) ON TABLE public.finalization_request TO chuggy_boundary_owner;`,
  `GRANT UPDATE(hold_failed_checks_truncated) ON TABLE public.finalization_request TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.forge_installation TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.forge_installation TO chuggy_api;
GRANT SELECT ON TABLE public.forge_installation TO chuggy_worker_plane;
GRANT SELECT ON TABLE public.forge_installation TO chuggy_finalizer;
GRANT SELECT ON TABLE public.forge_installation TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.forge_installation TO chuggy_configuration_importer;`,
  `GRANT SELECT,INSERT ON TABLE public.input_bundle TO chuggy_ticket_service;
GRANT SELECT,INSERT ON TABLE public.input_bundle TO chuggy_finalizer;
GRANT SELECT,DELETE ON TABLE public.input_bundle TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.input_bundle_reference TO chuggy_ticket_service;
GRANT SELECT,INSERT ON TABLE public.input_bundle_reference TO chuggy_finalizer;
GRANT SELECT,DELETE ON TABLE public.input_bundle_reference TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.input_bundle_reference TO chuggy_scheduler;`,
  `GRANT SELECT ON TABLE public.installation_authority TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.invite_link TO chuggy_access_plane;
GRANT SELECT,DELETE ON TABLE public.invite_link TO chuggy_boundary_owner;`,
  `GRANT UPDATE(used_by) ON TABLE public.invite_link TO chuggy_access_plane;`,
  `GRANT UPDATE(used_at) ON TABLE public.invite_link TO chuggy_access_plane;`,
  `GRANT UPDATE(revoked_at) ON TABLE public.invite_link TO chuggy_access_plane;`,
  `GRANT UPDATE(workspace) ON TABLE public.invite_link TO chuggy_access_plane;`,
  `GRANT SELECT,INSERT ON TABLE public.journal_entry TO chuggy_ticket_service;`,
  `GRANT SELECT(tenant) ON TABLE public.journal_entry TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.journal_entry TO chuggy_boundary_owner;
GRANT SELECT(tenant) ON TABLE public.journal_entry TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.journal_entry TO chuggy_api;
GRANT SELECT(project) ON TABLE public.journal_entry TO chuggy_boundary_owner;
GRANT SELECT(project) ON TABLE public.journal_entry TO chuggy_metrics_plane;`,
  `GRANT SELECT(seq) ON TABLE public.journal_entry TO chuggy_api;
GRANT SELECT(seq) ON TABLE public.journal_entry TO chuggy_metrics_plane;
GRANT SELECT(seq) ON TABLE public.journal_entry TO chuggy_boundary_owner;`,
  `GRANT SELECT(entry) ON TABLE public.journal_entry TO chuggy_api;
GRANT SELECT(entry) ON TABLE public.journal_entry TO chuggy_boundary_owner;
GRANT SELECT(entry) ON TABLE public.journal_entry TO chuggy_metrics_plane;`,
  `GRANT SELECT(committed_at) ON TABLE public.journal_entry TO chuggy_api;
GRANT SELECT(committed_at) ON TABLE public.journal_entry TO chuggy_metrics_plane;
GRANT SELECT(committed_at) ON TABLE public.journal_entry TO chuggy_boundary_owner;`,
  `GRANT SELECT(cause_kind) ON TABLE public.journal_entry TO chuggy_metrics_plane;
GRANT SELECT(cause_kind) ON TABLE public.journal_entry TO chuggy_boundary_owner;`,
  `GRANT SELECT(cause_id) ON TABLE public.journal_entry TO chuggy_metrics_plane;
GRANT SELECT(cause_id) ON TABLE public.journal_entry TO chuggy_boundary_owner;`,
  `GRANT SELECT(configuration_revision) ON TABLE public.journal_entry TO chuggy_metrics_plane;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.member_thread_limit TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.native_action TO chuggy_boundary_owner;
GRANT SELECT,INSERT ON TABLE public.native_action TO chuggy_ticket_service;`,
  `GRANT SELECT(tenant) ON TABLE public.native_action TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.native_action TO chuggy_api;`,
  `GRANT SELECT(action) ON TABLE public.native_action TO chuggy_api;`,
  `GRANT SELECT(authorizing_seq) ON TABLE public.native_action TO chuggy_api;`,
  `GRANT SELECT(ticket) ON TABLE public.native_action TO chuggy_api;`,
  `GRANT SELECT(kind) ON TABLE public.native_action TO chuggy_api;`,
  `GRANT UPDATE(state) ON TABLE public.native_action TO chuggy_boundary_owner;
GRANT UPDATE(state) ON TABLE public.native_action TO chuggy_ticket_service;
GRANT SELECT(state) ON TABLE public.native_action TO chuggy_api;`,
  `GRANT UPDATE(resolution) ON TABLE public.native_action TO chuggy_ticket_service;
GRANT UPDATE(resolution) ON TABLE public.native_action TO chuggy_boundary_owner;
GRANT SELECT(resolution) ON TABLE public.native_action TO chuggy_api;`,
  `GRANT SELECT(execution) ON TABLE public.native_action TO chuggy_api;`,
  `GRANT SELECT(answered_by) ON TABLE public.native_action TO chuggy_api;
GRANT UPDATE(answered_by) ON TABLE public.native_action TO chuggy_boundary_owner;`,
  `GRANT SELECT(answered_at) ON TABLE public.native_action TO chuggy_api;
GRANT UPDATE(answered_at) ON TABLE public.native_action TO chuggy_boundary_owner;`,
  `GRANT SELECT(feedback) ON TABLE public.native_action TO chuggy_api;
GRANT UPDATE(feedback) ON TABLE public.native_action TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.native_action_resolution TO chuggy_boundary_owner;
GRANT SELECT,INSERT ON TABLE public.native_action_resolution TO chuggy_ticket_service;`,
  `GRANT SELECT(tenant) ON TABLE public.native_action_resolution TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.native_action_resolution TO chuggy_api;`,
  `GRANT SELECT(action) ON TABLE public.native_action_resolution TO chuggy_api;`,
  `GRANT SELECT(resolution) ON TABLE public.native_action_resolution TO chuggy_api;`,
  `GRANT SELECT ON TABLE public.operation TO chuggy_ticket_service;
GRANT SELECT,INSERT,DELETE ON TABLE public.operation TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.operation TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.operation TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.operation TO chuggy_api;
GRANT SELECT(project) ON TABLE public.operation TO chuggy_metrics_plane;`,
  `GRANT SELECT(operation) ON TABLE public.operation TO chuggy_api;
GRANT SELECT(operation) ON TABLE public.operation TO chuggy_metrics_plane;`,
  `GRANT SELECT(authority_kind) ON TABLE public.operation TO chuggy_api;
GRANT SELECT(authority_kind) ON TABLE public.operation TO chuggy_metrics_plane;`,
  `GRANT SELECT(admission) ON TABLE public.operation TO chuggy_api;`,
  `GRANT UPDATE(command) ON TABLE public.operation TO chuggy_boundary_owner;`,
  `GRANT SELECT(accepted_at) ON TABLE public.operation TO chuggy_api;`,
  `GRANT UPDATE(command_tag) ON TABLE public.operation TO chuggy_boundary_owner;`,
  `GRANT SELECT(via_session) ON TABLE public.operation TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.owned_theme TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.personal_runner TO chuggy_api;`,
  `GRANT SELECT(tenant) ON TABLE public.personal_runner TO chuggy_pool_plane;
GRANT SELECT(tenant) ON TABLE public.personal_runner TO chuggy_boundary_owner;
GRANT SELECT(tenant) ON TABLE public.personal_runner TO chuggy_scheduler;`,
  `GRANT SELECT(owner) ON TABLE public.personal_runner TO chuggy_pool_plane;
GRANT SELECT(owner) ON TABLE public.personal_runner TO chuggy_boundary_owner;
GRANT SELECT(owner) ON TABLE public.personal_runner TO chuggy_scheduler;`,
  `GRANT SELECT(capabilities),UPDATE(capabilities) ON TABLE public.personal_runner TO chuggy_pool_plane;
GRANT SELECT(capabilities) ON TABLE public.personal_runner TO chuggy_scheduler;`,
  `GRANT SELECT(principal) ON TABLE public.personal_runner TO chuggy_pool_plane;
GRANT SELECT(principal) ON TABLE public.personal_runner TO chuggy_boundary_owner;
GRANT SELECT(principal) ON TABLE public.personal_runner TO chuggy_scheduler;`,
  `GRANT UPDATE(last_polled_at) ON TABLE public.personal_runner TO chuggy_pool_plane;
GRANT SELECT(last_polled_at) ON TABLE public.personal_runner TO chuggy_boundary_owner;`,
  `GRANT SELECT(executions_polled_at),UPDATE(executions_polled_at) ON TABLE public.personal_runner TO chuggy_pool_plane;`,
  `GRANT SELECT(runner_package),UPDATE(runner_package) ON TABLE public.personal_runner TO chuggy_pool_plane;`,
  `GRANT SELECT(runner_version),UPDATE(runner_version) ON TABLE public.personal_runner TO chuggy_pool_plane;`,
  `GRANT SELECT(memory_ceiling_mib),UPDATE(memory_ceiling_mib) ON TABLE public.personal_runner TO chuggy_pool_plane;
GRANT SELECT(memory_ceiling_mib) ON TABLE public.personal_runner TO chuggy_scheduler;`,
  `GRANT SELECT(agents_advertised),UPDATE(agents_advertised) ON TABLE public.personal_runner TO chuggy_pool_plane;`,
  `GRANT SELECT(credentials_named),UPDATE(credentials_named) ON TABLE public.personal_runner TO chuggy_pool_plane;
GRANT SELECT(credentials_named) ON TABLE public.personal_runner TO chuggy_boundary_owner;`,
  `GRANT SELECT(memory_room_mib),UPDATE(memory_room_mib) ON TABLE public.personal_runner TO chuggy_pool_plane;
GRANT SELECT(memory_room_mib) ON TABLE public.personal_runner TO chuggy_scheduler;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.personal_runner_project TO chuggy_api;
GRANT SELECT,DELETE ON TABLE public.personal_runner_project TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.personal_runner_project TO chuggy_pool_plane;
GRANT SELECT(tenant) ON TABLE public.personal_runner_project TO chuggy_boundary_owner;
GRANT SELECT(tenant) ON TABLE public.personal_runner_project TO chuggy_scheduler;`,
  `GRANT SELECT(owner) ON TABLE public.personal_runner_project TO chuggy_pool_plane;
GRANT SELECT(owner) ON TABLE public.personal_runner_project TO chuggy_boundary_owner;
GRANT SELECT(owner) ON TABLE public.personal_runner_project TO chuggy_scheduler;`,
  `GRANT SELECT(project) ON TABLE public.personal_runner_project TO chuggy_pool_plane;
GRANT SELECT(project) ON TABLE public.personal_runner_project TO chuggy_boundary_owner;
GRANT SELECT(project) ON TABLE public.personal_runner_project TO chuggy_scheduler;`,
  `GRANT UPDATE(priority) ON TABLE public.personal_runner_project TO chuggy_api;
GRANT SELECT(priority) ON TABLE public.personal_runner_project TO chuggy_pool_plane;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.personal_runner_registration_token TO chuggy_api;
GRANT SELECT,DELETE ON TABLE public.personal_runner_registration_token TO chuggy_boundary_owner;`,
  `GRANT UPDATE(redeemed_at) ON TABLE public.personal_runner_registration_token TO chuggy_api;`,
  `GRANT SELECT ON TABLE public.policy_agreement TO chuggy_agreement_plane;`,
  `GRANT INSERT(principal) ON TABLE public.policy_agreement TO chuggy_agreement_plane;`,
  `GRANT INSERT(policy) ON TABLE public.policy_agreement TO chuggy_agreement_plane;`,
  `GRANT INSERT(version) ON TABLE public.policy_agreement TO chuggy_agreement_plane;`,
  `GRANT INSERT(url) ON TABLE public.policy_agreement TO chuggy_agreement_plane;`,
  `GRANT INSERT(digest) ON TABLE public.policy_agreement TO chuggy_agreement_plane;`,
  `GRANT INSERT(client_address) ON TABLE public.policy_agreement TO chuggy_agreement_plane;`,
  `GRANT INSERT(user_agent) ON TABLE public.policy_agreement TO chuggy_agreement_plane;`,
  `GRANT SELECT ON TABLE public.project TO chuggy_ticket_service;
GRANT SELECT,INSERT,DELETE ON TABLE public.project TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.project TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.project TO chuggy_scheduler;
GRANT SELECT(tenant) ON TABLE public.project TO chuggy_finalizer;
GRANT SELECT(tenant) ON TABLE public.project TO chuggy_pool_plane;
GRANT SELECT(tenant) ON TABLE public.project TO chuggy_boundary_owner;`,
  `GRANT SELECT(project) ON TABLE public.project TO chuggy_api;
GRANT SELECT(project) ON TABLE public.project TO chuggy_scheduler;
GRANT SELECT(project) ON TABLE public.project TO chuggy_finalizer;
GRANT SELECT(project) ON TABLE public.project TO chuggy_pool_plane;`,
  `GRANT SELECT(lifecycle) ON TABLE public.project TO chuggy_api;
GRANT SELECT(lifecycle) ON TABLE public.project TO chuggy_scheduler;
GRANT SELECT(lifecycle) ON TABLE public.project TO chuggy_finalizer;
GRANT SELECT(lifecycle) ON TABLE public.project TO chuggy_pool_plane;
GRANT UPDATE(lifecycle) ON TABLE public.project TO chuggy_boundary_owner;`,
  `GRANT SELECT(lifecycle_generation) ON TABLE public.project TO chuggy_api;
GRANT SELECT(lifecycle_generation) ON TABLE public.project TO chuggy_scheduler;
GRANT SELECT(lifecycle_generation) ON TABLE public.project TO chuggy_finalizer;`,
  `GRANT UPDATE(fencing_epoch) ON TABLE public.project TO chuggy_ticket_service;
GRANT SELECT(fencing_epoch) ON TABLE public.project TO chuggy_api;`,
  `GRANT UPDATE(head) ON TABLE public.project TO chuggy_ticket_service;
GRANT SELECT(head) ON TABLE public.project TO chuggy_api;`,
  `GRANT UPDATE(owner) ON TABLE public.project TO chuggy_ticket_service;`,
  `GRANT UPDATE(lease_expires_at) ON TABLE public.project TO chuggy_ticket_service;`,
  `GRANT UPDATE(recovery_epoch) ON TABLE public.project TO chuggy_ticket_service;`,
  `GRANT UPDATE(ingress_next) ON TABLE public.project TO chuggy_ticket_service;
GRANT UPDATE(ingress_next) ON TABLE public.project TO chuggy_boundary_owner;`,
  `GRANT UPDATE(ticket_next) ON TABLE public.project TO chuggy_boundary_owner;
GRANT UPDATE(ticket_next) ON TABLE public.project TO chuggy_ticket_service;`,
  `GRANT UPDATE(notification_next) ON TABLE public.project TO chuggy_boundary_owner;
GRANT SELECT(notification_next) ON TABLE public.project TO chuggy_api;`,
  `GRANT SELECT(manifest_next),UPDATE(manifest_next) ON TABLE public.project TO chuggy_scheduler;
GRANT UPDATE(manifest_next) ON TABLE public.project TO chuggy_boundary_owner;`,
  `GRANT SELECT(name) ON TABLE public.project TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.project_change TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.project_change TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_connector TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.project_connector_change TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.project_creation_grant TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.project_creation_operation TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_execution_placement TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.project_execution_placement TO chuggy_scheduler;
GRANT SELECT ON TABLE public.project_execution_placement TO chuggy_api;`,
  `GRANT SELECT,INSERT,UPDATE ON TABLE public.project_image TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.project_image TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.project_notification TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.project_notification TO chuggy_api;`,
  `GRANT SELECT ON TABLE public.project_readiness TO chuggy_api;
GRANT SELECT ON TABLE public.project_readiness TO chuggy_ticket_service;
GRANT SELECT,INSERT,DELETE ON TABLE public.project_readiness TO chuggy_boundary_owner;`,
  `GRANT UPDATE(ready) ON TABLE public.project_readiness TO chuggy_ticket_service;
GRANT UPDATE(ready) ON TABLE public.project_readiness TO chuggy_boundary_owner;`,
  `GRANT UPDATE(generation) ON TABLE public.project_readiness TO chuggy_boundary_owner;`,
  `GRANT SELECT ON TABLE public.project_repository TO chuggy_finalizer;
GRANT SELECT,INSERT,DELETE ON TABLE public.project_repository TO chuggy_boundary_owner;`,
  `GRANT UPDATE(recovery_epoch) ON TABLE public.project_repository TO chuggy_boundary_owner;`,
  `GRANT UPDATE(landing_mode) ON TABLE public.project_repository TO chuggy_boundary_owner;`,
  `GRANT UPDATE(retired_at) ON TABLE public.project_repository TO chuggy_boundary_owner;`,
  `GRANT UPDATE(pipelines_writable) ON TABLE public.project_repository TO chuggy_boundary_owner;`,
  `GRANT UPDATE(landing_kind) ON TABLE public.project_repository TO chuggy_boundary_owner;`,
  `GRANT UPDATE(landing_policy) ON TABLE public.project_repository TO chuggy_boundary_owner;`,
  `GRANT UPDATE(pipelines_runnable) ON TABLE public.project_repository TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.project_repository_bind_operation TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_session_placement TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,UPDATE ON TABLE public.project_theme TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.project_theme TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.project_theme_override TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.project_vacancy TO chuggy_boundary_owner;`,
  `GRANT SELECT ON TABLE public.recovery_epoch TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.recovery_epoch TO chuggy_scheduler;
GRANT SELECT ON TABLE public.recovery_epoch TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.recovery_epoch TO chuggy_finalizer;
GRANT SELECT ON TABLE public.recovery_epoch TO chuggy_pool_plane;`,
  `GRANT SELECT(ordinal) ON TABLE public.recovery_epoch TO chuggy_api;`,
  `GRANT SELECT(epoch) ON TABLE public.recovery_epoch TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.repository_action TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.repository_action TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.repository_configuration_import TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.repository_configuration_import TO chuggy_api;`,
  `GRANT UPDATE(attempted_at) ON TABLE public.repository_configuration_import TO chuggy_boundary_owner;`,
  `GRANT UPDATE(repository_commit) ON TABLE public.repository_configuration_import TO chuggy_boundary_owner;`,
  `GRANT UPDATE(result) ON TABLE public.repository_configuration_import TO chuggy_boundary_owner;`,
  `GRANT UPDATE(absent) ON TABLE public.repository_configuration_import TO chuggy_boundary_owner;`,
  `GRANT UPDATE(refusals) ON TABLE public.repository_configuration_import TO chuggy_boundary_owner;`,
  `GRANT UPDATE(refusal_count) ON TABLE public.repository_configuration_import TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.repository_configuration_provenance TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.repository_configuration_provenance TO chuggy_api;
GRANT SELECT ON TABLE public.repository_configuration_provenance TO chuggy_ticket_service;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.repository_configuration_version TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.repository_configuration_version TO chuggy_api;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.repository_configuration_workload_path TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.repository_configuration_workload_path TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.scheduler_incident TO chuggy_scheduler;
GRANT SELECT,INSERT,DELETE ON TABLE public.scheduler_incident TO chuggy_boundary_owner;`,
  `GRANT SELECT ON TABLE public.schema_migration TO chuggy_api;
GRANT SELECT ON TABLE public.schema_migration TO chuggy_ticket_service;
GRANT SELECT ON TABLE public.schema_migration TO chuggy_scheduler;
GRANT SELECT ON TABLE public.schema_migration TO chuggy_finalizer;
GRANT SELECT ON TABLE public.schema_migration TO chuggy_configuration_importer;
GRANT SELECT ON TABLE public.schema_migration TO chuggy_pool_plane;
GRANT SELECT ON TABLE public.schema_migration TO chuggy_access_plane;
GRANT SELECT ON TABLE public.schema_migration TO chuggy_metrics_plane;
GRANT SELECT ON TABLE public.schema_migration TO chuggy_agreement_plane;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.selector_project_settings TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.selector_project_settings TO chuggy_api;`,
  `GRANT SELECT(tenant) ON TABLE public.selector_project_settings TO chuggy_scheduler;`,
  `GRANT SELECT(project) ON TABLE public.selector_project_settings TO chuggy_scheduler;`,
  `GRANT SELECT(north_star) ON TABLE public.selector_project_settings TO chuggy_scheduler;`,
  `GRANT SELECT(thread_standing_rules) ON TABLE public.selector_project_settings TO chuggy_scheduler;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.selector_project_settings_history TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.selector_project_settings_history TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(generation) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(state) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(lease_owner) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(lease_expires_at) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(placement) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(evidence) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(idle_since) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(ended_at) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(cleanup_completed_at) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT UPDATE(pool_refusal) ON TABLE public.session_attempt TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,UPDATE ON TABLE public.session_launch TO chuggy_scheduler;
GRANT SELECT ON TABLE public.session_launch TO chuggy_pool_plane;`,
  `GRANT SELECT ON TABLE public.session_routing TO chuggy_boundary_owner;
GRANT SELECT,INSERT,UPDATE ON TABLE public.session_routing TO chuggy_scheduler;`,
  `GRANT SELECT,INSERT ON TABLE public.session_store_batch TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.session_turn TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.session_turn TO chuggy_metrics_plane;`,
  `GRANT SELECT(session) ON TABLE public.session_turn TO chuggy_metrics_plane;`,
  `GRANT UPDATE(state) ON TABLE public.session_turn TO chuggy_boundary_owner;
GRANT SELECT(state) ON TABLE public.session_turn TO chuggy_metrics_plane;`,
  `GRANT UPDATE(attempt) ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT UPDATE(claim_generation) ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT UPDATE(attempts_spent) ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT UPDATE(result) ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT UPDATE(failure) ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT UPDATE(batch_first) ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT UPDATE(batch_last) ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT UPDATE(claimed_at) ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT UPDATE(ended_at) ON TABLE public.session_turn TO chuggy_boundary_owner;
GRANT SELECT(ended_at) ON TABLE public.session_turn TO chuggy_metrics_plane;`,
  `GRANT UPDATE(model) ON TABLE public.session_turn TO chuggy_boundary_owner;
GRANT SELECT(model) ON TABLE public.session_turn TO chuggy_metrics_plane;`,
  `GRANT UPDATE(tokens) ON TABLE public.session_turn TO chuggy_boundary_owner;
GRANT SELECT(tokens) ON TABLE public.session_turn TO chuggy_metrics_plane;`,
  `GRANT UPDATE(cost_micros) ON TABLE public.session_turn TO chuggy_boundary_owner;
GRANT SELECT(cost_micros) ON TABLE public.session_turn TO chuggy_metrics_plane;`,
  `GRANT UPDATE(duration_ms) ON TABLE public.session_turn TO chuggy_boundary_owner;
GRANT SELECT(duration_ms) ON TABLE public.session_turn TO chuggy_metrics_plane;`,
  `GRANT UPDATE(tools) ON TABLE public.session_turn TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.session_turn_context TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT,DELETE ON TABLE public.tenant TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant),INSERT(tenant) ON TABLE public.tenant TO chuggy_access_plane;`,
  `GRANT SELECT(display_name),INSERT(display_name),UPDATE(display_name) ON TABLE public.tenant TO chuggy_access_plane;`,
  `GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE public.theme_choice TO chuggy_boundary_owner;`,
  `GRANT SELECT ON TABLE public.thread_wake_cursor TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.thread_wake_cursor TO chuggy_scheduler;`,
  `GRANT UPDATE(sequence) ON TABLE public.thread_wake_cursor TO chuggy_boundary_owner;`,
  `GRANT SELECT,INSERT ON TABLE public.ticket_definition TO chuggy_ticket_service;
GRANT SELECT,DELETE ON TABLE public.ticket_definition TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.ticket_definition TO chuggy_scheduler;
GRANT SELECT ON TABLE public.ticket_definition TO chuggy_finalizer;`,
  `GRANT SELECT(tenant) ON TABLE public.ticket_definition TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.ticket_definition TO chuggy_metrics_plane;`,
  `GRANT SELECT(project) ON TABLE public.ticket_definition TO chuggy_api;
GRANT SELECT(project) ON TABLE public.ticket_definition TO chuggy_metrics_plane;`,
  `GRANT SELECT(ticket) ON TABLE public.ticket_definition TO chuggy_api;
GRANT SELECT(ticket) ON TABLE public.ticket_definition TO chuggy_metrics_plane;`,
  `GRANT UPDATE(definition) ON TABLE public.ticket_definition TO chuggy_ticket_service;`,
  `GRANT UPDATE(digest) ON TABLE public.ticket_definition TO chuggy_ticket_service;`,
  `GRANT UPDATE(brief) ON TABLE public.ticket_definition TO chuggy_ticket_service;
GRANT SELECT(brief) ON TABLE public.ticket_definition TO chuggy_api;`,
  `GRANT UPDATE(overrides) ON TABLE public.ticket_definition TO chuggy_ticket_service;
GRANT SELECT(overrides) ON TABLE public.ticket_definition TO chuggy_api;
GRANT SELECT(overrides) ON TABLE public.ticket_definition TO chuggy_metrics_plane;`,
  `GRANT UPDATE(selection) ON TABLE public.ticket_definition TO chuggy_ticket_service;
GRANT SELECT(selection) ON TABLE public.ticket_definition TO chuggy_api;
GRANT SELECT(selection) ON TABLE public.ticket_definition TO chuggy_metrics_plane;`,
  `GRANT SELECT(repository) ON TABLE public.ticket_definition TO chuggy_metrics_plane;`,
  `GRANT SELECT,INSERT ON TABLE public.ticket_projection TO chuggy_ticket_service;
GRANT SELECT,DELETE ON TABLE public.ticket_projection TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.ticket_projection TO chuggy_api;
GRANT SELECT(tenant) ON TABLE public.ticket_projection TO chuggy_scheduler;
GRANT SELECT(tenant) ON TABLE public.ticket_projection TO chuggy_metrics_plane;
GRANT SELECT(tenant) ON TABLE public.ticket_projection TO chuggy_finalizer;`,
  `GRANT SELECT(project) ON TABLE public.ticket_projection TO chuggy_api;
GRANT SELECT(project) ON TABLE public.ticket_projection TO chuggy_scheduler;
GRANT SELECT(project) ON TABLE public.ticket_projection TO chuggy_metrics_plane;
GRANT SELECT(project) ON TABLE public.ticket_projection TO chuggy_finalizer;`,
  `GRANT SELECT(ticket) ON TABLE public.ticket_projection TO chuggy_api;
GRANT SELECT(ticket) ON TABLE public.ticket_projection TO chuggy_scheduler;
GRANT SELECT(ticket) ON TABLE public.ticket_projection TO chuggy_metrics_plane;
GRANT SELECT(ticket) ON TABLE public.ticket_projection TO chuggy_finalizer;`,
  `GRANT UPDATE(phase) ON TABLE public.ticket_projection TO chuggy_ticket_service;
GRANT SELECT(phase) ON TABLE public.ticket_projection TO chuggy_api;
GRANT SELECT(phase) ON TABLE public.ticket_projection TO chuggy_metrics_plane;
GRANT SELECT(phase) ON TABLE public.ticket_projection TO chuggy_finalizer;`,
  `GRANT UPDATE(seq) ON TABLE public.ticket_projection TO chuggy_ticket_service;
GRANT SELECT(seq) ON TABLE public.ticket_projection TO chuggy_api;`,
  `GRANT SELECT(configuration_revision) ON TABLE public.ticket_projection TO chuggy_api;
GRANT UPDATE(configuration_revision) ON TABLE public.ticket_projection TO chuggy_ticket_service;`,
  `GRANT UPDATE(configuration_digest) ON TABLE public.ticket_projection TO chuggy_ticket_service;`,
  `GRANT SELECT(dependable) ON TABLE public.ticket_projection TO chuggy_api;
GRANT UPDATE(dependable) ON TABLE public.ticket_projection TO chuggy_ticket_service;`,
  `GRANT SELECT(escalation) ON TABLE public.ticket_projection TO chuggy_api;
GRANT UPDATE(escalation) ON TABLE public.ticket_projection TO chuggy_ticket_service;
GRANT SELECT(escalation) ON TABLE public.ticket_projection TO chuggy_metrics_plane;`,
  `GRANT SELECT(escalation_evidence) ON TABLE public.ticket_projection TO chuggy_api;
GRANT UPDATE(escalation_evidence) ON TABLE public.ticket_projection TO chuggy_ticket_service;`,
  `GRANT SELECT(revision) ON TABLE public.ticket_projection TO chuggy_api;
GRANT UPDATE(revision) ON TABLE public.ticket_projection TO chuggy_ticket_service;`,
  `GRANT SELECT,INSERT ON TABLE public.ticket_source TO chuggy_ticket_service;
GRANT SELECT,INSERT,DELETE ON TABLE public.ticket_source TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.ticket_source TO chuggy_scheduler;`,
  `GRANT SELECT(tenant) ON TABLE public.ticket_source TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.ticket_source TO chuggy_api;`,
  `GRANT SELECT(ticket) ON TABLE public.ticket_source TO chuggy_api;`,
  `GRANT SELECT(source) ON TABLE public.ticket_source TO chuggy_api;`,
  `GRANT SELECT(repository) ON TABLE public.ticket_source TO chuggy_api;`,
  `GRANT SELECT(commit) ON TABLE public.ticket_source TO chuggy_api;`,
  `GRANT SELECT(ref) ON TABLE public.ticket_source TO chuggy_api;`,
  `GRANT SELECT,INSERT ON TABLE public.ticket_take TO chuggy_boundary_owner;
GRANT SELECT ON TABLE public.ticket_take TO chuggy_api;
GRANT SELECT ON TABLE public.ticket_take TO chuggy_scheduler;`,
  `GRANT SELECT,INSERT ON TABLE public.worker_artifact_reservation TO chuggy_boundary_owner;`,
  `GRANT SELECT(tenant) ON TABLE public.worker_artifact_reservation TO chuggy_api;`,
  `GRANT SELECT(project) ON TABLE public.worker_artifact_reservation TO chuggy_api;`,
  `GRANT SELECT(execution) ON TABLE public.worker_artifact_reservation TO chuggy_api;`,
  `GRANT SELECT(attempt) ON TABLE public.worker_artifact_reservation TO chuggy_api;`,
  `GRANT SELECT(path) ON TABLE public.worker_artifact_reservation TO chuggy_api;`,
  `GRANT SELECT(digest) ON TABLE public.worker_artifact_reservation TO chuggy_api;`,
  `GRANT SELECT(bytes) ON TABLE public.worker_artifact_reservation TO chuggy_api;`,
];
