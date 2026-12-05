import { migration001 } from "./001-baseline.ts";
import { migration002 } from "./002-worker-pool.ts";
import { migration003 } from "./003-no-handoff.ts";
import { migration004 } from "./004-no-accounts.ts";
import { migration005 } from "./005-three-deletions.ts";
import { migration006 } from "./006-rename.ts";
import { migration007 } from "./007-finalization-unavailable.ts";
import { migration008 } from "./008-escalation-sum.ts";
import { migration009 } from "./009-work-fanout.ts";
import { migration010 } from "./010-task-identity.ts";
import { migration011 } from "./011-evaluator-keys.ts";
import { migration012 } from "./012-task-report.ts";
import { migration013 } from "./013-released-ticket.ts";
import { migration014 } from "./014-ticket-events.ts";
import { migration015 } from "./015-ticket-commands.ts";
import { migration016 } from "./016-ticket-update.ts";
import { migration017 } from "./017-ticket-repin.ts";
import { migration018 } from "./018-attempt-invocation.ts";
import { migration019 } from "./019-session-invocation.ts";
import { migration020 } from "./020-worker-pool-class.ts";
import { migration021 } from "./021-scheduler-reads-pools.ts";
import { migration022 } from "./022-worker-pool-fencing.ts";
import { migration023 } from "./023-worker-pool-release-ends.ts";
import { migration024 } from "./024-scheduler-writes-placement.ts";
import { migration025 } from "./025-pool-harness-heartbeat.ts";
import { migration026 } from "./026-project-creation.ts";
import { migration027 } from "./027-forge-claim-per-tenant.ts";
import { migration028 } from "./028-binding-lands-by-pull-request.ts";
import { migration029 } from "./029-project-execution-placement.ts";
import { migration030 } from "./030-api-reads-worker-error.ts";
import { migration031 } from "./031-session-bearer-turn-failure.ts";
import { migration032 } from "./032-session-placement.ts";
import { migration033 } from "./033-pool-sessions.ts";
import { migration034 } from "./034-held-proposal-currency.ts";
import { migration035 } from "./035-thread-turn-stop.ts";
import { migration036 } from "./036-repository-actions.ts";
import { migration037 } from "./037-action-observations.ts";
import { migration038 } from "./038-action-reach.ts";
import { migration039 } from "./039-brief-images.ts";
import { migration040 } from "./040-configuration-overrides.ts";
import { migration041 } from "./041-session-closed-evidence.ts";
import { migration042 } from "./042-lead-succession.ts";
import { migration043 } from "./043-parked-overrides.ts";
import { migration044 } from "./044-ticket-landings.ts";
import { migration045 } from "./045-selector-attempt-revision.ts";
import { migration046 } from "./046-invite-links.ts";
import { migration047 } from "./047-workspace-links.ts";
import { migration048 } from "./048-personal-runner.ts";
import { migration049 } from "./049-personal-sessions.ts";
import { migration050 } from "./050-personal-executions.ts";
import { migration051 } from "./051-execution-owner-read.ts";
import { migration052 } from "./052-retirement-releases-repository.ts";
import { migration053 } from "./053-release-pairing-refusals.ts";
import { migration054 } from "./054-change-base-reference.ts";
import { migration055 } from "./055-lead-refusal.ts";
import { migration056 } from "./056-pool-refusal-fault.ts";
import { migration057 } from "./057-attempt-runtime.ts";
import { migration058 } from "./058-project-reads.ts";
import { migration059 } from "./059-execution-resources.ts";
import { migration060 } from "./060-merge-waits.ts";
import { migration061 } from "./061-runner-loss.ts";
import { migration062 } from "./062-dependency-deliveries.ts";
import { migration063 } from "./063-catalog-selection-refusals.ts";
import { migration064 } from "./064-draft-selection.ts";
import { migration065 } from "./065-capability-mode.ts";
import { migration066 } from "./066-lead-lists-repositories.ts";
import { migration067 } from "./067-configuration-import-attempts.ts";
import { migration068 } from "./068-lead-fetches-images.ts";
import { migration069 } from "./069-runner-versions.ts";
import { migration070 } from "./070-many-personal-runners.ts";
import { migration071 } from "./071-run-step-failure.ts";
import { migration072 } from "./072-lead-reads-run-errors.ts";
import { migration073 } from "./073-workload-paths.ts";
import { migration074 } from "./074-override-refusals.ts";
import { migration075 } from "./075-run-disk-low.ts";
import { migration076 } from "./076-pipelines-writable.ts";
import { migration077 } from "./077-tokens-carry-no-capabilities.ts";
import { migration078 } from "./078-polls-name-capabilities.ts";
import { migration079 } from "./079-lead-reads-ticket-landings.ts";
import { migration080 } from "./080-program-skips-brief-checks.ts";
import { migration081 } from "./081-promotion-declined.ts";
import { migration082 } from "./082-decline-kept-unread.ts";
import { migration083 } from "./083-attempt-base-ref.ts";
import { migration084 } from "./084-thread-dispatch.ts";
import { migration085 } from "./085-dependencies-change.ts";
import { migration086 } from "./086-several-threads.ts";
import { migration087 } from "./087-memory-ceiling.ts";
import { migration088 } from "./088-lead-reads-docs.ts";
import { migration089 } from "./089-lead-reads-abilities.ts";
import { migration090 } from "./090-chat-host.ts";
import { migration091 } from "./091-metrics-plane.ts";
import { migration092 } from "./092-proposal-updates.ts";
import { migration093 } from "./093-adopted-proposals.ts";
import { migration094 } from "./094-unscoped-chat.ts";
import { migration095 } from "./095-pool-execution-polls.ts";
import { migration096 } from "./096-metrics-plane-session-scope.ts";
import { migration097 } from "./097-personal-runners-take-no-sessions.ts";
import { migration098 } from "./098-personal-runners-hold-no-sessions.ts";
import { migration099 } from "./099-attempt-claimed-at.ts";
import { migration100 } from "./100-configuration-import-refusals.ts";
import { migration101 } from "./101-longer-configurations.ts";
import { migration102 } from "./102-configuration-following.ts";
import { migration103 } from "./103-ticket-reads-estimate-one-row.ts";
import { migration104 } from "./104-binding-agentic-refusals.ts";
import { migration105 } from "./105-thread-agentic-refusals.ts";
import { migration106 } from "./106-merge-queue.ts";
import { migration107 } from "./107-queue-checks-failed.ts";
import { migration108 } from "./108-metrics-plane-ticket-history.ts";
import { migration109 } from "./109-agent-account-usage.ts";
import { migration110 } from "./110-agent-account-pause.ts";
import { migration111 } from "./111-rate-limit-resume.ts";
import { migration112 } from "./112-agent-account-reads.ts";
import { migration113 } from "./113-lead-compact-window.ts";
import { migration114 } from "./114-evaluation-not-current.ts";
import { migration115 } from "./115-ticket-landing.ts";
import { migration116 } from "./116-recheck-required.ts";
import { migration117 } from "./117-serialized-holder.ts";
import { migration118 } from "./118-expected-tree.ts";
import { migration119 } from "./119-recheck-reworked.ts";
import { migration120 } from "./120-thread-offers.ts";
import { migration121 } from "./121-thread-offer-replies.ts";
import { migration122 } from "./122-epics.ts";
import { migration123 } from "./123-epic-save.ts";
import { migration124 } from "./124-draft-in-epic.ts";
import { migration125 } from "./125-lead-reads-epics.ts";
import { migration126 } from "./126-turn-measure-tools.ts";
import { migration127 } from "./127-draft-member.ts";
import { migration128 } from "./128-epic-notifications.ts";
import { migration129 } from "./129-finalization-kinds.ts";
import { migration130 } from "./130-lead-pauses-with-its-account.ts";
import { migration131 } from "./131-run-context-readings.ts";
import { migration132 } from "./132-session-context-readings.ts";
import { migration133 } from "./133-session-model-effort.ts";
import { migration134 } from "./134-attempt-credential-outcome.ts";
import { migration135 } from "./135-runner-agents-advertised.ts";
import { migration136 } from "./136-finalization-rank.ts";
import { migration137 } from "./137-stacked-policy.ts";
import { migration138 } from "./138-evaluation-stack.ts";
import { migration139 } from "./139-ticket-service-stacks.ts";
import { migration140 } from "./140-stack-invalidation.ts";
import { migration141 } from "./141-active-work-started-runs.ts";
import { migration142 } from "./142-lead-prompt-default.ts";
import { migration143 } from "./143-lead-credential-slot.ts";
import { migration144 } from "./144-project-landing-queues.ts";
import { migration145 } from "./145-subsidized-lead.ts";
import { migration146 } from "./146-approval-refusals.ts";
import { migration147 } from "./147-runner-priority.ts";
import { migration148 } from "./148-evaluation-approval.ts";
import { migration149 } from "./149-change-identity.ts";
import { migration150 } from "./150-session-lead-profile.ts";
import { migration151 } from "./151-subsidized-inquiry.ts";
import { migration152 } from "./152-requirementless-terminal.ts";
import { migration153 } from "./153-subsidy-monthly-caps.ts";
import { migration154 } from "./154-session-system-prompt-own.ts";
import { migration155 } from "./155-approval-answered.ts";
import { migration156 } from "./156-personal-runner-contention.ts";
import { migration157 } from "./157-carried-verdict.ts";
import { migration158 } from "./158-carried-verdict-read.ts";
import { migration159 } from "./159-lead-reads-landing-queues.ts";
import { migration160 } from "./160-recheck-reason.ts";
import { migration161 } from "./161-ticket-evaluation-stacks.ts";
import { migration162 } from "./162-chat-host-idle-unbounded.ts";
import { migration163 } from "./163-agent-account-credential.ts";
import { migration164 } from "./164-personal-runner-credentials-named.ts";
import { migration165 } from "./165-worker-pool-credentials-named.ts";
import { migration166 } from "./166-rate-limit-resume-named-credentials.ts";
import { migration167 } from "./167-session-pause-named-credentials.ts";
import { migration168 } from "./168-agent-account-credential-standing.ts";
import { migration169 } from "./169-native-action-history.ts";
import { migration170 } from "./170-agent-account-pause-live-credentials.ts";
import { migration171 } from "./171-agent-account-credential-retire.ts";
import { migration172 } from "./172-agent-account-pause-holding-credentials.ts";
import { migration173 } from "./173-program-stage-out-of-position.ts";
import { migration174 } from "./174-unrun-deletion.ts";
import { migration175 } from "./175-restack.ts";
import { migration176 } from "./176-thread-standing.ts";
import { migration177 } from "./177-run-credential-absent.ts";
import { migration178 } from "./178-session-bearer-capabilities.ts";
import { migration179 } from "./179-thread-job-wake.ts";
import { migration180 } from "./180-chat-host-session-capabilities.ts";
import { migration181 } from "./181-finalizer-approval-retired.ts";
import { migration182 } from "./182-session-shell-credential.ts";
import { migration183 } from "./183-project-display-name.ts";
import { migration184 } from "./184-ticket-take.ts";
import { migration185 } from "./185-metrics-plane-ticket-repository.ts";
import { migration186 } from "./186-tenant-display-name.ts";
import { migration187 } from "./187-pipelines-runnable.ts";
import { migration188 } from "./188-target-commit-ref.ts";
import { migration189 } from "./189-worker-task-inputs.ts";
import { migration190 } from "./190-run-total-credential.ts";
import { migration191 } from "./191-agent-account-credential-off.ts";
import { migration192 } from "./192-target-paths-refused.ts";
import { migration193 } from "./193-scheduler-wakes-threads.ts";
import { migration194 } from "./194-selector-review-ledger.ts";
import { migration195 } from "./195-scheduler-reads-north-star.ts";
import { migration196 } from "./196-runner-memory-room.ts";
import { migration197 } from "./197-ticket-proposed-landing.ts";
import { migration198 } from "./198-agentic-refusal-change-retired.ts";
import { migration199 } from "./199-thread-ticket-wakes.ts";
import { migration200 } from "./200-project-thread-settings.ts";
import { migration201 } from "./201-queued-landings.ts";
import { migration202 } from "./202-chat-host-unlisted-attempts.ts";
import { migration203 } from "./203-landing-queue-holder-since.ts";
import { migration204 } from "./204-pool-memory-room.ts";
import { migration205 } from "./205-selector-retired.ts";
import { migration206 } from "./206-forge-answers.ts";
import { migration207 } from "./207-lead-retired.ts";
import { migration208 } from "./208-session-history-retired.ts";
import { migration209 } from "./209-started-first.ts";
import { migration210 } from "./210-stage-awaited.ts";
import { migration211 } from "./211-access-tokens.ts";
import { migration212 } from "./212-operation-via-token.ts";
import { migration213 } from "./213-pools-read-by-nothing.ts";
import { migration214 } from "./214-worker-task-workload.ts";
import { migration215 } from "./215-project-connectors.ts";
import { migration216 } from "./216-owned-themes.ts";
import { migration217 } from "./217-project-themes.ts";
import { migration218 } from "./218-project-images.ts";
import { migration219 } from "./219-queue-checks-recheck.ts";
import { migration220 } from "./220-queue-failed-checks.ts";
import { migration221 } from "./221-policy-agreements.ts";
import { migration222 } from "./222-pools-dropped.ts";
import type { Migration } from "../shared.ts";

export const migrations: readonly Migration[] = [
  migration001,
  migration002,
  migration003,
  migration004,
  migration005,
  migration006,
  migration007,
  migration008,
  migration009,
  migration010,
  migration011,
  migration012,
  migration013,
  migration014,
  migration015,
  migration016,
  migration017,
  migration018,
  migration019,
  migration020,
  migration021,
  migration022,
  migration023,
  migration024,
  migration025,
  migration026,
  migration027,
  migration028,
  migration029,
  migration030,
  migration031,
  migration032,
  migration033,
  migration034,
  migration035,
  migration036,
  migration037,
  migration038,
  migration039,
  migration040,
  migration041,
  migration042,
  migration043,
  migration044,
  migration045,
  migration046,
  migration047,
  migration048,
  migration049,
  migration050,
  migration051,
  migration052,
  migration053,
  migration054,
  migration055,
  migration056,
  migration057,
  migration058,
  migration059,
  migration060,
  migration061,
  migration062,
  migration063,
  migration064,
  migration065,
  migration066,
  migration067,
  migration068,
  migration069,
  migration070,
  migration071,
  migration072,
  migration073,
  migration074,
  migration075,
  migration076,
  migration077,
  migration078,
  migration079,
  migration080,
  migration081,
  migration082,
  migration083,
  migration084,
  migration085,
  migration086,
  migration087,
  migration088,
  migration089,
  migration090,
  migration091,
  migration092,
  migration093,
  migration094,
  migration095,
  migration096,
  migration097,
  migration098,
  migration099,
  migration100,
  migration101,
  migration102,
  migration103,
  migration104,
  migration105,
  migration106,
  migration107,
  migration108,
  migration109,
  migration110,
  migration111,
  migration112,
  migration113,
  migration114,
  migration115,
  migration116,
  migration117,
  migration118,
  migration119,
  migration120,
  migration121,
  migration122,
  migration123,
  migration124,
  migration125,
  migration126,
  migration127,
  migration128,
  migration129,
  migration130,
  migration131,
  migration132,
  migration133,
  migration134,
  migration135,
  migration136,
  migration137,
  migration138,
  migration139,
  migration140,
  migration141,
  migration142,
  migration143,
  migration144,
  migration145,
  migration146,
  migration147,
  migration148,
  migration149,
  migration150,
  migration151,
  migration152,
  migration153,
  migration154,
  migration155,
  migration156,
  migration157,
  migration158,
  migration159,
  migration160,
  migration161,
  migration162,
  migration163,
  migration164,
  migration165,
  migration166,
  migration167,
  migration168,
  migration169,
  migration170,
  migration171,
  migration172,
  migration173,
  migration174,
  migration175,
  migration176,
  migration177,
  migration178,
  migration179,
  migration180,
  migration181,
  migration182,
  migration183,
  migration184,
  migration185,
  migration186,
  migration187,
  migration188,
  migration189,
  migration190,
  migration191,
  migration192,
  migration193,
  migration194,
  migration195,
  migration196,
  migration197,
  migration198,
  migration199,
  migration200,
  migration201,
  migration202,
  migration203,
  migration204,
  migration205,
  migration206,
  migration207,
  migration208,
  migration209,
  migration210,
  migration211,
  migration212,
  migration213,
  migration214,
  migration215,
  migration216,
  migration217,
  migration218,
  migration219,
  migration220,
  migration221,
  migration222,
];
