import {
  briefChecksMax,
  briefImagesMax,
  briefIntentCharsMax,
  briefLinksMax,
} from "../contract/brief.ts";
import {
  projectRepositoriesAnsweredMax,
  queueFailedChecksMax,
  resultReportCharsMax,
  textCodePointsCount,
} from "../contract/http.ts";
import { workerPlaneRoutes } from "../contract/workerPlane.ts";
import {
  commandLinesMax,
  pushPathsRefusedMax,
} from "../contract/workerTask.ts";
import {
  dependencyDeliveriesMax,
  type DependencyDelivery,
} from "./dependencyDelivery.ts";
import type { RepositoryId } from "./finalizer.ts";
import type { ConfigurationPin } from "./projectDecision.ts";
import { resultTextControlCharacter } from "./resultManifest.ts";
import type { Partition } from "./projectStore.ts";
import {
  schedulerIdentityCharsMax,
  type ExecutionId,
} from "./schedulerIdentity.ts";
import {
  authoredTaskConfigurationReadiness,
  allPracticeIds,
  blockCommandLines,
  briefingLinesMax,
  firstCommandedCheckStage,
  taskConfigurationLineFault,
  taskConfigurationLineUnreadable,
  type AuthoredTaskConfiguration,
  type PracticeId,
  type StageBlock,
  type TaskConfigurationFault,
  type TaskConfigurationReadFault,
  type TicketBrief,
  type WorkerConfiguration,
} from "../contract/taskConfiguration.ts";
export {
  authoredTaskConfigurationReadiness,
  allPracticeIds,
  blockCommandLines,
  briefingLinesMax,
  firstCommandedCheckStage,
  type AgentEvaluationBlock,
  type AuthoredTaskConfiguration,
  type CommandEvaluationBlock,
  type CommandWorkBlock,
  type CommandsWorkerMode,
  type EvaluationBlock,
  type PracticeId,
  type PurposeBlock,
  type StageBlock,
  type TaskConfigurationFault,
  type TaskConfigurationReadFault,
  type TicketBrief,
  type WorkBlock,
  type WorkerConfiguration,
  type WorkerMode,
} from "../contract/taskConfiguration.ts";
import {
  briefingDependencyLines,
  briefingDependencyName,
  briefingDependencyPreface,
  briefingDependencyReportLine,
  briefingDependencyReportUncarried,
  briefingFailedLandingLines,
  briefingHeading,
  briefingLabels,
  briefingNorthStarPreface,
  briefingNorthStarUncarried,
  briefingFailedChecksLine,
  briefingPipelinesUnwritable,
  briefingRequiredResult,
  briefingReworkPreface,
  briefingRoleInstructions,
  briefingSectionOrder,
  briefingTemplateVersion,
  type BriefingCarrier,
  type BriefingSectionId,
  type FailedLanding,
  type TaskPurpose,
} from "./briefingTemplate.ts";
export type {
  BriefingCarrier,
  FailedLanding,
  TaskPurpose,
} from "./briefingTemplate.ts";
import { projectArtifactMediaTypeOf } from "./projectArtifact.ts";
import type { ProjectArtifactId } from "./finalizerPreparation.ts";
import {
  briefIntentLines,
  type BriefIntent,
  type DraftBrief,
} from "./ticketBrief.ts";
import type { PinnedWorkloadTask } from "./workloadTask.ts";
export type { PinnedWorkloadTask } from "./workloadTask.ts";
import {
  resolveTaskAuthority,
  taskAuthorityGrant,
  type AuthorityRequest,
  type PolicyAuthorityGrant,
  type TaskAuthority,
} from "./taskAuthority.ts";

export type PracticeScope = "Work" | "Review" | "Check" | "Both";

export interface BlessedPractice {
  readonly practice: PracticeId;
  readonly scope: PracticeScope;
  readonly instruction: string;
}

export type PracticeCatalog = ReadonlyMap<PracticeId, BlessedPractice>;

const blessedPractices: readonly BlessedPractice[] = [
  {
    practice: "RegressionCoverage",
    scope: "Work",
    instruction:
      "Add or extend a test that fails without this change and passes with it.",
  },
  {
    practice: "ChangedCallPaths",
    scope: "Review",
    instruction:
      "Walk every call path the change reaches, including the callers the diff does not show.",
  },
  {
    practice: "AcceptanceCriteria",
    scope: "Both",
    instruction:
      "Take the acceptance criteria one at a time and say which of them the change meets.",
  },
];

export const blessedPracticeCatalog: PracticeCatalog = new Map(
  blessedPractices.map((practice) => [practice.practice, practice]),
);

export interface PinnedTaskConfiguration
  extends ConfigurationPin, AuthoredTaskConfiguration {}

export type PinnedConfiguration = PinnedTaskConfiguration | PinnedWorkloadTask;

export function pinnedWorkloadTaskOf(
  configuration: PinnedConfiguration,
): configuration is PinnedWorkloadTask {
  return "workload" in configuration;
}

export function pinnedTaskConfigurationReadiness(
  value: unknown,
  pin: ConfigurationPin,
):
  | {
      readonly readiness: "Ready";
      readonly configuration: PinnedTaskConfiguration;
    }
  | {
      readonly readiness: "Incomplete";
      readonly fault: TaskConfigurationFault;
    } {
  const authored = authoredTaskConfigurationReadiness(value);
  return authored.readiness === "Incomplete"
    ? authored
    : {
        readiness: "Ready",
        configuration: { ...pin, ...authored.configuration },
      };
}

export interface RuntimeFacts {
  readonly workspace?: string;
  readonly changedFiles: readonly string[];
  readonly handoff: readonly string[];
}

export type ReadOnlyRepositoriesRead =
  | {
      readonly read: "Repositories";
      readonly repositories: readonly RepositoryId[];
      readonly pipelinesWritable?: boolean;
    }
  | { readonly read: "Unavailable" };

export interface ReadOnlyRepositoriesPort {
  repositories(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<ReadOnlyRepositoriesRead>;
}

export type ProjectNorthStarRead =
  | { readonly read: "NorthStar"; readonly northStar?: string }
  | { readonly read: "Unavailable" };

export interface ProjectNorthStarPort {
  northStar(partition: Partition): Promise<ProjectNorthStarRead>;
}

export interface PriorWorkReports {
  readonly reports: readonly string[];
}

export interface PriorEvaluationReports {
  readonly reports: readonly string[];
}

export type PriorEvaluationReportsRead =
  | { readonly read: "Reports"; readonly reports: PriorEvaluationReports }
  | { readonly read: "Unavailable" };

export interface PriorEvaluationReportsPort {
  reports(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<PriorEvaluationReportsRead>;
}

export type FailedLandingRead =
  | { readonly read: "Landing"; readonly landing?: FailedLanding }
  | { readonly read: "Unavailable" };

export interface FailedLandingPort {
  landing(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<FailedLandingRead>;
}

export type PriorWorkReportsRead =
  | { readonly read: "Reports"; readonly reports: PriorWorkReports }
  | { readonly read: "Unavailable" };

export interface PriorWorkReportsPort {
  reports(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<PriorWorkReportsRead>;
}

export const priorWorkReportsMax = 8;

export const priorEvaluationReportsMax = priorWorkReportsMax;

export const runtimeChangedFilesMax = 64;

export const runtimeHandoffLinesMax = 32;

export const readOnlyRepositoriesMax = projectRepositoriesAnsweredMax;

export const dependencyReportsCharsMax = resultReportCharsMax;

export const taskEnvelopeBytesMax = 131_072;

export const taskEnvelopeFabricIdentitiesMax = 32;

export const taskEnvelopeFabricBytesMax =
  taskEnvelopeFabricIdentitiesMax * schedulerIdentityCharsMax;

export const taskInvocationBytesMax =
  taskEnvelopeBytesMax - taskEnvelopeFabricBytesMax;

export const briefingNorthStarBytesMax = briefIntentCharsMax / 2;

export type BriefingFault =
  | "RevisionMismatch"
  | "DigestMismatch"
  | "UnknownPractice"
  | "DuplicatePractice"
  | "EmptyBrief"
  | "EmptyLine"
  | "TextTooLong"
  | "ReportTooLong"
  | "EnvelopeTooLong"
  | "TextUnreadable"
  | "TooManyLines"
  | "StageNotCovered";

export const allBriefingFaults: readonly BriefingFault[] = [
  "RevisionMismatch",
  "DigestMismatch",
  "UnknownPractice",
  "DuplicatePractice",
  "EmptyBrief",
  "EmptyLine",
  "TextTooLong",
  "ReportTooLong",
  "EnvelopeTooLong",
  "TextUnreadable",
  "TooManyLines",
  "StageNotCovered",
];

function briefingLineFault(line: string): BriefingFault | undefined {
  return taskConfigurationLineFault(line);
}

function briefingLinesFault(
  lines: readonly string[],
  linesMax: number,
): BriefingFault | undefined {
  if (lines.length > linesMax) return "TooManyLines";
  for (const line of lines) {
    const fault = briefingLineFault(line);
    if (fault !== undefined) return fault;
  }
  return undefined;
}

function briefingListsFault(
  lists: readonly (readonly [readonly string[] | undefined, number])[],
): BriefingFault | undefined {
  for (const [lines, linesMax] of lists) {
    const fault =
      lines === undefined ? undefined : briefingLinesFault(lines, linesMax);
    if (fault !== undefined) return fault;
  }
  return undefined;
}

function practiceInScope(scope: PracticeScope, purpose: TaskPurpose): boolean {
  return scope === "Both" || scope === purpose;
}

export type PracticesResolved =
  | {
      readonly resolved: "Practices";
      readonly practices: readonly BlessedPractice[];
    }
  | { readonly resolved: "Refused"; readonly fault: BriefingFault };

export function resolvePractices(
  catalog: PracticeCatalog,
  purpose: TaskPurpose,
  named: readonly string[],
): PracticesResolved {
  const seen = new Set<string>();
  const found: BlessedPractice[] = [];
  for (const name of named) {
    if (seen.has(name)) {
      return { resolved: "Refused", fault: "DuplicatePractice" };
    }
    seen.add(name);
    const identity = allPracticeIds.find((known) => known === name);
    const blessed = identity === undefined ? undefined : catalog.get(identity);
    if (blessed === undefined) {
      return { resolved: "Refused", fault: "UnknownPractice" };
    }
    if (practiceInScope(blessed.scope, purpose)) found.push(blessed);
  }
  found.sort(
    (left, right) =>
      allPracticeIds.indexOf(left.practice) -
      allPracticeIds.indexOf(right.practice),
  );
  return { resolved: "Practices", practices: found };
}

export type ConfigurationRead =
  | {
      readonly read: "Configuration";
      readonly configuration: PinnedConfiguration;
    }
  | { readonly read: "Missing" }
  | {
      readonly read: "Incompatible";
      readonly fault: TaskConfigurationReadFault;
    }
  | { readonly read: "Unavailable" };

export interface PinnedConfigurationTask extends ConfigurationPin {
  readonly ticket: number;
  readonly taskKind: "Work" | "Evaluation";
  readonly stage?: number;
  readonly evaluator?: number;
}

export interface PinnedConfigurationPort {
  configuration(
    partition: Partition,
    task: PinnedConfigurationTask,
  ): Promise<ConfigurationRead>;
}

export type RuntimeFactsRead =
  | { readonly read: "Facts"; readonly facts: RuntimeFacts }
  | { readonly read: "Unavailable" };

export interface RuntimeFactsPort {
  facts(
    partition: Partition,
    execution: ExecutionId,
  ): Promise<RuntimeFactsRead>;
}

export interface BriefingView {
  readonly purpose: TaskPurpose;
  readonly stage?: number;
  readonly pin: ConfigurationPin;
  readonly configuration: PinnedConfiguration;
  readonly runtime: RuntimeFacts;
  readonly northStar?: string;
  readonly readOnlyRepositories: readonly RepositoryId[];
  readonly pushPathsRefused?: readonly string[];
  readonly dependencyDeliveries: readonly DependencyDelivery[];
  readonly priorWorkReports: PriorWorkReports;
  readonly priorEvaluationReports: PriorEvaluationReports;
  readonly failedLanding?: FailedLanding;
  readonly brief?: DraftBrief;
  readonly grant: PolicyAuthorityGrant;
}

function purposeBlock(
  configuration: AuthoredTaskConfiguration,
  purpose: TaskPurpose,
  stage?: number,
): StageBlock | undefined {
  if (purpose === "Work") return configuration.work;
  if (configuration.evaluations === undefined) return configuration.review;
  return stage === undefined ? undefined : configuration.evaluations[stage];
}

interface BriefingTask {
  readonly framed: boolean;
  readonly prompt?: string;
  readonly brief?: TicketBrief;
  readonly instructions: readonly string[];
  readonly commands?: readonly string[];
  readonly ticketChecks: boolean;
  readonly practices: readonly string[];
  readonly authority: readonly AuthorityRequest[];
  readonly worker?: WorkerConfiguration;
}

function briefingConfigurationTask(
  configuration: PinnedTaskConfiguration,
  purpose: TaskPurpose,
  stage?: number,
): BriefingTask | undefined {
  const block = purposeBlock(configuration, purpose, stage);
  if (block === undefined) return undefined;
  const commands = blockCommandLines(block);
  const commanded = firstCommandedCheckStage(configuration);
  return {
    framed: true,
    brief: configuration.brief,
    instructions: block.instructions ?? [],
    ...(commands === undefined ? {} : { commands }),
    ticketChecks:
      purpose !== "Work" && commanded !== undefined && stage === commanded,
    practices:
      commands !== undefined
        ? []
        : "practices" in block
          ? block.practices
          : configuration.practices,
    authority: [configuration.authority, block.authority].filter(
      (request) => request !== undefined,
    ),
    ...(configuration.worker === undefined
      ? {}
      : { worker: configuration.worker }),
  };
}

function briefingWorkloadTask(task: PinnedWorkloadTask): BriefingTask {
  const { workload } = task;
  const authority =
    workload.authority === undefined ? [] : [workload.authority];
  if (workload.runner === "Commands")
    return {
      framed: false,
      instructions: [],
      commands: workload.commands,
      ticketChecks: task.ticketChecks,
      practices: [],
      authority,
      worker: {
        mode: { type: "Commands", commands: workload.commands },
        setup: workload.worker?.setup ?? [],
        files: workload.worker?.files ?? [],
      },
    };
  return {
    framed: workload.framing === "Chuggy",
    prompt: workload.prompt.text,
    ...(workload.brief === undefined ? {} : { brief: workload.brief }),
    instructions: [],
    ticketChecks: false,
    practices: workload.practices ?? [],
    authority,
    worker: workload.worker,
  };
}

function briefingTask(view: BriefingView): BriefingTask | undefined {
  return pinnedWorkloadTaskOf(view.configuration)
    ? briefingWorkloadTask(view.configuration)
    : briefingConfigurationTask(view.configuration, view.purpose, view.stage);
}

export function briefingStageCarrier(
  configuration: AuthoredTaskConfiguration,
  purpose: TaskPurpose,
  stage?: number,
): BriefingCarrier {
  const block = purposeBlock(configuration, purpose, stage);
  return block === undefined || blockCommandLines(block) === undefined
    ? "Agent"
    : "Commands";
}

function briefingCarrier(task: BriefingTask): BriefingCarrier {
  return task.commands === undefined ? "Agent" : "Commands";
}

export const stageCommandsMax = commandLinesMax + briefChecksMax;

function briefingTicketChecks(
  view: BriefingView,
  task: BriefingTask,
): readonly string[] {
  return task.ticketChecks ? (view.brief?.checks ?? []) : [];
}

function briefingStageCommands(
  view: BriefingView,
  task: BriefingTask,
): readonly string[] | undefined {
  return task.commands === undefined
    ? undefined
    : [...task.commands, ...briefingTicketChecks(view, task)];
}

function briefingPinFault(view: BriefingView): BriefingFault | undefined {
  if (
    view.configuration.configurationRevision !== view.pin.configurationRevision
  ) {
    return "RevisionMismatch";
  }
  if (view.configuration.configurationDigest !== view.pin.configurationDigest) {
    return "DigestMismatch";
  }
  return undefined;
}

function briefingConfigurationFault(
  view: BriefingView,
): BriefingFault | undefined {
  const pinned = briefingPinFault(view);
  if (pinned !== undefined) return pinned;
  const task = briefingTask(view);
  if (task === undefined) return "StageNotCovered";
  const brief = task.brief;
  if (
    !pinnedWorkloadTaskOf(view.configuration) &&
    brief !== undefined &&
    brief.motivation.length === 0 &&
    brief.acceptanceCriteria.length === 0
  ) {
    return "EmptyBrief";
  }
  return briefingListsFault([
    [brief?.motivation, briefingLinesMax],
    [brief?.acceptanceCriteria, briefingLinesMax],
    [brief?.constraints, briefingLinesMax],
    [task.instructions, briefingLinesMax],
    [briefingStageCommands(view, task), stageCommandsMax],
  ]);
}

function briefingRuntimeFault(
  runtime: RuntimeFacts,
): BriefingFault | undefined {
  return briefingListsFault([
    [runtime.workspace === undefined ? [] : [runtime.workspace], 1],
    [runtime.changedFiles, runtimeChangedFilesMax],
    [runtime.handoff, runtimeHandoffLinesMax],
  ]);
}

function briefingFailedLandingFault(
  landing: FailedLanding | undefined,
): BriefingFault | undefined {
  if (landing === undefined) return undefined;
  const base = landing.proposalBase;
  return briefingListsFault([
    [[landing.targetCommit], 1],
    [landing.changeCommit === undefined ? [] : [landing.changeCommit], 1],
    [base === undefined ? [] : [base.ref, base.commit], 2],
    [landing.groupCommit === undefined ? [] : [landing.groupCommit], 1],
    [landing.failedChecks?.names ?? [], queueFailedChecksMax],
    [[briefingFailedChecksLine(landing.failedChecks)], 1],
    [landing.recheck === undefined ? [] : [landing.recheck], 1],
  ]);
}

interface BriefedDependency {
  readonly delivery: DependencyDelivery;
  readonly readable: boolean;
  readonly reportCarried: boolean;
}

function briefingDependenciesBriefed(
  view: BriefingView,
): readonly BriefedDependency[] {
  let room = dependencyReportsCharsMax;
  const briefed: BriefedDependency[] = [];
  for (const delivery of view.dependencyDeliveries) {
    const chars =
      delivery.report === undefined ? 0 : textCodePointsCount(delivery.report);
    const reportCarried = delivery.report !== undefined && chars <= room;
    if (reportCarried) room -= chars;
    briefed.push({
      delivery,
      readable:
        delivery.repository !== undefined &&
        view.readOnlyRepositories.includes(delivery.repository.repository),
      reportCarried,
    });
  }
  return briefed;
}

function briefingDependencyReportLines(
  briefed: BriefedDependency,
): readonly string[] {
  const report = briefed.delivery.report;
  if (report === undefined) return [];
  return [
    briefed.reportCarried
      ? briefingDependencyReportLine(report)
      : briefingDependencyReportUncarried,
  ];
}

function briefingDependencyDeliveryLines(
  view: BriefingView,
): readonly string[] {
  const briefed = briefingDependenciesBriefed(view);
  if (briefed.length === 0) return [];
  return [
    briefingDependencyPreface,
    ...briefed.flatMap((each) => [
      briefingDependencyName(each.delivery),
      ...[
        ...briefingDependencyLines(each.delivery, each.readable),
        ...briefingDependencyReportLines(each),
      ].map(briefingBullet),
    ]),
  ];
}

function briefingDependencyDeliveriesFault(
  view: BriefingView,
): BriefingFault | undefined {
  if (view.dependencyDeliveries.length > dependencyDeliveriesMax)
    return "TooManyLines";
  for (const each of briefingDependenciesBriefed(view)) {
    for (const line of [
      briefingDependencyName(each.delivery),
      ...briefingDependencyLines(each.delivery, each.readable),
    ]) {
      const fault = briefingLineFault(line);
      if (fault !== undefined) return fault;
    }
    if (each.reportCarried && each.delivery.report !== undefined) {
      const fault = briefingReportFault(each.delivery.report);
      if (fault !== undefined) return fault;
    }
  }
  return undefined;
}

function briefingReportFault(report: string): BriefingFault | undefined {
  if (report.length === 0) return "EmptyLine";
  if (textCodePointsCount(report) > resultReportCharsMax)
    return "ReportTooLong";
  if (!report.isWellFormed() || resultTextControlCharacter(report))
    return "TextUnreadable";
  return undefined;
}

function briefingReportsFault(
  reports: readonly string[],
  reportsMax: number,
): BriefingFault | undefined {
  if (reports.length > reportsMax) return "TooManyLines";
  for (const report of reports) {
    const fault = briefingReportFault(report);
    if (fault !== undefined) return fault;
  }
  return undefined;
}

function briefingTicketIntentFault(
  intent: BriefIntent,
): BriefingFault | undefined {
  if (textCodePointsCount(intent) > briefIntentCharsMax) return "TextTooLong";
  return briefIntentLines(intent).some(taskConfigurationLineUnreadable)
    ? "TextUnreadable"
    : undefined;
}

function briefingTicketBriefFault(
  brief: DraftBrief | undefined,
): BriefingFault | undefined {
  if (brief === undefined) return undefined;
  return (
    briefingListsFault([[briefingTicketTitleLines(brief), 1]]) ??
    briefingTicketIntentFault(brief.intent) ??
    briefingListsFault([
      [brief.links, briefLinksMax],
      [brief.images, briefImagesMax],
      [brief.checks, briefChecksMax],
    ])
  );
}

function briefingTicketTitleLines(brief: DraftBrief): readonly string[] {
  return brief.title === undefined ? [] : [brief.title];
}

function briefingTicketIntentLines(brief: DraftBrief): readonly string[] {
  return [
    ...briefingTicketTitleLines(brief),
    ...briefIntentLines(brief.intent),
  ];
}

function briefingBullet(line: string): string {
  return `- ${line}`;
}

function briefingImageLine(artifact: ProjectArtifactId): string | undefined {
  const mediaType = projectArtifactMediaTypeOf(artifact);
  if (mediaType === undefined) return undefined;
  const path = workerPlaneRoutes.inputArtifact.path.replace("*", artifact);
  return `${mediaType}: GET ${path}, with this attempt's own bearer`;
}

function briefingTicketImageLines(
  images: readonly ProjectArtifactId[],
): readonly string[] {
  return images
    .map(briefingImageLine)
    .filter((line): line is string => line !== undefined)
    .map(briefingBullet);
}

function briefingLabelled(
  label: string,
  lines: readonly string[],
): readonly string[] {
  return lines.length === 0 ? [] : [label, ...lines.map(briefingBullet)];
}

function briefingEvaluationReportLines(
  priorEvaluationReports: PriorEvaluationReports,
): readonly string[] {
  const labelled = briefingLabelled(
    briefingLabels.evaluationReports,
    priorEvaluationReports.reports,
  );
  return labelled.length === 0 ? [] : [...briefingReworkPreface, ...labelled];
}

function briefingCriteriaLines(brief: TicketBrief): readonly string[] {
  return [
    ...briefingLabelled(
      briefingLabels.acceptanceCriteria,
      brief.acceptanceCriteria,
    ),
    ...briefingLabelled(briefingLabels.constraints, brief.constraints),
  ];
}

function briefingRuntimeLines(view: BriefingView): readonly string[] {
  const { runtime, readOnlyRepositories } = view;
  return [
    ...(runtime.workspace === undefined
      ? []
      : [`${briefingLabels.workspace} ${runtime.workspace}`]),
    ...(readOnlyRepositories.length === 0
      ? []
      : [
          `${briefingLabels.readOnlyRepositories} ${readOnlyRepositories.join(", ")}`,
        ]),
    ...(view.purpose === "Work" && view.pushPathsRefused !== undefined
      ? briefingPipelinesUnwritable(view.pushPathsRefused)
      : []),
    ...briefingLabelled(briefingLabels.changedFiles, runtime.changedFiles),
    ...briefingLabelled(briefingLabels.handoff, runtime.handoff),
  ];
}

function briefingUtf8Bytes(text: string): number {
  return new TextEncoder().encode(text).byteLength;
}

function briefingUtf8CodePointBytes(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  return codePoint < 0x10000 ? 3 : 4;
}

function briefingNorthStarLinesCut(line: string, room: number): string {
  let bytes = 0;
  let cut = 0;
  for (const codePoint of line) {
    const each = briefingUtf8CodePointBytes(codePoint.codePointAt(0) ?? 0);
    if (bytes + each > room) break;
    bytes += each;
    cut += codePoint.length;
  }
  return line.slice(0, cut);
}

function briefingNorthStarLines(
  northStar: string,
  purpose: TaskPurpose,
): readonly string[] {
  const lines = northStar
    .split(/\r\n|\r|\n/)
    .filter((line) => line.trim().length > 0);
  if (lines.length === 0) return [];
  const readable = lines.filter(
    (line) => !taskConfigurationLineUnreadable(line),
  );
  const linesUnreadable = lines.length - readable.length;
  const preface = briefingNorthStarPreface(purpose);
  const heading = `## ${briefingHeading("ProjectNorthStar", purpose, "Agent")}`;
  const closingMost = briefingNorthStarUncarried(
    linesUnreadable,
    readable.reduce((sum, line) => sum + textCodePointsCount(line), 0),
  );
  let room =
    briefingNorthStarBytesMax -
    briefingUtf8Bytes(`${heading}\n${preface}`) -
    (closingMost === undefined ? 0 : briefingUtf8Bytes(closingMost) + 1);
  const carried: string[] = [];
  let codePointsUncarried = 0;
  for (const line of readable) {
    if (codePointsUncarried > 0) {
      codePointsUncarried += textCodePointsCount(line);
      continue;
    }
    const bytes = briefingUtf8Bytes(line) + 1;
    if (bytes <= room) {
      carried.push(line);
      room -= bytes;
      continue;
    }
    const cut = briefingNorthStarLinesCut(line, room - 1);
    if (cut.length > 0) carried.push(cut);
    codePointsUncarried += textCodePointsCount(line) - textCodePointsCount(cut);
  }
  const closing = briefingNorthStarUncarried(
    linesUnreadable,
    codePointsUncarried,
  );
  const section = [
    preface,
    ...carried,
    ...(closing === undefined ? [] : [closing]),
  ];
  if (
    briefingUtf8Bytes([heading, ...section].join("\n")) >
    briefingNorthStarBytesMax
  )
    throw new RangeError(
      "task briefing: the North Star section is past the room it is given",
    );
  return section;
}

function briefingBodies(
  view: BriefingView,
  task: BriefingTask,
  practices: readonly BlessedPractice[],
): Record<BriefingSectionId, readonly string[]> {
  const commands = briefingStageCommands(view, task);
  const carrier = briefingCarrier(task);
  const briefed = carrier === "Agent";
  return {
    Prompt: task.prompt === undefined ? [] : [task.prompt],
    RoleInstructions: task.framed
      ? briefingRoleInstructions(view.purpose, carrier)
      : [],
    ProjectNorthStar:
      briefed && view.northStar !== undefined
        ? briefingNorthStarLines(view.northStar, view.purpose)
        : [],
    TicketIntent:
      view.brief === undefined ? [] : briefingTicketIntentLines(view.brief),
    TicketLinks:
      view.brief === undefined ? [] : view.brief.links.map(briefingBullet),
    TicketImages:
      view.brief === undefined
        ? []
        : briefingTicketImageLines(view.brief.images),
    WhyItMatters: task.brief?.motivation ?? [],
    AcceptanceAndConstraints:
      task.brief === undefined ? [] : briefingCriteriaLines(task.brief),
    DependencyDeliveries: briefed ? briefingDependencyDeliveryLines(view) : [],
    FailedLanding:
      briefed && view.purpose === "Work" && view.failedLanding !== undefined
        ? briefingFailedLandingLines(view.failedLanding)
        : [],
    PriorEvaluationReports:
      briefed && view.purpose === "Work"
        ? briefingEvaluationReportLines(view.priorEvaluationReports)
        : [],
    PriorWorkReports:
      view.purpose === "Review"
        ? briefingLabelled(
            briefingLabels.workReports,
            view.priorWorkReports.reports,
          )
        : [],
    PurposeInstructions: task.instructions,
    CheckCommands: commands === undefined ? [] : commands.map(briefingBullet),
    Practices: practices.map((practice) =>
      briefingBullet(practice.instruction),
    ),
    RuntimeContext: briefingRuntimeLines(view),
    RequiredResult: task.framed
      ? briefingRequiredResult(view.purpose, carrier)
      : [],
  };
}

export interface BriefingSection {
  readonly section: BriefingSectionId;
  readonly heading: string;
  readonly lines: readonly string[];
}

const briefingSeal = Symbol("chuggy:rendered-briefing");

export interface RenderedBriefing {
  readonly seal: typeof briefingSeal;
  readonly purpose: TaskPurpose;
  readonly templateVersion: number;
  readonly sections: readonly BriefingSection[];
  readonly text: string;
}

function briefingSectionsOrdered(
  sections: readonly BriefingSection[],
): boolean {
  let placed = -1;
  for (const section of sections) {
    const at = briefingSectionOrder.indexOf(section.section);
    if (at <= placed) return false;
    placed = at;
  }
  return true;
}

function briefingSectionText(section: BriefingSection): string {
  return section.section === "Prompt"
    ? section.lines.join("\n")
    : [`## ${section.heading}`, ...section.lines].join("\n");
}

export function renderBriefing(
  view: BriefingView,
  practices: readonly BlessedPractice[],
): RenderedBriefing {
  const task = briefingTask(view);
  if (task === undefined)
    throw new RangeError(
      "task briefing: the configuration covers no such stage",
    );
  const bodies = briefingBodies(view, task, practices);
  const carrier = briefingCarrier(task);
  const sections = briefingSectionOrder
    .filter((section) => bodies[section].length > 0)
    .map((section) => ({
      section,
      heading: briefingHeading(section, view.purpose, carrier),
      lines: bodies[section],
    }));
  if (!briefingSectionsOrdered(sections)) {
    throw new RangeError(
      "task briefing: the rendered sections are not the fixed order with members removed",
    );
  }
  return {
    seal: briefingSeal,
    purpose: view.purpose,
    templateVersion: briefingTemplateVersion,
    sections,
    text: sections.map(briefingSectionText).join("\n\n"),
  };
}

export interface BriefingProvenanceSection {
  readonly section: BriefingSectionId;
  readonly chars: number;
  readonly ticketLines?: number;
}

export interface BriefingProvenance extends ConfigurationPin {
  readonly templateVersion: number;
  readonly purpose: TaskPurpose;
  readonly practices: readonly PracticeId[];
  readonly sections: readonly BriefingProvenanceSection[];
}

const briefingTicketSourcedSection: BriefingSectionId = "CheckCommands";

function briefingProvenance(
  briefing: RenderedBriefing,
  pin: ConfigurationPin,
  practices: readonly BlessedPractice[],
  ticketLines: number,
): BriefingProvenance {
  return {
    configurationRevision: pin.configurationRevision,
    configurationDigest: pin.configurationDigest,
    templateVersion: briefing.templateVersion,
    purpose: briefing.purpose,
    practices: practices.map((practice) => practice.practice),
    sections: briefing.sections.map((section) => ({
      section: section.section,
      chars: briefingSectionText(section).length,
      ...(section.section === briefingTicketSourcedSection
        ? { ticketLines }
        : {}),
    })),
  };
}

export const briefingAuthorityFloor: AuthorityRequest = {
  mayCompleteTask: false,
};

function briefingAuthorityRequests(
  task: BriefingTask,
): readonly AuthorityRequest[] {
  return [briefingAuthorityFloor, ...task.authority];
}

function briefingCredentialsListed(
  requests: readonly AuthorityRequest[],
): readonly string[] {
  const listed = requests.reduce<readonly string[] | undefined>(
    (held, { credentials }) =>
      credentials === undefined
        ? held
        : held === undefined
          ? credentials
          : held.filter((name) => credentials.includes(name)),
    undefined,
  );
  return Object.freeze([...new Set(listed ?? [])].sort());
}

function briefingWorker(
  view: BriefingView,
  task: BriefingTask,
): AuthoredTaskConfiguration["worker"] {
  const commands = briefingStageCommands(view, task);
  const worker = task.worker;
  if (commands === undefined) return worker;
  return {
    mode: { type: "Commands", commands },
    setup: worker?.setup ?? [],
    files: worker?.files ?? [],
  };
}

export interface TaskInvocation {
  readonly briefing: RenderedBriefing;
  readonly authority: TaskAuthority;
  readonly credentialsListed: readonly string[];
  readonly provenance: BriefingProvenance;
  readonly worker?: AuthoredTaskConfiguration["worker"];
}

export type TaskComposed =
  | { readonly composed: "Composed"; readonly invocation: TaskInvocation }
  | { readonly composed: "Blocked"; readonly fault: BriefingFault };

export function taskInvocationBytes(invocation: TaskInvocation): number {
  return new TextEncoder().encode(
    JSON.stringify({
      briefing: {
        templateVersion: invocation.briefing.templateVersion,
        purpose: invocation.briefing.purpose,
        text: invocation.briefing.text,
      },
      authority: taskAuthorityGrant(invocation.authority),
      credentialsListed: invocation.credentialsListed,
      ...(invocation.worker === undefined ? {} : { worker: invocation.worker }),
    }),
  ).byteLength;
}

export function composeTaskInvocation(
  catalog: PracticeCatalog,
  view: BriefingView,
): TaskComposed {
  const fault =
    briefingConfigurationFault(view) ??
    briefingRuntimeFault(view.runtime) ??
    briefingListsFault([
      [view.readOnlyRepositories, readOnlyRepositoriesMax],
      [view.pushPathsRefused, pushPathsRefusedMax],
    ]) ??
    briefingReportsFault(view.priorWorkReports.reports, priorWorkReportsMax) ??
    briefingReportsFault(
      view.priorEvaluationReports.reports,
      priorEvaluationReportsMax,
    ) ??
    briefingFailedLandingFault(view.failedLanding) ??
    briefingDependencyDeliveriesFault(view) ??
    briefingTicketBriefFault(view.brief);
  if (fault !== undefined) return { composed: "Blocked", fault };
  const task = briefingTask(view);
  if (task === undefined)
    return { composed: "Blocked", fault: "StageNotCovered" };
  const resolved = resolvePractices(catalog, view.purpose, task.practices);
  if (resolved.resolved === "Refused") {
    return { composed: "Blocked", fault: resolved.fault };
  }
  const briefing = renderBriefing(view, resolved.practices);
  const worker = briefingWorker(view, task);
  const requests = briefingAuthorityRequests(task);
  const invocation: TaskInvocation = {
    briefing,
    authority: resolveTaskAuthority(view.grant, requests),
    credentialsListed: briefingCredentialsListed(requests),
    provenance: briefingProvenance(
      briefing,
      view.pin,
      resolved.practices,
      briefingTicketChecks(view, task).length,
    ),
    ...(worker === undefined ? {} : { worker }),
  };
  return taskInvocationBytes(invocation) > taskInvocationBytesMax
    ? { composed: "Blocked", fault: "EnvelopeTooLong" }
    : { composed: "Composed", invocation };
}
