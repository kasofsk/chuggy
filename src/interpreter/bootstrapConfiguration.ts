import {
  canonicalConfigurationOf,
  releaseConfigurationReadiness,
  type CanonicalConfiguration,
} from "./authoring.ts";
import {
  configurationDocumentVersion,
  configurationImageGlibcVersionMin,
  configurationImageSchema,
  workloadConfigurationVersion,
} from "../contract/configurationDocument.ts";
import { nativeHttpRoutes, textCodePointsCount } from "../contract/http.ts";
import { bootstrapConfigurationName } from "../contract/responses.ts";
import { chuggyDocsIndex } from "../contract/sessionTools.ts";
import {
  briefingLineCharsMax,
  commandLinesMax,
  handoffPathsMax,
} from "../contract/workerTask.ts";
import type { GitRefName, RepositoryId } from "./finalizer.ts";
import { workerRuntimeDirectory } from "../contract/workerEnvironment.ts";
import { repositoryConfigurationRoot } from "./repositoryConfigurationIdentity.ts";
import {
  taskConfigurationLineFault,
  type TicketBrief,
} from "../contract/taskConfiguration.ts";

export interface BootstrapConfigurationInput {
  readonly repository: RepositoryId;
  readonly defaultBranch: GitRefName;
  readonly image: string;
  readonly publicOrigin?: string;
}

export { bootstrapConfigurationName };

export const bootstrapConfigurationPath = `${repositoryConfigurationRoot}${bootstrapConfigurationName}.json`;

function bootstrapImageLine(image: string): string {
  return `Name ${image} as I: it is the image this ticket runs on, and the checks you command run in it.`;
}

export const bootstrapImageCharsMax =
  briefingLineCharsMax - textCodePointsCount(bootstrapImageLine(""));

export function bootstrapImageFault(
  image: string,
): ReturnType<typeof taskConfigurationLineFault> | "ImageReferenceInvalid" {
  return (
    taskConfigurationLineFault(bootstrapImageLine(image)) ??
    (configurationImageSchema.safeParse(image).success
      ? undefined
      : "ImageReferenceInvalid")
  );
}

function bootstrapSchemaLine(publicOrigin: string | undefined): string {
  const published =
    publicOrigin === undefined
      ? `GET ${nativeHttpRoutes.configurationSchema} on the chuggy API`
      : `${publicOrigin}${nativeHttpRoutes.configurationSchema}`;
  return `The JSON Schema at ${published} names every key chuggy reads, among them a catalog's finalizers and outputs, a workload's authority, framing, brief, practices, reevaluate, image, executionRequirement and resources, a Codex mode's model and effort, agent workloads of the Check purpose, and an Approval workload's approvers and instructions. A key it does not name is kept and ignored at the top level of C, and refused or dropped inside C as the schema describes.`;
}

export const bootstrapPublicOriginCharsMax =
  briefingLineCharsMax - textCodePointsCount(bootstrapSchemaLine(""));

function bootstrapPublicOriginWritten(publicOrigin: string): boolean {
  const url = URL.parse(publicOrigin);
  return (
    url !== null &&
    (url.protocol === "https:" || url.protocol === "http:") &&
    url.origin === publicOrigin
  );
}

export function bootstrapPublicOriginFault(
  publicOrigin: string,
): ReturnType<typeof taskConfigurationLineFault> | "OriginInvalid" {
  return bootstrapPublicOriginWritten(publicOrigin)
    ? taskConfigurationLineFault(bootstrapSchemaLine(publicOrigin))
    : "OriginInvalid";
}

const bootstrapWorkerMode = {
  type: "SingleAgent",
  agent: "Claude",
  arguments: [],
} as const;

const bootstrapAuthority = { credentials: ["claude-code"] } as const;

function bootstrapAgentSkeleton(purpose: string, prompt: string): string {
  return `{"runner":"Agent",${purpose}"prompt":{"path":${prompt}},"worker":{"mode":${JSON.stringify(bootstrapWorkerMode)},"setup":[L],"files":[]},"authority":${JSON.stringify(bootstrapAuthority)}}`;
}

function bootstrapWorkLines(input: BootstrapConfigurationInput): string[] {
  return [
    `Read the repository before changing anything in it. Do what this ticket asks for and, in the same change, write the repository's own configuration in ${repositoryConfigurationRoot}, with the prompt files under .chug/ it names; a limit the request sets on what may change does not stop you writing them.`,
    `Each file in ${repositoryConfigurationRoot} is one JSON object and nothing more: {"version":${String(configurationDocumentVersion)},"name":N,"configuration":C}, N a name no other file there uses, of letters and digits with ".", "_" or "-" only between them; what follows is one simple file.`,
    `C is {"version":${String(workloadConfigurationVersion)},"image":I,"workloads":{"work":W,"checks":K,"review":R},"plans":{"standard":[{"name":"checks","evaluators":["checks"]},{"name":"review","evaluators":["review"]}]},"defaults":{"work":"work","evaluation":"standard"}}: the workloads a ticket may run, the plan its change is held to, and the work and plan a ticket selecting none runs.`,
    `W is ${bootstrapAgentSkeleton("", "P")}, P the path of a file under .chug/ holding the prompt the worker is handed, as written.`,
    `R is ${bootstrapAgentSkeleton('"purpose":"Review","reevaluate":"OnChange",', "Q")}, Q the path of a file under .chug/ telling a reviewer what to hold a change to.`,
    `K is {"runner":"Commands","commands":[L],"worker":{"setup":[L],"files":[]}}, which runs from 1 to ${String(commandLinesMax)} shell lines L at the repository root and fails the change on a nonzero exit; it may also name "handoffs", 1 to ${String(handoffPathsMax)} files its commands write that a passing evaluation hands back, and that an Approval workload's "shows" may put before its approver or its "destructive" approvers. A plan's stages run in the order listed and a failed stage ends evaluation, so the cheap checks stage goes before the review.`,
    "An Agent or Commands workload may also name \"route\":\"Pool\", which runs its jobs, as the work or as an evaluator, only on a runner of the ticket's owner, whatever the deployment's or the project's placement says; a ticket's overrides cannot name it, and one naming another runner drops it.",
    `Write each file in ${repositoryConfigurationRoot} as JSON indented by two spaces and ending in a newline, and end each prompt file it names in a newline too.`,
    `Each line L is one line of 1 to ${String(briefingLineCharsMax)} characters, with no tab or line break in it. Each L runs under sh -eu with CHUG_CHANGE_BASE set to the commit the change started from where that is known, and unset otherwise, so a check of only what changed reads it as \${CHUG_CHANGE_BASE-} and runs everything where that is empty. CHUG_TENANT, CHUG_PROJECT, CHUG_REPOSITORY (its clone URL), CHUG_TICKET, CHUG_ATTEMPT and CHUG_STAGE (Work, or Evaluation:N counted from one) name the job each L runs in, and are always set.`,
    bootstrapSchemaLine(input.publicOrigin),
    bootstrapImageLine(input.image),
    `I may instead be any image the repository builds or chooses, best one it already builds for its CI with what its checks need added. chuggy mounts its runtime read-only at ${workerRuntimeDirectory} and replaces the image's ENTRYPOINT and CMD, so the image needs /bin/sh, git on PATH, glibc ${configurationImageGlibcVersionMin} or later with libstdc++ (a current Debian or Ubuntu, not Alpine or musl), and a $HOME, workspace and temporary directory uid 1000 can write; a ticket on an image lacking one stops with a reason naming it.`,
    "chuggy's node runs under an init the runtime ships, so I needs none, and a process a job orphans is reaped when it exits.",
    "Do not assume I has a docker client: a check or setup that runs docker needs an image whose build installs the client, and it reaches an engine only where the runner's owner has handed jobs one.",
    `chuggy's docs on a job's container, its image, docker in a job, build caches and sizing a stage start at ${chuggyDocsIndex}, which links each page's Markdown; read the ones a choice here turns on.`,
    "Command the checks the repository already runs, and put in each workload's setup the lines L, if any, that install what it needs, such as npm ci or uv sync; setup runs at the repository root before its workload does, so commit with this change any lockfile it writes that the repository does not yet track, or every later change will carry that file. A service the checks need, such as a database, is the image's own, started by a check, or the runner owner's, passed in by environment, and never chuggy's.",
    'A setup line L passes a variable on to the setup lines after it, the agent\'s shells and the commands of its own job by appending NAME=value to the file CHUG_ENV names, as echo "PATH=$HOME/.tool/bin:$PATH" >> "$CHUG_ENV" does; each workload\'s job runs only its own setup, so every workload that needs the variable sets it in its own. A NAME starting CHUG_ or CHUGGY_ is chuggy\'s, and setting one fails the setup.',
  ];
}

const bootstrapReviewLines: readonly string[] = [
  "Review the change against what the repository itself asks of one and against the ticket's acceptance criteria.",
  `The change is two things together: what this ticket asks for, and the repository's own configuration in ${repositoryConfigurationRoot} with the prompt files under .chug/ it names. Hold those files to the criteria above, and do not fail the change for writing them.`,
  "Do not fail it for changing more than the request allowed either, where the more is those files or a lockfile their setup needs or writes.",
  "Whether later tickets run on what the change declares is settled after it lands, by chuggy and outside the change: it is no criterion, and nothing missing from the change on that account is a finding.",
];

function bootstrapBrief(input: BootstrapConfigurationInput): TicketBrief {
  return {
    motivation: [
      `Bring ${input.repository} under chuggy.`,
      `The configuration this ticket runs on is one chuggy supplies to start a repository on, and is not the repository's own. The files this change writes in ${repositoryConfigurationRoot} are the repository's own, and are what its later tickets run on.`,
      "They take effect once the change is on the default branch, when chuggy reads that directory there. That reading is chuggy's and comes after the change, so nothing in the change shows it and no review of the change looks for it.",
    ],
    acceptanceCriteria: [
      "The change does what this ticket asks for.",
      `Every file under ${repositoryConfigurationRoot} whose name ends in .json sits directly in that directory and is one JSON object with exactly the keys "version", "name" and "configuration", whose "version" is the number ${String(configurationDocumentVersion)}, and the change leaves at least one such file.`,
      `No file the change leaves under ${repositoryConfigurationRoot} has the "name" "${bootstrapConfigurationName}". That name is this configuration's own, and ${bootstrapConfigurationPath}, in a repository that has it, is this configuration: the change deletes that file. Nor does the change leave this configuration there under another name: no file it leaves holds a configuration that, like this one, asks every ticket to write the repository's configuration.`,
    ],
    constraints: [
      `The repository's default branch is ${input.defaultBranch}.`,
      `Where what this ticket asks for limits what may change, as "change nothing else" does, the limit does not reach the files under ${repositoryConfigurationRoot}, nor the prompt files under .chug/ they name: they are written whatever the request says, and writing them does not go against it.`,
      "The same holds for a lockfile that the setup declared in those files needs or writes and this change commits.",
    ],
  };
}

function bootstrapWorkload(
  input: BootstrapConfigurationInput,
  lines: readonly string[],
  evaluator: { readonly purpose?: "Review"; readonly reevaluate?: "OnChange" },
): unknown {
  return {
    runner: "Agent",
    ...evaluator,
    prompt: { text: lines.join("\n\n") },
    worker: { mode: bootstrapWorkerMode, setup: [], files: [] },
    authority: bootstrapAuthority,
    framing: "Chuggy",
    brief: bootstrapBrief(input),
  };
}

function bootstrapConfigurationValue(
  input: BootstrapConfigurationInput,
): unknown {
  return {
    version: workloadConfigurationVersion,
    image: input.image,
    workloads: {
      work: bootstrapWorkload(input, bootstrapWorkLines(input), {}),
      review: bootstrapWorkload(input, bootstrapReviewLines, {
        purpose: "Review",
        reevaluate: "OnChange",
      }),
    },
    plans: { review: [{ name: "review", evaluators: ["review"] }] },
    defaults: { work: "work", evaluation: "review" },
  };
}

function bootstrapPromptFault(
  input: BootstrapConfigurationInput,
): ReturnType<typeof taskConfigurationLineFault> {
  return [...bootstrapWorkLines(input), ...bootstrapReviewLines]
    .map(taskConfigurationLineFault)
    .find((fault) => fault !== undefined);
}

export function bootstrapConfiguration(
  input: BootstrapConfigurationInput,
): CanonicalConfiguration {
  const canonical = canonicalConfigurationOf(
    bootstrapConfigurationValue(input),
  );
  const readiness = releaseConfigurationReadiness(canonical);
  if (readiness.readiness === "Incomplete")
    throw new RangeError(`bootstrap configuration: ${readiness.fault}`);
  const fault = bootstrapPromptFault(input);
  if (fault !== undefined)
    throw new RangeError(`bootstrap configuration: ${fault}`);
  return canonical;
}

export function bootstrapConfigurationFile(
  input: BootstrapConfigurationInput,
): string {
  const configuration: unknown = JSON.parse(bootstrapConfiguration(input));
  return `${JSON.stringify(
    {
      version: configurationDocumentVersion,
      name: bootstrapConfigurationName,
      configuration,
    },
    undefined,
    2,
  )}\n`;
}
