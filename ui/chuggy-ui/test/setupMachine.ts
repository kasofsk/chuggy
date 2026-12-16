import { copyTextEn } from "../app/copy/catalog.ts";
import type { ApiFetchInit } from "../app/core/apiRequest.ts";
import type {
  FetchJsonInit,
  FetchJsonResponse,
} from "../app/core/sessionHolder.ts";
import { setupPacing } from "../app/core/setupPacing.ts";
import type { SetupPacing } from "../app/core/setupPacing.ts";
import { SetupMachineError, setupFiles } from "../app/core/setupPorts.ts";
import type {
  SetupAnswered,
  SetupFile,
  SetupHeard,
  SetupLaunched,
  SetupPorts,
} from "../app/core/setupPorts.ts";
import type { SetupReport } from "../app/core/setupReport.ts";
import { setupRun } from "../app/core/setupRun.ts";
import {
  boxDisk,
  boxEngineContainers,
  boxEngineInfo,
  boxMacRead,
  boxFolder,
  boxHome,
  boxRan,
  boxServing,
  runnerBox,
} from "./setupRunnerBox.ts";
import type { RunnerBox } from "./setupRunnerBox.ts";
import {
  signInStoreAccessName,
  signInStoreEndedName,
  signInStoreFileName,
  signInStoreText,
  signInStoreTokenRead,
} from "../../../src/contract/signInStore.ts";
import { agreementRequiredCode } from "../../../src/contract/rosters.ts";
import { setupSiteAnswered, setupSiteAt } from "./setupSite.ts";
import type { SetupSite, SetupSiteProject } from "./setupSite.ts";

export const machineSite = "https://chuggy.example";
export const machineIssuer = "https://auth.example";
export const machineAudience = "https://chuggy.example/api";
export const machineScript = `${boxHome}/chuggy-setup.mjs`;
export const machineDirectory = "~/.config/chuggy/sign-ins";
export const machineStore = `${boxHome}/.config/chuggy/sign-ins`;
export const machineKept = `${boxHome}/.chuggy-setup`;
export const machineFolder = boxFolder;
export const machineStoreSwept = "sign-ins";
export const machineUser = "1000";

export const machineTokenAddress = `${machineIssuer}/oauth2/token`;
export const machineRevokeAddress = `${machineIssuer}/oauth2/revoke`;
const tokenAddress = machineTokenAddress;
const authorizeAddress = `${machineIssuer}/oauth2/auth`;

export type Answering = "Answers" | "Refuses" | "Fails" | "Garbles" | "Silent";

export type Spawning = "Runs" | "Dies" | "Mute" | "Unstarted";

interface Timer {
  readonly atMs: number;
  readonly fire: () => void;
}

export interface SetupMachine {
  readonly files: Map<SetupFile, string>;
  readonly store: Map<string, string>;
  lock: string | undefined;
  readonly swept: string[];
  sweeps: (turn: number) => boolean;
  readonly reserved: string[];
  room: (turn: number) => boolean;
  takes: (file: string) => boolean;
  nowMs: number;
  site: Answering;
  discovery: Answering;
  token: Answering;
  api: Answering;
  renewable: boolean;
  accessSecs: number;
  admits: boolean;
  answering: () => void;
  drops: boolean;
  refuses: (sent: string) => MachineRefusal | undefined;
  world: SetupSite;
  remote: string | undefined;
  top: string | undefined;
  history?: string | undefined;
  browser: string | undefined;
  platform: string;
  user: string | undefined;
  configHome: string | undefined;
  readonly box: RunnerBox;
  spawning: Spawning;
  closing: () => Promise<void>;
  digest: (message: Uint8Array) => Uint8Array;
  draws: (count: number, turn: number) => Uint8Array;
  opener: SetupLaunched;
  opened: (address: string) => Promise<void>;
  readonly asked: string[];
  readonly bodies: string[];
  readonly sent: string[];
  readonly locked: string[];
  readonly ran: (readonly string[])[];
  readonly ranWaitMs: number[];
  readonly detached: (readonly string[])[];
  readonly launched: (readonly string[])[];
  readonly alive: Set<number>;
  readonly issued: string[];
  readonly revoked: string[];
  readonly live: () => string | undefined;
  readonly lapse: () => void;
  pacing: SetupPacing;
  aliveAskMs: number;
  readonly command: (argv: readonly string[]) => Promise<SetupReport>;
  readonly ports: () => SetupPorts;
  readonly advance: (ms: number) => Promise<void>;
  readonly listening: () => number | undefined;
  readonly browse: (address: string, method?: string) => Promise<SetupAnswered>;
  readonly authorized: (address: string, allowed: boolean) => string;
  readonly person: (allowed?: boolean) => Promise<SetupAnswered>;
}

function json(status: number, body: unknown): FetchJsonResponse {
  return {
    ok: status >= 200 && status < 300,
    status,
    text: () => Promise.resolve(JSON.stringify(body)),
  };
}

const machineStepsMax = 20_000;

function turn(): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, 0);
  });
}

interface Issuer {
  readonly codes: Map<string, string>;
  readonly issued: string[];
  live: string | undefined;
  minted: number;
  readonly access: Set<string>;
}

function issuerTokens(
  machine: SetupMachine,
  issuer: Issuer,
  renewable: boolean,
): FetchJsonResponse {
  issuer.minted += 1;
  const access = `access-${String(issuer.minted)}`;
  issuer.access.add(access);
  const expires_in = machine.accessSecs;
  if (!renewable) return json(200, { access_token: access, expires_in });
  const renewal = `renewal-${String(issuer.minted)}`;
  issuer.live = renewal;
  machine.issued.push(renewal);
  return json(200, {
    access_token: access,
    refresh_token: renewal,
    expires_in,
  });
}

function issuerAnswered(
  machine: SetupMachine,
  issuer: Issuer,
  body: string,
): FetchJsonResponse {
  const form = new URLSearchParams(body);
  if (form.get("client_id") !== "chuggy-setup")
    return json(401, { error: "invalid_client" });
  if (form.get("grant_type") === "authorization_code") {
    const code = form.get("code") ?? "";
    const redirect = issuer.codes.get(code);
    issuer.codes.delete(code);
    return redirect !== undefined && redirect === form.get("redirect_uri")
      ? issuerTokens(machine, issuer, machine.renewable)
      : json(400, { error: "invalid_grant" });
  }
  if (form.get("refresh_token") !== issuer.live) {
    issuer.live = undefined;
    issuer.access.clear();
    return json(400, { error: "invalid_grant" });
  }
  return issuerTokens(machine, issuer, true);
}

function fetchJson(
  machine: SetupMachine,
  issuer: Issuer,
  url: string,
  init: FetchJsonInit,
): Promise<FetchJsonResponse> {
  machine.asked.push(url);
  if (init.body !== undefined) machine.bodies.push(init.body);
  const configuration = url.endsWith("/config.json");
  const granting = url === tokenAddress || url === machineRevokeAddress;
  const answering = configuration
    ? machine.site
    : granting
      ? machine.token
      : machine.discovery;
  if (answering === "Silent")
    return Promise.reject(new Error("no route to host"));
  if (answering === "Refuses")
    return Promise.resolve(json(granting ? 400 : 404, {}));
  if (answering === "Fails") return Promise.resolve(json(500, {}));
  if (answering === "Garbles") return Promise.resolve(json(200, {}));
  if (configuration)
    return Promise.resolve(
      json(200, {
        issuer: `${machineIssuer}/`,
        clientId: "chuggy-web",
        audience: machineAudience,
        redirectUri: `${machineSite}/auth/callback`,
        scopes: ["openid", "offline_access", "profile"],
      }),
    );
  if (url === tokenAddress)
    return Promise.resolve(issuerAnswered(machine, issuer, init.body ?? ""));
  if (url === machineRevokeAddress) {
    machine.revoked.push(new URLSearchParams(init.body).get("token") ?? "");
    return Promise.resolve(json(200, {}));
  }
  return Promise.resolve(
    json(200, {
      issuer: machineIssuer,
      authorization_endpoint: authorizeAddress,
      token_endpoint: tokenAddress,
      revocation_endpoint: machineRevokeAddress,
    }),
  );
}

const machineAccessPrefix = "/access/v1/";

export interface MachineRefusal {
  readonly status: number;
  readonly text: string;
}

export const machineUnagreed: MachineRefusal = {
  status: 403,
  text: JSON.stringify({
    error: {
      code: agreementRequiredCode,
      message: "machine-unagreed-message",
    },
  }),
};

const unreached = { status: 401, body: {} } as const;

function apiFetch(
  machine: SetupMachine,
  issuer: Issuer,
  url: string,
  init: ApiFetchInit,
): Promise<Response> {
  machine.asked.push(url);
  machine.sent.push(`${init.method} ${url}`);
  if (machine.lock !== undefined) machine.locked.push(url);
  machine.answering();
  const body = typeof init.body === "string" ? init.body : undefined;
  const bearer = (init.headers["authorization"] ?? "").replace("Bearer ", "");
  const admitted = machine.admits && issuer.access.has(bearer);
  const path = url.startsWith(`${machineSite}/`)
    ? url.slice(machineSite.length)
    : undefined;
  const refusal =
    admitted && path !== undefined && !path.startsWith(machineAccessPrefix)
      ? machine.refuses(`${init.method} ${path}`)
      : undefined;
  const reaches =
    refusal === undefined &&
    (init.method === "GET" || (admitted && machine.api === "Answers"));
  const answer = !url.startsWith(`${machineSite}/`)
    ? undefined
    : reaches
      ? setupSiteAnswered(machine.world, url.slice(machineSite.length), {
          method: init.method,
          body,
        })
      : unreached;
  if (machine.api === "Silent")
    return Promise.reject(new Error("no route to host"));
  if (machine.drops && init.method !== "GET")
    return Promise.reject(new Error("connection reset"));
  if (refusal !== undefined)
    return Promise.resolve(
      new Response(refusal.text, { status: refusal.status }),
    );
  if (machine.api === "Refuses" || answer === undefined)
    return Promise.resolve(
      new Response("{}", { status: 503, headers: { "retry-after": "300" } }),
    );
  if (machine.api === "Fails")
    return Promise.resolve(new Response("{}", { status: 500 }));
  if (machine.api === "Garbles")
    return Promise.resolve(new Response("{}", { status: 200 }));
  return Promise.resolve(
    admitted
      ? new Response(JSON.stringify(answer.body), { status: answer.status })
      : new Response("{}", { status: 401 }),
  );
}

interface Inner {
  readonly machine: SetupMachine;
  readonly issuer: Issuer;
  readonly timers: Timer[];
  readonly listeners: Map<
    number,
    (heard: SetupHeard) => Promise<SetupAnswered>
  >;
  pids: number;
  drawn: number;
}

function slept(inner: Inner, ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const timer: Timer = { atMs: inner.machine.nowMs + ms, fire: resolve };
    inner.timers.push(timer);
    signal?.addEventListener("abort", () => {
      const at = inner.timers.indexOf(timer);
      if (at >= 0) inner.timers.splice(at, 1);
      reject(new Error("the wait was abandoned"));
    });
  });
}

async function fired(
  inner: Inner,
  untilMs: number,
  halted: () => boolean = () => false,
): Promise<boolean> {
  await turn();
  if (halted()) return false;
  const due = inner.timers
    .filter((timer) => timer.atMs <= untilMs)
    .sort((left, right) => left.atMs - right.atMs)[0];
  if (due === undefined) return false;
  inner.timers.splice(inner.timers.indexOf(due), 1);
  inner.machine.nowMs = Math.max(inner.machine.nowMs, due.atMs);
  due.fire();
  await turn();
  return true;
}

export function folded(message: Uint8Array): Uint8Array {
  const digest = new Uint8Array(32);
  let carried = message.length + 1;
  for (const [at, octet] of message.entries()) {
    carried = (carried * 31 + octet + at) % 65_521;
    const slot = at % digest.length;
    digest[slot] = ((digest[slot] ?? 0) + carried) % 256;
  }
  digest[0] = ((digest[0] ?? 0) + carried) % 256;
  return digest;
}

export const machineDraftSuffix = ".draft";

function unwritable(file: string, directory = machineKept): SetupMachineError {
  return new SetupMachineError({
    fault: "Unwritable",
    path: `${directory}/${file}`,
  });
}

function filesOf(machine: SetupMachine): SetupPorts["files"] {
  const { files } = machine;
  return {
    read: (file) => files.get(file),
    write: (file, text) => {
      if (!machine.takes(file)) throw unwritable(file);
      files.set(file, text);
    },
    reserve: (file) => {
      machine.reserved.push(file);
      if (!machine.room(machine.reserved.length)) throw unwritable(file);
    },
    remove: (file) => {
      files.delete(file);
    },
    sweep: (file) => {
      machine.swept.push(file);
      if (!machine.sweeps(machine.swept.length))
        throw unwritable(`${file}${machineDraftSuffix}`);
    },
  };
}

export function machineProject(machine: SetupMachine): SetupSiteProject {
  const held = machine.world.projects[0];
  if (held === undefined) throw new Error("no project");
  return held;
}

export function machineWrites(machine: SetupMachine): readonly string[] {
  return machine.sent
    .filter((sent) => !sent.startsWith("GET "))
    .map((sent) => sent.replace(/https?:\/\/[^/]+/u, ""));
}

export function machineTokenFile(site = machineSite): string {
  return signInStoreFileName(site);
}

export function machineRecordFiles(site = machineSite): readonly string[] {
  return [signInStoreAccessName(site), signInStoreEndedName(site)];
}

export function machineRecording(
  machine: SetupMachine,
  site = machineSite,
): void {
  for (const file of machineRecordFiles(site))
    machine.store.set(file, "record\n");
}

export function machineRecordsLeft(
  machine: SetupMachine,
  site = machineSite,
): readonly string[] {
  return machineRecordFiles(site).filter((file) => machine.store.has(file));
}

export function machineHeld(
  machine: SetupMachine,
  site = machineSite,
): string | undefined {
  const text = machine.store.get(machineTokenFile(site));
  return text === undefined ? undefined : signInStoreTokenRead(text);
}

export function machineRemembered(machine: SetupMachine): unknown {
  const text = machine.files.get(setupFiles.session);
  if (text === undefined) return undefined;
  const kept = JSON.parse(text) as { readonly site: string };
  const held = machineHeld(machine, kept.site);
  return held === undefined ? kept : { ...kept, refreshToken: held };
}

export function machineHolding(
  machine: SetupMachine,
  token: string,
  site = machineSite,
): void {
  machine.files.set(setupFiles.session, JSON.stringify({ site }));
  machine.store.set(machineTokenFile(site), signInStoreText(token));
}

function storeOf(machine: SetupMachine): SetupPorts["store"] {
  const { store } = machine;
  return {
    read: (file) => store.get(file),
    write: (file, text) => {
      if (!machine.takes(file)) throw unwritable(file, machineStore);
      store.set(file, text);
    },
    reserve: (file) => {
      machine.reserved.push(file);
      if (!machine.room(machine.reserved.length))
        throw unwritable(file, machineStore);
    },
    remove: (file) => {
      store.delete(file);
    },
    sweep: () => {
      machine.swept.push(machineStoreSwept);
      if (!machine.sweeps(machine.swept.length))
        throw unwritable(machineStoreSwept, machineStore);
    },
  };
}

function lockOf(machine: SetupMachine): SetupPorts["lock"] {
  return {
    read: () => machine.lock,
    swap: (held, next) => {
      if (machine.lock !== held) return false;
      machine.lock = next;
      return true;
    },
  };
}

function machineRead(
  machine: SetupMachine,
  command: readonly string[],
): string | undefined {
  const mac = boxMacRead(machine.box, command);
  if (mac !== undefined) return mac;
  if (["arch", "sysctl", "colima"].includes(command[0] ?? "")) return undefined;
  if (command[1] === "context") return undefined;
  if (command[0] === "npm") return machine.box.prefix;
  if (command[1] === "info") return boxEngineInfo(machine.box, command);
  if (["ps", "container", "stats"].includes(command[1] ?? ""))
    return boxEngineContainers(machine.box, command);
  if (command[0] === "claude") return machine.box.plugins;
  if (command[1] === "rev-list") return machine.history;
  return command[1] === "rev-parse" ? machine.top : machine.remote;
}

function aliveAsked(machine: SetupMachine, asked: number): boolean {
  machine.nowMs += machine.aliveAskMs;
  return asked <= 0 || machine.alive.has(asked);
}

function portsOf(inner: Inner, pid: number): SetupPorts {
  const { machine, issuer } = inner;
  return {
    nowMs: () => machine.nowMs,
    sleepMs: (ms, signal) => slept(inner, ms, signal),
    drawBytes: (count) => {
      inner.drawn += 1;
      return machine.draws(count, inner.drawn);
    },
    digest: (message) => Promise.resolve(machine.digest(message)),
    text: copyTextEn,
    fetchJson: (url, init) => fetchJson(machine, issuer, url, init),
    apiFetch: (url, init) => apiFetch(machine, issuer, url, init),
    files: filesOf(machine),
    store: storeOf(machine),
    lock: lockOf(machine),
    listen: (host, answer) => {
      if (host !== "127.0.0.1") throw new Error(`listened on ${host}`);
      const port = 41_000 + inner.listeners.size + pid;
      inner.listeners.set(port, answer);
      return Promise.resolve({
        port,
        close: async () => {
          await machine.closing();
          inner.listeners.delete(port);
        },
      });
    },
    process: {
      pid,
      alive: (asked) => aliveAsked(machine, asked),
      detach: (argv) => {
        machine.detached.push(argv);
        if (machine.spawning === "Unstarted") return undefined;
        if (machine.spawning === "Runs") return started(inner, argv).pid;
        inner.pids += 1;
        if (machine.spawning === "Mute") machine.alive.add(inner.pids);
        return inner.pids;
      },
      launch: async (command) => {
        machine.launched.push(command);
        if (machine.opener.launched !== "Unstarted")
          await machine.opened(command.at(-1) ?? "");
        return machine.opener;
      },
      read: (command, waitMs) => {
        machine.ran.push(command);
        machine.ranWaitMs.push(waitMs);
        return Promise.resolve(machineRead(machine, command));
      },
      run: (command, waitMs) =>
        Promise.resolve(
          boxRan(
            machine.box,
            {
              site: () => machine.world,
              origin: machineSite,
              platform: machine.platform,
            },
            command,
            waitMs,
          ),
        ),
    },
    disk: boxDisk(machine.box),
    surroundings: surroundingsOf(machine),
  };
}

function surroundingsOf(machine: SetupMachine): SetupPorts["surroundings"] {
  return {
    platform: machine.platform,
    browser: machine.browser,
    directory: machineDirectory,
    folder: machineFolder,
    home: boxHome,
    configHome: machine.configHome,
    claudeHome: undefined,
    colimaHome: undefined,
    user: machine.user,
  };
}

function started(
  inner: Inner,
  argv: readonly string[],
): { readonly pid: number; readonly report: Promise<SetupReport> } {
  inner.pids += 1;
  const pid = inner.pids;
  inner.machine.alive.add(pid);
  const report = setupRun(
    portsOf(inner, pid),
    argv,
    inner.machine.pacing,
  ).finally(() => {
    inner.machine.alive.delete(pid);
  });
  return { pid, report };
}

async function settled<T>(inner: Inner, work: Promise<T>): Promise<T> {
  let done = false;
  const marked = work.finally(() => {
    done = true;
  });
  marked.catch(() => undefined);
  const halted = (): boolean => done;
  for (let step = 0; step < machineStepsMax && !done; step += 1)
    if (!(await fired(inner, Number.POSITIVE_INFINITY, halted)) && !done)
      throw new Error("the command waits on nothing that will ever happen");
  if (!done) throw new Error("the command outlived every bound it has");
  return work;
}

async function advanced(inner: Inner, ms: number): Promise<void> {
  const untilMs = inner.machine.nowMs + ms;
  for (let step = 0; step < machineStepsMax; step += 1)
    if (!(await fired(inner, untilMs))) break;
  inner.machine.nowMs = untilMs;
}

function authorized(issuer: Issuer, address: string, allowed: boolean): string {
  const asked = new URL(address);
  const redirect = asked.searchParams.get("redirect_uri") ?? "";
  const state = asked.searchParams.get("state") ?? "";
  if (!allowed) return `${redirect}?error=access_denied&state=${state}`;
  const code = `code-${String(issuer.codes.size + issuer.minted + 1)}`;
  issuer.codes.set(code, redirect);
  return `${redirect}?code=${code}&state=${state}`;
}

function browsed(
  inner: Inner,
  address: string,
  method = "GET",
): Promise<SetupAnswered> {
  const url = new URL(address);
  const answer = inner.listeners.get(Number(url.port));
  if (answer === undefined)
    return Promise.reject(new Error(`nothing listens at ${address}`));
  return answer({ method, path: url.pathname, search: url.search });
}

async function person(inner: Inner, allowed: boolean): Promise<SetupAnswered> {
  const port = inner.machine.listening();
  const first = await browsed(inner, `http://127.0.0.1:${String(port)}/`);
  return browsed(
    inner,
    authorized(inner.issuer, first.location ?? "", allowed),
  );
}

const issuerNew = (): Issuer => ({
  codes: new Map(),
  issued: [],
  live: undefined,
  minted: 0,
  access: new Set(),
});

const machineAnswering = {
  site: "Answers",
  discovery: "Answers",
  token: "Answers",
  api: "Answers",
} as const;

export function setupMachine(): SetupMachine {
  const issuer = issuerNew();
  const machine: SetupMachine = {
    files: new Map(),
    store: new Map(),
    lock: undefined,
    swept: [],
    sweeps: () => true,
    reserved: [],
    room: () => true,
    takes: () => true,
    nowMs: 1_000_000,
    ...machineAnswering,
    renewable: true,
    accessSecs: 600,
    admits: true,
    answering: () => undefined,
    drops: false,
    refuses: () => undefined,
    world: setupSiteAt("Workspace"),
    remote: undefined,
    top: undefined,
    browser: undefined,
    platform: "linux",
    user: machineUser,
    configHome: undefined,
    box: runnerBox(),
    spawning: "Runs",
    closing: () => Promise.resolve(),
    digest: folded,
    draws: (count, turn) => new Uint8Array(count).fill(turn),
    opener: { launched: "Ended", exit: 0 },
    opened: () => Promise.resolve(),
    asked: [],
    bodies: [],
    sent: [],
    locked: [],
    ran: [],
    ranWaitMs: [],
    detached: [],
    launched: [],
    alive: new Set(),
    issued: issuer.issued,
    revoked: [],
    live: () => issuer.live,
    lapse: () => {
      issuer.access.clear();
    },
    pacing: setupPacing,
    aliveAskMs: 0,
    command: (argv) => settled(inner, started(inner, argv).report),
    ports: () => portsOf(inner, inner.pids),
    advance: (ms) => advanced(inner, ms),
    listening: () => [...inner.listeners.keys()][0],
    browse: (address, method) => browsed(inner, address, method),
    authorized: (address, allowed) => authorized(issuer, address, allowed),
    person: (allowed = true) => person(inner, allowed),
  };
  const inner: Inner = {
    machine,
    issuer,
    timers: [],
    listeners: new Map(),
    pids: 100,
    drawn: 0,
  };
  return machine;
}

export const machineServing = {
  site: machineSite,
  workspace: "acme",
  project: "widgets",
} as const;

export async function machineSignedIn(
  world: SetupSite = setupSiteAt("Workspace"),
  served = true,
): Promise<SetupMachine> {
  const machine = setupMachine();
  if (served) boxServing(machine.box, machineServing);
  machine.world = world;
  machine.opened = async () => {
    await machine.person();
  };
  await machine.command(["sign-in", "--site", machineSite]);
  machine.opened = () => Promise.resolve();
  for (const recorded of [
    machine.asked,
    machine.bodies,
    machine.sent,
    machine.locked,
    machine.ran,
    machine.ranWaitMs,
    machine.reserved,
    machine.swept,
  ])
    recorded.length = 0;
  return machine;
}
