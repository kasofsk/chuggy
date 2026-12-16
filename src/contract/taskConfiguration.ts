import type { z } from "zod";

import {
  configurationAgentEvaluationSchema,
  configurationAuthoritySchema,
  configurationBriefedWorkSchema,
  configurationBriefSchema,
  configurationCommandedEvaluationSchema,
  configurationCommandedWorkSchema,
  configurationContentFaults,
  configurationEvaluationsSchema,
  configurationLineSchema,
  configurationLinePattern,
  configurationPracticesSchema,
  configurationPurposeSchema,
  configurationTaskSchema,
  configurationWorkerSchema,
  type ConfigurationContentFault,
  type configurationLegacyWorkerSchema,
  type configurationWorkerModeSchema,
} from "./configurationDocument.ts";

export {
  allPracticeIds,
  briefingLinesMax,
  evaluationBlocksMax,
  type PracticeId,
} from "./configurationDocument.ts";

export type TicketBrief = TaskConfigurationReadonly<
  z.output<typeof configurationBriefSchema>
>;

export type PurposeBlock = TaskConfigurationReadonly<
  z.output<typeof configurationPurposeSchema>
> & { readonly checks?: undefined; readonly commands?: undefined };

export type AgentEvaluationBlock = TaskConfigurationReadonly<
  Omit<
    z.output<typeof configurationAgentEvaluationSchema>,
    "checks" | "practices"
  >
> & {
  readonly practices: readonly string[];
  readonly checks?: undefined;
  readonly commands?: undefined;
};

export interface CommandEvaluationBlock {
  readonly purpose: "Check";
  readonly checks: readonly string[];
  readonly commands?: undefined;
  readonly instructions?: undefined;
  readonly authority?: undefined;
}

export type EvaluationBlock = AgentEvaluationBlock | CommandEvaluationBlock;

export interface CommandWorkBlock {
  readonly commands: readonly string[];
  readonly checks?: undefined;
  readonly instructions?: undefined;
  readonly authority?: undefined;
}

export type WorkBlock = PurposeBlock | CommandWorkBlock;

export type StageBlock = WorkBlock | EvaluationBlock;

export function blockCommandLines(
  block: StageBlock,
): readonly string[] | undefined {
  return block.checks ?? block.commands;
}

function commandedEvaluationBlock(
  block: EvaluationBlock,
): block is CommandEvaluationBlock {
  return block.checks !== undefined;
}

export function firstCommandedCheckStage(
  configuration: AuthoredTaskConfiguration,
): number | undefined {
  const at = (configuration.evaluations ?? []).findIndex(
    commandedEvaluationBlock,
  );
  return at === -1 ? undefined : at;
}

export function briefsAnyAgent(
  configuration: AuthoredTaskConfiguration,
): boolean {
  return [
    configuration.work,
    ...(configuration.evaluations ?? [configuration.review]),
  ].some((block) => blockCommandLines(block) === undefined);
}

export type SingleAgentWorkerMode = TaskConfigurationReadonly<
  z.output<typeof configurationWorkerModeSchema>
>;

export interface CommandsWorkerMode {
  readonly type: "Commands";
  readonly commands: readonly string[];
}

export type WorkerMode = SingleAgentWorkerMode | CommandsWorkerMode;

type WorkerFields = TaskConfigurationReadonly<
  Pick<z.output<typeof configurationLegacyWorkerSchema>, "setup" | "files">
>;

export type ModeWorkerConfiguration = WorkerFields & {
  readonly mode: WorkerMode;
};

export type LegacyClaudeWorkerConfiguration = WorkerFields & {
  readonly arguments: readonly string[];
};

export type WorkerConfiguration =
  ModeWorkerConfiguration | LegacyClaudeWorkerConfiguration;

export type AuthoredTaskConfiguration = TaskConfigurationReadonly<
  Omit<
    z.output<typeof configurationTaskSchema>,
    "practices" | "work" | "evaluations" | "worker"
  >
> & {
  readonly practices: readonly string[];
  readonly work: WorkBlock;
  readonly evaluations?: readonly EvaluationBlock[];
  readonly worker?: WorkerConfiguration;
};

export type TaskConfigurationFault =
  | "BriefingShapeMissing"
  | "MotivationInvalid"
  | "AcceptanceCriteriaInvalid"
  | "ConstraintsInvalid"
  | "PracticesInvalid"
  | "WorkInvalid"
  | "CommandsInvalid"
  | "WorkKindAmbiguous"
  | "WorkFieldUnknown"
  | "ReviewInvalid"
  | "EvaluationsInvalid"
  | "ChecksInvalid"
  | "EvaluationKindAmbiguous"
  | "EvaluationFieldUnknown"
  | "AuthorityInvalid"
  | "WorkerInvalid"
  | ConfigurationContentFault;

export const allTaskConfigurationFaults: readonly TaskConfigurationFault[] = [
  "BriefingShapeMissing",
  "MotivationInvalid",
  "AcceptanceCriteriaInvalid",
  "ConstraintsInvalid",
  "PracticesInvalid",
  "WorkInvalid",
  "CommandsInvalid",
  "WorkKindAmbiguous",
  "WorkFieldUnknown",
  "ReviewInvalid",
  "EvaluationsInvalid",
  "ChecksInvalid",
  "EvaluationKindAmbiguous",
  "EvaluationFieldUnknown",
  "AuthorityInvalid",
  "WorkerInvalid",
  "EmptyBrief",
  "UnknownPractice",
  "DuplicatePractice",
  "EmptyLine",
  "TextTooLong",
  "TextUnreadable",
  "TooManyLines",
];

export type TaskConfigurationReadFault =
  | TaskConfigurationFault
  | "ConfigurationUnreadable"
  | "DigestMismatch"
  | "WorkloadUnselected"
  | "ApprovalNotRunnable";

export const allTaskConfigurationReadFaults: readonly TaskConfigurationReadFault[] =
  [
    ...allTaskConfigurationFaults,
    "ConfigurationUnreadable",
    "DigestMismatch",
    "WorkloadUnselected",
    "ApprovalNotRunnable",
  ];

export type AuthoredTaskConfigurationReadiness =
  | {
      readonly readiness: "Ready";
      readonly configuration: AuthoredTaskConfiguration;
    }
  | {
      readonly readiness: "Incomplete";
      readonly fault: TaskConfigurationFault;
    };

type BriefingTextFault = Extract<
  TaskConfigurationFault,
  "EmptyLine" | "TextTooLong" | "TextUnreadable" | "TooManyLines"
>;

const briefingTextFaults: readonly BriefingTextFault[] = [
  "EmptyLine",
  "TextTooLong",
  "TextUnreadable",
  "TooManyLines",
];

export function taskConfigurationLineUnreadable(line: string): boolean {
  return !configurationLinePattern.test(line);
}

export function taskConfigurationLineFault(
  line: string,
): BriefingTextFault | undefined {
  const parsed = configurationLineSchema.safeParse(line);
  if (parsed.success) return undefined;
  const message = parsed.error.issues[0]?.message;
  const fault = briefingTextFaults.find((known) => known === message);
  if (fault === undefined)
    throw new Error(`task configuration: a line was refused as ${message}`);
  return fault;
}

type TaskConfigurationReadonly<Value> = Value extends object
  ? { readonly [Key in keyof Value]: TaskConfigurationReadonly<Value[Key]> }
  : Value;

type TaskConfigurationIssue = z.core.$ZodIssue;

type TaskConfigurationReading =
  | { readonly reading: "Shape"; readonly fault: TaskConfigurationFault }
  | {
      readonly reading: "Content";
      readonly issues: readonly TaskConfigurationIssue[];
    };

const taskConfigurationAbsent: TaskConfigurationReading = {
  reading: "Content",
  issues: [],
};

function taskConfigurationRecord(
  value: unknown,
): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function taskConfigurationIssues(
  schema: z.ZodType,
  value: unknown,
  at: readonly PropertyKey[],
): readonly TaskConfigurationIssue[] {
  const parsed = schema.safeParse(value);
  return parsed.success
    ? []
    : parsed.error.issues.map((issue) => ({
        ...issue,
        path: [...at, ...issue.path],
      }));
}

function taskConfigurationContentFault(
  issue: TaskConfigurationIssue,
): ConfigurationContentFault | undefined {
  return issue.path.includes("authority")
    ? undefined
    : configurationContentFaults.find((fault) => fault === issue.message);
}

function taskConfigurationReading(
  issues: readonly TaskConfigurationIssue[],
  fault: (issue: TaskConfigurationIssue) => TaskConfigurationFault,
): TaskConfigurationReading {
  const shape = issues.find(
    (issue) => taskConfigurationContentFault(issue) === undefined,
  );
  return shape === undefined
    ? { reading: "Content", issues }
    : { reading: "Shape", fault: fault(shape) };
}

function taskConfigurationBriefFault(
  issue: TaskConfigurationIssue,
): TaskConfigurationFault {
  switch (issue.path[1] ?? "") {
    case "motivation":
      return "MotivationInvalid";
    case "acceptanceCriteria":
      return "AcceptanceCriteriaInvalid";
    case "constraints":
      return "ConstraintsInvalid";
    default:
      return "BriefingShapeMissing";
  }
}

function taskConfigurationWorkReading(
  value: unknown,
): TaskConfigurationReading {
  const record = taskConfigurationRecord(value);
  if (record === undefined) return { reading: "Shape", fault: "WorkInvalid" };
  const commanded = Object.hasOwn(record, "commands");
  if (commanded === (record["instructions"] !== undefined))
    return { reading: "Shape", fault: "WorkKindAmbiguous" };
  if (!commanded)
    return taskConfigurationReading(
      taskConfigurationIssues(configurationBriefedWorkSchema, record, ["work"]),
      () => "WorkInvalid",
    );
  const issues = taskConfigurationIssues(
    configurationCommandedWorkSchema,
    record,
    ["work"],
  );
  return issues.some((issue) => issue.code === "unrecognized_keys")
    ? { reading: "Shape", fault: "WorkFieldUnknown" }
    : taskConfigurationReading(issues, () => "CommandsInvalid");
}

function taskConfigurationEvaluationKindAmbiguous(
  record: Record<string, unknown>,
): boolean {
  const commanded = Object.hasOwn(record, "checks");
  const briefed =
    record["instructions"] !== undefined || record["practices"] !== undefined;
  return commanded
    ? briefed || record["purpose"] !== "Check"
    : record["purpose"] === "Check" && !briefed;
}

function taskConfigurationEvaluationReading(
  value: unknown,
  stage: number,
): TaskConfigurationReading {
  const record = taskConfigurationRecord(value);
  if (record === undefined)
    return { reading: "Shape", fault: "EvaluationsInvalid" };
  if (taskConfigurationEvaluationKindAmbiguous(record))
    return { reading: "Shape", fault: "EvaluationKindAmbiguous" };
  const at = ["evaluations", stage];
  if (!Object.hasOwn(record, "checks"))
    return taskConfigurationReading(
      taskConfigurationIssues(configurationAgentEvaluationSchema, record, at),
      () => "EvaluationsInvalid",
    );
  const issues = taskConfigurationIssues(
    configurationCommandedEvaluationSchema,
    record,
    at,
  );
  return issues.some((issue) => issue.code === "unrecognized_keys")
    ? { reading: "Shape", fault: "EvaluationFieldUnknown" }
    : taskConfigurationReading(issues, () => "ChecksInvalid");
}

function taskConfigurationEvaluationsReading(
  value: unknown,
): TaskConfigurationReading {
  if (value === undefined) return taskConfigurationAbsent;
  const listed = taskConfigurationIssues(
    configurationEvaluationsSchema,
    value,
    [],
  );
  if (!Array.isArray(value) || listed.some((issue) => issue.path.length === 0))
    return { reading: "Shape", fault: "EvaluationsInvalid" };
  const issues: TaskConfigurationIssue[] = [];
  for (const [stage, entry] of value.entries()) {
    const reading = taskConfigurationEvaluationReading(entry, stage);
    if (reading.reading === "Shape") return reading;
    issues.push(...reading.issues);
  }
  return { reading: "Content", issues };
}

function taskConfigurationWholeReading(
  schema: z.ZodType,
  value: unknown,
  fault: TaskConfigurationFault,
): TaskConfigurationReading {
  return value === undefined || schema.safeParse(value).success
    ? taskConfigurationAbsent
    : { reading: "Shape", fault };
}

function taskConfigurationReadings(
  record: Record<string, unknown>,
): readonly TaskConfigurationReading[] {
  return [
    taskConfigurationReading(
      taskConfigurationIssues(configurationBriefSchema, record["brief"], [
        "brief",
      ]),
      taskConfigurationBriefFault,
    ),
    taskConfigurationReading(
      taskConfigurationIssues(
        configurationPracticesSchema,
        record["practices"],
        ["practices"],
      ),
      () => "PracticesInvalid",
    ),
    taskConfigurationWorkReading(record["work"]),
    taskConfigurationReading(
      taskConfigurationIssues(configurationPurposeSchema, record["review"], [
        "review",
      ]),
      () => "ReviewInvalid",
    ),
    taskConfigurationEvaluationsReading(record["evaluations"]),
    taskConfigurationWholeReading(
      configurationAuthoritySchema,
      record["authority"],
      "AuthorityInvalid",
    ),
    taskConfigurationWholeReading(
      configurationWorkerSchema,
      record["worker"],
      "WorkerInvalid",
    ),
  ];
}

const taskConfigurationBriefLists: readonly PropertyKey[] = [
  "motivation",
  "acceptanceCriteria",
  "constraints",
];

function taskConfigurationContentRank(
  path: readonly PropertyKey[],
): readonly number[] {
  const within = (
    list: readonly number[],
    rest: readonly PropertyKey[],
  ): readonly number[] => [
    ...list,
    rest.length === 0 ? 0 : 1,
    ...rest.map(Number),
  ];
  const [field, key, part] = path;
  if (field === "brief")
    return key === undefined
      ? [0]
      : within([3, taskConfigurationBriefLists.indexOf(key)], path.slice(2));
  if (field === "practices") return within([1], path.slice(1));
  if (field === "work") return within([3, 3], path.slice(2));
  if (field === "review") return within([3, 4], path.slice(2));
  const stage = Number(key);
  return part === "practices"
    ? within([2, stage], path.slice(3))
    : within([3, 5 + stage], path.slice(3));
}

function taskConfigurationRankCompared(
  left: readonly number[],
  right: readonly number[],
): number {
  for (const [index, position] of left.entries()) {
    const other = right[index];
    if (other === undefined) return 1;
    if (position !== other) return position - other;
  }
  return left.length - right.length;
}

function taskConfigurationContentFirst(
  issues: readonly TaskConfigurationIssue[],
): ConfigurationContentFault | undefined {
  const [first] = [...issues].sort((left, right) =>
    taskConfigurationRankCompared(
      taskConfigurationContentRank(left.path),
      taskConfigurationContentRank(right.path),
    ),
  );
  return first === undefined ? undefined : taskConfigurationContentFault(first);
}

function taskConfigurationFault(
  value: unknown,
): TaskConfigurationFault | undefined {
  const record = taskConfigurationRecord(value);
  if (record === undefined) return "BriefingShapeMissing";
  const content: TaskConfigurationIssue[] = [];
  for (const reading of taskConfigurationReadings(record)) {
    if (reading.reading === "Shape") return reading.fault;
    content.push(...reading.issues);
  }
  return taskConfigurationContentFirst(content);
}

export function authoredTaskConfigurationReadiness(
  value: unknown,
): AuthoredTaskConfigurationReadiness {
  const parsed = configurationTaskSchema.safeParse(value);
  if (parsed.success) return { readiness: "Ready", configuration: parsed.data };
  const fault = taskConfigurationFault(value);
  if (fault === undefined)
    throw new Error(
      `task configuration: refused with no fault named: ${parsed.error.message}`,
    );
  return { readiness: "Incomplete", fault };
}
