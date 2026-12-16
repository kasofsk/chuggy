import { createHash } from "node:crypto";

import { resultManifestSchemaVersion } from "../contract/workerDocuments.ts";
import type {
  ReleasedTicket,
  TaskDefinition,
} from "../domain/generated/modelTypes.ts";
import type { TicketId } from "../domain/ids.ts";
import type {
  ReleaseAuthoring,
  ReleaseConfiguration,
  TicketConfiguration,
} from "./authoring.ts";
import {
  asExecutionRequirement,
  asRequirementSource,
  materializeExecutionRequirement,
  materializeWorkloadExecutionRequirement,
  type ExecutionTaskKindKey,
  type MaterializedExecutionRequirement,
} from "../contract/executionRequirement.ts";
import { digestFold } from "./resultManifest.ts";
import {
  asStoredDraftBrief,
  briefFinalizationByMode,
  draftBriefByMode,
  type DraftBrief,
  type DraftBriefByMode,
} from "./ticketBrief.ts";
import type { StageBlock } from "../contract/taskConfiguration.ts";
import {
  asTaskResources,
  materializeTaskResources,
  materializeWorkloadTaskResources,
  type TaskResources,
} from "./taskResources.ts";
import {
  approvalWorkloadApprovers,
  selectedEvaluatorWorkload,
  type ApprovalApprovers,
  type ApprovalWorkload,
  type SelectedWorkload,
} from "../contract/workloadConfiguration.ts";

export type TicketTaskKey =
  ExecutionTaskKindKey | `Evaluation:${number}/${number}`;

export interface TicketPlacedTaskMaterial {
  readonly key: TicketTaskKey;
  readonly workload: {
    readonly image: string;
    readonly resources?: TaskResources;
    readonly digest: string;
  };
  readonly inputs: { readonly digest: string };
  readonly executionRequirements: MaterializedExecutionRequirement & {
    readonly digest: string;
  };
  readonly resultContract: {
    readonly schemaVersion: number;
    readonly digest: string;
  };
}

export interface TicketApprovalTaskMaterial {
  readonly key: TicketTaskKey;
  readonly approvers: {
    readonly value: ApprovalApprovers;
    readonly digest: string;
  };
  readonly inputs: { readonly digest: string };
  readonly resultContract: {
    readonly schemaVersion: number;
    readonly digest: string;
  };
}

export type TicketTaskMaterial =
  TicketPlacedTaskMaterial | TicketApprovalTaskMaterial;

export interface TicketDefinitionMaterial {
  readonly content: { readonly digest: string };
  readonly finalization: {
    readonly mode?: string;
    readonly target?: string;
    readonly digest: string;
  };
  readonly tasks: readonly TicketTaskMaterial[];
}

function canonicalBytes(value: unknown): string {
  if (value === undefined) return "null";
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalBytes).join(",")}]`;
  const record = value as Record<string, unknown>;
  const fields = Object.keys(record)
    .sort()
    .filter((key) => record[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${canonicalBytes(record[key])}`);
  return `{${fields.join(",")}}`;
}

export function materialDigest(value: unknown): string {
  return createHash("sha256").update(canonicalBytes(value)).digest("hex");
}

export function briefContentDigest(brief: DraftBrief | undefined): string {
  return briefStoredDigest(
    brief === undefined ? undefined : draftBriefByMode(brief),
  );
}

function briefStoredDigest(stored: DraftBriefByMode | undefined): string {
  if (stored === undefined) return materialDigest({});
  const images = stored.images;
  return materialDigest({
    ...stored,
    images: images.length === 0 ? undefined : images,
  });
}

function ticketTaskWorkloadDigest(
  image: string,
  resources: TaskResources | undefined,
): string {
  return materialDigest(resources === undefined ? image : { image, resources });
}

const evaluationKeyPrefix = "Evaluation:";

function evaluationTaskKey(stage: number): ExecutionTaskKindKey {
  return `${evaluationKeyPrefix}${stage}`;
}

function evaluatorTaskKey(stage: number, evaluator: number): TicketTaskKey {
  return `${evaluationKeyPrefix}${stage}/${evaluator}`;
}

function taskKeyStage(key: ExecutionTaskKindKey): number | undefined {
  return key === "Work"
    ? undefined
    : Number(key.slice(evaluationKeyPrefix.length));
}

function taskInputsBlock(
  configuration: ReleaseConfiguration,
  key: ExecutionTaskKindKey,
): StageBlock | undefined {
  const stage = taskKeyStage(key);
  if (stage === undefined) return configuration.work;
  if (configuration.evaluations === undefined) return configuration.review;
  return configuration.evaluations[stage - 1];
}

function ticketTaskMaterial(
  configuration: ReleaseConfiguration,
  key: ExecutionTaskKindKey,
): TicketTaskMaterial {
  const stage = taskKeyStage(key);
  const kind = stage === undefined ? "Work" : "Evaluation";
  const requirement = materializeExecutionRequirement(
    configuration,
    kind,
    stage,
  );
  const resources = materializeTaskResources(configuration, kind, stage);
  return {
    key,
    workload: {
      image: configuration.image,
      ...(resources === undefined ? {} : { resources }),
      digest: ticketTaskWorkloadDigest(configuration.image, resources),
    },
    inputs: { digest: materialDigest(taskInputsBlock(configuration, key)) },
    executionRequirements: {
      ...requirement,
      digest: materialDigest(requirement.value),
    },
    resultContract: {
      schemaVersion: resultManifestSchemaVersion,
      digest: materialDigest({ schemaVersion: resultManifestSchemaVersion }),
    },
  };
}

function ticketResultContract(): TicketTaskMaterial["resultContract"] {
  return {
    schemaVersion: resultManifestSchemaVersion,
    digest: materialDigest({ schemaVersion: resultManifestSchemaVersion }),
  };
}

function approvalTaskMaterial(
  key: TicketTaskKey,
  workload: ApprovalWorkload,
): TicketApprovalTaskMaterial {
  const approvers = approvalWorkloadApprovers(workload);
  return {
    key,
    approvers: { value: approvers, digest: materialDigest({ approvers }) },
    inputs: { digest: materialDigest(workload) },
    resultContract: ticketResultContract(),
  };
}

function workloadTaskMaterial(
  catalogImage: string,
  key: TicketTaskKey,
  selected: SelectedWorkload,
): TicketTaskMaterial {
  const { workload } = selected;
  if (workload.runner === "Approval")
    return approvalTaskMaterial(key, workload);
  const image = workload.image ?? catalogImage;
  const requirement = materializeWorkloadExecutionRequirement(
    workload,
    catalogImage,
  );
  const resources = materializeWorkloadTaskResources(workload.resources);
  return {
    key,
    workload: {
      image,
      ...(resources === undefined ? {} : { resources }),
      digest: ticketTaskWorkloadDigest(image, resources),
    },
    inputs: { digest: materialDigest(workload) },
    executionRequirements: {
      ...requirement,
      digest: materialDigest(requirement.value),
    },
    resultContract: ticketResultContract(),
  };
}

function workloadTicketTasks(
  ticket: Extract<TicketConfiguration, { readonly version: 2 }>,
  authoring: ReleaseAuthoring,
): readonly TicketTaskMaterial[] {
  const image = ticket.configuration.image;
  return [
    workloadTaskMaterial(image, "Work", ticket.selection.work),
    ...authoring.prog.flatMap((stage) =>
      stage.evaluators.map((entry) => {
        const selected = selectedEvaluatorWorkload(
          ticket.selection,
          stage.key,
          entry.key,
        );
        if (selected === undefined)
          throw new RangeError(
            `ticket definition: the plan holds no evaluator ${entry.key} in stage ${stage.key}`,
          );
        return workloadTaskMaterial(
          image,
          evaluatorTaskKey(stage.key, entry.key),
          selected,
        );
      }),
    ),
  ];
}

export function ticketDefinitionMaterial(input: {
  readonly authoring: ReleaseAuthoring;
  readonly ticket: TicketConfiguration;
  readonly brief?: DraftBrief;
}): TicketDefinitionMaterial {
  const finalization =
    input.brief?.finalization === undefined
      ? undefined
      : briefFinalizationByMode(input.brief.finalization);
  const { ticket } = input;
  const keys: readonly ExecutionTaskKindKey[] = [
    "Work",
    ...input.authoring.prog.map((stage) => evaluationTaskKey(stage.key)),
  ];
  return {
    content: { digest: briefContentDigest(input.brief) },
    finalization: {
      ...(finalization === undefined ? {} : finalization),
      digest: materialDigest(finalization ?? {}),
    },
    tasks:
      ticket.version === 2
        ? workloadTicketTasks(ticket, input.authoring)
        : keys.map((key) => ticketTaskMaterial(ticket.configuration, key)),
  };
}

export function ticketTaskMaterialAt(
  material: TicketDefinitionMaterial,
  key: TicketTaskKey,
): TicketTaskMaterial {
  const found = material.tasks.find((task) => task.key === key);
  if (found === undefined)
    throw new Error(`ticket definition: nothing was resolved for ${key}`);
  return found;
}

function ticketEvaluatorMaterial(
  material: TicketDefinitionMaterial,
  stage: number,
  evaluator: number,
): TicketTaskMaterial {
  const own = evaluatorTaskKey(stage, evaluator);
  return material.tasks.some((task) => task.key === own)
    ? ticketTaskMaterialAt(material, own)
    : ticketTaskMaterialAt(material, evaluationTaskKey(stage));
}

export function ticketTaskKey(
  stored: unknown,
  kind: "Work" | "Evaluation",
  stage: number | undefined,
  evaluator?: number,
): TicketTaskKey {
  if (kind === "Work") return "Work";
  if (stage === undefined)
    throw new TypeError("ticket definition: an evaluation task names no stage");
  if (evaluator === undefined) return evaluationTaskKey(stage);
  const own = evaluatorTaskKey(stage, evaluator);
  return ticketStoredTask(stored, own) === undefined
    ? evaluationTaskKey(stage)
    : own;
}

function ticketStoredTask(
  stored: unknown,
  key: TicketTaskKey,
): Record<string, unknown> | undefined {
  const tasks = (stored as { readonly tasks?: unknown } | null)?.tasks;
  return Array.isArray(tasks)
    ? (tasks as readonly Record<string, unknown>[]).find(
        (task) => task["key"] === key,
      )
    : undefined;
}

export function ticketTaskAwaitsPerson(
  stored: unknown,
  key: TicketTaskKey,
): boolean {
  const task = ticketStoredTask(stored, key);
  if (task === undefined)
    throw new TypeError(
      `ticket definition: the stored material resolves nothing for ${key}`,
    );
  return task["approvers"] !== undefined;
}

export function ticketTaskRequirement(
  stored: unknown,
  key: TicketTaskKey,
): MaterializedExecutionRequirement & {
  readonly digest: string;
  readonly stored: unknown;
} {
  const requirement = ticketStoredTask(stored, key)?.[
    "executionRequirements"
  ] as Record<string, unknown> | undefined;
  const digest = requirement?.["digest"];
  const platformDefaultVersion = requirement?.["platformDefaultVersion"];
  if (typeof digest !== "string" || typeof platformDefaultVersion !== "number")
    throw new TypeError(
      `ticket definition: the stored material resolves no requirement for ${key}`,
    );
  return {
    value: asExecutionRequirement(requirement?.["value"]),
    source: asRequirementSource(requirement?.["source"]),
    platformDefaultVersion,
    digest,
    stored: requirement?.["value"],
  };
}

export function ticketTaskResources(
  stored: unknown,
  key: TicketTaskKey,
): TaskResources | undefined {
  const workload = ticketStoredTask(stored, key)?.["workload"] as
    { readonly resources?: unknown } | undefined;
  if (workload === undefined)
    throw new TypeError(
      `ticket definition: the stored material resolves no workload for ${key}`,
    );
  return workload.resources === undefined
    ? undefined
    : asTaskResources(workload.resources);
}

export function releasedTicketBrief(
  stored: unknown,
  contentDigest: string,
): DraftBrief | undefined {
  const read =
    stored === undefined
      ? undefined
      : asStoredDraftBrief(stored as Parameters<typeof asStoredDraftBrief>[0]);
  if (briefStoredDigest(read?.stored) !== contentDigest)
    throw new Error(
      "ticket definition: the stored brief is not the one the released content names",
    );
  return read?.brief;
}

function taskDefinitionOf(task: TicketTaskMaterial): TaskDefinition {
  if ("approvers" in task)
    return {
      workload: digestFold(task.approvers.digest),
      inputs: digestFold(task.inputs.digest),
      executionRequirements: digestFold(task.approvers.digest),
      resultContract: digestFold(task.resultContract.digest),
    };
  return {
    workload: digestFold(task.workload.digest),
    inputs: digestFold(task.inputs.digest),
    executionRequirements: digestFold(task.executionRequirements.digest),
    resultContract: digestFold(task.resultContract.digest),
  };
}

export function releasedTicketDefinition(
  ticket: TicketId,
  authoring: ReleaseAuthoring,
  material: TicketDefinitionMaterial,
): ReleasedTicket {
  return {
    id: ticket,
    content: digestFold(material.content.digest),
    dependencies: authoring.deps,
    workConfiguration: taskDefinitionOf(ticketTaskMaterialAt(material, "Work")),
    evaluationPlan: {
      stages: authoring.prog.map((stage) => ({
        key: stage.key,
        evaluators: stage.evaluators.map((entry) => ({
          key: entry.key,
          task: taskDefinitionOf(
            ticketEvaluatorMaterial(material, stage.key, entry.key),
          ),
        })),
      })),
    },
    finalizationConfiguration: digestFold(material.finalization.digest),
  };
}
