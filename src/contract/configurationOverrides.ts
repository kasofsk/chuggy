import { z } from "zod";

import {
  configurationCatalogEntriesMax,
  configurationCatalogNameSchema,
  evaluationPlanSchema,
  workloadOverrideSchema,
} from "./configurationDocument.ts";
import { codexReasoningEfforts } from "./workerTask.ts";

const overrideLinesSchema = z.array(z.string());

export const configurationOverridesSchema = z.strictObject({
  worker: z
    .strictObject({
      mode: z
        .union([
          z.strictObject({
            type: z.literal("SingleAgent"),
            agent: z.literal("Claude"),
            arguments: overrideLinesSchema,
          }),
          z.strictObject({
            type: z.literal("SingleAgent"),
            agent: z.literal("Codex"),
            arguments: overrideLinesSchema,
            model: z.string(),
            effort: z.enum(codexReasoningEfforts).exactOptional(),
          }),
        ])
        .optional(),
      setup: overrideLinesSchema.optional(),
      files: z
        .array(z.strictObject({ path: z.string(), content: z.string() }))
        .optional(),
    })
    .optional(),
  practices: overrideLinesSchema.optional(),
  brief: z
    .strictObject({
      motivation: overrideLinesSchema.optional(),
      acceptanceCriteria: overrideLinesSchema.optional(),
      constraints: overrideLinesSchema.optional(),
    })
    .optional(),
  work: z
    .strictObject({ instructions: overrideLinesSchema.optional() })
    .optional(),
  workloads: z
    .record(configurationCatalogNameSchema, workloadOverrideSchema)
    .refine(
      (workloads) =>
        Object.keys(workloads).length <= configurationCatalogEntriesMax,
    )
    .describe(
      `A catalog's workloads this ticket overrides, by name: under a name the catalog holds, the fields of that workload it replaces, and under one it lacks, an evaluator this ticket adds, written whole in the catalog's workload shape and named by some plan. At most ${String(configurationCatalogEntriesMax)} entries.`,
    )
    .optional(),
  plans: z
    .record(configurationCatalogNameSchema, evaluationPlanSchema)
    .refine(
      (plans) => Object.keys(plans).length <= configurationCatalogEntriesMax,
    )
    .describe(
      `A catalog's evaluation plans this ticket replaces or adds, by name, each written whole in the catalog's plan shape and naming workloads the catalog or this ticket's workloads hold. A plan running fewer positions of some workload than the plan the ticket's selection names in the catalog, or its default where the catalog names none, needs the project's skip_planned_evaluations permit. At most ${String(configurationCatalogEntriesMax)} entries.`,
    )
    .optional(),
});

export type WorkloadOverride = z.infer<typeof workloadOverrideSchema>;

export type ConfigurationOverrides = z.infer<
  typeof configurationOverridesSchema
>;

export const parkedTicketOverrideFields = [
  "worker.mode",
  "worker.setup",
  "worker.files",
  "practices",
  "brief.motivation",
  "brief.acceptanceCriteria",
  "brief.constraints",
] as const;

function configurationOverridesIsRecord(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function configurationOverridesBlock(
  block: unknown,
  replaced: Readonly<Record<string, unknown>> | undefined,
): unknown {
  const named = Object.entries(replaced ?? {}).filter(
    ([, value]) => value !== undefined,
  );
  if (named.length === 0) return block;
  return {
    ...(configurationOverridesIsRecord(block) ? block : {}),
    ...Object.fromEntries(named),
  };
}

function configurationOverridesPromptTexts(
  workloads: Readonly<Record<string, unknown>>,
): ReadonlyMap<string, string> {
  return new Map(
    Object.values(workloads).flatMap((workload) => {
      const prompt = configurationOverridesIsRecord(workload)
        ? workload["prompt"]
        : undefined;
      return configurationOverridesIsRecord(prompt) &&
        typeof prompt["path"] === "string" &&
        typeof prompt["text"] === "string"
        ? [[prompt["path"], prompt["text"]] as const]
        : [];
    }),
  );
}

function configurationOverridesWorkloadKept(
  workload: Readonly<Record<string, unknown>>,
  named: readonly (readonly [string, unknown])[],
): Readonly<Record<string, unknown>> {
  const fields = new Map(named);
  if (fields.has("runner") && fields.get("runner") !== workload["runner"])
    return {};
  const placed = fields.has("image") || fields.has("executionRequirement");
  return Object.fromEntries(
    Object.entries(workload).filter(
      ([field]) =>
        !placed || (field !== "image" && field !== "executionRequirement"),
    ),
  );
}

function configurationOverridesWorkload(
  workload: unknown,
  override: WorkloadOverride,
  promptTexts: ReadonlyMap<string, string>,
): unknown {
  if (!configurationOverridesIsRecord(workload)) return workload;
  const named = Object.entries(override).filter(
    ([, value]) => value !== undefined,
  );
  const kept = configurationOverridesWorkloadKept(workload, named);
  const prompt = override.prompt;
  const text =
    prompt !== undefined && "path" in prompt
      ? promptTexts.get(prompt.path)
      : undefined;
  return {
    ...kept,
    ...Object.fromEntries(named),
    ...(text === undefined || prompt === undefined
      ? {}
      : { prompt: { ...prompt, text } }),
  };
}

function configurationOverridesWorkloads(
  workloads: unknown,
  overrides: Readonly<Record<string, WorkloadOverride>> | undefined,
): unknown {
  if (overrides === undefined || !configurationOverridesIsRecord(workloads))
    return workloads;
  const promptTexts = configurationOverridesPromptTexts(workloads);
  return {
    ...workloads,
    ...Object.fromEntries(
      Object.entries(overrides).map(([name, override]) => [
        name,
        configurationOverridesWorkload(
          Object.hasOwn(workloads, name) ? workloads[name] : {},
          override,
          promptTexts,
        ),
      ]),
    ),
  };
}

function overridesPlanRuns(
  names: readonly string[],
): ReadonlyMap<string, number> {
  const runs = new Map<string, number>();
  for (const name of names) runs.set(name, (runs.get(name) ?? 0) + 1);
  return runs;
}

export function overridesPlanShort(
  planned: readonly (readonly string[])[],
  selected: readonly (readonly string[])[],
  program: readonly {
    readonly key: number;
    readonly evaluators: readonly { readonly key: number }[];
  }[],
): boolean {
  const ran = overridesPlanRuns(
    program.flatMap((stage) =>
      stage.evaluators.flatMap((evaluator) => {
        const name = selected[stage.key - 1]?.[evaluator.key - 1];
        return name === undefined ? [] : [name];
      }),
    ),
  );
  return [...overridesPlanRuns(planned.flat())].some(
    ([name, runs]) => (ran.get(name) ?? 0) < runs,
  );
}

export function configurationWithOverrides(
  document: unknown,
  overrides: ConfigurationOverrides | undefined,
): unknown {
  if (overrides === undefined || !configurationOverridesIsRecord(document))
    return document;
  const effective: Record<string, unknown> = { ...document };
  const blocks = {
    worker: overrides.worker,
    brief: overrides.brief,
    work: overrides.work,
  };
  for (const [field, replaced] of Object.entries(blocks)) {
    const block = configurationOverridesBlock(document[field], replaced);
    if (block !== document[field]) effective[field] = block;
  }
  if (overrides.practices !== undefined)
    effective["practices"] = overrides.practices;
  if (overrides.workloads !== undefined)
    effective["workloads"] = configurationOverridesWorkloads(
      document["workloads"],
      overrides.workloads,
    );
  const plans = document["plans"];
  if (overrides.plans !== undefined && configurationOverridesIsRecord(plans))
    effective["plans"] = { ...plans, ...overrides.plans };
  return effective;
}
