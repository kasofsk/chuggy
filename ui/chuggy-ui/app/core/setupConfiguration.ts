import { repositoryConfigurationRoot } from "../../../../src/contract/configurationDocument.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { nativeHttpRoutes } from "../../../../src/contract/http.ts";
import { repositoryConfigurationFilesReadiness } from "../../../../src/contract/repositoryConfigurationReadiness.ts";
import type { RepositoryConfigurationFileRefused } from "../../../../src/contract/repositoryConfigurationReadiness.ts";
import { repositoryConfigurationReferencedRead } from "../../../../src/contract/repositoryConfigurationReadiness.ts";
import { repositoryConfigurationRefusalsSchema } from "../../../../src/contract/responses.ts";
import type { RepositoryConfigurationReferenced } from "../../../../src/contract/repositoryConfigurationReference.ts";
import {
  repositoryDeclarationFileCharsMax,
  repositoryDeclarationsMax,
} from "../../../../src/contract/repositoryDeclaration.ts";
import type { RepositoryDeclarationFile } from "../../../../src/contract/repositoryDeclaration.ts";

import type { ApiFailure } from "./apiRequest.ts";
import { apiImportRepositoryConfigurations } from "./apiRoutes.ts";
import type { ApiPorts } from "./apiRequest.ts";
import type {
  SetupBlank,
  SetupCheckEnded,
  SetupCheckFault,
  SetupConfigurationEnded,
  SetupImportAnswered,
} from "./setupConfigurationEnded.ts";
import {
  repositoryImportFault,
  repositoryImportRefusedWord,
} from "./repositoryImport.ts";
import { setupCheckoutTopCommand } from "./setupAgent.ts";
import type { SetupDiskPort, SetupPorts } from "./setupPorts.ts";
import { setupChildBytesMax, setupProbeWaitMs } from "./setupRunnerMachine.ts";
import { setupFlat } from "./setupText.ts";

export const setupConfigurationName = "development";
export const setupConfigurationPath = `${repositoryConfigurationRoot}${setupConfigurationName}.json`;

export const setupBlankFields: Readonly<Record<SetupBlank, string>> = {
  Image: "configuration.image",
  Test: "configuration.workloads.checks.commands",
};

const setupWorkerMode = {
  type: "SingleAgent",
  agent: "Claude",
  arguments: [],
} as const;

const setupAgentAuthority = { credentials: ["claude-code"] } as const;

const setupBuildPrompt =
  "Implement the change this ticket asks for, and nothing else on it. Read the repository's own instructions for agents before changing it, add focused tests for what you change, and run the repository's tests before you report. Report a pass only for work you have seen pass, or a failure naming what stopped you.";

const setupReviewPrompt =
  "Review the change this ticket made, starting from its diff against the base it started from. Read every file it touches in full. Judge whether it is correct, whether it does what the ticket asks, and whether it does anything the ticket did not ask for. Pass it, or fail it naming the file, the line and what is wrong there.";

function setupAgentWorkload(
  prompt: string,
  evaluator: Readonly<Record<string, string>>,
): unknown {
  return {
    runner: "Agent",
    ...evaluator,
    prompt: { text: prompt },
    worker: { mode: setupWorkerMode, setup: [], files: [] },
    authority: setupAgentAuthority,
    framing: "Chuggy",
  };
}

export function setupConfigurationStarting(test: string | undefined): {
  readonly text: string;
  readonly blanks: readonly SetupBlank[];
} {
  const configuration = {
    version: 2,
    image: "",
    workloads: {
      build: setupAgentWorkload(setupBuildPrompt, {}),
      checks: {
        runner: "Commands",
        commands: test === undefined ? [] : [test],
        worker: { setup: [], files: [] },
      },
      review: setupAgentWorkload(setupReviewPrompt, {
        purpose: "Review",
        reevaluate: "OnChange",
      }),
    },
    plans: {
      standard: [
        { name: "checks", evaluators: ["checks"] },
        { name: "review", evaluators: ["review"] },
      ],
    },
    defaults: { work: "build", evaluation: "standard" },
  };
  const envelope = { version: 1, name: setupConfigurationName, configuration };
  return {
    text: `${JSON.stringify(envelope, undefined, 2)}\n`,
    blanks: test === undefined ? ["Image", "Test"] : ["Image"],
  };
}

export async function setupCheckoutTop(
  ports: SetupPorts,
): Promise<string | undefined> {
  const top = (
    await ports.process.read(
      setupCheckoutTopCommand,
      setupProbeWaitMs,
      setupChildBytesMax,
    )
  )?.trim();
  return top !== undefined && top.startsWith("/") && setupFlat(top) === top
    ? top
    : undefined;
}

const setupDeclarationBytesMax = repositoryDeclarationFileCharsMax * 4;

export const setupDeclarationDepthMax = 8;

export const setupDeclarationDirectoriesMax = 64;

type SetupDeclarationFound =
  | { readonly found: "File"; readonly file: RepositoryDeclarationFile }
  | { readonly found: "TooLarge"; readonly path: string }
  | { readonly found: "Unlisted"; readonly path: string };

function setupThroughLink(
  disk: SetupDiskPort,
  top: string,
  path: string,
): boolean {
  const segments = path.split("/");
  return segments
    .slice(0, -1)
    .some((_, at) =>
      disk.linked(`${top}/${segments.slice(0, at + 1).join("/")}`),
    );
}

function setupDeclarationRead(
  disk: SetupDiskPort,
  top: string,
  path: string,
): SetupDeclarationFound | undefined {
  const whole = `${top}/${path}`;
  if (disk.linked(whole))
    return { found: "File", file: { path, kind: "Symlink", content: "" } };
  if (disk.kind(whole) !== "File") return undefined;
  const content = disk.text(whole, setupDeclarationBytesMax);
  return content === undefined
    ? { found: "TooLarge", path }
    : { found: "File", file: { path, kind: "File", content } };
}

function setupDeclarationsListed(
  disk: SetupDiskPort,
  top: string,
): readonly SetupDeclarationFound[] {
  const found: SetupDeclarationFound[] = [];
  const directories: { readonly path: string; readonly depth: number }[] = [
    { path: repositoryConfigurationRoot.slice(0, -1), depth: 0 },
  ];
  if (setupThroughLink(disk, top, `${directories[0]?.path ?? ""}/`))
    return found;
  let queued = 0;
  for (let next = directories.shift(); next !== undefined;) {
    const whole = `${top}/${next.path}`;
    if (!disk.linked(whole) && disk.kind(whole) === "Directory")
      for (const name of [...disk.names(whole)].sort()) {
        const path = `${next.path}/${name}`;
        if (
          disk.kind(`${top}/${path}`) === "Directory" &&
          !disk.linked(`${top}/${path}`)
        ) {
          if (
            next.depth < setupDeclarationDepthMax &&
            queued < setupDeclarationDirectoriesMax
          ) {
            queued += 1;
            directories.push({ path, depth: next.depth + 1 });
          } else found.push({ found: "Unlisted", path: `${path}/` });
          if (found.length > repositoryDeclarationsMax) return found;
          continue;
        }
        if (!name.endsWith(".json")) continue;
        const read = setupDeclarationRead(disk, top, path);
        if (read !== undefined) found.push(read);
        if (found.length > repositoryDeclarationsMax) return found;
      }
    next = directories.shift();
  }
  return found;
}

function setupReferencedRead(
  disk: SetupDiskPort,
  top: string,
  path: string,
): RepositoryConfigurationReferenced {
  const whole = `${top}/${path}`;
  if (setupThroughLink(disk, top, path)) return { path, found: "Absent" };
  if (disk.linked(whole)) return { path, found: "Symlink" };
  if (disk.kind(whole) !== "File") return { path, found: "Absent" };
  const content = disk.text(whole, setupDeclarationBytesMax);
  return content === undefined
    ? { path, found: "TooLarge" }
    : { path, found: "File", content };
}

export async function setupConfigurationWritten(
  ports: SetupPorts,
  test: string | undefined,
): Promise<SetupConfigurationEnded> {
  const top = await setupCheckoutTop(ports);
  if (top === undefined) return { ended: "Outside" };
  const held = setupDeclarationsListed(ports.disk, top);
  if (held.length > 0)
    return {
      ended: "Kept",
      paths: held.map((found) =>
        found.found === "File" ? found.file.path : found.path,
      ),
    };
  const starting = setupConfigurationStarting(test);
  ports.disk.make(`${top}/${setupConfigurationPath}`, starting.text);
  return {
    ended: "Written",
    path: setupConfigurationPath,
    blanks: starting.blanks.map((blank) => ({
      blank,
      field: setupBlankFields[blank],
    })),
  };
}

export const setupCheckFaultsMax = 20;
export const setupCheckFieldsMax = 8;

function setupCheckFaultOf(
  refused: RepositoryConfigurationFileRefused,
): SetupCheckFault {
  const { refusal, fields } = refused;
  return {
    path: refusal.path,
    fault: repositoryImportFault(refusal),
    detail: refusal.configurationFault,
    fields: fields.slice(0, setupCheckFieldsMax),
  };
}

function setupCheckRefused(
  faults: readonly RepositoryConfigurationFileRefused[],
): SetupCheckEnded {
  return {
    ended: "Refused",
    faults: faults.slice(0, setupCheckFaultsMax).map(setupCheckFaultOf),
    count: faults.length,
  };
}

export async function setupConfigurationChecked(
  ports: SetupPorts,
): Promise<SetupCheckEnded> {
  const top = await setupCheckoutTop(ports);
  if (top === undefined) return { ended: "Outside" };
  const found = setupDeclarationsListed(ports.disk, top);
  if (found.length === 0)
    return { ended: "Absent", directory: repositoryConfigurationRoot };
  const files = found.flatMap((held) =>
    held.found === "File" ? [held.file] : [],
  );
  const unread = found.flatMap((held): RepositoryConfigurationFileRefused[] =>
    held.found === "TooLarge"
      ? [{ refusal: { path: held.path, fault: "ContentTooLarge" }, fields: [] }]
      : held.found === "Unlisted"
        ? [{ refusal: { path: held.path, fault: "PathInvalid" }, fields: [] }]
        : [],
  );
  const read = await repositoryConfigurationReferencedRead<never>(
    files,
    (paths) =>
      Promise.resolve({
        read: "Referenced",
        files: paths.map((path) => setupReferencedRead(ports.disk, top, path)),
      }),
  );
  const referenced = read.read === "Referenced" ? read.referenced : new Map();
  const readiness = repositoryConfigurationFilesReadiness({
    files,
    referenced,
  });
  if (readiness.readiness === "Refused" || unread.length > 0)
    return setupCheckRefused([
      ...unread,
      ...(readiness.readiness === "Refused" ? readiness.faults : []),
    ]);
  return {
    ended: "Clean",
    paths: readiness.declarations.map((declaration) => declaration.path),
  };
}

export function setupImportWrites(
  partition: PartitionIdentity,
): readonly string[] {
  const route = nativeHttpRoutes.configurationImports
    .replace(":tenant", encodeURIComponent(partition.tenant))
    .replace(":project", encodeURIComponent(partition.project));
  return [`POST ${route}`];
}

function setupImportFaults(failure: ApiFailure): readonly SetupCheckFault[] {
  if (failure.outcome !== "Rejected") return [];
  const read = repositoryConfigurationRefusalsSchema.safeParse(failure.body);
  if (!read.success) return [];
  return read.data.faults.slice(0, setupCheckFaultsMax).map((refusal) => ({
    path: refusal.path,
    fault: repositoryImportFault(refusal),
    detail: refusal.configurationFault,
    fields: [],
  }));
}

export async function setupImportAsked(
  ports: ApiPorts,
  partition: PartitionIdentity,
  repository: string,
): Promise<SetupImportAnswered> {
  const answered = await apiImportRepositoryConfigurations(ports, partition, {
    repository,
  });
  return answered.outcome === "Ok"
    ? { answered: "Imported" }
    : {
        answered: "Refused",
        refusal: repositoryImportRefusedWord(answered),
        faults: setupImportFaults(answered),
      };
}
