import {
  ticketRunStepFailureFunction,
  ticketRunnerLossFunction,
  ticketUpdatedDependenciesFunction,
} from "../shared.ts";

export const leadObservationTokensPerDecisionAt009 = 17_360_363;

export const leadObservationTokensPerDecisionAt011 = 45_510_363;

export const attemptInvocationBytesMax = 131_072;

export const sessionAttemptInvocationBytesMax = 131_072;

export const ticketReadFunctionsAt103 = [
  ticketUpdatedDependenciesFunction,
  ticketRunnerLossFunction,
  ticketRunStepFailureFunction,
].map((name) => `public.${name}(text, text, bigint)`);

export const agentAccountCredentialsKeptMaxAt163 = 16;

export const agentAccountRunnerPolledSecsMaxAt170 = 120;

export const agentAccountRunnerPolledSecsMaxAt171 = 120;

export const tenantDisplayNameCharsMaxAt186 = 100;

export const agentAccountCredentialOffSecsAt191 = 2_592_000;

export const agentAccountCredentialsOffMaxAt191 = 16;

export const accessTokenNameCharsMaxAt212 = 64;

export const projectDeletionHoldingsAt222 = {
  ReleasedTicket: "journal_entry",
  Execution: "execution",
  Session: "agent_session",
  ActionObservation: "action_observation",
} as const;

export const projectDeletionRelationsAt222 = [
  "project_connector_change",
  "project_connector",
  "access_token",
  "draft_brief_check",
  "draft_brief_image",
  "draft_brief_link",
  "draft_revision",
  "draft_brief",
  "draft",
  "epic_ticket",
  "epic",
  "epic_change",
  "dispatch_candidate_dependency",
  "dispatch_candidate",
  "dispatch_view",
  "selector_project_settings",
  "selector_project_settings_history",
  "scheduler_incident",
  "decision_input",
  "operation",
  "project_readiness",
  "project_change",
  "project_notification",
  "member_thread_limit",
  "project_execution_placement",
  "project_session_placement",
  "personal_runner_project",
  "ticket_projection",
  "ticket_definition",
  "ticket_source",
  "input_bundle_reference",
  "input_bundle",
  "repository_action",
  "repository_configuration_import",
  "project_repository_bind_operation",
  "project_repository",
  "repository_configuration_workload_path",
  "repository_configuration_provenance",
  "repository_configuration_version",
  "configuration_revision",
  "project_creation_operation",
] as const;
