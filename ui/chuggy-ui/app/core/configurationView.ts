import { z } from "zod";

import type { Copy, CopyOrData } from "./copy.ts";
import { imageShortened } from "./labels.ts";

const modelArgumentPrefix = "--model=";
const toolsArgumentPrefix = "--allowedTools=";

const optionalStrings = () => z.array(z.string()).optional().catch(undefined);
const optionalString = () => z.string().optional().catch(undefined);
const optionalBoolean = () => z.boolean().optional().catch(undefined);

const authoritySchema = z
  .looseObject({
    tools: optionalStrings(),
    credentials: optionalStrings(),
    network: optionalBoolean(),
    filesystem: optionalString(),
    mayCompleteTask: optionalBoolean(),
  })
  .optional()
  .catch(undefined);

const workerModeSchema = z
  .looseObject({
    type: optionalString(),
    agent: optionalString(),
    arguments: optionalStrings(),
    model: optionalString(),
  })
  .optional()
  .catch(undefined);

const workerSchema = z
  .looseObject({
    mode: workerModeSchema,
    setup: optionalStrings(),
  })
  .optional()
  .catch(undefined);

const briefSchema = z
  .looseObject({
    motivation: optionalStrings(),
    acceptanceCriteria: optionalStrings(),
    constraints: optionalStrings(),
  })
  .optional()
  .catch(undefined);

const purposeSchema = z
  .looseObject({
    instructions: optionalStrings(),
    commands: optionalStrings(),
  })
  .optional()
  .catch(undefined);

const evaluationSchema = z.looseObject({
  purpose: optionalString(),
  checks: optionalStrings(),
  instructions: optionalStrings(),
  practices: optionalStrings(),
});

const configurationDocumentSchema = z.looseObject({
  image: optionalString(),
  authority: authoritySchema,
  worker: workerSchema,
  brief: briefSchema,
  practices: optionalStrings(),
  work: purposeSchema,
  review: purposeSchema,
  evaluations: z.array(evaluationSchema).optional().catch(undefined),
});

type ConfigurationDocument = z.infer<typeof configurationDocumentSchema>;

function configurationDocumentOf(canonical: string): ConfigurationDocument {
  let parsed: unknown;
  try {
    parsed = JSON.parse(canonical);
  } catch {
    parsed = undefined;
  }
  return configurationDocumentSchema.safeParse(parsed).data ?? {};
}

export interface ConfigurationModel {
  readonly label: string | undefined;
  readonly argument: string | undefined;
}

function capitalized(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function configurationModelOf(
  mode: z.infer<typeof workerModeSchema> | undefined,
): ConfigurationModel {
  if (mode?.model !== undefined && mode.model.length > 0)
    return { label: mode.model, argument: undefined };
  const argument = mode?.arguments?.find((arg) =>
    arg.startsWith(modelArgumentPrefix),
  );
  if (argument === undefined) return { label: undefined, argument: undefined };
  return {
    label: capitalized(argument.slice(modelArgumentPrefix.length)),
    argument,
  };
}

export function configurationModelLabelOf(mode: unknown): ConfigurationModel {
  return configurationModelOf(workerModeSchema.parse(mode));
}

export type ConfigurationMode = Readonly<Record<string, unknown>>;

function configurationIsRecord(
  value: unknown,
): value is Readonly<Record<string, unknown>> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function configurationModeOf(
  document: unknown,
): ConfigurationMode | undefined {
  if (!configurationIsRecord(document)) return undefined;
  const worker = document["worker"];
  if (!configurationIsRecord(worker)) return undefined;
  const mode = worker["mode"];
  return configurationIsRecord(mode) ? mode : undefined;
}

function configurationModeArguments(
  mode: ConfigurationMode,
): readonly unknown[] {
  const held = mode["arguments"];
  return Array.isArray(held) ? held : [];
}

export function configurationModeModel(
  mode: ConfigurationMode,
): string | undefined {
  if ("model" in mode)
    return typeof mode["model"] === "string" ? mode["model"] : undefined;
  const argument = configurationModeArguments(mode).find(
    (held): held is string =>
      typeof held === "string" && held.startsWith(modelArgumentPrefix),
  );
  return argument?.slice(modelArgumentPrefix.length);
}

export function configurationModeWithModel(
  mode: ConfigurationMode,
  model: string | undefined,
): ConfigurationMode {
  if ("model" in mode) return model === undefined ? mode : { ...mode, model };
  const held = configurationModeArguments(mode);
  const at = held.findIndex(
    (argument) =>
      typeof argument === "string" && argument.startsWith(modelArgumentPrefix),
  );
  if (at === -1 && model === undefined) return mode;
  const named = model === undefined ? [] : [`${modelArgumentPrefix}${model}`];
  const changed =
    at === -1
      ? [...held, ...named]
      : [...held.slice(0, at), ...named, ...held.slice(at + 1)];
  return { ...mode, arguments: changed };
}

function configurationAgentLabel(
  agent: string | undefined,
): CopyOrData | undefined {
  return agent === "Claude"
    ? { id: "configuration-catalog-agent-claude-code" }
    : agent;
}

function configurationAgentDetail(
  type: string | undefined,
): CopyOrData | undefined {
  return type === "SingleAgent"
    ? { id: "configuration-catalog-agent-single" }
    : type;
}

function configurationFilesystemLabel(
  filesystem: string | undefined,
): Copy | undefined {
  switch (filesystem) {
    case "None":
      return { id: "configuration-catalog-filesystem-none" };
    case "ReadWorkspace":
      return { id: "configuration-catalog-filesystem-readable" };
    case "WriteWorkspace":
      return { id: "configuration-catalog-filesystem-writable" };
    case undefined:
      return undefined;
    default:
      return undefined;
  }
}

function configurationAccessLine(
  network: boolean | undefined,
  filesystem: string | undefined,
): Copy | undefined {
  const parts = [
    network === undefined
      ? undefined
      : network
        ? ({ id: "configuration-catalog-network" } as const)
        : ({ id: "configuration-catalog-network-none" } as const),
    configurationFilesystemLabel(filesystem),
  ].filter((part): part is Copy => part !== undefined);
  return parts.reduceRight<Copy | undefined>(
    (rest, lead) =>
      rest === undefined
        ? lead
        : { id: "configuration-catalog-joined", args: { lead, rest } },
    undefined,
  );
}

function configurationToolsOf(
  args: readonly string[] | undefined,
  authorityTools: readonly string[] | undefined,
): readonly string[] | undefined {
  const argument = args?.find((arg) => arg.startsWith(toolsArgumentPrefix));
  if (argument === undefined) return authorityTools;
  const named = argument
    .slice(toolsArgumentPrefix.length)
    .split(",")
    .map((tool) => tool.trim())
    .filter((tool) => tool.length > 0);
  return named.length === 0 ? authorityTools : named;
}

export interface ConfigurationWorker {
  readonly short: string;
  readonly full: string;
}

function configurationWorkerOf(
  image: string | undefined,
): ConfigurationWorker | undefined {
  return image === undefined
    ? undefined
    : { short: imageShortened(image), full: image };
}

export interface ConfigurationSettings {
  readonly model: ConfigurationModel;
  readonly agent: CopyOrData | undefined;
  readonly agentDetail: CopyOrData | undefined;
  readonly worker: ConfigurationWorker | undefined;
  readonly tools: readonly string[] | undefined;
  readonly credentials: readonly string[] | undefined;
  readonly access: Copy | undefined;
  readonly setup: readonly string[] | undefined;
  readonly completesTask: boolean | undefined;
}

function configurationSettingsOf(
  document: ConfigurationDocument,
): ConfigurationSettings {
  const mode = document.worker?.mode;
  const authority = document.authority;
  return {
    model: configurationModelOf(mode),
    agent: configurationAgentLabel(mode?.agent),
    agentDetail: configurationAgentDetail(mode?.type),
    worker: configurationWorkerOf(document.image),
    tools: configurationToolsOf(mode?.arguments, authority?.tools),
    credentials: authority?.credentials,
    access: configurationAccessLine(authority?.network, authority?.filesystem),
    setup: document.worker?.setup,
    completesTask: authority?.mayCompleteTask,
  };
}

export interface ConfigurationBrief {
  readonly motivation: readonly string[];
  readonly acceptanceCriteria: readonly string[];
  readonly constraints: readonly string[];
}

function configurationBriefOf(
  brief: ConfigurationDocument["brief"],
): ConfigurationBrief {
  return {
    motivation: brief?.motivation ?? [],
    acceptanceCriteria: brief?.acceptanceCriteria ?? [],
    constraints: brief?.constraints ?? [],
  };
}

export interface ConfigurationRole {
  readonly instructions: readonly string[] | undefined;
  readonly commands: readonly string[] | undefined;
  readonly practices: readonly string[] | undefined;
}

function configurationWorkOf(
  document: ConfigurationDocument,
): ConfigurationRole {
  const work = document.work;
  return {
    instructions: work?.instructions,
    commands: work?.commands,
    practices:
      work === undefined
        ? undefined
        : work.commands === undefined
          ? document.practices
          : [],
  };
}

function configurationReviewOf(
  document: ConfigurationDocument,
): ConfigurationRole | undefined {
  const review = document.review;
  if (review === undefined || document.evaluations !== undefined)
    return undefined;
  return {
    instructions: review.instructions,
    commands: undefined,
    practices: document.practices,
  };
}

export interface ConfigurationEvaluation {
  readonly purpose: string | undefined;
  readonly checks: readonly string[] | undefined;
  readonly instructions: readonly string[] | undefined;
  readonly practices: readonly string[] | undefined;
}

function configurationEvaluationsOf(
  evaluations: ConfigurationDocument["evaluations"],
): readonly ConfigurationEvaluation[] {
  return (evaluations ?? []).map((evaluation) => ({
    purpose: evaluation.purpose,
    checks: evaluation.checks,
    instructions: evaluation.instructions,
    practices: evaluation.practices,
  }));
}

export interface ConfigurationView {
  readonly settings: ConfigurationSettings;
  readonly brief: ConfigurationBrief;
  readonly work: ConfigurationRole;
  readonly review: ConfigurationRole | undefined;
  readonly evaluations: readonly ConfigurationEvaluation[];
}

export function configurationViewOf(canonical: string): ConfigurationView {
  const document = configurationDocumentOf(canonical);
  return {
    settings: configurationSettingsOf(document),
    brief: configurationBriefOf(document.brief),
    work: configurationWorkOf(document),
    review: configurationReviewOf(document),
    evaluations: configurationEvaluationsOf(document.evaluations),
  };
}

export function practiceLabel(id: string): string {
  const words = id.match(/[A-Z][a-z0-9]*/gu) ?? [id];
  return words
    .map((word, index) => (index === 0 ? word : word.toLowerCase()))
    .join(" ");
}
