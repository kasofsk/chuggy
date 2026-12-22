import assert from "node:assert/strict";
import test from "node:test";

import {
  architectures,
  artifactRoles,
  attemptEvidences,
  attemptStates,
  blockedReasons,
  briefingCarriers,
  changeProposalCreations,
  changeProposalMergeabilities,
  changeProposalMergeReasons,
  changeProposalMergeWaits,
  changeProposalStatuses,
  changeProposalMergeOutcomes,
  changeProposalMerges,
  configurationProvenanceSources,
  configurationReadinesses,
  draftLandingSources,
  draftStates,
  dispatchViewResults,
  escalationKinds,
  executionOutcomes,
  executionStatuses,
  executionTaskKinds,
  finalizationAttemptOutcomes,
  finalizationFailureKinds,
  finalizationRecheckReasons,
  evaluationUnstackedReasons,
  finalizationUnavailableKinds,
  gitEvidences,
  nativeActionKindResolutions,
  nativeActionKinds,
  nativeActionResolutions,
  notificationKinds,
  notificationResults,
  operatingSystems,
  operationBoundaryRefusalCodes,
  operationRefusalCodes,
  operationStates,
  operationTicketRefusalCodes,
  outputContentEncodings,
  outputRenderers,
  phaseRoster,
  repositoryConfigurationFaults,
  requirementSources,
  resultVerdicts,
  resumePoints,
  runCostBases,
  schedulerFreshnesses,
  forgeAccountKinds,
  forgeAccountProofs,
  forgeAppClaims,
  forgeInstallationPermissions,
  forgeRepositorySelections,
  forgeApps,
  forgeCredentialPermissions,
  forgeIds,
  sessionStates,
  threadStandings,
  ticketLandingStates,
  sessionTurnFailures,
  sessionTurnInputKinds,
  projectRepositoryConfigurationDeferrals,
  repositoryConfigurationImportAbsences,
  repositoryConfigurationImportResults,
  sessionTurnStates,
  sessionKinds,
  sessionCapabilities,
  sessionScopes,
  projectLifecycles,
  agentReportedTurnFailures,
  runEndedEvidences,
  runStepEvidences,
} from "../../src/contract/rosters.ts";
import {
  allForgeAccountKinds,
  allForgeApps,
  allForgeIds,
  allForgePermissionSets,
} from "../../src/interpreter/forgeInstallation.ts";
import {
  allForgeAccountProofs,
  allForgeAppClaims,
} from "../../src/interpreter/forgeAuthorization.ts";
import {
  allForgeInstallationPermissions,
  allForgeRepositorySelections,
} from "../../src/interpreter/forgeDirectory.ts";
import { allProjectRepositoryConfigurationsDeferrals } from "../../src/interpreter/repositoryOnboarding.ts";
import {
  allRepositoryConfigurationImportAbsences,
  allRepositoryConfigurationImportAttemptResults,
} from "../../src/interpreter/repositoryConfiguration.ts";
import {
  imageMediaTypes,
  nativeHttpPageItemsMax,
  outputPreviewBytesMax,
  projectArtifactUploadBytesMax,
  repositoryIdentityCharsMax,
  runConfigurationBytesMax,
  sessionCapabilitiesMax,
  sessionKindCharsMax,
  sessionTurnModelCharsMax,
  ticketLandingStackDepthMax,
  workerPlaneUploadBytesMax,
} from "../../src/contract/http.ts";
import { unstackedReasons } from "../../src/interpreter/evaluationStack.ts";
import { stackDepthMax } from "../../src/interpreter/stackChoice.ts";
import {
  artifactFailures,
  resultManifestRejections,
} from "../../src/contract/workerDocuments.ts";
import {
  repositoryCredentialCharsMax,
  workerInputReferencesMax,
} from "../../src/contract/workerPlane.ts";
import {
  runEndedEvidences as interpretedRunEndedEvidences,
  runStepEvidences as interpretedRunStepEvidences,
} from "../../src/interpreter/runEvidence.ts";
import { runTurnsPageLimitMax } from "../../src/contract/runTurns.ts";
import type { RunTotals } from "../../src/interpreter/runEvidence.ts";
import { projectChangeKinds } from "../../src/contract/events.ts";
import { allProjectChangeKinds } from "../../src/interpreter/projectChange.ts";
import {
  allBoundaryRefusalCodes,
  allRefusalCodes,
  type RefusalCode,
} from "../../src/interpreter/refusal.ts";
import { allThreadStandings } from "../../src/interpreter/thread.ts";
import { allLifecycles } from "../../src/interpreter/projectStore.ts";
import {
  allAgentReportedTurnFailures,
  allPlatformTurnFailures,
  allSessionCapabilities,
  allSessionKinds,
  allSessionScopes,
  allSessionStates,
  allSessionTurnFailures,
  allSessionTurnInputKinds,
  allSessionTurnStates,
  sessionCapabilitiesMax as interpretedSessionCapabilitiesMax,
  sessionIdentityCharsMax,
} from "../../src/interpreter/agentSession.ts";
import {
  escalationTags,
  resumeTags,
  ticketRefusalTags,
} from "../../src/domain/generated/modelTypes.ts";
import { phaseTags } from "../../src/domain/phase.ts";
import type { TaskIdentity as ModelTaskIdentity } from "../../src/domain/generated/modelTypes.ts";
import {
  taskIdentitySchema,
  type TaskIdentity as WireTaskIdentity,
} from "../../src/contract/responses.ts";
import {
  allAttemptEvidence,
  allAttemptStates,
  allBlockedReasons,
  allExecutionOutcomes,
  allExecutionStandings,
} from "../../src/interpreter/executionScheduler.ts";
import type { ExecutionTaskKind } from "../../src/interpreter/executionScheduler.ts";
import {
  allChangeProposalCreationsStored,
  allChangeProposalMergeabilities,
  allChangeProposalMergeAnswers,
  allChangeProposalMerges,
  allChangeProposalMergeWaits,
  allChangeProposalStatuses,
  allChangeProposalUnmergeableSettled,
} from "../../src/interpreter/changeProposal.ts";
import {
  ticketLandingsResponseSchema,
  type TicketLandingResponse,
} from "../../src/contract/responses.ts";
import {
  allFinalizationAttemptOutcomes,
  allFinalizationFailureKinds,
  allFinalizationRecheckReasons,
  allFinalizationHoldKinds,
  allGitEvidence,
  finalizerIdentityCharsMax,
  inputBundleReferencesMax,
  repositoryCredentialCharsMax as interpretedRepositoryCredentialCharsMax,
  type FinalizationHoldKind,
} from "../../src/interpreter/finalizer.ts";
import type {
  Architecture as RequiredArchitecture,
  CapabilityExecutionRequirement,
  ContainerExecutionRequirement,
  ExecutionRequirement,
  OperatingSystem as RequiredOperatingSystem,
  RequirementSource as MaterializedRequirementSource,
} from "../../src/contract/executionRequirement.ts";
import { executionRequirementSchema } from "../../src/contract/responses.ts";
import { allBriefingCarriers } from "../../src/interpreter/briefingTemplate.ts";
import {
  allArtifactFailures,
  allArtifactRoles,
  allManifestRejections,
} from "../../src/interpreter/resultManifest.ts";
import {
  allNativeActionKinds,
  allNativeActionResolutions,
  nativeActionResolutions as interpretedNativeActionResolutions,
} from "../../src/interpreter/projectCommand.ts";
import {
  nativeActionPageLimitMax,
  projectPageLimitMax,
} from "../../src/interpreter/nativeWeb.ts";
import {
  executionPageLimitMax,
  type ExecutionResultResource,
  type OutputContentEncoding,
  type OutputRenderer,
  type ProjectOperationalStatus,
} from "../../src/interpreter/operationsView.ts";
import type { OperationState } from "../../src/interpreter/operationInbox.ts";
import {
  notificationPageLimitMax,
  type NotificationBatch,
} from "../../src/interpreter/notifications.ts";
import {
  dispatchViewPageLimitMax,
  type DispatchViewPage,
} from "../../src/interpreter/dispatchView.ts";
import type {
  ConfigurationRevisionProvenance,
  ConfigurationRevisionSummary,
  DraftLandingSource,
  DraftState,
} from "../../src/interpreter/authoring.ts";
import type { RepositoryConfigurationFault } from "../../src/interpreter/repositoryConfiguration.ts";

function keysOf(record: Readonly<Record<string, true>>): readonly string[] {
  return Object.keys(record).sort();
}

const sorted = (values: readonly string[]) => [...values].sort();

test("the escalation kinds are the model's", () => {
  assert.deepEqual([...escalationKinds], [...escalationTags]);
});

test("the blocked reasons are the interpreter's", () => {
  assert.deepEqual([...blockedReasons], [...allBlockedReasons]);
});

test("the git evidences are the interpreter's", () => {
  assert.deepEqual([...gitEvidences], [...allGitEvidence]);
});

test("a stack a landing read answers is as deep as the finalizer stacks", () => {
  assert.equal(ticketLandingStackDepthMax, stackDepthMax);
});

test("the reasons a landing answers a cycle evaluated unstacked are the interpreter's", () => {
  assert.deepEqual([...evaluationUnstackedReasons], [...unstackedReasons]);
});

test("the attempt and pull request codes a landing carries are the ones a row holds", () => {
  assert.deepEqual(
    [...finalizationAttemptOutcomes],
    [...allFinalizationAttemptOutcomes],
  );
  assert.deepEqual(
    [...finalizationFailureKinds],
    [...allFinalizationFailureKinds],
  );
  assert.deepEqual(
    [...finalizationRecheckReasons],
    [...allFinalizationRecheckReasons],
  );
  assert.deepEqual(
    [...changeProposalCreations],
    [...allChangeProposalCreationsStored],
  );
  assert.deepEqual(
    [...changeProposalMerges],
    [...allChangeProposalMergeAnswers],
  );
  assert.deepEqual(
    [...changeProposalMergeOutcomes],
    [...allChangeProposalMerges],
  );
  assert.deepEqual(
    [...changeProposalMergeReasons],
    [...allChangeProposalUnmergeableSettled],
  );
  assert.deepEqual(
    [...changeProposalMergeabilities],
    [...allChangeProposalMergeabilities],
  );
  assert.deepEqual(
    [...changeProposalMergeWaits],
    [...allChangeProposalMergeWaits],
  );
  assert.deepEqual([...changeProposalStatuses], [...allChangeProposalStatuses]);
});

function landingCarrying(
  state: (typeof ticketLandingStates)[number],
  codes: Readonly<Record<string, string>>,
): TicketLandingResponse {
  const commit = "a".repeat(40);
  return {
    cycle: 1,
    generation: 1,
    attempts: 1,
    attempt: {
      outcome: codes["outcome"] ?? "Failed",
      failureKind: codes["failureKind"] ?? "MergeConflict",
      recheck: {
        reason: codes["recheckReason"] ?? "TargetMoved",
        baseRef: "refs/heads/main",
      },
      targetRef: "refs/heads/main",
      targetCommit: commit,
      preparedAt: "2026-10-07T12:00:00.000000Z",
    },
    proposal: {
      headRef: "refs/heads/chuggy/1",
      headCommit: commit,
      baseRef: "refs/heads/main",
      creation: codes["creation"] ?? "Created",
      status: codes["status"] ?? "Open",
      merge: codes["merge"] ?? "NotMergeable",
      mergeReason: codes["mergeReason"] ?? "Conflict",
      mergeability: codes["mergeability"] ?? "Conflicting",
    },
    ...(state === "Held" || state === "Unavailable"
      ? {
          state,
          hold: {
            kind: codes["hold"] ?? "TargetUnreadable",
            passes: 1,
            since: "2026-10-07T12:00:00.000000Z",
          },
        }
      : state === "Landed"
        ? { state, landedCommit: commit }
        : state === "AwaitingMerge"
          ? {
              state,
              wait: {
                reason: codes["wait"] ?? "Blocked",
                checkedAt: "2026-10-07T12:00:00.000000Z",
              },
            }
          : { state }),
  } as TicketLandingResponse;
}

test("every code a landing can carry is a member of a contract roster", () => {
  const rostered: readonly (readonly [string, readonly string[]])[] = [
    ["outcome", finalizationAttemptOutcomes],
    ["failureKind", finalizationFailureKinds],
    ["recheckReason", finalizationRecheckReasons],
    ["creation", changeProposalCreations],
    ["merge", changeProposalMerges],
    ["mergeReason", changeProposalMergeReasons],
    ["mergeability", changeProposalMergeabilities],
    ["status", changeProposalStatuses],
    ["hold", finalizationUnavailableKinds],
    ["wait", changeProposalMergeWaits],
  ];
  const parsed = (landing: TicketLandingResponse) =>
    ticketLandingsResponseSchema.safeParse({
      landings: [landing],
      truncated: false,
    }).success;
  for (const state of ticketLandingStates) {
    assert.ok(parsed(landingCarrying(state, {})), state);
    for (const [field, roster] of rostered) {
      for (const code of roster)
        assert.ok(
          parsed(landingCarrying(state, { [field]: code })),
          `${state} ${field} ${code}`,
        );
      if (field === "hold" && state !== "Held" && state !== "Unavailable")
        continue;
      if (field === "wait" && state !== "AwaitingMerge") continue;
      assert.equal(
        parsed(landingCarrying(state, { [field]: "Unrostered" })),
        false,
        `${state} ${field}`,
      );
    }
  }
  assert.equal(parsed(landingCarrying("Unrostered" as never, {})), false);
});

test("an unavailable landing carries the hold it escalated from where one is recorded, removal included, and a running one carries none", () => {
  const parsed = (landing: unknown) =>
    ticketLandingsResponseSchema.safeParse({
      landings: [landing],
      truncated: false,
    }).success;
  const landing = { cycle: 1, generation: 1, attempts: 0 };
  const hold = {
    kind: "ProposalDequeued",
    passes: 10,
    since: "2026-11-02T22:21:18.000000Z",
    removal: { reason: "manual", actor: "gdoteof" },
  };
  assert.ok(parsed({ ...landing, state: "Unavailable" }));
  assert.ok(parsed({ ...landing, state: "Unavailable", hold }));
  assert.equal(parsed({ ...landing, state: "Running", hold }), false);
  assert.equal(parsed({ ...landing, state: "Held" }), false);
});

test("the briefing carriers are the interpreter's", () => {
  assert.deepEqual([...briefingCarriers], [...allBriefingCarriers]);
});

test("the unavailable kinds are finalization holds, less the five that stay holds", () => {
  const roster: readonly FinalizationHoldKind[] = finalizationUnavailableKinds;
  assert.deepEqual(
    roster.filter((kind) => !allFinalizationHoldKinds.includes(kind)),
    [],
  );
  assert.deepEqual(
    allFinalizationHoldKinds.filter(
      (kind) => !roster.some((named) => named === kind),
    ),
    [
      "ContradictoryEvidence",
      "ProposalRefused",
      "ProposalHeadMoved",
      "ProposalMergeBlocked",
      "ProposalQueued",
    ],
  );
});

test("the credential permissions are the interpreter's sets, less the one only a job is issued and the one only the finalizer reads checks with", () => {
  const roster: readonly string[] = forgeCredentialPermissions;
  assert.deepEqual(
    roster.filter(
      (set) => !allForgePermissionSets.some((named) => named === set),
    ),
    [],
  );
  assert.deepEqual(
    allForgePermissionSets.filter((set) => !roster.includes(set)),
    ["runPipelines", "readChecks"],
  );
});

test("the resume points are the model's, less the absent one", () => {
  assert.deepEqual(
    [...resumePoints],
    resumeTags.filter((tag) => tag !== "NoResume"),
  );
});

test("the phase and scheduler rosters are the model's", () => {
  assert.deepEqual([...phaseRoster], [...phaseTags]);
  assert.deepEqual([...executionStatuses], [...allExecutionStandings]);
  assert.deepEqual([...executionOutcomes], [...allExecutionOutcomes]);
  assert.deepEqual([...attemptStates], [...allAttemptStates]);
  assert.deepEqual([...artifactRoles], [...allArtifactRoles]);
  assert.deepEqual(
    sorted(nativeActionResolutions),
    sorted(allNativeActionResolutions),
  );
});

test("the wire's task identity is the model's, arm for arm and field for field", () => {
  const work: ModelTaskIdentity = {
    type: "WorkTask",
    value: { ticket: 3, cycle: 2 },
  };
  const evaluation: ModelTaskIdentity = {
    type: "EvaluationTask",
    value: { ticket: 3, workCycle: 2, stage: 1, generation: 1, evaluator: 4 },
  };
  for (const identity of [work, evaluation]) {
    assert.deepEqual(taskIdentitySchema.parse(identity), identity);
  }
  const asTheModels = (identity: WireTaskIdentity): ModelTaskIdentity =>
    identity;
  const asTheWires = (identity: ModelTaskIdentity): WireTaskIdentity =>
    identity;
  assert.deepEqual(
    asTheModels(taskIdentitySchema.parse(evaluation)),
    evaluation,
  );
  assert.deepEqual(asTheWires(work), work);
});

test("the wire pairs each action kind with the answers the interpreter admits", () => {
  assert.deepEqual(sorted(nativeActionKinds), sorted(allNativeActionKinds));
  for (const kind of allNativeActionKinds) {
    assert.deepEqual(
      [...nativeActionKindResolutions[kind]],
      [...interpretedNativeActionResolutions[kind]],
    );
  }
});

test("the requirement rosters are exhaustive over the interpreter's unions", () => {
  const systems: Record<RequiredOperatingSystem, true> = {
    Linux: true,
    MacOS: true,
  };
  const widths: Record<RequiredArchitecture, true> = {
    Amd64: true,
    Arm64: true,
  };
  const sources: Record<MaterializedRequirementSource, true> = {
    TaskKindDefault: true,
    TicketDefault: true,
    PlatformDefault: true,
  };
  assert.deepEqual(sorted(operatingSystems), keysOf(systems));
  assert.deepEqual(sorted(architectures), keysOf(widths));
  assert.deepEqual(sorted(requirementSources), keysOf(sources));
});

test("the wire has an arm, and its keys, for every requirement the interpreter materializes", () => {
  const modes: Record<ExecutionRequirement["mode"], true> = {
    Container: true,
    Capability: true,
  };
  const container: Record<keyof ContainerExecutionRequirement, true> = {
    mode: true,
    operatingSystem: true,
    architecture: true,
    image: true,
  };
  const capability: Record<keyof CapabilityExecutionRequirement, true> = {
    mode: true,
    operatingSystem: true,
    architecture: true,
    capabilities: true,
  };
  const arms = new Map<string, readonly string[]>(
    executionRequirementSchema.options.map((arm) => [
      arm.shape.mode.value,
      sorted(Object.keys(arm.shape)),
    ]),
  );
  assert.deepEqual(sorted([...arms.keys()]), keysOf(modes));
  assert.deepEqual(arms.get("Container"), keysOf(container));
  assert.deepEqual(arms.get("Capability"), keysOf(capability));
});

test("the wire's evidence labels are the interpreter's own list", () => {
  assert.deepEqual([...attemptEvidences], [...allAttemptEvidence]);
  assert.deepEqual(runEndedEvidences, interpretedRunEndedEvidences);
  assert.deepEqual(runStepEvidences, interpretedRunStepEvidences);
});

test("the cost basis roster is exhaustive over the union it induces", () => {
  const bases: Record<RunTotals["costBasis"], true> = { List: true };
  assert.deepEqual(sorted(runCostBases), keysOf(bases));
});

test("a run's read bounds are the ones the layers beneath them hold", () => {
  assert.equal(runConfigurationBytesMax, outputPreviewBytesMax);
  assert.equal(nativeHttpPageItemsMax, runTurnsPageLimitMax);
});

test("a project-owned artifact upload is bounded by the same precedent the worker plane's own upload is", () => {
  assert.equal(projectArtifactUploadBytesMax, workerPlaneUploadBytesMax);
});

test("the admitted image roster never admits the one document format a browser executes", () => {
  assert.ok(
    !imageMediaTypes.includes(
      "image/svg+xml" as (typeof imageMediaTypes)[number],
    ),
  );
  for (const mediaType of imageMediaTypes)
    assert.ok(mediaType.startsWith("image/"));
});

test("one page bound serves every collection route", () => {
  assert.equal(nativeHttpPageItemsMax, projectPageLimitMax);
  assert.equal(nativeHttpPageItemsMax, executionPageLimitMax);
  assert.equal(nativeHttpPageItemsMax, notificationPageLimitMax);
  assert.equal(nativeHttpPageItemsMax, dispatchViewPageLimitMax);
  assert.equal(nativeHttpPageItemsMax, nativeActionPageLimitMax);
});

test("the rosters with no runtime list are exhaustive over their unions", () => {
  const kinds: Record<ExecutionTaskKind, true> = {
    Work: true,
    Evaluation: true,
  };
  const renderers: Record<OutputRenderer, true> = {
    UnifiedDiff: true,
    Markdown: true,
    Json: true,
    Text: true,
    Image: true,
  };
  const states: Record<OperationState, true> = {
    Pending: true,
    Succeeded: true,
    Refused: true,
    Answered: true,
    Cancelled: true,
  };
  const freshness: Record<
    ProjectOperationalStatus["schedulerFreshness"],
    true
  > = { Unknown: true };
  const verdicts: Record<ExecutionResultResource["verdict"], true> = {
    Pass: true,
    Fail: true,
  };
  const dispatchResults: Record<DispatchViewPage["result"], true> = {
    Page: true,
    Reset: true,
  };
  const batches: Record<NotificationBatch["result"], true> = {
    Events: true,
    Reset: true,
  };
  assert.deepEqual(sorted(executionTaskKinds), keysOf(kinds));
  assert.deepEqual(sorted(outputRenderers), keysOf(renderers));
  assert.deepEqual(sorted(operationStates), keysOf(states));
  assert.deepEqual(sorted(schedulerFreshnesses), keysOf(freshness));
  assert.deepEqual(sorted(resultVerdicts), keysOf(verdicts));
  assert.deepEqual(sorted(dispatchViewResults), keysOf(dispatchResults));
  assert.deepEqual(sorted(notificationResults), keysOf(batches));
});

test("the refusal code roster is exhaustive over its union", () => {
  const refusals: Record<RefusalCode, true> = {
    TicketAlreadyExists: true,
    DependenciesNotFound: true,
    DependenciesRevoked: true,
    DependencyCycle: true,
    SelfDependency: true,
    TicketNotFound: true,
    TicketNotPending: true,
    TicketIdentityMismatch: true,
    TicketRevisionStale: true,
    DependenciesIncomplete: true,
    TicketNotRevocable: true,
    TicketNotResumable: true,
    TaskNotCurrent: true,
    EvaluationNotCurrent: true,
    FinalizationNotCurrent: true,
    AuthoringChanged: true,
    ConfigurationInvalid: true,
    TicketChanged: true,
    SelectionChanged: true,
    ExecutionSourceUnreadable: true,
    ExecutionSourceDenied: true,
    BriefNamesNoRepository: true,
    BriefChecksUncommanded: true,
    ConfigurationFromAnotherRepository: true,
    SelectionUnknown: true,
    SelectionUnsupported: true,
    ProgramExceedsPlan: true,
    ProgramSkipsBriefChecks: true,
    ProgramStageOutOfPosition: true,
    OverridesUnsupported: true,
    OverridesUnknown: true,
    TicketCapacityReached: true,
    FinalizationRequestClosed: true,
    OverridesMoveDefinition: true,
    ApprovalAsWork: true,
    OverridesChangeApprovalRunner: true,
    OverridesReachConnectorWorkload: true,
    BriefChecksReachConnectorWorkload: true,
    ApprovalNotRunnable: true,
    ApprovalNotAnswerable: true,
  };
  assert.deepEqual(sorted(operationRefusalCodes), keysOf(refusals));
});

test("the output content encoding roster is exhaustive over its union", () => {
  const encodings: Record<OutputContentEncoding, true> = {
    Utf8: true,
    Base64: true,
  };
  assert.deepEqual(sorted(outputContentEncodings), keysOf(encodings));
});

test("the authoring rosters are exhaustive over the model unions", () => {
  const states: Record<DraftState, true> = {
    Draft: true,
    Released: true,
    Deleted: true,
  };
  const provenance: Record<ConfigurationRevisionProvenance["source"], true> = {
    Authored: true,
    Repository: true,
  };
  const landingSources: Record<DraftLandingSource, true> = {
    Brief: true,
    Finalizer: true,
    Repository: true,
    Default: true,
  };
  const readiness: Record<ConfigurationRevisionSummary["readiness"], true> = {
    Ready: true,
    Incomplete: true,
  };
  const faults: Record<RepositoryConfigurationFault, true> = {
    TooManyDeclarations: true,
    PathInvalid: true,
    SymlinkRefused: true,
    ContentTooLarge: true,
    DocumentUnreadable: true,
    EnvelopeInvalid: true,
    NameInvalid: true,
    ConfigurationInvalid: true,
    ConfigurationTooLong: true,
    DuplicateName: true,
    DuplicatePath: true,
    ReferenceAbsent: true,
    TooManyReferences: true,
    ApprovalOutsidePlan: true,
  };
  assert.deepEqual(sorted(draftStates), keysOf(states));
  assert.deepEqual(sorted(configurationProvenanceSources), keysOf(provenance));
  assert.deepEqual(sorted(draftLandingSources), keysOf(landingSources));
  assert.deepEqual(sorted(configurationReadinesses), keysOf(readiness));
  assert.deepEqual(sorted(repositoryConfigurationFaults), keysOf(faults));
});

test("the stream carries every polled kind and the three polling omits", () => {
  assert.deepEqual(
    sorted(projectChangeKinds),
    sorted([...notificationKinds, "Execution", "NativeAction", "Session"]),
  );
  assert.deepEqual(sorted(projectChangeKinds), sorted(allProjectChangeKinds));
});

test("every session roster restates the interpreter's own", () => {
  assert.deepEqual(sessionKinds, allSessionKinds);
  assert.deepEqual(sessionCapabilities, allSessionCapabilities);
  assert.deepEqual(sessionScopes, allSessionScopes);
  assert.deepEqual(projectLifecycles, allLifecycles);
  assert.deepEqual(agentReportedTurnFailures, allAgentReportedTurnFailures);
  assert.deepEqual(sessionStates, allSessionStates);
  assert.deepEqual(sessionTurnInputKinds, allSessionTurnInputKinds);
  assert.deepEqual(sessionTurnStates, allSessionTurnStates);
  assert.deepEqual(sessionTurnFailures, allSessionTurnFailures);
  assert.deepEqual(sessionTurnFailures, [
    ...allAgentReportedTurnFailures,
    ...allPlatformTurnFailures,
  ]);
  assert.deepEqual(threadStandings, allThreadStandings);
  assert.deepEqual(forgeIds, allForgeIds);
  assert.deepEqual(forgeApps, allForgeApps);
  assert.deepEqual(forgeAccountKinds, allForgeAccountKinds);
  assert.deepEqual(
    forgeAccountProofs,
    allForgeAccountProofs,
    "a proof the wire schema does not name is an authorization answer nothing can parse",
  );
  assert.deepEqual(forgeAppClaims, allForgeAppClaims);
  assert.deepEqual(
    forgeInstallationPermissions,
    allForgeInstallationPermissions,
  );
  assert.deepEqual(forgeRepositorySelections, allForgeRepositorySelections);
  assert.deepEqual(
    projectRepositoryConfigurationDeferrals,
    allProjectRepositoryConfigurationsDeferrals,
    "a deferral the wire schema does not name is a bind answer nothing can parse",
  );
  assert.deepEqual(
    repositoryConfigurationImportResults,
    allRepositoryConfigurationImportAttemptResults,
    "an attempt kept under a word the wire does not name is a listing nothing can parse",
  );
  assert.deepEqual(
    repositoryConfigurationImportAbsences,
    allRepositoryConfigurationImportAbsences,
  );
  assert.deepEqual(
    operationRefusalCodes,
    allRefusalCodes,
    "the decision narrows a stored code through its own roster and throws on a stranger",
  );
  assert.deepEqual(operationTicketRefusalCodes, ticketRefusalTags);
  assert.deepEqual(operationBoundaryRefusalCodes, allBoundaryRefusalCodes);
  assert.deepEqual(resultManifestRejections, allManifestRejections);
  assert.deepEqual(artifactFailures, allArtifactFailures);
});

test("every bound the wire restates holds the value its source does", () => {
  assert.equal(sessionCapabilitiesMax, interpretedSessionCapabilitiesMax);
  assert.equal(repositoryIdentityCharsMax, finalizerIdentityCharsMax);
  assert.equal(
    repositoryCredentialCharsMax,
    interpretedRepositoryCredentialCharsMax,
  );
  assert.equal(workerInputReferencesMax, inputBundleReferencesMax);
  assert.equal(sessionTurnModelCharsMax, sessionIdentityCharsMax);
});

test("every session kind fits the ceiling the resource bound allows it", () => {
  for (const kind of allSessionKinds)
    assert.ok(
      kind.length <= sessionKindCharsMax,
      `${kind} is longer than a session change's resource makes room for`,
    );
});
