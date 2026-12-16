import { z } from "zod";

import {
  briefFinalizationModeSchema,
  briefFinalizationSchema,
} from "./brief.ts";
import {
  configurationCanonicalCharsMax,
  configurationPromptTextCharsMax,
  identitySchema,
  nativeHttpDraftEvaluatorsMax,
  repositoryConfigurationNameCharsMax,
} from "./http.ts";
import { contractJsonSchemaInput } from "./jsonSchema.ts";
import {
  approvalRoles,
  outputRenderers,
  placementRoutes,
  workloadRunners,
} from "./rosters.ts";
import {
  artifactPathAdmitted,
  artifactPathCharsMax,
} from "./workerDocuments.ts";
import {
  workerRepositoryDirectory,
  workerRuntimeDirectory,
  workerWorkspaceDirectory,
} from "./workerEnvironment.ts";
import {
  workerPoolCapabilitiesMax,
  workerPoolCapabilitySchema,
} from "./workerPool.ts";
import { workerImageCharsMax } from "./workerPool.ts";
import {
  briefingLineCharsMax,
  codexReasoningEfforts,
  commandLinesMax,
  filesystemAccesses,
  handoffPathsMax,
} from "./workerTask.ts";

export const configurationRequirementCapabilitiesMax =
  workerPoolCapabilitiesMax - 1;

export const configurationDocumentVersion = 1;

export const releaseConfigurationVersion = 1;

export const workloadConfigurationVersion = 2;

export const finalizationConfigurationVersion = 3;

export const repositoryConfigurationRoot = ".chug/configurations/";

export const briefingLinesMax = 8;

export const evaluationBlocksMax = 64;

const workerEntriesMax = 64;

const workerContentCharsMax = 65_536;

const workerModelCodeUnitsMax = 128;

const outputNameCodeUnitsMax = 64;

const outputMediaTypeCodeUnitsMax = 128;

const imageOutputMediaTypes = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export const allPracticeIds = [
  "RegressionCoverage",
  "ChangedCallPaths",
  "AcceptanceCriteria",
] as const;
export type PracticeId = (typeof allPracticeIds)[number];

export const allOperatingSystems = ["Linux", "MacOS"] as const;

export const allArchitectures = ["Amd64", "Arm64"] as const;

export const configurationContentFaults = [
  "EmptyBrief",
  "UnknownPractice",
  "DuplicatePractice",
  "EmptyLine",
  "TextTooLong",
  "TextUnreadable",
  "TooManyLines",
] as const;
export type ConfigurationContentFault =
  (typeof configurationContentFaults)[number];

export const configurationLinePattern =
  /^[^\u0000-\u001f\u007f-\u009f\ud800-\udfff]*$/u;

function configurationCodeUnitsText(
  codeUnitsMax: number,
  holder: "importer" | "reader",
) {
  return z
    .string()
    .min(1)
    .max(codeUnitsMax)
    .refine((text) => text.length <= codeUnitsMax)
    .describe(
      `The ${holder} also holds that it is at most ${String(codeUnitsMax)} UTF-16 code units.`,
    );
}

export const configurationLineSchema = z
  .string()
  .min(1, { error: "EmptyLine" })
  .max(briefingLineCharsMax, { error: "TextTooLong" })
  .regex(configurationLinePattern, { error: "TextUnreadable" });

const configurationLinesSchema = z
  .array(configurationLineSchema)
  .max(briefingLinesMax, { error: "TooManyLines" });

const configurationCommandLinesSchema = z
  .array(configurationLineSchema)
  .min(1)
  .max(commandLinesMax)
  .describe(
    'Each line runs under /bin/sh -eu at the repository root, with CHUG_CHANGE_BASE set to the full hash of the commit the ticket\'s change started from where the worker knows it, and unset otherwise. Since -u refuses an unset variable, a line that runs only what changed reads it as ${CHUG_CHANGE_BASE-} and runs everything where that is empty, e.g. if [ -n "${CHUG_CHANGE_BASE-}" ]; then git diff --name-only --diff-filter=d "$CHUG_CHANGE_BASE" HEAD; else git ls-files; fi. Each line also finds which job it runs in: CHUG_TENANT, CHUG_PROJECT, CHUG_TICKET and CHUG_ATTEMPT, its tenant, project, ticket number and attempt; CHUG_REPOSITORY, the clone URL of the repository it runs in; and CHUG_STAGE, Work or Evaluation:N for the Nth evaluation stage, counted from one. A job run in an image always has them; a job on its runner\'s own host has them only where the runner installed there sets them, so a line that may run there reads them as ${CHUG_STAGE-}.',
  );

const configurationPracticeSchema = z.enum(allPracticeIds, {
  error: (issue) =>
    typeof issue.input === "string" ? "UnknownPractice" : undefined,
});

export const configurationPracticesSchema = z
  .array(configurationPracticeSchema)
  .max(allPracticeIds.length, { error: "TooManyLines" })
  .superRefine(
    (practices, context) => {
      practices.forEach((practice, index) => {
        if (practices.indexOf(practice) !== index)
          context.addIssue({
            code: "custom",
            message: "DuplicatePractice",
            path: [index],
          });
      });
    },
    { when: (payload) => Array.isArray(payload.value) },
  )
  .describe("The importer also holds that each is named at most once.");

type ConfigurationDocumentDefined<Value> = {
  [
    Key in keyof Value as undefined extends Value[Key] ? never : Key
  ]: Value[Key];
} & {
  [Key in keyof Value as undefined extends Value[Key] ? Key : never]?: Exclude<
    Value[Key],
    undefined
  >;
};

function configurationDocumentObject<Shape extends z.ZodRawShape>(
  shape: Shape,
) {
  return z
    .object(shape)
    .transform(
      (value) =>
        Object.fromEntries(
          Object.entries(value).filter(([, field]) => field !== undefined),
        ) as ConfigurationDocumentDefined<typeof value>,
    );
}

export const configurationAuthoritySchema = configurationDocumentObject({
  tools: configurationLinesSchema.optional(),
  credentials: configurationLinesSchema.optional(),
  network: z.boolean().optional(),
  filesystem: z.enum(filesystemAccesses).optional(),
  mayCompleteTask: z.boolean().optional(),
});

const configurationPurposeShape = {
  instructions: configurationLinesSchema,
  authority: configurationAuthoritySchema.optional(),
};

export const configurationPurposeSchema = configurationDocumentObject(
  configurationPurposeShape,
);

export const configurationBriefedWorkSchema = configurationDocumentObject({
  ...configurationPurposeShape,
  commands: z.never().exactOptional(),
});

export const configurationCommandedWorkSchema = z.strictObject({
  commands: configurationCommandLinesSchema,
});

export const configurationAgentEvaluationSchema = configurationDocumentObject({
  ...configurationPurposeShape,
  practices: configurationPracticesSchema,
  purpose: z.enum(["Review", "Check"]).default("Review"),
  checks: z.never().exactOptional(),
});

export const configurationCommandedEvaluationSchema = z.strictObject({
  purpose: z.literal("Check"),
  checks: configurationCommandLinesSchema,
});

export const configurationEvaluationsSchema = z
  .array(
    z.union([
      configurationAgentEvaluationSchema,
      configurationCommandedEvaluationSchema,
    ]),
  )
  .min(1)
  .max(evaluationBlocksMax)
  .describe(
    "The stages a change is held to, run in the order listed; a stage that fails ends evaluation.",
  );

const configurationWorkerArgumentsSchema = z
  .array(z.string())
  .max(workerEntriesMax);

export const configurationWorkerModeSchema = z.discriminatedUnion("agent", [
  z
    .object({
      type: z.literal("SingleAgent"),
      agent: z.literal("Claude"),
      arguments: configurationWorkerArgumentsSchema,
      model: z.never().optional(),
    })
    .transform(({ type, agent, arguments: options }) => ({
      type,
      agent,
      arguments: options,
    })),
  z.object({
    type: z.literal("SingleAgent"),
    agent: z.literal("Codex"),
    arguments: configurationWorkerArgumentsSchema,
    model: configurationCodeUnitsText(workerModelCodeUnitsMax, "importer"),
    effort: z.enum(codexReasoningEfforts).exactOptional(),
  }),
]);

const configurationWorkerFields = {
  setup: z
    .array(z.string())
    .max(workerEntriesMax)
    .describe(
      "Lines run in order before the workload, each under /bin/sh -eu at the repository root with the variables a command line finds; a line that fails fails the setup step. A line passes a variable on by appending to the file CHUG_ENV names either NAME=value on one line or NAME<<DELIMITER, the value's lines and DELIMITER alone on a line, as echo \"PATH=$HOME/.tool/bin:$PATH\" >> \"$CHUG_ENV\" does; where a name is set twice the later value wins. A value reaches only this job's later setup lines, its agent's shells and its commands. A NAME is letters, digits and _, not starting with a digit; one starting CHUG_ or CHUGGY_, GIT_CONFIG_COUNT, GIT_CONFIG_KEY_n, GIT_CONFIG_VALUE_n and any other name the worker reserves are chuggy's. Setting one of chuggy's fails the setup step, as do a line neither form reads and more than the worker's bound on what setup passes. Nothing scrubs these values, so read a secret from where it is kept rather than writing it here. A job on its runner's own host has CHUG_ENV only where the runner installed there sets it, and a line writing to it stops under -u where it is unset.",
    ),
  files: z
    .array(
      z.object({
        path: z.string(),
        content: z.string().max(workerContentCharsMax),
      }),
    )
    .max(workerEntriesMax),
};

function configurationWorkerArgumentsListed(value: unknown): boolean {
  return (
    Array.isArray(value) && value.every((item) => typeof item === "string")
  );
}

export const configurationLegacyWorkerSchema = z.object({
  arguments: configurationWorkerArgumentsSchema,
  ...configurationWorkerFields,
  mode: z.never().exactOptional(),
});

export const configurationModeWorkerSchema = z
  .object({
    mode: configurationWorkerModeSchema,
    arguments: z
      .unknown()
      .refine((value) => !configurationWorkerArgumentsListed(value))
      .optional()
      .describe(
        "Ignored beside mode. The importer also holds that it is not a list of strings.",
      ),
    ...configurationWorkerFields,
  })
  .transform(({ mode, setup, files }) => ({ mode, setup, files }));

export const configurationWorkerSchema = z
  .union([configurationLegacyWorkerSchema, configurationModeWorkerSchema])
  .describe(
    "The importer also holds that it is present unless work names commands and evaluations is listed with every stage in it naming checks: without evaluations, the review block briefs an agent.",
  );

export const configurationBriefSchema = z
  .object({
    motivation: configurationLinesSchema,
    acceptanceCriteria: configurationLinesSchema,
    constraints: configurationLinesSchema,
  })
  .refine(
    (brief) =>
      brief.motivation.length > 0 || brief.acceptanceCriteria.length > 0,
    { error: "EmptyBrief" },
  )
  .describe(
    "The importer also holds that motivation and acceptanceCriteria are not both empty.",
  );

const configurationTaskShape = {
  brief: configurationBriefSchema,
  practices: configurationPracticesSchema,
  work: z.union([
    configurationBriefedWorkSchema,
    configurationCommandedWorkSchema,
  ]),
  review: configurationPurposeSchema,
  evaluations: configurationEvaluationsSchema.optional(),
  authority: configurationAuthoritySchema.optional(),
  worker: configurationWorkerSchema.optional(),
};

export const configurationTaskSchema = configurationDocumentObject(
  configurationTaskShape,
);

export const configurationImageGlibcVersionMin = "2.28";

const configurationImageHost =
  "[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*(?::[0-9]+)?";

const configurationImageComponent = "[a-z0-9]+(?:(?:[._]|__|-+)[a-z0-9]+)*";

export const configurationImageSchema = z
  .string()
  .max(workerImageCharsMax, { abort: true })
  .regex(
    new RegExp(
      `^(?:${configurationImageHost}/)?${configurationImageComponent}(?:/${configurationImageComponent})*(?::[A-Za-z0-9_][A-Za-z0-9_.-]{0,127})?(?:@sha256:[0-9a-f]{64})?$`,
      "u",
    ),
  )
  .describe(
    `A container image reference: an optional registry host and port, lowercase path components, an optional tag and an optional @sha256: digest. Any image works that holds what chuggy's runtime needs of it, since chuggy mounts the runtime read-only at ${workerRuntimeDirectory} and replaces the image's ENTRYPOINT and CMD: /bin/sh, git on PATH (2.31 or later to read the project's repositories past the clone), glibc ${configurationImageGlibcVersionMin} or later with libstdc++, and a HOME, workspace and temporary directory that uid 1000 can write. chuggy's node runs under an init the runtime ships, so the image needs none, and a process a job orphans is reaped when it exits. A job run in the image works in ${workerWorkspaceDirectory}, with the repository its ticket names checked out at ${workerRepositoryDirectory}; a job that names no image and runs on its runner's own host works in a directory of that host's instead. A digest is recommended and not required. chuggy holds none of the project's registry logins.`,
  );

const configurationPlatformShape = {
  operatingSystem: z.enum(allOperatingSystems),
  architecture: z.enum(allArchitectures),
};

export const executionRequirementSchema = z.discriminatedUnion("mode", [
  z.strictObject({
    mode: z.literal("Container"),
    ...configurationPlatformShape,
    image: configurationImageSchema,
  }),
  z.strictObject({
    mode: z
      .enum(["Capability", "ContainerCapability"])
      .transform(() => "Capability" as const)
      .describe(
        "ContainerCapability is this mode's former name, read as Capability.",
      ),
    ...configurationPlatformShape,
    capabilities: z
      .array(workerPoolCapabilitySchema)
      .min(1)
      .max(configurationRequirementCapabilitiesMax)
      .refine(
        (capabilities) => new Set(capabilities).size === capabilities.length,
      )
      .describe(
        "Tokens the project and its runners agree on, an agent among them as Agent:<name>. The importer also holds that each is named at most once.",
      ),
  }),
]);

export const executionTaskKindKeyPattern =
  /^(?:Work|Evaluation|Evaluation:[1-9][0-9]*)$/u;

export const executionRequirementsSchema = z
  .strictObject({
    platformDefault: executionRequirementSchema,
    platformDefaultVersion: z.number().int().min(1),
    ticketDefault: executionRequirementSchema.optional(),
    taskKindDefaults: z
      .record(
        z.string().regex(executionTaskKindKeyPattern),
        executionRequirementSchema,
      )
      .describe(
        "The requirement a task runs under in place of ticketDefault, or of platformDefault without one, by the kind of task. Work is the work task's. Where evaluations is absent, Evaluation is every evaluation stage's and an Evaluation:N key is unused; where evaluations is listed, Evaluation:N is the Nth stage's, counting from one, and Evaluation and an Evaluation:N past the last stage are unused. An unused key is accepted and changes nothing.",
      )
      .optional(),
  })
  .describe(
    'The importer also holds two rules here. platformDefault is {"mode":"Container","operatingSystem":"Linux","architecture":"Amd64","image":image} with the configuration\'s own image, or, where worker.mode names an agent, a Capability requirement on Linux and Amd64. ticketDefault and every taskKindDefaults entry refine platformDefault: the same mode, operating system and architecture, and every capability platformDefault names.',
  );

export const configurationCpusMax = 64;

export const configurationMemoryMibMin = 512;

export const configurationMemoryMibMax = 262_144;

export const configurationResourceSizeSchema = z.strictObject({
  cpus: z
    .number()
    .int()
    .min(1)
    .max(configurationCpusMax)
    .optional()
    .describe("Whole CPUs."),
  memoryMib: z
    .number()
    .int()
    .min(configurationMemoryMibMin)
    .max(configurationMemoryMibMax)
    .optional()
    .describe("Memory in MiB."),
});

export const configurationResourcesSchema = z
  .strictObject({
    ticketDefault: configurationResourceSizeSchema.optional(),
    taskKindDefaults: z
      .record(
        z.string().regex(executionTaskKindKeyPattern),
        configurationResourceSizeSchema,
      )
      .describe(
        "The size a task runs with in place of ticketDefault, by the kind of task, keyed as executionRequirements.taskKindDefaults is.",
      )
      .optional(),
  })
  .describe(
    "The CPUs and memory each job of a ticket runs with, as its request and its limit. A field a task kind's size leaves out is ticketDefault's, and one neither names is the deployment's own. A ticket keeps the size it was released with. A runner whose whole machine is smaller than a job's size refuses the job, which blocks it and escalates its ticket, and the runner's reason is shown on the job. Sessions are not sized here.",
  );

export const releaseConfigurationHeaderSchema = z.object({
  version: z.literal(releaseConfigurationVersion),
  image: configurationImageSchema,
  executionRequirements: executionRequirementsSchema.optional(),
  resources: configurationResourcesSchema.optional(),
});

const configurationOutputFields = {
  name: configurationCodeUnitsText(outputNameCodeUnitsMax, "reader"),
  path: z
    .string()
    .min(1)
    .max(artifactPathCharsMax)
    .describe(
      "Where a result holds the artifact. The reader also holds it to the rules of an artifact path: well formed, with no lone surrogate; relative; no segment empty, . or .., and none with whitespace at either edge; no backslash or control character; in NFC; and bounded in depth and in each segment's length.",
    ),
  schema: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(
      "Served beside the artifact's content, such as a JSON Schema of a Json output.",
    ),
};

export const configurationOutputSchema = z.discriminatedUnion("renderer", [
  z.object({
    ...configurationOutputFields,
    renderer: z.literal("Image"),
    mediaType: z.enum(imageOutputMediaTypes),
  }),
  z.object({
    ...configurationOutputFields,
    renderer: z.enum(outputRenderers).exclude(["Image"]),
    mediaType: configurationCodeUnitsText(
      outputMediaTypeCodeUnitsMax,
      "reader",
    ),
  }),
]);

const configurationOutputsSchema = z
  .union([z.array(configurationOutputSchema), z.unknown()])
  .describe(
    "Result artifacts shown as outputs: an artifact a result holds at an output's path is shown under its name, as its media type, by its renderer. The built-in outputs come first, and one declared at a built-in output's path is not used. The importer takes any value here; its reader takes a list and skips an entry it cannot read, so only an entry of the shape shown is an output.",
  );

export const releaseConfigurationSchema = z
  .looseObject({
    ...releaseConfigurationHeaderSchema.shape,
    ...configurationTaskShape,
    outputs: configurationOutputsSchema.optional(),
  })
  .describe(
    `What a ticket runs on. A key not named here is kept as written and ignored, but the importer refuses finalizationApprovalRequired: a person's approval is an Approval evaluator in a plan. The importer also holds that no key at any depth contains password, secret or token, or credential other than as the credentials that ends it, in any letter case, and that the configuration as JSON with its keys sorted and no whitespace is at most ${String(configurationCanonicalCharsMax)} UTF-16 code units.`,
  );

export const configurationReferencePathCharsMax = 256;

export const configurationCatalogEntriesMax = 64;

const configurationCatalogNameCharsMax = 64;

const evaluationPlanStageNameCodeUnitsMax = outputNameCodeUnitsMax;

export const configurationReferencePathPattern =
  /^\.chug(?:\/(?!\.\.?(?:\/|$))[^/\\\u0000-\u001f\u007f-\u009f]+)+$/u;

export const configurationReferencePathSchema = z
  .string()
  .max(configurationReferencePathCharsMax)
  .regex(configurationReferencePathPattern)
  .describe(
    "A file in the repository, relative to its root and under .chug/, read at the commit the configuration is imported from. The importer also holds that it is a regular file and not a symbolic link.",
  );

export const configurationPromptTextPattern =
  /^[^\u0000-\u0008\u000b-\u001f\u007f-\u009f\ud800-\udfff]*$/u;

export const configurationPromptTextSchema = z
  .string()
  .min(1)
  .max(configurationPromptTextCharsMax)
  .regex(configurationPromptTextPattern);

export const configurationPromptSchema = z
  .strictObject({
    path: configurationReferencePathSchema.optional(),
    text: configurationPromptTextSchema.optional(),
  })
  .refine((prompt) => prompt.path !== undefined || prompt.text !== undefined)
  .describe(
    "The prompt rendered first and verbatim in the workload's briefing. A repository file names its path, and the import stores the text it read beside that path; a configuration authored through the API names its text.",
  );

export const configurationCatalogNameSchema = z
  .string()
  .max(configurationCatalogNameCharsMax)
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/u);

const configurationPreparationSchema = z.strictObject(
  configurationWorkerFields,
);

const workloadPlacementShape = {
  image: configurationImageSchema.optional(),
  executionRequirement: executionRequirementSchema.optional(),
  resources: configurationResourceSizeSchema.optional(),
};

export const workloadReevaluations = ["Always", "OnChange"] as const;

const workloadReevaluateSchema = z
  .enum(workloadReevaluations)
  .optional()
  .describe(
    "Whether the workload, run as an evaluator, must run again where the ticket's own diff has not changed since it last passed: Always says it must, OnChange that it need not; absent is Always.",
  );

const workloadRouteSchema = z
  .enum(placementRoutes)
  .extract(["Pool"])
  .optional()
  .describe(
    "Pool runs the workload's jobs, as the work or as an evaluator, only on a runner of the ticket's owner, whatever the deployment's or the project's placement says; absent runs them where their kind is placed. A ticket's overrides cannot name it, and one naming another runner drops it.",
  );

export const agentWorkloadSchema = z.strictObject({
  runner: z.literal("Agent"),
  purpose: z
    .enum(["Review", "Check"])
    .optional()
    .describe(
      "What the workload is as an evaluator; absent is Review. A workload run as the work is the work whatever it says here.",
    ),
  prompt: configurationPromptSchema,
  worker: configurationModeWorkerSchema,
  authority: configurationAuthoritySchema.optional(),
  framing: z
    .enum(["Chuggy"])
    .optional()
    .describe(
      "Chuggy adds the standing role and result wording of chuggy's own briefing template around the prompt; absent adds none.",
    ),
  practices: configurationPracticesSchema.optional(),
  brief: configurationBriefSchema.optional(),
  reevaluate: workloadReevaluateSchema,
  route: workloadRouteSchema,
  ...workloadPlacementShape,
});

function commandsWorkloadHandoffPathUploadable(path: string): boolean {
  return (
    artifactPathAdmitted(path) &&
    path.split("/")[0]?.toLowerCase() !== ".chuggy" &&
    !/[#?%]/u.test(path)
  );
}

function commandsWorkloadHandoffsDistinct(paths: readonly string[]): boolean {
  return new Set(paths.map((path) => path.toLowerCase())).size === paths.length;
}

const commandsWorkloadHandoffsSchema = z
  .array(
    z
      .string()
      .min(1)
      .max(artifactPathCharsMax)
      .refine(commandsWorkloadHandoffPathUploadable),
  )
  .min(1)
  .max(handoffPathsMax)
  .refine(commandsWorkloadHandoffsDistinct)
  .optional()
  .describe(
    "Files the job's commands write, relative to the repository root. A passing evaluation job hands each of them back, a job that fails hands back none, and a result that hands files back is never carried to a later cycle, so the job runs again each cycle. The reader also holds each to the rules of an artifact path, holds them distinct in any letter case, and refuses one whose first segment is .chuggy in any letter case or that holds #, ? or %.",
  );

export const commandsWorkloadSchema = z.strictObject({
  runner: z.literal("Commands"),
  commands: configurationCommandLinesSchema,
  handoffs: commandsWorkloadHandoffsSchema,
  worker: configurationPreparationSchema.optional(),
  authority: configurationAuthoritySchema.optional(),
  reevaluate: workloadReevaluateSchema,
  route: workloadRouteSchema,
  ...workloadPlacementShape,
});

export const approvalPrincipalsMax = 64;

export const approvalInstructionsCharsMax = 4_096;

export const approvalApproversSchema = z
  .union([
    z.enum(approvalRoles),
    z.array(identitySchema).min(1).max(approvalPrincipalsMax),
  ])
  .describe(
    "Developer is anyone holding the project's develop permit and Admin anyone holding its administer permit; a list names each principal who may answer, encoded as a ticket's creator is. Absent is Developer.",
  );

const approvalShowsSchema = z
  .strictObject({
    evaluator: configurationCatalogNameSchema,
    document: z.string().min(1).max(artifactPathCharsMax),
    changes: z.string().min(1).max(artifactPathCharsMax).optional(),
  })
  .optional()
  .describe(
    "The document the approver is shown: the file named document that the workload named evaluator hands back, from its latest passing run in an earlier stage of the same work cycle. An approval whose document is absent or too large to show can be rejected and not approved. changes, where named, is the file of that same run holding a change summary, which the approval's read answers what it says. The importer also holds that evaluator runs in an earlier stage of every plan that runs the approval and is not OnChange, that document is among its handoffs, that the catalog's outputs declare an output at document's path, and that changes is among its handoffs too.",
  );

export const approvalWorkloadSchema = z.strictObject({
  runner: z.literal("Approval"),
  approvers: approvalApproversSchema.optional(),
  instructions: z
    .string()
    .min(1)
    .max(approvalInstructionsCharsMax)
    .regex(configurationPromptTextPattern)
    .optional()
    .describe("What the approver is shown to look at."),
  shows: approvalShowsSchema,
  destructive: z
    .strictObject({ approvers: approvalApproversSchema })
    .optional()
    .describe(
      "Who may answer the approval where the change it approves is destructive: where the change summary its shows names reads a Delete or a Replace, or is absent or unreadable, these approvers answer it in place of the workload's own, and an Approve of one whose summary is absent or unreadable is refused whoever gives it. A ticket's override of approvers leaves these as the catalog holds them. The importer also holds that shows names changes.",
    ),
});

export const workloadSchema = z.discriminatedUnion("runner", [
  agentWorkloadSchema,
  commandsWorkloadSchema,
  approvalWorkloadSchema,
]);

export const workloadPromptOverrideSchema = z
  .union([
    z.strictObject({ text: configurationPromptTextSchema }),
    z.strictObject({ path: configurationReferencePathSchema }),
  ])
  .describe(
    "A path is read as the text the catalog's import stored beside it, so it names a prompt file some workload of the catalog names.",
  );

export const workloadOverrideSchema = z
  .strictObject({
    runner: z.enum(workloadRunners).optional(),
    purpose: agentWorkloadSchema.shape.purpose,
    prompt: workloadPromptOverrideSchema.optional(),
    worker: z
      .union([configurationModeWorkerSchema, configurationPreparationSchema])
      .optional(),
    authority: configurationAuthoritySchema.optional(),
    framing: agentWorkloadSchema.shape.framing,
    practices: configurationPracticesSchema.optional(),
    brief: configurationBriefSchema.optional(),
    commands: configurationCommandLinesSchema.optional(),
    approvers: approvalWorkloadSchema.shape.approvers,
    instructions: approvalWorkloadSchema.shape.instructions,
    reevaluate: workloadReevaluateSchema,
    ...workloadPlacementShape,
  })
  .describe(
    "An image or an execution requirement replaces where the workload runs, so naming either drops the other. The workload it makes is held to the workload schema. A release refuses one changing a runner to or from Approval, and refuses any override on a ticket whose work or plan runs a workload listing a connector's credential.",
  );

function configurationCatalogBounded(map: Readonly<Record<string, unknown>>) {
  return Object.keys(map).length <= configurationCatalogEntriesMax;
}

function configurationCatalogMap<Entry extends z.ZodType>(entry: Entry) {
  return z
    .record(configurationCatalogNameSchema, entry)
    .refine(configurationCatalogBounded)
    .describe(
      `The importer also holds that it has at most ${String(configurationCatalogEntriesMax)} entries.`,
    );
}

export const evaluationPlanStageNameFaults = [
  "StageNameEmpty",
  "StageNameTooLong",
  "StageNamePadded",
  "StageNameUnreadable",
] as const;
export type EvaluationPlanStageNameFault =
  (typeof evaluationPlanStageNameFaults)[number];

export const evaluationPlanStageNameSchema = z
  .string()
  .min(1, { error: "StageNameEmpty" })
  .max(evaluationPlanStageNameCodeUnitsMax, { error: "StageNameTooLong" })
  .refine((name) => name.length <= evaluationPlanStageNameCodeUnitsMax, {
    error: "StageNameTooLong",
  })
  .regex(/^(?:\S(?:[\s\S]*\S)?)?$/u, { error: "StageNamePadded" })
  .regex(/^[^\u0000-\u001f\u007f-\u009f\u2028\u2029\ud800-\udfff]*$/u, {
    error: "StageNameUnreadable",
  })
  .describe(
    `The importer also holds that it is at most ${String(evaluationPlanStageNameCodeUnitsMax)} UTF-16 code units.`,
  );

export const evaluationPlanStageSchema = z.strictObject({
  name: evaluationPlanStageNameSchema,
  evaluators: z
    .array(configurationCatalogNameSchema)
    .min(1)
    .max(nativeHttpDraftEvaluatorsMax),
});

export const evaluationPlanSchema = z
  .array(evaluationPlanStageSchema)
  .min(1)
  .max(evaluationBlocksMax);

const finalizerApprovalRequiredSchema = z.boolean().optional().meta({
  deprecated: true,
  description:
    "Refused on import. A person's approval is an Approval evaluator in a plan.",
});

export const finalizerSchema = z.strictObject({
  landing: briefFinalizationModeSchema
    .optional()
    .describe(
      "The landing a ticket whose brief names none takes, in place of its repository's, ordered Direct.",
    ),
  approvalRequired: finalizerApprovalRequiredSchema,
});

export const finalizationFinalizerSchema = z.strictObject({
  finalization: briefFinalizationSchema
    .optional()
    .describe(
      "The finalization a ticket whose brief names none takes, in place of its repository's landing.",
    ),
  approvalRequired: finalizerApprovalRequiredSchema,
});

export const configurationFollowings = ["Pinned", "Latest"] as const;
export type ConfigurationFollowing = (typeof configurationFollowings)[number];

export const configurationFollowingSchema = z.enum(configurationFollowings);

export const workloadDefaultsSchema = z.strictObject({
  work: configurationCatalogNameSchema.describe(
    "The importer also holds that it names no Approval workload, which is only ever an evaluator.",
  ),
  evaluation: configurationCatalogNameSchema,
  finalization: configurationCatalogNameSchema.optional(),
  configuration: configurationFollowingSchema.optional(),
});
export type WorkloadDefaults = z.output<typeof workloadDefaultsSchema>;

export const workloadConfigurationSchema = z
  .looseObject({
    version: z.literal(workloadConfigurationVersion),
    image: configurationImageSchema.describe(
      "The image a workload naming none runs in.",
    ),
    workloads: configurationCatalogMap(
      z.union([configurationReferencePathSchema, workloadSchema]),
    ).describe(
      "Each workload inline, or the path of a JSON file holding one, which the import reads and stores inline.",
    ),
    plans: configurationCatalogMap(evaluationPlanSchema),
    finalizers: configurationCatalogMap(finalizerSchema).optional(),
    defaults: workloadDefaultsSchema,
    outputs: configurationOutputsSchema.optional(),
  })
  .describe(
    `A catalog a ticket selects its work, its evaluation plan and its finalizer from. The importer also holds that every name a plan or the defaults use is in the catalog, and the size and key rules of a version 1 configuration: at most ${String(configurationCanonicalCharsMax)} UTF-16 code units once every referenced file is stored inline.`,
  );

export const finalizationConfigurationSchema = workloadConfigurationSchema
  .extend({
    version: z.literal(finalizationConfigurationVersion),
    finalizers: configurationCatalogMap(finalizationFinalizerSchema).optional(),
  })
  .describe(
    `A catalog a ticket selects its work, its evaluation plan and its finalizer from, each finalizer naming a whole finalization. The importer also holds that every name a plan or the defaults use is in the catalog, and the size and key rules of a version 1 configuration: at most ${String(configurationCanonicalCharsMax)} UTF-16 code units once every referenced file is stored inline.`,
  );

export const declaredConfigurationSchema = z.discriminatedUnion("version", [
  releaseConfigurationSchema,
  workloadConfigurationSchema,
  finalizationConfigurationSchema,
]);

export const repositoryConfigurationNameSchema = z
  .string()
  .max(repositoryConfigurationNameCharsMax)
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/u)
  .describe(
    `The importer also holds that no other file in ${repositoryConfigurationRoot} declares it.`,
  );

export const configurationDocumentSchema = z
  .strictObject({
    version: z.literal(configurationDocumentVersion),
    name: repositoryConfigurationNameSchema,
    configuration: declaredConfigurationSchema,
  })
  .meta({
    title: "chuggy repository configuration",
    description: `One file directly in ${repositoryConfigurationRoot} whose name ends in .json. An object here that does not refuse a key it does not name drops it, except the configuration, which keeps it as written and ignores it. The importer also holds the directory to a bound on how many files it holds and each file to one on its size.`,
  });

export const configurationDocumentSchemaMediaType = "application/schema+json";

export function configurationDocumentJsonSchema(): z.core.JSONSchema.BaseSchema {
  return contractJsonSchemaInput(configurationDocumentSchema);
}
