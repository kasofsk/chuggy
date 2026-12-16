import type { Copy } from "./copy.ts";
import { sessionRefreshTokenKey } from "./sessionHolder.ts";
import {
  setupListenArguments,
  setupListenSecsDefault,
} from "./setupArguments.ts";
import { setupFiles } from "./setupPorts.ts";
import type {
  SetupAnswered,
  SetupHeard,
  SetupPorts,
  SetupSurroundings,
} from "./setupPorts.ts";
import {
  setupCallbackPath,
  setupLoopbackAddress,
  setupLoopbackHost,
} from "./setupProgram.ts";
import { setupSignInHeld } from "./setupReport.ts";
import type {
  SetupReport,
  SetupSignInEnded,
  SetupSignInOpened,
} from "./setupReport.ts";
import {
  setupLoginRead,
  setupSessionOpened,
  setupWorkspacesRead,
} from "./setupSession.ts";
import type { SetupSessionOpened } from "./setupSession.ts";
import {
  setupLockReleased,
  setupLockTaken,
  setupLockWaitMs,
  setupSessionSite,
  setupSignInNoteRead,
  setupSignInNoteWritten,
} from "./setupStore.ts";
import type { SetupSignInNote } from "./setupStore.ts";

type SetupSignInEndedNote = Extract<
  SetupSignInNote,
  { readonly note: "Ended" }
>;

export const setupSignInPollMs = 250;

export const setupSignInStartSecsMax = 20;

export const setupOpenerWaitMs = 3_000;

export const setupSignInKeptSecs = 600;

export const setupSignInGraceSecs = 30;

export const setupListenLockWaitMs = 30_000;

export const setupListenCloseWaitMs = 2_000;

export type SetupSignInFound =
  | { readonly found: "Waiting"; readonly port: number; readonly pid: number }
  | { readonly found: "Ended"; readonly note: SetupSignInEndedNote }
  | { readonly found: "None" };

export function setupSignInFound(
  note: SetupSignInNote | undefined,
  site: string,
  nowMs: number,
  alive: (pid: number) => boolean,
): SetupSignInFound {
  if (note === undefined || note.site !== site) return { found: "None" };
  if (note.note === "Waiting") {
    const believedUntilMs = note.endsAtMs + setupSignInGraceSecs * 1_000;
    return nowMs <= believedUntilMs && alive(note.pid)
      ? { found: "Waiting", port: note.port, pid: note.pid }
      : { found: "None" };
  }
  const kept = nowMs - note.endedAtMs <= setupSignInKeptSecs * 1_000;
  return kept && !note.told && note.ended !== "SignedIn"
    ? { found: "Ended", note }
    : { found: "None" };
}

export function setupSignInStood(
  note: SetupSignInNote | undefined,
  site: string,
): SetupSignInEnded | undefined {
  if (note?.note !== "Ended" || note.site !== site) return undefined;
  return setupSignInHeld(note.ended) ? note.ended : undefined;
}

function setupSignInSaid(ports: SetupPorts, note: SetupSignInEndedNote): void {
  if (setupSignInHeld(note.ended))
    setupSignInNoteWritten(ports.files, { ...note, told: true });
  else ports.files.remove(setupFiles.signIn);
}

export function setupSignInStoodSaid(
  ports: SetupPorts,
  site: string,
): SetupSignInEnded | undefined {
  const note = setupSignInNoteRead(ports.files);
  const ended = setupSignInStood(note, site);
  if (ended !== undefined && note?.note === "Ended" && !note.told)
    setupSignInSaid(ports, note);
  return ended;
}

export function setupSignInSettled(ports: SetupPorts): void {
  if (setupSignInNoteRead(ports.files)?.note === "Ended")
    ports.files.remove(setupFiles.signIn);
}

export function setupOpenerCommand(
  surroundings: Pick<SetupSurroundings, "platform" | "browser">,
  address: string,
): readonly string[] | undefined {
  if (surroundings.browser !== undefined && surroundings.browser !== "")
    return [surroundings.browser, address];
  switch (surroundings.platform) {
    case "darwin":
      return ["open", address];
    case "linux":
      return ["xdg-open", address];
    default:
      return undefined;
  }
}

export async function setupBrowserOpened(
  ports: SetupPorts,
  address: string,
): Promise<boolean> {
  const command = setupOpenerCommand(ports.surroundings, address);
  if (command === undefined) return false;
  const launched = await ports.process.launch(command, setupOpenerWaitMs);
  switch (launched.launched) {
    case "Unstarted":
      return false;
    case "Running":
      return true;
    case "Ended":
      return launched.exit === 0;
  }
}

function setupSignInOpened(ports: SetupPorts, port: number): Promise<boolean> {
  return setupBrowserOpened(ports, setupLoopbackAddress(port));
}

function setupEndedReport(
  site: string,
  ended: SetupSignInEnded,
  login?: string,
): SetupReport {
  return login === undefined
    ? { report: "SignInEnded", site, ended }
    : { report: "SignInEnded", site, ended, login };
}

const setupUnstarted: SetupReport = {
  report: "Faulted",
  asked: "SignIn",
  site: undefined,
  fault: { fault: "Unstarted" },
};

export type SetupSignInBegun =
  | {
      readonly begun: "Waiting";
      readonly port: number;
      readonly pid: number;
      readonly started: boolean;
    }
  | { readonly begun: "Reported"; readonly report: SetupReport };

async function setupSignInStarted(
  ports: SetupPorts,
  site: string,
  pid: number,
  pollMs: number,
): Promise<SetupSignInBegun> {
  const endsAtMs = ports.nowMs() + setupSignInStartSecsMax * 1_000;
  for (;;) {
    const alive = ports.process.alive(pid);
    const note = setupSignInNoteRead(ports.files);
    if (note?.note === "Ended") {
      setupSignInSaid(ports, note);
      return {
        begun: "Reported",
        report: setupEndedReport(site, note.ended, note.login),
      };
    }
    if (note?.note === "Waiting")
      return {
        begun: "Waiting",
        port: note.port,
        pid: note.pid,
        started: true,
      };
    if (!alive || ports.nowMs() >= endsAtMs)
      return { begun: "Reported", report: setupUnstarted };
    await ports.sleepMs(pollMs);
  }
}

export async function setupSignInBegun(
  ports: SetupPorts,
  site: string,
  pollMs: number,
): Promise<SetupSignInBegun> {
  const found = setupSignInFound(
    setupSignInNoteRead(ports.files),
    site,
    ports.nowMs(),
    ports.process.alive,
  );
  if (found.found === "Waiting")
    return {
      begun: "Waiting",
      port: found.port,
      pid: found.pid,
      started: false,
    };
  if (found.found === "Ended") {
    setupSignInSaid(ports, found.note);
    return {
      begun: "Reported",
      report: setupEndedReport(site, found.note.ended),
    };
  }
  ports.files.remove(setupFiles.signIn);
  const pid = ports.process.detach(
    setupListenArguments(site, setupListenSecsDefault),
  );
  if (pid === undefined) return { begun: "Reported", report: setupUnstarted };
  return setupSignInStarted(ports, site, pid, pollMs);
}

async function setupSignInHeard(
  ports: SetupPorts,
  site: string,
  pid: number,
  ended: SetupSignInEnded,
  login?: string,
): Promise<SetupReport> {
  if (await setupLockTaken(ports, setupLockWaitMs))
    try {
      const note = setupSignInNoteRead(ports.files);
      if (note?.note === "Ended") {
        if (note.site === site && note.ended === ended)
          setupSignInSaid(ports, note);
      } else if (note === undefined || note.pid === pid)
        setupSignInSaid(ports, {
          note: "Ended",
          site,
          ended,
          endedAtMs: ports.nowMs(),
          told: false,
        });
    } finally {
      setupLockReleased(ports);
    }
  return setupEndedReport(site, ended, login);
}

async function setupSignInWaited(
  ports: SetupPorts,
  site: string,
  waiting: Extract<SetupSignInBegun, { readonly begun: "Waiting" }>,
  opened: SetupSignInOpened,
  waitSecs: number,
  pollMs: number,
): Promise<SetupReport> {
  const endsAtMs = ports.nowMs() + waitSecs * 1_000;
  for (;;) {
    const alive = ports.process.alive(waiting.pid);
    const note = setupSignInNoteRead(ports.files);
    if (note?.note === "Ended")
      return setupSignInHeard(ports, site, waiting.pid, note.ended, note.login);
    if (note?.pid !== waiting.pid || !alive)
      return setupSignInHeard(ports, site, waiting.pid, "Expired");
    if (ports.nowMs() >= endsAtMs)
      return {
        report: "SignInWaiting",
        site,
        port: waiting.port,
        opened,
      };
    await ports.sleepMs(pollMs);
  }
}

export async function setupSignInAwaited(
  ports: SetupPorts,
  site: string,
  waiting: Extract<SetupSignInBegun, { readonly begun: "Waiting" }>,
  waitSecs: number,
  pollMs: number,
): Promise<SetupReport> {
  if (!waiting.started)
    return setupSignInWaited(
      ports,
      site,
      waiting,
      "Attached",
      waitSecs,
      pollMs,
    );
  if (await setupSignInOpened(ports, waiting.port))
    return setupSignInWaited(ports, site, waiting, "Opened", waitSecs, pollMs);
  return {
    report: "SignInWaiting",
    site,
    port: waiting.port,
    opened: "NotOpened",
  };
}

function setupCallbackRead(
  query: URLSearchParams,
): "Declined" | "Refused" | "Code" | undefined {
  const refusal = query.get("error");
  if (refusal !== null)
    return refusal === "access_denied" ? "Declined" : "Refused";
  return query.get("code") === null ? undefined : "Code";
}

async function setupExchangeConfirmed(
  opened: SetupSessionOpened,
): Promise<SetupSignInEnded> {
  if (opened.store.read(sessionRefreshTokenKey) === null) return "NoRenewal";
  const workspaces = await setupWorkspacesRead(opened);
  if (workspaces.read === "Answered") return "SignedIn";
  return workspaces.outcome === "Unauthenticated"
    ? "SiteRefused"
    : "WorkspacesUnread";
}

async function setupCallbackExchanged(
  ports: SetupPorts,
  opened: SetupSessionOpened,
  heard: SetupHeard,
): Promise<SetupSignInEnded> {
  if (!(await setupLockTaken(ports, setupListenLockWaitMs))) return "Busy";
  try {
    if (setupSessionSite(ports.files) !== opened.site) return "SiteChanged";
    const callback = await opened.holder.completeCallback({
      pathname: heard.path,
      search: heard.search,
    });
    opened.store.kept();
    if (callback.result !== "SignedIn")
      return opened.tokenAsked() === "Unasked"
        ? "Mismatched"
        : "ExchangeFailed";
    const ended = await setupExchangeConfirmed(opened);
    opened.store.kept();
    return ended;
  } finally {
    setupLockReleased(ports);
  }
}

const setupPages = {
  unfinished: { id: "setup-page-unfinished" },
  answered: { id: "setup-page-answered" },
  nothing: { id: "setup-page-nothing" },
} as const satisfies Readonly<Record<string, Copy>>;

function setupPage(status: number, page: Copy): SetupAnswered {
  return { status, page };
}

interface SetupListener {
  readonly ports: SetupPorts;
  readonly opened: SetupSessionOpened;
  readonly authorize: string;
  readonly state: string | undefined;
  readonly decide: (ended: SetupSignInEnded) => void;
  deciding: boolean;
  login?: string | undefined;
}

async function setupStateMatched(
  listener: SetupListener,
  given: string | null,
): Promise<boolean> {
  if (listener.state === undefined) return false;
  const octets = new TextEncoder();
  const [sent, came] = await Promise.all([
    listener.ports.digest(octets.encode(listener.state)),
    listener.ports.digest(octets.encode(given ?? "")),
  ]);
  let differing = sent.length ^ came.length;
  for (const [at, octet] of sent.entries())
    differing |= octet ^ (came[at] ?? 0);
  return differing === 0;
}

async function setupListenerAnswered(
  listener: SetupListener,
  heard: SetupHeard,
): Promise<SetupAnswered> {
  if (heard.method !== "GET") return setupPage(405, setupPages.nothing);
  if (heard.path === "/") return { status: 302, location: listener.authorize };
  if (heard.path !== setupCallbackPath)
    return setupPage(404, setupPages.nothing);
  const query = new URLSearchParams(heard.search);
  if (!(await setupStateMatched(listener, query.get("state"))))
    return setupPage(400, setupPages.nothing);
  const read = setupCallbackRead(query);
  if (read === undefined) return setupPage(400, setupPages.nothing);
  if (listener.deciding) return setupPage(409, setupPages.answered);
  listener.deciding = true;
  let ended: SetupSignInEnded = "Faulted";
  try {
    ended =
      read === "Code"
        ? await setupCallbackExchanged(listener.ports, listener.opened, heard)
        : read;
    if (ended === "SignedIn")
      listener.login = await setupLoginRead(listener.opened).catch(
        () => undefined,
      );
  } finally {
    listener.decide(ended);
  }
  return ended === "SignedIn"
    ? { status: 303, location: `${listener.opened.site}/` }
    : setupPage(400, setupPages.unfinished);
}

function setupListenerEnded(
  ports: SetupPorts,
  site: string,
  ended: SetupSignInEnded,
  login: string | undefined,
): void {
  const note = setupSignInNoteRead(ports.files);
  if (note?.note !== "Waiting" || note.pid !== ports.process.pid) return;
  setupSignInNoteWritten(ports.files, {
    note: "Ended",
    site,
    ended,
    endedAtMs: ports.nowMs(),
    told: false,
    ...(login === undefined ? {} : { login }),
  });
}

interface SetupListenerOpened {
  readonly listener: SetupListener;
  readonly decided: Promise<SetupSignInEnded>;
}

async function setupListenerOpened(
  ports: SetupPorts,
  site: string,
  port: number,
): Promise<SetupListenerOpened | undefined> {
  const opened = setupSessionOpened(ports, site, undefined, port);
  await opened.holder.load();
  if (opened.holder.snapshot().phase !== "SignedOut") return undefined;
  await opened.holder.signIn();
  const authorize = opened.authorize();
  if (authorize === undefined) return undefined;
  const sent = new URL(authorize).searchParams.get("state");
  const state = sent === null || sent === "" ? undefined : sent;
  let decide: (ended: SetupSignInEnded) => void = () => undefined;
  const decided = new Promise<SetupSignInEnded>((resolve) => {
    decide = resolve;
  });
  return {
    listener: { ports, opened, authorize, state, decide, deciding: false },
    decided,
  };
}

export async function setupListened(
  ports: SetupPorts,
  site: string,
  lifeSecs: number,
): Promise<SetupReport> {
  let heardBy: SetupListener | undefined;
  const listening = await ports.listen(setupLoopbackHost, (heard) =>
    heardBy === undefined
      ? Promise.resolve(setupPage(503, setupPages.nothing))
      : setupListenerAnswered(heardBy, heard),
  );
  const life = new AbortController();
  try {
    const begun = await setupListenerOpened(ports, site, listening.port);
    const endsAtMs = ports.nowMs() + lifeSecs * 1_000;
    if (begun === undefined) {
      setupSignInNoteWritten(ports.files, {
        note: "Ended",
        site,
        ended: "SiteUnusable",
        endedAtMs: ports.nowMs(),
        told: false,
      });
      return setupEndedReport(site, "SiteUnusable");
    }
    heardBy = begun.listener;
    setupSignInNoteWritten(ports.files, {
      note: "Waiting",
      site,
      port: listening.port,
      pid: ports.process.pid,
      endsAtMs,
    });
    const expired = ports.sleepMs(lifeSecs * 1_000, life.signal).then(
      () => undefined,
      () => undefined,
    );
    const first = await Promise.race([begun.decided, expired]);
    const ended =
      first ?? (begun.listener.deciding ? await begun.decided : "Expired");
    begun.listener.deciding = true;
    setupListenerEnded(ports, site, ended, begun.listener.login);
    return setupEndedReport(site, ended, begun.listener.login);
  } finally {
    life.abort();
    await listening.close(setupListenCloseWaitMs);
  }
}
