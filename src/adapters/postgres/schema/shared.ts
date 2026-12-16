export interface Migration {
  readonly version: number;
  readonly name: string;
  readonly statements: readonly string[];
}

export const ticketServiceRole = "chuggy_ticket_service";
export const apiRole = "chuggy_api";
export const selectorServiceRole = "chuggy_selector_service";
export const selectorControlRole = "chuggy_selector_control";
export const selectorReviewRole = "chuggy_selector_review";
export const selectorProjectThreadSettingsFunction =
  "update_selector_project_thread_settings";

export const cancellationFunction = "cancel_pending_operation";
export const acceptanceFunction = "accept_operation";
export const dispatchAcceptanceFunction = "accept_dispatch_operation";
export const repositoryConfigurationImportRecordFunction =
  "record_repository_configuration_import";
export const repositoryActionImportFunction = "import_repository_actions";
export const actionObservationRecordFunction = "record_action_observation";
export const ticketLandedCommitReadFunction = "read_ticket_landed_commit";
export const actionDeclaringBindingReadFunction =
  "read_action_declaring_binding";
export const repositoryLandedTicketsReadFunction =
  "read_repository_landed_tickets";
export const ticketLandingsReadFunction = "read_ticket_landings";
export const ticketProposedLandingReadFunction = "read_ticket_proposed_landing";
export const projectCreateFunction = "create_project";
export const projectCreationGrantsFunction = "record_project_creation_grants";
export const repositoryBindingReadFunction = "read_project_repository_binding";
export const repositoryBindingWriteFunction = "bind_project_repository";
export const repositoryBindingListFunction = "list_project_repository_bindings";
export const repositoryBindingListAllFunction = "list_repository_bindings";
export const repositoryLandingReadFunction = "read_project_repository_landing";
export const repositoryLandingWriteFunction = "set_project_repository_landing";
export const repositoryRetirementWriteFunction = "retire_project_repository";
export const connectorReadFunction = "read_project_connector";
export const connectorListFunction = "list_project_connectors";
export const connectorWriteFunction = "write_project_connector";
export const connectorRemoveFunction = "remove_project_connector";
export const connectorChangesListFunction = "list_project_connector_changes";
export const executionPlacementSetFunction = "set_project_execution_placement";
export const sessionPlacementSetFunction = "set_project_session_placement";
export const sessionRouteFunction = "session_route";
export const sessionRunnerStandingFunction = "session_runner_standing";
export const forgeInstallationRecordFunction = "record_forge_installation";
export const draftCreateFunction = "create_draft";
export const draftReviseFunction = "revise_draft";
export const draftReleaseFunction = "release_draft_fenced";
export const notificationPublishFunction = "publish_project_notification";
export const projectChangeAppendFunction = "append_project_change";
export const projectChangeSweepFunction = "sweep_project_change";
export const projectChangeRetainedFunction = "project_change_retains";
export const boundaryOwnerRole = "chuggy_boundary_owner";
export const schedulerRole = "chuggy_scheduler";
export const workerPlaneRole = "chuggy_worker_plane";
export const poolPlaneRole = "chuggy_pool_plane";
export const accessPlaneRole = "chuggy_access_plane";
export const metricsPlaneRole = "chuggy_metrics_plane";
export const agreementPlaneRole = "chuggy_agreement_plane";
export const poolSessionAssignmentsFunction = "pool_session_assignments";
export const personalRunnerFenceFunction = "fence_personal_runner_attempts";
export const chatHostSessionsAwaitingFunction =
  "chat_host_sessions_awaiting_claim";
export const chatHostSessionOpenFunction = "open_chat_host_session_attempt";
export const chatHostSessionAssignmentsFunction =
  "chat_host_session_assignments";
export const chatHostSessionHoldingFunction =
  "chat_host_session_attempt_holding";
export const chatHostSessionRenewFunction = "renew_chat_host_session_attempt";
export const chatHostSessionHeldFunction = "chat_host_session_attempt_held";
export const chatHostSessionRefuseFunction = "refuse_chat_host_session_attempt";
export const chatHostSessionReleaseFunction =
  "release_chat_host_session_attempt";
export const chatHostSessionImagesFunction = "chat_host_session_images";
export const chatHostFenceFunction = "fence_chat_host_attempts";
export const chatHostSessionUnlistedEndFunction =
  "end_unlisted_chat_host_session_attempts";
export const executionAttemptStartedFunction = "execution_attempt_started";
export const executionTicketRegisteredFunction = "execution_ticket_registered";
export const executionBetweenStagesFunction = "execution_between_stages";
export const personalRunnerHoldingCompletionsFunction =
  "personal_runner_holding_completions";
export const configurationImporterRole = "chuggy_configuration_importer";
export const workerRunBindingFunction = "worker_run_binding";
export const workerRunConfigurationFunction = "record_worker_run_configuration";
export const workerRunTranscriptFunction = "record_worker_run_transcript_batch";
export const workerRunTurnsFunction = "record_worker_run_turns";
export const workerRunTotalFunction = "record_worker_run_total";
export const workerRunContextFunction = "record_worker_run_context";
export const agentAccountFunction = "execution_attempt_agent_account";
export const workerRunUsageFunction = "record_worker_run_usage";
export const workerRunLimitFunction = "record_worker_run_limit";
export const agentAccountPauseFunction = "agent_account_pause";
export const agentAccountPauseHoldingFunction = "agent_account_pause_holding";
export const agentAccountCredentialPauseFunction =
  "agent_account_credential_pause";
export const agentAccountNamedPauseFunction = "agent_account_named_pause";
export const agentAccountNamedCredentialPausesFunction =
  "agent_account_named_credential_pauses";
export const agentAccountCredentialKeptFunction =
  "agent_account_credential_kept";
export const agentAccountSettingsFunction = "agent_account_settings";
export const agentAccountSessionPausedFunction = "agent_account_session_paused";
export const agentAccountStandingFunction = "agent_account_standing";
export const agentAccountCredentialStandingFunction =
  "agent_account_credential_standing";
export const agentAccountSettingWriteFunction = "write_agent_account_setting";
export const agentAccountPressFunction = "press_agent_account";
export const agentAccountCredentialRetireFunction =
  "retire_agent_account_credential";
export const agentAccountCredentialHoldsFunction =
  "agent_account_credential_holds";
export const agentAccountCredentialOffFunction =
  "turn_off_agent_account_credential";
export const agentAccountCredentialOnFunction =
  "turn_on_agent_account_credential";
export const sessionOpenFunction = "open_agent_session";
export const sessionCloseFunction = "close_agent_session";
export const sessionTurnEnqueueFunction = "enqueue_session_turn";
export const sessionsAwaitingPlacementFunction = "sessions_awaiting_placement";
export const sessionAttemptOpenFunction = "open_session_attempt";
export const sessionAttemptPlaceFunction = "place_session_attempt";
export const sessionAttemptEndFunction = "end_session_attempt";
export const sessionAttemptReapLapsedFunction = "reap_lapsed_session_attempts";
export const sessionAttemptReapIdleFunction = "reap_idle_session_attempts";
export const sessionPoolTurnWithdrawFunction = "withdraw_unserved_pool_turns";
export const sessionAttemptFenceFunction = "fence_old_epoch_session_attempts";
export const sessionAttemptCleanupFunction =
  "session_attempts_awaiting_cleanup";
export const sessionAttemptObservationFunction =
  "session_attempts_awaiting_observation";
export const sessionAttemptTurnFailureFunction = "session_attempt_turn_failure";
export const sessionAttemptCleanupCompletedFunction =
  "session_attempt_cleanup_completed";
export const sessionAttemptBindingFunction = "session_attempt_binding";
export const sessionAttemptReadFunction = "read_session_attempt";
export const sessionTaskReadFunction = "read_session_task";
export const sessionAttemptHeartbeatFunction = "heartbeat_session_attempt";
export const sessionAttemptLoseFunction = "lose_session_attempt";
export const sessionBearerTurnFailureFunction = "session_bearer_turn_failure";
export const sessionAttemptWithdrawFunction = "withdraw_session_attempt";
export const sessionReferenceBindFunction = "bind_session_reference";
export const sessionTurnClaimFunction = "claim_session_turn";
export const sessionTurnAnswerFunction = "answer_session_turn";
export const sessionTurnFailFunction = "fail_session_turn";
export const sessionStoreBatchRecordFunction = "record_session_store_batch";
export const sessionStoreReadFunction = "read_session_store";
export const sessionStreamListFunction = "list_session_streams";
export const sessionBearerAuthenticateFunction = "authenticate_session_bearer";
export const sessionTurnReleaseFunction = "release_session_attempt_turns";
export const projectDraftsReadFunction = "read_project_drafts";
export const sessionStoreBatchesReadFunction = "read_session_store_batches";
export const sessionStoreStreamListFunction = "list_session_store_streams";
export const sessionContextReadFunction = "read_session_context";
export const sessionOpeningReadFunction = "read_session_opening";
export const sessionCapabilitiesSetFunction = "set_session_capabilities";
export const threadOpenFunction = "open_member_thread";
export const threadMessageEnqueueFunction = "enqueue_thread_message";
export const threadCloseFunction = "close_member_thread";
export const threadRenameFunction = "rename_member_thread";
export const threadHideFunction = "hide_member_thread";
export const threadTurnStopFunction = "stop_thread_turn";
export const sessionTurnStoppedFunction = "session_turn_stopped";
export const sessionLivePublishFunction = "publish_session_live";
export const threadWakeFunction = "wake_member_thread";
export const projectThreadsReadFunction = "read_project_threads";
export const threadStandingReadFunction = "read_thread_standing";
export const threadWakeCandidatesFunction = "thread_wake_candidates";
export const threadWakeCursorAdvanceFunction = "advance_thread_wake_cursor";
export const threadWakeHorizonFunction = "thread_wake_horizon";
export const threadLimitFunction = "member_thread_limit";
export const threadLimitSetFunction = "set_member_thread_limit";
export const unscopedThreadOpenFunction = "open_unscoped_thread";
export const memberThreadsReadFunction = "read_member_threads";
export const finalizerRole = "chuggy_finalizer";
export const completionFunction = "submit_task_completion";
export const sourceUnrecordedResult = "SourceUnrecorded";
export const workResultUnrecordedResult = "WorkResultUnrecorded";
export const finalizationFunction = "submit_finalization_result";
export const ticketRunnerLossFunction = "ticket_runner_loss";
export const runnerLostTicketsFunction = "runner_lost_tickets";
export const runnerLossResumeFunction = "submit_runner_loss_resume";
export const ticketRateLimitResumableFunction = "ticket_rate_limit_resumable";
export const rateLimitedTicketsFunction = "rate_limited_tickets";
export const rateLimitResumeFunction = "submit_rate_limit_resume";
export const ticketUsageResumeFunction = "ticket_usage_resume";
export const configurationFollowingCandidatesFunction =
  "configuration_following_candidates";
export const configurationFollowingMoveFunction =
  "follow_configuration_revision";
export const ticketRunStepFailureFunction = "ticket_run_step_failure";
export const ticketUpdatedDependenciesFunction = "ticket_updated_dependencies";
export const ticketFinalizationRankFunction = "ticket_finalization_rank";
export const projectLandingQueueCandidatesFunction =
  "project_landing_queue_candidates";
export const ticketEvaluationStacksReadFunction =
  "read_ticket_evaluation_stacks";
export const stackInvalidationFunction = "submit_stack_invalidation";
export const activeWorkFunction = "project_active_work";
export const backlogFunction = "execution_backlog";
export const statusMoveFunction = "execution_status_move_is_legal";
export const digestFoldFunction = "result_digest_fold";
export const accountIdentityFunction = "project_capacity_account";

export function roleStatement(role: string): string {
  return `
  DO $$
  BEGIN
    IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '${role}') THEN
      CREATE ROLE ${role} NOLOGIN;
    END IF;
  EXCEPTION WHEN duplicate_object THEN
    NULL;
  END
  $$
`;
}

export const draftInEpicFunction = "create_draft_in_epic";

export const projectDeletionHoldsFunction = "project_deletion_holds";

export const projectDeleteFunction = "delete_unrun_project";

export const projectVacatedFunction = "project_vacated";

export const projectVacancyFillFunction = "fill_project_vacancy";

export const tenantDeletionHoldsFunction = "tenant_deletion_holds";

export const tenantDeleteFunction = "delete_unrun_tenant";

export const threadJobWakeViewFunction = "thread_job_wake_view";

export const threadJobWakeFunction = "wake_thread_job";

export const ownedThemesFunction = "owned_themes";
export const ownedThemeCreateFunction = "create_owned_theme";
export const ownedThemeWriteFunction = "write_owned_theme";
export const ownedThemeDeleteFunction = "delete_owned_theme";
export const themeChoiceReadFunction = "read_theme_choice";
export const themeChoiceWriteFunction = "write_theme_choice";
export const projectThemeSetFunction = "set_project_theme";
export const projectThemeOverrideReadFunction = "read_project_theme_override";
export const projectThemeOverrideWriteFunction = "write_project_theme_override";
export const projectImageSetFunction = "set_project_image";
