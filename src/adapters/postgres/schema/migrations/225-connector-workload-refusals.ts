/**
 * A release whose overrides or brief's check lines would reach a workload
 * listing a connector's credential is settled under the fault's own code.
 *
 * `decision_input_outcome_is_known` IS REPLACED, admitting
 * `OverridesReachConnectorWorkload` and `BriefChecksReachConnectorWorkload`
 * beside every code it admitted, so no stored row is refused by the new
 * constraint.
 */

import type { Migration } from "../shared.ts";

export const migration225: Migration = {
  version: 225,
  name: "a release whose overrides or checks reach a connector workload is refused under the fault's own code",
  statements: [
    `ALTER TABLE public.decision_input
       DROP CONSTRAINT decision_input_outcome_is_known,
       ADD CONSTRAINT decision_input_outcome_is_known CHECK ((outcome_code IS NULL OR (outcome_code = ANY (ARRAY[
           'TicketAlreadyExists',
           'SelfDependency',
           'TicketNotFound',
           'TicketNotPending',
           'TicketIdentityMismatch',
           'TicketNotRevocable',
           'TicketNotResumable',
           'DependenciesNotFound',
           'DependenciesRevoked',
           'DependencyCycle',
           'DependenciesIncomplete',
           'TicketRevisionStale',
           'TaskNotCurrent',
           'FinalizationNotCurrent',
           'EvaluationNotCurrent',
           'AuthoringChanged',
           'ConfigurationInvalid',
           'TicketChanged',
           'SelectionChanged',
           'ExecutionSourceUnreadable',
           'ExecutionSourceDenied',
           'BriefNamesNoRepository',
           'BriefChecksUncommanded',
           'ConfigurationFromAnotherRepository',
           'SelectionUnknown',
           'SelectionUnsupported',
           'ProgramExceedsPlan',
           'ProgramSkipsBriefChecks',
           'OverridesUnsupported',
           'OverridesUnknown',
           'TicketCapacityReached',
           'FinalizationRequestClosed',
           'OverridesMoveDefinition',
           'ApprovalAsWork',
           'OverridesChangeApprovalRunner',
           'ApprovalNotRunnable',
           'ApprovalNotAnswerable',
           'ProgramStageOutOfPosition',
           'OverridesReachConnectorWorkload',
           'BriefChecksReachConnectorWorkload'
         ]::text[]))))`,
  ],
};
