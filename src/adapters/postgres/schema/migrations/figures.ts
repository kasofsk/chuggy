/**
 * The bounds and rosters the replaced versions rendered into the schema, under
 * the names the suites know them by. The baseline states each as literal text,
 * so `test/postgres/baselineFigures.test.ts` reads the server for every one the
 * schema still states and refuses a schema that disagrees with it.
 */

import {
  ticketRunStepFailureFunction,
  ticketRunnerLossFunction,
  ticketUpdatedDependenciesFunction,
} from "../shared.ts";

/**
 * The mailbox bound version 9 rendered from `sessionTurnInputCharsMax`, which
 * version 11 widened. The schema no longer states it.
 */
export const leadObservationTokensPerDecisionAt009 = 17_360_363;

/** The mailbox bound version 11 rendered from `sessionTurnInputCharsMax`, which `session_turn_text_is_bounded` holds. */
export const leadObservationTokensPerDecisionAt011 = 45_510_363;

/** The longest invocation an execution attempt's column admits, in bytes of its text: the carrier a pod's task travels in. */
export const attemptInvocationBytesMax = 131_072;

/** The longest invocation a session attempt's column admits, in bytes of its text: the carrier a pod's task travels in. */
export const sessionAttemptInvocationBytesMax = 131_072;

/** The functions a ticket read joins laterally per ticket, each declared to answer one row, by the signature `ALTER FUNCTION` names it by. */
export const ticketReadFunctionsAt103 = [
  ticketUpdatedDependenciesFunction,
  ticketRunnerLossFunction,
  ticketRunStepFailureFunction,
].map((name) => `public.${name}(text, text, bigint)`);

/** The most credentials of one account's agent whose readings are kept; one arriving at the bound evicts the oldest. */
export const agentAccountCredentialsKeptMaxAt163 = 16;

/** How long after its last poll a runner's names still count toward its account's pause. */
export const agentAccountRunnerPolledSecsMaxAt170 = 120;

/** How long after its last poll a runner naming a credential keeps that credential from retirement. */
export const agentAccountRunnerPolledSecsMaxAt171 = 120;

/** The longest display name a tenant takes, in characters. */
export const tenantDisplayNameCharsMaxAt186 = 100;

/** How far past each read a credential turned off reads as held. */
export const agentAccountCredentialOffSecsAt191 = 2_592_000;

/** The most credentials of one account's agent turned off at once, as many as a runner names of one agent. */
export const agentAccountCredentialsOffMaxAt191 = 16;

/** The longest access token name an operation records, in characters. */
export const accessTokenNameCharsMaxAt212 = 64;

/** What keeps a project from deletion, each by the relation that holds it, in the order `project_deletion_holds` reads them. */
export const projectDeletionHoldingsAt222 = {
  ReleasedTicket: "journal_entry",
  Execution: "execution",
  Session: "agent_session",
  ActionObservation: "action_observation",
} as const;

/** Every relation `delete_unrun_project` empties of the project, in the order it deletes them. */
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
