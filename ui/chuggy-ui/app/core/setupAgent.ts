import { z } from "zod";

import { runnerPackages } from "./runners.ts";
import type { RunnerPackage } from "./runners.ts";
import type { SetupAsked } from "./setupArguments.ts";
import { setupPlatformOf } from "./setupPorts.ts";
import type { SetupPlatform, SetupPorts } from "./setupPorts.ts";
import type { SetupReport } from "./setupReport.ts";
import { setupActedStop, setupPackageReady } from "./setupRunner.ts";
import {
  setupChatPackageLeast,
  setupChildBytesMax,
  setupPackageCurrent,
  setupPackageLeasts,
  setupPackageProbed,
  setupProbeWaitMs,
  setupRunnerPlaces,
  setupVersionLater,
} from "./setupRunnerMachine.ts";
import type { SetupRunnerNote, SetupServerEnded } from "./setupRunnerSaid.ts";
import { setupSessionSite } from "./setupStore.ts";
import { setupFlat } from "./setupText.ts";

const setupDarwinStoreLeast = "0.23.0";

export interface SetupServerPackage {
  readonly offered: RunnerPackage;
  readonly least: string;
}

export const setupServerPackages: Readonly<
  Record<SetupPlatform, SetupServerPackage>
> = {
  linux: { offered: runnerPackages.linux, least: setupChatPackageLeast },
  darwin: {
    offered: runnerPackages.darwin,
    least: setupVersionLater(
      setupPackageLeasts.darwin.chat,
      setupDarwinStoreLeast,
    ),
  },
};

function setupServerPackage(ports: SetupPorts): SetupServerPackage {
  return setupServerPackages[setupPlatformOf(ports.surroundings)];
}

export const setupServerName = "chuggy";

export const setupAgentConfigBytesMax = 67_108_864;

export interface SetupServerFor {
  readonly site: string;
  readonly workspace: string;
  readonly project: string;
}

export function setupServerArguments(at: SetupServerFor): readonly string[] {
  return [
    "mcp",
    "--site",
    at.site,
    "--workspace",
    at.workspace,
    "--project",
    at.project,
  ];
}

export function setupServerAddCommand(
  command: string,
  at: SetupServerFor,
): readonly string[] {
  return [
    "claude",
    "mcp",
    "add",
    "--scope",
    "local",
    setupServerName,
    "--",
    command,
    ...setupServerArguments(at),
  ];
}

export const setupServerRemoveCommand: readonly string[] = [
  "claude",
  "mcp",
  "remove",
  "--scope",
  "local",
  setupServerName,
];

export const setupCheckoutTopCommand: readonly string[] = [
  "git",
  "rev-parse",
  "--show-toplevel",
];

const setupServersSchema = z.record(z.string(), z.unknown()).optional();

const setupAgentConfigSchema = z.looseObject({
  mcpServers: setupServersSchema,
  projects: z
    .record(z.string(), z.looseObject({ mcpServers: setupServersSchema }))
    .optional(),
});

const setupSharedConfigSchema = z.looseObject({
  mcpServers: setupServersSchema,
});

const setupServerSchema = z.looseObject({
  type: z.literal("stdio").optional(),
  command: z.string(),
  args: z.array(z.string()).optional(),
});

export interface SetupAgentRead {
  readonly path: string;
  readonly named: boolean;
  readonly local: boolean;
}

function setupAgentJson(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return undefined;
  }
}

async function setupAgentFolder(ports: SetupPorts): Promise<string> {
  const top = (
    await ports.process.read(
      setupCheckoutTopCommand,
      setupProbeWaitMs,
      setupChildBytesMax,
    )
  )?.trim();
  return top !== undefined && top.startsWith("/") && setupFlat(top) === top
    ? top
    : ports.surroundings.folder;
}

function setupServerNames(
  ports: SetupPorts,
  server: unknown,
  at: SetupServerFor,
): boolean {
  const read = setupServerSchema.safeParse(server);
  if (!read.success) return false;
  const { command, args = [] } = read.data;
  const program = command.slice(command.lastIndexOf("/") + 1);
  if (program !== setupServerPackage(ports).offered.program) return false;
  if (command.includes("/") && ports.disk.kind(command) !== "File")
    return false;
  const wanted = setupServerArguments(at);
  return (
    args.length === wanted.length &&
    args.every((arg, index) => arg === wanted[index])
  );
}

export async function setupAgentRead(
  ports: SetupPorts,
  at: SetupServerFor,
): Promise<SetupAgentRead> {
  const { home, claudeHome } = ports.surroundings;
  const base = claudeHome ?? home;
  const path = `${base ?? ""}/.claude.json`;
  if (base === undefined) return { path, named: false, local: false };
  const folder = await setupAgentFolder(ports);
  const config = setupAgentConfigSchema.safeParse(
    setupAgentJson(ports.disk.text(path, setupAgentConfigBytesMax)),
  );
  const shared = setupSharedConfigSchema.safeParse(
    setupAgentJson(
      ports.disk.text(`${folder}/.mcp.json`, setupAgentConfigBytesMax),
    ),
  );
  const own = config.success ? config.data : undefined;
  const local = own?.projects?.[folder]?.mcpServers?.[setupServerName];
  const server =
    local ??
    (shared.success ? shared.data.mcpServers?.[setupServerName] : undefined) ??
    own?.mcpServers?.[setupServerName];
  return {
    path,
    named: setupServerNames(ports, server, at),
    local: local !== undefined,
  };
}

export type SetupServerAsked = Extract<SetupAsked, { readonly asked: "Mcp" }>;

async function setupServerHad(
  ports: SetupPorts,
  at: SetupServerFor,
  command: string,
  notes: SetupRunnerNote[],
): Promise<SetupServerEnded> {
  const before = await setupAgentRead(ports, at);
  if (before.named) {
    notes.push({ note: "ServerFound", path: before.path });
    return { ended: "Served" };
  }
  const removed = before.local
    ? await setupActedStop(ports, "ServerRemoved", setupServerRemoveCommand)
    : undefined;
  if (removed !== undefined) return { ended: "Stopped", stop: removed };
  const added = await setupActedStop(
    ports,
    "ServerAdded",
    setupServerAddCommand(command, at),
  );
  if (added !== undefined) return { ended: "Stopped", stop: added };
  const after = await setupAgentRead(ports, at);
  if (!after.named)
    return {
      ended: "Stopped",
      stop: { stop: "Unseen", act: "ServerAdded", path: after.path },
    };
  notes.push({ note: "ServerAdded", path: after.path });
  return { ended: "Served" };
}

export interface SetupMcpPackaged {
  readonly packaged: "Current" | "Absent" | "Behind";
}

export async function setupMcpPackaged(
  ports: SetupPorts,
): Promise<SetupMcpPackaged> {
  if (ports.surroundings.home === undefined) return { packaged: "Absent" };
  const { offered, least } = setupServerPackage(ports);
  const found = (
    await setupPackageProbed(
      ports,
      setupRunnerPlaces(ports.surroundings),
      least,
      offered,
    )
  ).found;
  if (found === undefined) return { packaged: "Absent" };
  return { packaged: setupPackageCurrent(found, least) ? "Current" : "Behind" };
}

export async function setupServer(
  ports: SetupPorts,
  asked: SetupServerAsked,
): Promise<SetupReport> {
  const { workspace, project } = asked;
  const site = asked.site ?? setupSessionSite(ports.files);
  if (site === undefined) return { report: "SiteUnknown" };
  const at: SetupServerFor = { site, workspace, project };
  const notes: SetupRunnerNote[] = [];
  const { offered, least } = setupServerPackage(ports);
  const packaged = await setupPackageReady(
    ports,
    setupRunnerPlaces(ports.surroundings),
    notes,
    least,
    offered,
  );
  const ended =
    "stop" in packaged
      ? ({ ended: "Stopped", stop: packaged.stop } as const)
      : await setupServerHad(ports, at, packaged.command, notes);
  return { report: "Mcp", site, workspace, project, notes, ended };
}
