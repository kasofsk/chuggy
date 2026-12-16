import type { AccessCallerTenant } from "../../../../src/contract/accessPlane.ts";
import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { nativeHttpRoutes } from "../../../../src/contract/http.ts";
import type {
  ChatHostResponse,
  PersonalRunnerResponse,
  WorkerPoolTokenResponse,
} from "../../../../src/contract/responses.ts";
import type { PlacementRoute } from "../../../../src/contract/rosters.ts";

import type { ApiFailure, ApiPorts, ApiResult } from "./apiRequest.ts";
import {
  apiChatHost,
  apiExecutionPlacement,
  apiMintChatHostToken,
  apiMintPersonalRunnerToken,
  apiPersonalRunner,
  apiPersonalRunnerPermit,
  apiPersonalRunnerServes,
  apiSessionPlacement,
} from "./apiRoutes.ts";
import { myRunnerShort } from "./myRunner.ts";
import { runnerPackages, runnerTokenLifetimeSecs } from "./runners.ts";
import type { RunnerKind, RunnerPackage } from "./runners.ts";
import { settingsRoutes } from "./settingsNav.ts";
import type { SetupAsked, SetupCredentialGiven } from "./setupArguments.ts";
import { SetupMachineError, setupPlatformOf } from "./setupPorts.ts";
import type { SetupPlatform, SetupPorts } from "./setupPorts.ts";
import { setupAgreementFetch, setupGot, setupReadPorts } from "./setupReads.ts";
import type { SetupRead } from "./setupReads.ts";
import type { SetupAgreement } from "./setupSession.ts";
import type { SetupReport } from "./setupReport.ts";
import {
  setupAgentDomain,
  setupAgentIs,
  setupFileClient,
  setupChatFiles,
  setupChildBytesMax,
  setupChatSized,
  setupChildFailed,
  setupColimaAtLogin,
  setupCredentialPath,
  setupCredentialUnset,
  setupCredentialRead,
  setupEngineInUseRead,
  setupEngineMemoryRead,
  setupInstallCommand,
  setupInstallCommandPath,
  setupLingerByHand,
  setupLingerCommand,
  setupLingerRead,
  setupPackageCurrent,
  setupPackageInstalled,
  setupPackageLeasts,
  setupPackageProbed,
  setupPersonalFiles,
  setupRegisterCommand,
  setupRegisterFailed,
  setupRestartAll,
  setupRunnerCommands,
  setupRunnerPlaces,
  setupRunnerRoom,
  setupSettingsChat,
  setupSettingsChatText,
  setupSettingsHeld,
  setupSettingsRead,
  setupSettingsText,
  setupFitRead,
  setupUnitIs,
  setupUnitShown,
  setupUnitOf,
  setupUnitText,
} from "./setupRunnerMachine.ts";
import type {
  SetupFile,
  SetupPackageProbe,
  SetupRunnerPlaces,
  SetupRunnerRoom,
  SetupServiceIs,
  SetupServicesAt,
  SetupSettingsRead,
  SetupUnit,
} from "./setupRunnerMachine.ts";
import { setupCheckFirst, setupFitStopOf } from "./setupRunnerSaid.ts";
import type {
  SetupClaudeCredential,
  SetupEngine,
  SetupRunnerAct,
  SetupRunnerAt,
  SetupRunnerEnded,
  SetupRunnerNote,
  SetupRunnerRead,
  SetupRunnerStop,
} from "./setupRunnerSaid.ts";
import { setupHosted } from "./setupStanding.ts";
import { setupCommandLine, setupExcerpt, setupSayable } from "./setupText.ts";

export const setupMintLifetimeSecs = 300;

export const setupChatCheckWaitMs = 1_800_000;

export const setupActWaitMs: Readonly<Record<SetupRunnerAct, number>> = {
  Install: 300_000,
  ServerRemoved: 60_000,
  ServerAdded: 60_000,
  PluginMarketplaceAdd: 300_000,
  PluginMarketplaceUpdate: 300_000,
  PluginInstall: 300_000,
  PluginUpdate: 300_000,
  PluginEnable: 60_000,
  Register: 60_000,
  Check: 120_000,
  Service: 60_000,
  RegisterChat: 60_000,
  CheckChat: setupChatCheckWaitMs,
  ServiceChat: 60_000,
  Reload: 60_000,
  Start: 60_000,
  Restart: 60_000,
  ColimaStop: 120_000,
  ColimaStart: 600_000,
};

export const setupLivePollMs = 3_000;

export const setupServiceUpWaitMs =
  3 *
  Math.max(
    runnerPackages.linux.restartIntervalSecs,
    runnerPackages.darwin.restartIntervalSecs,
  ) *
  1_000;

export interface SetupRunnerSession {
  readonly site: string;
  readonly api: ApiPorts;
  readonly bearer: string;
  readonly workspaces: readonly AccessCallerTenant[];
  readonly login: string | undefined;
  readonly agreement: SetupAgreement;
}

export function setupRunnerAtNamed(
  at: SetupRunnerAt,
  session: SetupRunnerSession,
): SetupRunnerAt {
  const listed = session.workspaces.find(
    (held) => held.tenant === at.workspace,
  );
  return listed === undefined
    ? at
    : { ...at, workspaceName: listed.displayName };
}

export type SetupRunnerEntered =
  | { readonly entered: "In"; readonly session: SetupRunnerSession }
  | { readonly entered: "Out"; readonly report: SetupReport };

export type SetupRunnerAsked = Extract<
  SetupAsked,
  { readonly asked: "Runner" }
>;

export type SetupChatHostAsked = Extract<
  SetupAsked,
  { readonly asked: "ChatHost" }
>;

interface Run {
  readonly ports: SetupPorts;
  readonly platform: SetupPlatform;
  readonly offered: RunnerPackage;
  readonly installs: boolean;
  readonly tenant: string;
  readonly writes: readonly string[];
  readonly asked: "Runner" | "ChatHost";
  readonly waitSecs: number;
  readonly livePollMs: number;
  readonly places: SetupRunnerPlaces;
  readonly notes: SetupRunnerNote[];
  readonly secrets: string[];
  readonly enter: () => Promise<SetupRunnerEntered>;
  session: SetupRunnerSession;
}

interface ProjectRun extends Run {
  readonly partition: PartitionIdentity;
  readonly chatHost: boolean;
  readonly credential: SetupCredentialGiven | undefined;
}

type Halt =
  { readonly halt: SetupRunnerStop } | { readonly reported: SetupReport };

function halted(value: object | undefined): value is Halt {
  return value !== undefined && ("halt" in value || "reported" in value);
}

type Stopped = { readonly halt: SetupRunnerStop };

function halt(stop: SetupRunnerStop): Stopped {
  return { halt: stop };
}

export function setupChatHostWrites(tenant: string): readonly string[] {
  const route = nativeHttpRoutes.chatHostRegistrationTokens.replace(
    ":tenant",
    encodeURIComponent(tenant),
  );
  return [`POST ${route}`];
}

export function setupServeWrites(due: {
  readonly partition: PartitionIdentity;
}): readonly string[] {
  const route = nativeHttpRoutes.personalRunnerProject
    .replace(":tenant", encodeURIComponent(due.partition.tenant))
    .replace(":project", encodeURIComponent(due.partition.project));
  return [`PUT ${route}`];
}

export function setupRunnerWrites(
  partition: PartitionIdentity,
  chat: boolean,
): readonly string[] {
  const route = nativeHttpRoutes.personalRunnerRegistrationTokens.replace(
    ":tenant",
    encodeURIComponent(partition.tenant),
  );
  return [
    `POST ${route}`,
    ...setupServeWrites({ partition }),
    ...(chat ? setupChatHostWrites(partition.tenant) : []),
  ];
}

export function setupWritePorts(
  api: ApiPorts,
  bearer: string,
  agreement: SetupAgreement,
  writes: readonly string[],
): ApiPorts {
  const reads = setupReadPorts(api, bearer, agreement);
  const sent = setupAgreementFetch(api, agreement);
  return {
    ...reads,
    fetch: (url, init) =>
      writes.includes(`${init.method} ${url}`)
        ? sent(url, init)
        : reads.fetch(url, init),
  };
}

function setupRunnerReads(session: SetupRunnerSession): ApiPorts {
  return setupReadPorts(session.api, session.bearer, session.agreement);
}

function setupRunWrites(run: Run): (session: SetupRunnerSession) => ApiPorts {
  return (session) =>
    setupWritePorts(session.api, session.bearer, session.agreement, run.writes);
}

function setupSiteAgreed<T>(
  run: Run,
  answer: ApiResult<T>,
): ApiResult<T> | { readonly reported: SetupReport } {
  if (!run.session.agreement.asked) return answer;
  return {
    reported: { report: "Unagreed", site: run.session.site, asked: run.asked },
  };
}

async function setupSiteAsked<T>(
  run: Run,
  portsOf: (session: SetupRunnerSession) => ApiPorts,
  call: (ports: ApiPorts) => Promise<ApiResult<T>>,
): Promise<ApiResult<T> | { readonly reported: SetupReport }> {
  const first = await call(portsOf(run.session));
  if (first.outcome !== "Unauthenticated") return setupSiteAgreed(run, first);
  const again = await run.enter();
  if (again.entered === "Out") return { reported: again.report };
  run.session = again.session;
  run.secrets.push(again.session.bearer);
  return setupSiteAgreed(run, await call(portsOf(again.session)));
}

function setupUnread(
  read: SetupRunnerRead,
  got: Exclude<SetupRead<unknown>, { readonly read: "Got" }>,
): Halt {
  const outcome =
    got.read === "Refused"
      ? "Refused"
      : got.read === "Failed"
        ? got.outcome
        : "Cut";
  return halt({ stop: "Unread", read, outcome });
}

const setupWhole = (): boolean => true;

async function setupChatsAsked(
  run: ProjectRun,
): Promise<{ readonly chats: boolean } | Halt> {
  if (!run.chatHost) return { chats: false };
  const placement = await setupSiteAsked(run, setupRunnerReads, (ports) =>
    apiSessionPlacement(ports, run.partition),
  );
  if ("reported" in placement) return placement;
  const read = setupGot(
    placement,
    (answered) => answered.thread.route,
    setupWhole,
  );
  if (read.read !== "Got") return setupUnread("threads", read);
  return { chats: !setupHosted(read.value) };
}

async function setupProjectAsked(
  run: ProjectRun,
): Promise<{ readonly route: PlacementRoute } | Halt> {
  const work = await setupSiteAsked(run, setupRunnerReads, (ports) =>
    apiExecutionPlacement(ports, run.partition),
  );
  if ("reported" in work) return work;
  const read = setupGot(work, (answered) => answered.work.route, setupWhole);
  return read.read === "Got"
    ? { route: read.value }
    : setupUnread("work", read);
}

export function setupRoomStop(
  room: Exclude<SetupRunnerRoom, { readonly room: "Open" }>,
  offered: RunnerPackage,
): SetupRunnerStop {
  switch (room.room) {
    case "Serviceless":
      return { stop: "Serviceless", guide: offered.guideAddress };
    case "Engineless":
      return { stop: "Engineless", asked: room.asked, start: room.start };
    case "DockerBarred":
      return { stop: "DockerBarred", user: room.user, how: room.how };
  }
}

interface Machine {
  readonly engine: SetupEngine;
  readonly settings: Exclude<
    SetupSettingsRead,
    { readonly settings: "Unread" }
  >;
  readonly credential: SetupClaudeCredential;
  readonly probe: SetupPackageProbe;
  readonly offered: RunnerPackage;
  readonly least: string;
}

async function setupMachineProbed(
  run: Run,
  least: string,
): Promise<Machine | Halt> {
  const { ports, places, notes, offered } = run;
  const guide = offered.guideAddress;
  const settings = setupSettingsRead(ports, places);
  if (settings.settings === "Unread")
    return halt({ stop: "SettingsUnread", path: places.settings, guide });
  const named = settings.settings === "Read" ? settings : undefined;
  const room = await setupRunnerRoom(ports, named);
  if (room.room !== "Open") return halt(setupRoomStop(room, offered));
  notes.push({ note: "Engine", engine: room.engine });
  if (settings.settings === "Read")
    notes.push({ note: "Settings", path: places.settings });
  const credential: SetupClaudeCredential =
    settings.settings === "Read"
      ? settings.credential
      : setupCredentialUnset(ports, places);
  if (ports.disk.kind(credential.path) !== "File")
    return halt({ stop: "LoginMissing", credential, guide });
  notes.push({ note: "Login", credential });
  const probe = await setupPackageProbed(ports, places, least, offered);
  const usable =
    probe.found !== undefined && setupPackageCurrent(probe.found, least);
  if (!usable && !run.installs)
    return halt({
      stop: "Unpackaged",
      program: offered.program,
      found: probe.found,
      least,
    });
  if (!usable && probe.prefix === undefined) return halt({ stop: "Npmless" });
  return { engine: room.engine, settings, credential, probe, offered, least };
}

interface Exited {
  readonly out: string;
  readonly err: string;
}

type Acting = Pick<Run, "ports" | "secrets">;

type Packaging = Acting & Pick<Run, "places" | "notes">;

export async function setupActed(
  run: Acting,
  act: SetupRunnerAct,
  command: readonly string[],
): Promise<Exited | Stopped> {
  const waitMs = setupActWaitMs[act];
  const ended = await run.ports.process.run(
    command,
    waitMs,
    setupChildBytesMax,
  );
  const failed =
    act === "Register" || act === "RegisterChat"
      ? setupRegisterFailed(ended, waitMs)
      : setupChildFailed(ended, waitMs, run.secrets);
  if (failed !== undefined) return halt({ stop: "Act", act, failed });
  return ended.ended === "Exited" ? ended : { out: "", err: "" };
}

export async function setupActedStop(
  ports: SetupPorts,
  act: SetupRunnerAct,
  command: readonly string[],
): Promise<SetupRunnerStop | undefined> {
  const acted = await setupActed({ ports, secrets: [] }, act, command);
  return "halt" in acted ? acted.halt : undefined;
}

interface Packaged {
  readonly command: string;
  readonly installed: boolean;
}

async function setupPackageHad(
  run: Packaging,
  machine: Pick<Machine, "probe" | "offered" | "least">,
): Promise<Packaged | Stopped> {
  const { offered, least } = machine;
  const found = machine.probe.found;
  if (found !== undefined && setupPackageCurrent(found, least)) {
    run.notes.push({ note: "Package", ...found });
    return { command: found.command, installed: false };
  }
  if (found !== undefined)
    run.notes.push({ note: "Outdated", ...found, least });
  const acted = await setupActed(
    run,
    "Install",
    setupInstallCommand(run.places, machine.probe, offered),
  );
  if (halted(acted)) return acted;
  const after = (
    await setupPackageProbed(run.ports, run.places, least, offered)
  ).found;
  if (after === undefined || !setupPackageCurrent(after, least)) {
    const made = setupPackageInstalled(
      run.ports,
      run.places,
      machine.probe,
      offered,
    );
    return halt(
      made === undefined
        ? {
            stop: "Unseen",
            act: "Install",
            path: setupInstallCommandPath(run.places, machine.probe, offered),
          }
        : { stop: "Behind", ...made, least },
    );
  }
  const kept =
    found !== undefined &&
    found.command !== after.command &&
    run.ports.disk.kind(found.command) === "File"
      ? found
      : undefined;
  run.notes.push({ note: "Installed", ...after, kept });
  return { command: after.command, installed: true };
}

export async function setupPackageReady(
  ports: SetupPorts,
  places: SetupRunnerPlaces,
  notes: SetupRunnerNote[],
  least: string,
  offered: RunnerPackage,
): Promise<{ readonly command: string } | { readonly stop: SetupRunnerStop }> {
  const probe = await setupPackageProbed(ports, places, least, offered);
  const usable =
    probe.found !== undefined && setupPackageCurrent(probe.found, least);
  if (!usable && probe.prefix === undefined)
    return { stop: { stop: "Npmless" } };
  const packaged = await setupPackageHad(
    { ports, places, notes, secrets: [] },
    { probe, offered, least },
  );
  return "halt" in packaged ? { stop: packaged.halt } : packaged;
}

function setupSettingsHad(run: Run, machine: Machine): Halt | undefined {
  if (machine.settings.settings !== "Absent") return undefined;
  const path = run.places.settings;
  try {
    run.ports.disk.make(
      path,
      setupSettingsText(
        run.platform,
        machine.engine,
        setupCredentialUnset(run.ports, run.places),
      ),
    );
  } catch (failure: unknown) {
    if (!(failure instanceof SetupMachineError)) throw failure;
    return halt({ stop: "Unwritten", path });
  }
  run.notes.push({ note: "SettingsWritten", path, engine: machine.engine });
  return undefined;
}

async function setupChatSettingsHad(
  run: Run,
  machine: Machine,
  colima: ColimaHad,
): Promise<{ readonly written: boolean } | Halt> {
  const path = run.places.settings;
  const guide = run.offered.guideAddress;
  const held = setupSettingsHeld(run.ports, run.places);
  const chat = held === undefined ? undefined : setupSettingsChat(held);
  if (held === undefined || chat === undefined)
    return halt({ stop: "SettingsUnread", path, guide });
  if (chat.sessionsMax !== undefined) return { written: false };
  const engineMib = await setupEngineMemoryRead(run.ports, machine.engine);
  const inUseMib = setupInUseLarger(
    colima,
    await setupEngineInUseRead(run.ports, machine.engine),
  );
  const { sessionsMax, sessionMemoryMib } = setupChatSized(
    engineMib,
    inUseMib,
    chat,
  );
  try {
    run.ports.disk.replace(
      path,
      setupSettingsChatText(held, { sessionsMax, sessionMemoryMib }),
    );
  } catch (failure: unknown) {
    if (!(failure instanceof SetupMachineError)) throw failure;
    return halt({ stop: "Unwritten", path });
  }
  run.notes.push({
    note: "ChatSettingsWritten",
    path,
    sessionsMax,
    sessionMemoryMib,
  });
  return { written: true };
}

function setupInUseLarger(
  colima: ColimaHad,
  afterMib: number | undefined,
): number | undefined {
  if (!colima.restarted) return afterMib;
  const beforeMib = colima.inUseMib;
  return beforeMib === undefined || afterMib === undefined
    ? undefined
    : Math.max(beforeMib, afterMib);
}

interface Registered<File extends SetupFile> {
  readonly file: File;
  readonly fresh: boolean;
}

interface Enrolled extends Registered<SetupFile> {
  readonly client: string;
}

function setupTokenWhole(token: string): boolean {
  return setupSayable(token) && /^\S+$/u.test(token);
}

type Mint = (
  ports: ApiPorts,
  asked: { readonly lifetimeSecs: number },
) => Promise<ApiResult<WorkerPoolTokenResponse>>;

async function setupTokenHanded(
  run: Run,
  command: string,
  kind: RunnerKind,
  mint: Mint,
): Promise<Exited | Halt> {
  const lapseMins = Math.ceil(
    Math.max(runnerTokenLifetimeSecs, setupMintLifetimeSecs) / 60,
  );
  const asked = { lifetimeSecs: setupMintLifetimeSecs };
  const minted = await setupSiteAsked(run, setupRunWrites(run), (ports) =>
    mint(ports, asked),
  );
  if ("reported" in minted) return minted;
  const refused = (outcome: ApiFailure["outcome"]): Halt =>
    halt(
      kind === "Personal"
        ? { stop: "MintRefused", outcome, lapseMins }
        : { stop: "ChatMintRefused", outcome, lapseMins },
    );
  if (minted.outcome !== "Ok") return refused(minted.outcome);
  const token = minted.value.token;
  run.secrets.push(token);
  if (!setupTokenWhole(token)) return refused("Unreadable");
  return setupActed(
    run,
    kind === "Personal" ? "Register" : "RegisterChat",
    setupRegisterCommand(run.offered, command, run.session.site, token, kind),
  );
}

function setupFileSaid<File extends SetupFile>(
  acted: Exited,
  files: readonly File[],
): File | undefined {
  return (
    files.find((held) => acted.out.includes(`${held.path};`)) ??
    (files.length === 1 ? files[0] : undefined)
  );
}

async function setupPersonalRegistered(
  run: ProjectRun,
  command: string,
  held: SetupFile | undefined,
): Promise<Enrolled | Halt> {
  if (held !== undefined)
    run.notes.push({ note: "PersonalGone", path: held.path });
  const acted = await setupTokenHanded(
    run,
    command,
    "Personal",
    (ports, asked) => apiMintPersonalRunnerToken(ports, run.tenant, asked),
  );
  if (halted(acted)) return acted;
  const file = setupFileSaid(
    acted,
    setupPersonalFiles(run.ports, run.places, run.tenant),
  );
  if (file === undefined)
    return halt({ stop: "Unseen", act: "Register", path: run.places.pools });
  const client = setupFileClient(run.ports, file);
  if (client === undefined)
    return halt({ stop: "Unseen", act: "Register", path: file.path });
  run.notes.push({ note: "PersonalRegistered", path: file.path });
  return { file, client, fresh: true };
}

async function setupPersonalRead(
  run: Run,
): Promise<{ readonly personal: PersonalRunnerResponse | undefined } | Halt> {
  const personal = await setupSiteAsked(run, setupRunnerReads, (ports) =>
    apiPersonalRunner(ports, run.tenant),
  );
  if ("reported" in personal) return personal;
  if (personal.outcome === "Absent") return { personal: undefined };
  const read = setupGot(personal, (answered) => answered, setupWhole);
  return read.read === "Got"
    ? { personal: read.value }
    : setupUnread("personal", read);
}

type PersonalAsked =
  | {
      readonly asked: "Good";
      readonly file: SetupFile;
      readonly client: string;
    }
  | { readonly asked: "Register"; readonly held: SetupFile | undefined };

async function setupPersonalAsked(
  run: ProjectRun,
): Promise<PersonalAsked | Halt> {
  const held = setupPersonalFiles(run.ports, run.places, run.tenant);
  const [first] = held;
  if (first !== undefined) {
    const read = await setupPersonalRead(run);
    if (halted(read)) return read;
    const listed = new Set(read.personal?.runners.map((runner) => runner.id));
    for (const file of held) {
      const client = setupFileClient(run.ports, file);
      if (client !== undefined && listed.has(client))
        return { asked: "Good", file, client };
    }
  }
  const permitted = await setupPermitted(run, (people) => ({
    stop: "RunnerWithheld",
    people,
  }));
  if (halted(permitted)) return permitted;
  return { asked: "Register", held: first };
}

async function setupPersonalHad(
  run: ProjectRun,
  command: string,
  asked: PersonalAsked,
): Promise<Enrolled | Halt> {
  if (asked.asked === "Register")
    return setupPersonalRegistered(run, command, asked.held);
  const { file, client } = asked;
  run.notes.push({ note: "Personal", path: file.path });
  return { file, client, fresh: false };
}

async function setupChecked(
  run: Run,
  command: string,
  file: SetupFile,
  kind: RunnerKind,
): Promise<Halt | undefined> {
  const act = kind === "ChatHost" ? "CheckChat" : "Check";
  const waitMs = setupActWaitMs[act];
  const ended = await run.ports.process.run(
    setupRunnerCommands.check(command, file),
    waitMs,
    setupChildBytesMax,
  );
  const aside = ended.ended === "Exited" ? ended.err : "";
  const failed = setupChildFailed(ended, waitMs, run.secrets);
  const first =
    (failed === undefined ? undefined : setupCheckFirst(aside, "FAIL")) ??
    setupCheckFirst(aside, "warn");
  const line =
    first === undefined ? undefined : setupExcerpt(first.line, run.secrets);
  if (failed === undefined) {
    run.notes.push(
      kind === "ChatHost"
        ? { note: "ChatChecked", warned: line }
        : { note: "Checked", warned: line },
    );
    return undefined;
  }
  return first === undefined || line === undefined
    ? halt({ stop: "Act", act, failed })
    : halt({ stop: "CheckFailed", act, check: first.check, line });
}

interface Served {
  readonly unit: SetupUnit;
  readonly written: boolean;
}

async function setupServiceHad(
  run: Run,
  packaged: Packaged,
  file: SetupFile,
  kind: RunnerKind,
): Promise<Served | Halt> {
  const unit = setupUnitOf(run.platform, run.places, file);
  const chat = kind === "ChatHost";
  const there = (): boolean => run.ports.disk.kind(unit.path) === "File";
  const held = there();
  const before = setupUnitText(run.ports, unit);
  const act = chat ? "ServiceChat" : "Service";
  const acted = await setupActed(
    run,
    act,
    setupRunnerCommands.service(run.platform, packaged.command, file),
  );
  if ("halt" in acted && acted.halt.stop === "Act" && held) {
    const { failed } = acted.halt;
    if (failed.how === "Exit")
      return halt({ stop: "ServiceRefused", act, path: unit.path, failed });
  }
  if (halted(acted)) return acted;
  if (!there()) return halt({ stop: "Unseen", act, path: unit.path });
  const written =
    before === undefined || setupUnitText(run.ports, unit) !== before;
  run.notes.push(
    written
      ? { note: chat ? "ChatUnitWritten" : "UnitWritten", unit: unit.name }
      : { note: chat ? "ChatUnit" : "Unit", unit: unit.name },
  );
  return { unit, written };
}

async function setupLingerHad(run: Run): Promise<Halt | undefined> {
  if (run.platform === "darwin") return undefined;
  const before = await setupLingerRead(run.ports);
  if (before === "Yes") {
    run.notes.push({ note: "Linger" });
    return undefined;
  }
  const waitMs = setupActWaitMs.Start;
  const failed = setupChildFailed(
    await run.ports.process.run(
      setupLingerCommand(run.ports),
      waitMs,
      setupChildBytesMax,
    ),
    waitMs,
    run.secrets,
  );
  if (failed !== undefined || (await setupLingerRead(run.ports)) === "No")
    return halt({
      stop: "LingerAsks",
      command: setupCommandLine(setupLingerByHand),
      excerpt: failed?.how === "Exit" ? failed.excerpt : "",
    });
  run.notes.push({ note: "LingerOn", read: before === "No" });
  return undefined;
}

async function setupStarted(
  run: Run,
  served: Served,
  changed: boolean,
): Promise<Halt | undefined> {
  if (run.platform === "darwin") return setupAgentStarted(run, served, changed);
  const { unit } = served;
  const enabled = await setupUnitIs(run.ports, "is-enabled", unit);
  const active = await setupUnitIs(run.ports, "is-active", unit);
  if (enabled.is && active.is && !changed) {
    run.notes.push({ note: "Running", unit: unit.name });
    return undefined;
  }
  const reloaded = await setupActed(run, "Reload", setupRunnerCommands.reload);
  if (halted(reloaded)) return reloaded;
  if (active.is && changed) {
    const again = await setupActed(
      run,
      "Restart",
      setupRunnerCommands.restart(unit),
    );
    if (halted(again)) return again;
    run.notes.push({ note: "Restarted", unit: unit.name });
  }
  if (!enabled.is || !active.is) {
    const begun = await setupActed(
      run,
      "Start",
      setupRunnerCommands.start(unit),
    );
    if (halted(begun)) return begun;
    run.notes.push({
      note: active.is ? "Enabled" : "Started",
      unit: unit.name,
    });
  }
  return setupInactive(run, unit);
}

async function setupAgentStarted(
  run: Run,
  served: Served,
  changed: boolean,
): Promise<Halt | undefined> {
  const { unit, written } = served;
  const domain = await setupAgentDomain(run.ports);
  const before = await setupAgentIs(run.ports, domain, unit);
  if (before.is && !changed) {
    run.notes.push({ note: "Running", unit: unit.name });
    return undefined;
  }
  if (before.is && !written) {
    const again = await setupActed(
      run,
      "Restart",
      setupRunnerCommands.kick(domain, unit),
    );
    if (halted(again)) return again;
    run.notes.push({ note: "Restarted", unit: unit.name });
    return setupInactive(run, unit);
  }
  await run.ports.process.run(
    setupRunnerCommands.unload(domain, unit),
    setupActWaitMs.Start,
    setupChildBytesMax,
  );
  const begun = await setupActed(
    run,
    "Start",
    setupRunnerCommands.load(domain, unit),
  );
  if (halted(begun)) return begun;
  run.notes.push({
    note: before.is ? "Restarted" : "Started",
    unit: unit.name,
  });
  return setupInactive(run, unit);
}

async function setupRunning(
  run: Run,
  unit: SetupUnit,
): Promise<SetupServiceIs> {
  if (run.platform === "linux") return setupUnitShown(run.ports, unit);
  const domain = await setupAgentDomain(run.ports);
  return setupAgentIs(run.ports, domain, unit);
}

async function setupInactive(
  run: Run,
  unit: SetupUnit,
): Promise<Halt | undefined> {
  const beganMs = run.ports.nowMs();
  const endsAtMs =
    beganMs + Math.min(setupServiceUpWaitMs, run.waitSecs * 1_000);
  for (;;) {
    const now = await setupRunning(run, unit);
    if (now.is) return undefined;
    const atMs = run.ports.nowMs();
    if (atMs >= endsAtMs)
      return halt(
        setupInactiveStop(run, unit, now, {
          waited: "Started",
          waitedSecs: Math.round((atMs - beganMs) / 1_000),
        }),
      );
    await run.ports.sleepMs(Math.min(run.livePollMs, endsAtMs - atMs));
  }
}

function setupInactiveStop(
  run: Run,
  unit: SetupUnit,
  now: SetupServiceIs,
  waited: Pick<
    Extract<SetupRunnerStop, { readonly stop: "Inactive" }>,
    "waited" | "waitedSecs"
  >,
): SetupRunnerStop {
  return {
    stop: "Inactive",
    unit: unit.name,
    platform: run.platform,
    state: now.said,
    exit: now.exit,
    ...waited,
  };
}

type SetupLook<Seen, Unseen> =
  { readonly seen: Seen } | { readonly unseen: Unseen } | Halt;

async function setupWaited<Seen extends object, Unseen>(
  run: Run,
  unit: SetupUnit,
  look: () => Promise<SetupLook<Seen, Unseen>>,
  unseen: (last: Unseen, pid: number | undefined) => SetupRunnerStop,
): Promise<Seen | Halt> {
  const endsAtMs = run.ports.nowMs() + run.waitSecs * 1_000;
  for (;;) {
    const looked = await look();
    if (halted(looked)) return looked;
    if ("seen" in looked) return looked.seen;
    if (run.ports.nowMs() >= endsAtMs) {
      const now = await setupRunning(run, unit);
      return halt(
        now.is
          ? unseen(looked.unseen, now.pid)
          : setupInactiveStop(run, unit, now, {
              waited: "Live",
              waitedSecs: run.waitSecs,
            }),
      );
    }
    await run.ports.sleepMs(run.livePollMs);
  }
}

async function setupPersonalLooked(
  run: ProjectRun,
  client: string,
): Promise<SetupLook<{ readonly listed: true }, { readonly listed: boolean }>> {
  const read = await setupPersonalRead(run);
  if (halted(read)) return read;
  const runner = read.personal?.runners.find((each) => each.id === client);
  const given =
    read.personal?.projects.some(
      (each) => each.project === run.partition.project,
    ) === true;
  return runner?.live === true && given
    ? { seen: { listed: true } }
    : { unseen: { listed: runner !== undefined } };
}

async function setupServed(run: ProjectRun): Promise<Halt | undefined> {
  const read = await setupPersonalRead(run);
  if (halted(read)) return read;
  const given =
    read.personal?.projects.some(
      (each) => each.project === run.partition.project,
    ) === true;
  if (!given) {
    const written = await setupSiteAsked(run, setupRunWrites(run), (ports) =>
      apiPersonalRunnerServes(ports, run.partition, true),
    );
    if ("reported" in written) return written;
    if (written.outcome !== "Ok")
      return halt({ stop: "ServeRefused", outcome: written.outcome });
  }
  run.notes.push({ note: "Given", now: !given });
  return undefined;
}

async function setupMachineShared(
  run: Run,
  machine: Machine,
): Promise<Packaged | Halt> {
  const packaged = await setupPackageHad(run, machine);
  if (halted(packaged)) return packaged;
  return setupSettingsHad(run, machine) ?? packaged;
}

async function setupPersonalDone(
  run: ProjectRun,
  packaged: Packaged,
  asked: PersonalAsked,
): Promise<{ readonly unit: SetupUnit; readonly client: string } | Halt> {
  const enrolled = await setupPersonalHad(run, packaged.command, asked);
  if (halted(enrolled)) return enrolled;
  const checked = await setupChecked(
    run,
    packaged.command,
    enrolled.file,
    "Personal",
  );
  if (halted(checked)) return checked;
  const served = await setupServiceHad(
    run,
    packaged,
    enrolled.file,
    "Personal",
  );
  if (halted(served)) return served;
  const lingering = await setupLingerHad(run);
  if (halted(lingering)) return lingering;
  const changed = enrolled.fresh || packaged.installed || served.written;
  const started = await setupStarted(run, served, changed);
  if (halted(started)) return started;
  return { unit: served.unit, client: enrolled.client };
}

async function setupChatHad(
  run: Run,
): Promise<{ readonly had: ChatHostResponse | undefined } | Halt> {
  const host = await setupSiteAsked(run, setupRunnerReads, (ports) =>
    apiChatHost(ports, run.tenant),
  );
  if ("reported" in host) return host;
  if (host.outcome === "Absent") return { had: undefined };
  const read = setupGot(host, (answered) => answered, setupWhole);
  return read.read === "Got" ? { had: read.value } : setupUnread("chat", read);
}

async function setupPermitted(
  run: Run,
  withheld: (people: string) => SetupRunnerStop,
): Promise<Halt | undefined> {
  const permit = await setupSiteAsked(run, setupRunnerReads, (ports) =>
    apiPersonalRunnerPermit(ports, run.tenant),
  );
  if ("reported" in permit) return permit;
  const read = setupGot(permit, (answered) => answered.granted, setupWhole);
  if (read.read !== "Got") return setupUnread("permit", read);
  if (read.value) return undefined;
  const people = settingsRoutes.workspace.people.replace(
    "$tenant",
    encodeURIComponent(run.tenant),
  );
  return halt(withheld(`${run.session.site}${people}`));
}

function setupChatGood(
  run: Run,
  had: ChatHostResponse | undefined,
  held: readonly SetupFile[],
): Enrolled | undefined {
  if (had === undefined) return undefined;
  const file = held.find((each) => setupFileClient(run.ports, each) === had.id);
  return file === undefined
    ? undefined
    : { file, client: had.id, fresh: false };
}

function setupMyRunnersPage(run: Run): string {
  const page = settingsRoutes.workspace.myRunner.replace(
    "$tenant",
    encodeURIComponent(run.tenant),
  );
  return `${run.session.site}${page}`;
}

async function setupChatRegistered(
  run: Run,
  command: string,
  held: SetupFile | undefined,
  of: ChatOf,
  replaced: string | undefined,
): Promise<Enrolled | Halt> {
  if (held !== undefined)
    run.notes.push({ note: "ChatHostGone", path: held.path });
  const work =
    of.of === "ChatHost" ? undefined : of.pooled ? "Runner" : "Cluster";
  const permitted = await setupPermitted(run, (people) => ({
    stop: "PermitWithheld",
    people,
    work,
  }));
  if (halted(permitted)) return permitted;
  const acted = await setupTokenHanded(
    run,
    command,
    "ChatHost",
    (ports, asked) => apiMintChatHostToken(ports, run.tenant, asked),
  );
  if (halted(acted)) return acted;
  const file = setupFileSaid(
    acted,
    setupChatFiles(run.ports, run.places, run.tenant),
  );
  if (file === undefined)
    return halt({
      stop: "Unseen",
      act: "RegisterChat",
      path: run.places.pools,
    });
  const client = setupFileClient(run.ports, file);
  if (client === undefined)
    return halt({ stop: "Unseen", act: "RegisterChat", path: file.path });
  run.notes.push(
    replaced === undefined
      ? { note: "ChatHostRegistered", path: file.path }
      : { note: "ChatHostReplaced", path: file.path, short: replaced },
  );
  return { file, client, fresh: true };
}

async function setupServicesAt(run: Run): Promise<SetupServicesAt> {
  return run.platform === "darwin"
    ? { platform: "darwin", domain: await setupAgentDomain(run.ports) }
    : { platform: "linux" };
}

async function setupChatLogin(
  run: Run,
  credential: SetupClaudeCredential,
): Promise<Halt | undefined> {
  const cut = credential.path.lastIndexOf("/");
  const directory = cut === 0 ? "/" : credential.path.slice(0, cut);
  const names = run.ports.disk.names(directory);
  const alone =
    names.length === 1 && names[0] === credential.path.slice(cut + 1);
  const linked = run.ports.disk.linked(credential.path);
  if (alone && !linked) return undefined;
  return halt({
    stop: "ChatLogin",
    how: linked ? "Linked" : "Shared",
    credential,
    settings: run.places.settings,
    login: run.places.login,
    restart: setupRestartAll(run.places, await setupServicesAt(run)),
  });
}

async function setupChatLooked(
  run: Run,
  client: string,
): Promise<SetupLook<ChatHostResponse, undefined>> {
  const host = await setupChatHad(run);
  if (halted(host)) return host;
  const { had } = host;
  return had?.id === client && had.live ? { seen: had } : { unseen: undefined };
}

type ChatOf =
  | { readonly of: "Runner"; readonly pooled: boolean }
  | { readonly of: "ChatHost"; readonly replace: string | undefined };

function setupChatElsewhere(
  run: Run,
  had: ChatHostResponse,
  of: ChatOf,
): SetupRunnerEnded | Halt | undefined {
  if (of.of === "Runner") {
    if (!had.live)
      return halt({
        stop: "ChatHostOffline",
        runners: setupMyRunnersPage(run),
      });
    run.notes.push({ note: "ChatHostElsewhere" });
    return { ended: "Live" };
  }
  const short = myRunnerShort(had.id);
  if (of.replace === short) return undefined;
  return halt({
    stop: of.replace === undefined ? "ChatHostHeld" : "ReplaceMismatched",
    short,
    live: had.live,
  });
}

async function setupChatWalked(
  run: Run,
  machine: Machine,
  packaged: Packaged,
  of: ChatOf & { readonly colima: ColimaHad },
  host: { readonly had: ChatHostResponse | undefined },
): Promise<SetupRunnerEnded | Halt> {
  const { colima } = of;
  const held = setupChatFiles(run.ports, run.places, run.tenant);
  const good = setupChatGood(run, host.had, held);
  const elsewhere =
    good === undefined && host.had !== undefined ? host.had : undefined;
  if (good !== undefined)
    run.notes.push({ note: "ChatHost", path: good.file.path });
  else if (elsewhere !== undefined) {
    const kept = setupChatElsewhere(run, elsewhere, of);
    if (kept !== undefined) return kept;
  }
  const shared = await setupChatLogin(run, machine.credential);
  if (halted(shared)) return shared;
  const sized = await setupChatSettingsHad(run, machine, colima);
  if (halted(sized)) return sized;
  const replaced =
    elsewhere === undefined ? undefined : myRunnerShort(elsewhere.id);
  const hosting =
    good ??
    (await setupChatRegistered(run, packaged.command, held[0], of, replaced));
  if (halted(hosting)) return hosting;
  const checked = await setupChecked(
    run,
    packaged.command,
    hosting.file,
    "ChatHost",
  );
  if (halted(checked)) return checked;
  const served = await setupServiceHad(run, packaged, hosting.file, "ChatHost");
  if (halted(served)) return served;
  const pooled = of.of === "Runner" && of.pooled;
  const lingering = pooled ? undefined : await setupLingerHad(run);
  if (halted(lingering)) return lingering;
  const changed =
    hosting.fresh || packaged.installed || served.written || sized.written;
  const started = await setupStarted(run, served, changed);
  if (halted(started)) return started;
  const seen = await setupWaited(
    run,
    served.unit,
    () => setupChatLooked(run, hosting.client),
    () => ({ stop: "ChatHostNotLive", waitedSecs: run.waitSecs }),
  );
  if (halted(seen)) return seen;
  run.notes.push({ note: "ChatHostLive" });
  return { ended: "Live" };
}

async function setupChatAlone(
  run: Run,
  of: ChatOf,
): Promise<SetupRunnerEnded | Halt> {
  const host = await setupChatHad(run);
  if (halted(host)) return host;
  const machine = await setupMachineProbed(
    run,
    setupPackageLeasts[run.platform].chat,
  );
  if (halted(machine)) return machine;
  const packaged = await setupMachineShared(run, machine);
  if (halted(packaged)) return packaged;
  return setupChatWalked(
    run,
    machine,
    packaged,
    { ...of, colima: { restarted: false } },
    host,
  );
}

async function setupHostedWalked(
  run: Run,
  chats: boolean,
): Promise<SetupRunnerEnded | Halt> {
  if (!chats) return { ended: "Hosted" };
  run.notes.push({ note: "Hosted" });
  return setupChatAlone(run, { of: "Runner", pooled: false });
}

type ColimaHad =
  | { readonly restarted: false }
  | { readonly restarted: true; readonly inUseMib: number | undefined };

async function setupColimaHad(run: Run): Promise<Halt | ColimaHad> {
  const unchanged = { restarted: false } as const;
  if (run.platform !== "darwin") return unchanged;
  const { fit } = await setupFitRead(run.ports, "docker");
  const told = setupFitStopOf(fit);
  if (told !== undefined) return halt(told);
  if (fit.fit !== "Colima") return unchanged;
  const had: ColimaHad =
    fit.vm === "Running"
      ? {
          restarted: true,
          inUseMib: await setupEngineInUseRead(run.ports, "docker"),
        }
      : unchanged;
  for (const command of fit.commands) {
    const act = command[1] === "stop" ? "ColimaStop" : "ColimaStart";
    const acted = await setupActed(run, act, command);
    if (halted(acted)) return acted;
    run.notes.push({ note: "ColimaRan", command: setupCommandLine(command) });
  }
  const after = await setupFitRead(run.ports, "docker");
  const colima = after.mac?.colima;
  const vm = colima?.colima === "Vm" ? colima.vm : undefined;
  run.notes.push({
    note: "ColimaVm",
    memoryMib: vm?.memoryMib,
    amd64: vm?.amd64,
  });
  const still = setupFitStopOf(after.fit);
  if (still !== undefined) return halt(still);
  return after.fit.fit === "Colima"
    ? halt({
        stop: "ColimaShort",
        memoryMib: vm?.memoryMib,
        amd64: vm?.amd64,
      })
    : had;
}

function setupCredentialPlaced(
  run: ProjectRun,
  given: SetupCredentialGiven,
): SetupRunnerEnded | Halt {
  const { ports, places, notes, offered } = run;
  const guide = offered.guideAddress;
  const settings = setupSettingsRead(ports, places);
  if (settings.settings === "Unread")
    return halt({ stop: "SettingsUnread", path: places.settings, guide });
  const held: SetupClaudeCredential =
    settings.settings === "Read"
      ? settings.credential
      : setupCredentialUnset(ports, places);
  if (ports.disk.kind(held.path) === "File") {
    notes.push({ note: "Login", credential: held });
    return { ended: "Credentialed" };
  }
  if (settings.settings === "Read")
    return halt({ stop: "LoginMissing", credential: held, guide });
  const path = setupCredentialPath(ports.surroundings, given.path);
  const read = setupCredentialRead(ports, { kind: given.kind, path });
  if (read.read === "Refused")
    return halt({ stop: "CredentialRefused", kind: given.kind, why: read.why });
  run.secrets.push(read.text.trim());
  const credential = {
    kind: given.kind,
    path: given.kind === "Subscription" ? places.login : places.apiKey,
  };
  const put = setupCredentialPut(run, credential.path, read.text);
  if (halted(put)) return put;
  notes.push({ note: "CredentialPlaced", credential });
  return { ended: "Credentialed" };
}

function setupCredentialPut(
  run: Run,
  path: string,
  text: string,
): Halt | undefined {
  try {
    run.ports.disk.make(path, text);
  } catch (failure: unknown) {
    if (!(failure instanceof SetupMachineError)) throw failure;
    return halt({ stop: "Unwritten", path });
  }
  return undefined;
}

async function setupWalked(run: ProjectRun): Promise<SetupRunnerEnded | Halt> {
  const project = await setupProjectAsked(run);
  if (halted(project)) return project;
  const asked = await setupChatsAsked(run);
  if (halted(asked)) return asked;
  const { chats } = asked;
  if (setupHosted(project.route)) return setupHostedWalked(run, chats);
  const personal = await setupPersonalAsked(run);
  if (halted(personal)) return personal;
  if (run.credential !== undefined)
    return setupCredentialPlaced(run, run.credential);
  const colima = await setupColimaHad(run);
  if (halted(colima)) return colima;
  const leasts = setupPackageLeasts[run.platform];
  const machine = await setupMachineProbed(
    run,
    chats ? leasts.chat : leasts.runner,
  );
  if (halted(machine)) return machine;
  const packaged = await setupMachineShared(run, machine);
  if (halted(packaged)) return packaged;
  const done = await setupPersonalDone(run, packaged, personal);
  if (halted(done)) return done;
  const served = await setupServed(run);
  if (halted(served)) return served;
  const seen = await setupWaited(
    run,
    done.unit,
    () => setupPersonalLooked(run, done.client),
    (last, pid) => ({
      stop: "NotLive",
      waitedSecs: run.waitSecs,
      registered: last.listed,
      pid,
    }),
  );
  if (halted(seen)) return seen;
  run.notes.push({ note: "ProjectLive" });
  if (!chats) return { ended: "Live" };
  const host = await setupChatHad(run);
  if (halted(host)) return host;
  return setupChatWalked(
    run,
    machine,
    packaged,
    { of: "Runner", pooled: true, colima },
    host,
  );
}

function setupRunMade(
  ports: SetupPorts,
  installs: boolean,
  tenant: string,
  writes: readonly string[],
  asked: { readonly asked: "Runner" | "ChatHost"; readonly waitSecs: number },
  livePollMs: number,
  enter: () => Promise<SetupRunnerEntered>,
  session: SetupRunnerSession,
): Run {
  const platform = setupPlatformOf(ports.surroundings);
  return {
    ports,
    platform,
    offered: runnerPackages[platform],
    installs,
    tenant,
    writes,
    asked: asked.asked,
    waitSecs: asked.waitSecs,
    livePollMs,
    places: setupRunnerPlaces(ports.surroundings),
    notes: [],
    secrets: [session.bearer],
    enter,
    session,
  };
}

function setupRunSaid(
  at: SetupRunnerAt,
  session: Pick<SetupRunnerSession, "site" | "login">,
  notes: readonly SetupRunnerNote[],
  ended: SetupRunnerEnded,
): SetupReport {
  const { site, login } = session;
  return { report: "Runner", site, login, ...at, notes, ended };
}

function setupRunReported(
  run: Run,
  at: SetupRunnerAt,
  ended: SetupRunnerEnded | Halt,
): SetupReport {
  if ("reported" in ended)
    return {
      report: "RunnerOut",
      ...at,
      notes: run.notes,
      out: ended.reported,
    };
  return setupRunSaid(
    at,
    run.session,
    run.notes,
    "halt" in ended ? { ended: "Stopped", stop: ended.halt } : ended,
  );
}

function setupDoneNoted(
  run: Run,
  ended: SetupRunnerEnded | Halt,
): SetupRunnerEnded | Halt {
  if (run.platform === "darwin" && !halted(ended) && ended.ended === "Live")
    run.notes.push({
      note: "Colima",
      start: setupCommandLine(setupColimaAtLogin),
    });
  return ended;
}

export async function setupRunner(
  ports: SetupPorts,
  asked: SetupRunnerAsked,
  enter: () => Promise<SetupRunnerEntered>,
  livePollMs: number,
): Promise<SetupReport> {
  const { workspace, project } = asked;
  const unnamed: SetupRunnerAt = { workspace, project };
  const entered = await enter();
  if (entered.entered === "Out") return entered.report;
  const at = setupRunnerAtNamed(unnamed, entered.session);
  const partition = { tenant: workspace, project };
  const chatHost = asked.chatHost === "yes";
  const run: ProjectRun = {
    ...setupRunMade(
      ports,
      false,
      workspace,
      setupRunnerWrites(partition, chatHost),
      asked,
      livePollMs,
      enter,
      entered.session,
    ),
    partition,
    chatHost,
    credential: asked.credential,
  };
  return setupRunReported(run, at, setupDoneNoted(run, await setupWalked(run)));
}

export async function setupChatHost(
  ports: SetupPorts,
  asked: SetupChatHostAsked,
  enter: () => Promise<SetupRunnerEntered>,
  livePollMs: number,
): Promise<SetupReport> {
  const { workspace } = asked;
  const unnamed: SetupRunnerAt = { workspace, project: undefined };
  const entered = await enter();
  if (entered.entered === "Out") return entered.report;
  const at = setupRunnerAtNamed(unnamed, entered.session);
  const run = setupRunMade(
    ports,
    true,
    workspace,
    setupChatHostWrites(workspace),
    asked,
    livePollMs,
    enter,
    entered.session,
  );
  const of: ChatOf = { of: "ChatHost", replace: asked.replace };
  return setupRunReported(
    run,
    at,
    setupDoneNoted(run, await setupChatAlone(run, of)),
  );
}
