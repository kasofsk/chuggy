import {
  authorizeUrl,
  discoveryUrl,
  parseAuthorizationCallback,
  parseDiscovery,
  parseIssuedTokens,
  tokenExchangeRequest,
  tokenRefreshRequest,
  tokenRevocationRequest,
} from "./authorization.ts";
import type {
  AuthorizationCallback,
  AuthorizationEndpoints,
  FormRequest,
  IssuedTokens,
} from "./authorization.ts";
import {
  consoleConfigurationPath,
  parseConsoleConfiguration,
} from "./configuration.ts";
import type { ConsoleConfiguration } from "./configuration.ts";
import {
  pkceChallengeFromVerifier,
  pkceVerifierBytesCount,
  pkceVerifierFromBytes,
} from "./pkce.ts";
import type { PkceDigestPort } from "./pkce.ts";
import { base64urlFromBytes } from "./base64url.ts";
import {
  sessionAfterRefreshFailure,
  sessionCanRefresh,
  sessionFromRefreshToken,
  sessionFromTokens,
  sessionRefreshDueAtMs,
  sessionSignedOut,
  sessionUsableAccessToken,
  sessionWithRefreshToken,
} from "./session.ts";
import type { SessionHeld, SessionState } from "./session.ts";
import type { Copy, CopyOrData } from "./copy.ts";

export const sessionRefreshTokenKey = "chuggy.refreshToken";
export const sessionSignInKey = "chuggy.signIn";
export const sessionTransactionKey = "chuggy.authorization";
export const sessionLoadRetryDelayMs = 1_000;

export const sessionRenewalLockName = "chuggy.session.renewal";
export const sessionRenewalWaitMs = 30_000;

export const sessionEndedReason: Copy = { id: "session-ended" };
export const sessionUnrenewedReason: Copy = { id: "session-unrenewed" };
export const sessionChangedReason: Copy = { id: "session-changed" };

export interface KeyValuePort {
  read: (key: string) => string | null;
  write: (key: string, value: string) => void;
  remove: (key: string) => void;
}

export type FetchJsonFault =
  | { readonly fault: "Unanswered" }
  | { readonly fault: "Status"; readonly status: number };

export class FetchJsonError extends Error {
  readonly fault: FetchJsonFault;
  readonly said: CopyOrData;

  constructor(fault: FetchJsonFault, said: CopyOrData) {
    super(typeof said === "string" ? said : said.id);
    this.name = "FetchJsonError";
    this.fault = fault;
    this.said = said;
  }
}

export interface FetchJsonInit {
  readonly method?: "POST";
  readonly headers: Record<string, string>;
  readonly body?: string;
}

export interface FetchJsonResponse {
  readonly ok: boolean;
  readonly status: number;
  readonly text: () => Promise<string>;
}

export type FetchJsonPort = (
  url: string,
  init: FetchJsonInit,
) => Promise<FetchJsonResponse>;

function fetchJsonInit(request: FormRequest | string): FetchJsonInit {
  if (typeof request === "string")
    return { headers: { accept: "application/json" } };
  return {
    method: "POST",
    headers: {
      accept: "application/json",
      "content-type": "application/x-www-form-urlencoded",
    },
    body: request.body,
  };
}

function fetchJsonUnanswered(failure: unknown): FetchJsonError {
  return new FetchJsonError(
    { fault: "Unanswered" },
    failure instanceof Error
      ? failure.message
      : { id: "session-request-unanswered" },
  );
}

export async function fetchJsonThrough(
  fetch: FetchJsonPort,
  request: FormRequest | string,
): Promise<unknown> {
  const url = typeof request === "string" ? request : request.url;
  const response = await fetch(url, fetchJsonInit(request)).catch(
    (failure: unknown) => {
      throw fetchJsonUnanswered(failure);
    },
  );
  if (!response.ok)
    throw new FetchJsonError(
      { fault: "Status", status: response.status },
      {
        id: "session-answered",
        args: { source: url, status: String(response.status) },
      },
    );
  const text = await response.text().catch((failure: unknown) => {
    throw fetchJsonUnanswered(failure);
  });
  const value: unknown = JSON.parse(text);
  return value;
}

export interface SessionHolderPorts {
  readonly nowMs: () => number;
  readonly sleepMs: (ms: number) => Promise<void>;
  readonly fetchJson: (request: FormRequest | string) => Promise<unknown>;
  readonly persistent: KeyValuePort;
  readonly transient: KeyValuePort;
  readonly digest: PkceDigestPort;
  readonly drawBytes: (count: number) => Uint8Array;
  readonly redirect: (url: string) => void;
  readonly exclusive?: <T>(
    name: string,
    waitMs: number,
    body: () => Promise<T>,
  ) => Promise<T>;
  readonly storedHeard?: (heard: () => void) => void;
}

export type SessionPhase =
  "Loading" | "Unconfigured" | "Unreachable" | "SignedOut" | "SignedIn";

export interface SessionSnapshot {
  readonly phase: SessionPhase;
  readonly reason: CopyOrData | undefined;
  readonly configuration: ConsoleConfiguration | undefined;
}

export type SessionCallback =
  | {
      readonly result: "SignedIn";
      readonly returnPath: string | undefined;
    }
  | { readonly result: "Denied"; readonly reason: CopyOrData }
  | { readonly result: "None" };

export function sessionCallbackPath(callback: SessionCallback): string {
  return callback.result === "SignedIn" ? (callback.returnPath ?? "/") : "/";
}

export interface SessionLocation {
  readonly pathname: string;
  readonly search: string;
}

export type SessionSignOutScope = "Console" | "Issuer";

export interface SessionHolder {
  readonly load: (location?: SessionLocation) => Promise<void>;
  readonly completeCallback: (
    location: SessionLocation,
  ) => Promise<SessionCallback>;
  readonly signIn: (returnPath?: string) => Promise<void>;
  readonly signOut: (scope?: SessionSignOutScope) => Promise<void>;
  readonly bearer: () => Promise<string | undefined>;
  readonly refresh: () => Promise<boolean>;
  readonly refuse: (reason: CopyOrData) => void;
  readonly refreshDueAtMs: () => number | undefined;
  readonly generation: () => number;
  readonly snapshot: () => SessionSnapshot;
  readonly subscribe: (listener: () => void) => () => void;
}

interface SessionInner {
  readonly ports: SessionHolderPorts;
  readonly listeners: Set<() => void>;
  phase: SessionPhase;
  reason: CopyOrData | undefined;
  configuration: ConsoleConfiguration | undefined;
  endpoints: AuthorizationEndpoints | undefined;
  session: SessionState;
  mark: string | undefined;
  storeKeeps: boolean;
  era: number;
  awaited: boolean;
  generation: number;
  snapshot: SessionSnapshot;
  renewal: Promise<boolean> | undefined;
}

function sessionReason(failure: unknown): CopyOrData {
  if (failure instanceof FetchJsonError) return failure.said;
  return failure instanceof Error
    ? failure.message
    : { id: "session-request-failed" };
}

function sessionAnnounce(inner: SessionInner): void {
  inner.snapshot = {
    phase: inner.phase,
    reason: inner.reason,
    configuration: inner.configuration,
  };
  for (const listener of inner.listeners) listener();
}

function sessionSettle(inner: SessionInner): void {
  if (inner.configuration === undefined || inner.endpoints === undefined)
    return;
  inner.phase = inner.session.state === "Held" ? "SignedIn" : "SignedOut";
  sessionAnnounce(inner);
}

type SessionLoaded =
  | {
      readonly phase: "Loaded";
      readonly configuration: ConsoleConfiguration;
      readonly endpoints: AuthorizationEndpoints;
    }
  | {
      readonly phase: "Unconfigured" | "Unreachable";
      readonly reason: Copy;
    };

const sessionTransientStatuses: ReadonlySet<number> = new Set([
  502, 503, 504, 520, 521, 522, 523, 524, 525, 526, 527, 530,
]);

function sessionLoadFailure(source: string, failure: unknown): SessionLoaded {
  if (!(failure instanceof FetchJsonError))
    return {
      phase: "Unconfigured",
      reason: { id: "session-load-unusable", args: { source } },
    };
  switch (failure.fault.fault) {
    case "Unanswered":
      return {
        phase: "Unreachable",
        reason: { id: "session-load-unanswered", args: { source } },
      };
    case "Status":
      return {
        phase: sessionTransientStatuses.has(failure.fault.status)
          ? "Unreachable"
          : "Unconfigured",
        reason: {
          id: "session-answered",
          args: { source, status: String(failure.fault.status) },
        },
      };
  }
}

async function sessionLoadOnce(
  ports: SessionHolderPorts,
): Promise<SessionLoaded> {
  let configuration: ConsoleConfiguration;
  try {
    configuration = parseConsoleConfiguration(
      await ports.fetchJson(consoleConfigurationPath),
    );
  } catch (failure: unknown) {
    return sessionLoadFailure(consoleConfigurationPath, failure);
  }
  try {
    const endpoints = parseDiscovery(
      configuration,
      await ports.fetchJson(discoveryUrl(configuration)),
    );
    return { phase: "Loaded", configuration, endpoints };
  } catch (failure: unknown) {
    return sessionLoadFailure(new URL(configuration.issuer).host, failure);
  }
}

function sessionStored(inner: SessionInner): {
  readonly mark: string | undefined;
  readonly token: string | null;
} {
  const token = inner.ports.persistent.read(sessionRefreshTokenKey);
  return {
    mark: inner.ports.persistent.read(sessionSignInKey) ?? undefined,
    token,
  };
}

function sessionTakeStored(inner: SessionInner): void {
  const stored = sessionStored(inner);
  if (stored.token === null) return;
  inner.session = sessionFromRefreshToken(stored.token);
  inner.mark = stored.mark;
  inner.storeKeeps = true;
}

function sessionCallbackAt(
  configuration: ConsoleConfiguration,
  location: SessionLocation,
): AuthorizationCallback {
  const callback = parseAuthorizationCallback(location.search);
  return new URL(configuration.redirectUri).pathname === location.pathname
    ? callback
    : { result: "None" };
}

async function sessionLoad(
  inner: SessionInner,
  location: SessionLocation | undefined,
): Promise<void> {
  if (inner.phase !== "Loading") {
    inner.phase = "Loading";
    inner.reason = undefined;
    sessionAnnounce(inner);
  }
  let loaded = await sessionLoadOnce(inner.ports);
  if (loaded.phase === "Unreachable") {
    await inner.ports.sleepMs(sessionLoadRetryDelayMs);
    loaded = await sessionLoadOnce(inner.ports);
  }
  if (loaded.phase !== "Loaded") {
    inner.phase = loaded.phase;
    inner.reason = loaded.reason;
    sessionAnnounce(inner);
    return;
  }
  inner.configuration = loaded.configuration;
  inner.endpoints = loaded.endpoints;
  inner.awaited =
    location !== undefined &&
    sessionCallbackAt(loaded.configuration, location).result !== "None" &&
    inner.ports.transient.read(sessionTransactionKey) !== null;
  if (inner.awaited) return;
  sessionTakeStored(inner);
  sessionSettle(inner);
}

function sessionHeldNow(inner: SessionInner): SessionHeld | undefined {
  return inner.session.state === "Held" ? inner.session.held : undefined;
}

function sessionKeep(
  inner: SessionInner,
  tokens: IssuedTokens,
  heldRefreshToken: string | undefined,
): string | undefined {
  inner.generation += 1;
  inner.session = sessionFromTokens(
    inner.ports.nowMs(),
    tokens,
    heldRefreshToken,
  );
  const kept = sessionHeldNow(inner)?.refreshToken;
  if (kept !== undefined)
    inner.ports.persistent.write(sessionRefreshTokenKey, kept);
  inner.storeKeeps =
    kept !== undefined &&
    inner.ports.persistent.read(sessionRefreshTokenKey) === kept;
  return kept;
}

function sessionSignedIn(inner: SessionInner, issued: unknown): void {
  const tokens = parseIssuedTokens(issued);
  inner.era += 1;
  if (tokens.refreshToken !== undefined)
    inner.ports.persistent.write(
      sessionSignInKey,
      base64urlFromBytes(inner.ports.drawBytes(pkceVerifierBytesCount)),
    );
  if (sessionKeep(inner, tokens, undefined) === undefined)
    sessionStoreClear(inner);
  inner.mark = inner.ports.persistent.read(sessionSignInKey) ?? undefined;
  sessionSettle(inner);
}

function sessionRenewed(inner: SessionInner, issued: unknown): void {
  const tokens = parseIssuedTokens(issued);
  sessionKeep(inner, tokens, sessionHeldNow(inner)?.refreshToken);
  sessionSettle(inner);
}

function sessionStoreClear(inner: SessionInner): void {
  inner.ports.persistent.remove(sessionRefreshTokenKey);
  inner.ports.persistent.remove(sessionSignInKey);
}

function sessionDrop(
  inner: SessionInner,
  reason: CopyOrData | undefined,
): void {
  inner.generation += 1;
  inner.era += 1;
  inner.session = sessionSignedOut;
  inner.reason = reason;
  sessionSettle(inner);
}

function sessionForget(
  inner: SessionInner,
  reason: CopyOrData | undefined,
): void {
  sessionStoreClear(inner);
  sessionDrop(inner, reason);
}

function sessionFollow(inner: SessionInner): void {
  const held = sessionHeldNow(inner);
  if (held === undefined || !inner.storeKeeps) return;
  const stored = sessionStored(inner);
  if (stored.token === null) sessionDrop(inner, undefined);
  else if (stored.mark !== inner.mark) sessionDrop(inner, sessionChangedReason);
  else if (stored.token !== held.refreshToken)
    inner.session = sessionWithRefreshToken(held, stored.token);
}

function sessionRefresh(inner: SessionInner): Promise<boolean> {
  const inflight = inner.renewal;
  if (inflight !== undefined) return inflight;
  const started = sessionRenew(inner).finally(() => {
    inner.renewal = undefined;
  });
  inner.renewal = started;
  return started;
}

interface SessionTurn {
  readonly renewed: boolean;
  readonly stray: string | undefined;
}

const sessionTurnUnrenewed: SessionTurn = { renewed: false, stray: undefined };

async function sessionRenew(inner: SessionInner): Promise<boolean> {
  const turn = await sessionTurn(inner);
  if (turn.stray !== undefined) await sessionRevoke(inner, turn.stray);
  return turn.renewed;
}

async function sessionTurn(inner: SessionInner): Promise<SessionTurn> {
  const exclusive = inner.ports.exclusive;
  if (exclusive === undefined) return sessionRenewStored(inner);
  try {
    return await exclusive(sessionRenewalLockName, sessionRenewalWaitMs, () =>
      sessionRenewStored(inner),
    );
  } catch {
    return sessionTurnUnrenewed;
  }
}

async function sessionRenewStored(inner: SessionInner): Promise<SessionTurn> {
  const { configuration, endpoints } = inner;
  if (configuration === undefined || endpoints === undefined)
    return sessionTurnUnrenewed;
  sessionFollow(inner);
  const held = sessionHeldNow(inner);
  if (held === undefined) return sessionTurnUnrenewed;
  const presented = held.refreshToken;
  if (presented === undefined || !sessionCanRefresh(held)) {
    sessionForget(inner, sessionUnrenewedReason);
    return sessionTurnUnrenewed;
  }
  const era = inner.era;
  let issued: unknown;
  try {
    issued = await inner.ports.fetchJson(
      tokenRefreshRequest(configuration, endpoints, presented),
    );
  } catch (failure: unknown) {
    sessionFollow(inner);
    if (inner.era === era) sessionRenewFailed(inner, presented, failure);
    return sessionTurnUnrenewed;
  }
  sessionFollow(inner);
  if (inner.era !== era)
    return { renewed: false, stray: sessionRefreshTokenIn(issued) };
  try {
    sessionRenewed(inner, issued);
    return { renewed: true, stray: undefined };
  } catch (failure: unknown) {
    sessionRenewFailed(inner, presented, failure);
    return sessionTurnUnrenewed;
  }
}

function sessionRefreshTokenIn(issued: unknown): string | undefined {
  try {
    return parseIssuedTokens(issued).refreshToken;
  } catch {
    return undefined;
  }
}

async function sessionRevoke(
  inner: SessionInner,
  refreshToken: string,
): Promise<void> {
  const { configuration, endpoints } = inner;
  if (configuration === undefined || endpoints === undefined) return;
  const revocation = tokenRevocationRequest(
    configuration,
    endpoints,
    refreshToken,
  );
  if (revocation !== undefined)
    await inner.ports.fetchJson(revocation).catch(() => undefined);
}

type SessionRenewalFault = "Refused" | "Unanswered" | "Unusable";

const sessionRefusalStatuses: ReadonlySet<number> = new Set([400, 401]);

function sessionRenewalFault(failure: unknown): SessionRenewalFault {
  if (!(failure instanceof FetchJsonError)) return "Unusable";
  switch (failure.fault.fault) {
    case "Unanswered":
      return "Unanswered";
    case "Status":
      if (sessionRefusalStatuses.has(failure.fault.status)) return "Refused";
      return sessionTransientStatuses.has(failure.fault.status)
        ? "Unanswered"
        : "Unusable";
  }
}

function sessionRenewFailed(
  inner: SessionInner,
  presented: string,
  failure: unknown,
): void {
  const held = sessionHeldNow(inner);
  if (held === undefined) return;
  switch (sessionRenewalFault(failure)) {
    case "Refused":
      sessionRefused(inner, presented);
      return;
    case "Unanswered":
      return;
    case "Unusable": {
      const spent = sessionAfterRefreshFailure(held);
      if (spent.state === "Held") {
        inner.session = spent;
        sessionAnnounce(inner);
      } else sessionForget(inner, sessionUnrenewedReason);
    }
  }
}

function sessionRefused(inner: SessionInner, presented: string): void {
  if (inner.ports.persistent.read(sessionRefreshTokenKey) === presented)
    sessionStoreClear(inner);
  sessionDrop(inner, sessionEndedReason);
}

async function sessionBearer(inner: SessionInner): Promise<string | undefined> {
  const usable = sessionUsableAccessToken(inner.ports.nowMs(), inner.session);
  if (usable !== undefined) return usable;
  if (inner.session.state !== "Held") return undefined;
  return (await sessionRefresh(inner))
    ? sessionUsableAccessToken(inner.ports.nowMs(), inner.session)
    : undefined;
}

async function sessionSignIn(
  inner: SessionInner,
  returnPath: string | undefined,
): Promise<void> {
  const { configuration, endpoints, ports } = inner;
  if (configuration === undefined || endpoints === undefined) return;
  const verifier = pkceVerifierFromBytes(
    ports.drawBytes(pkceVerifierBytesCount),
  );
  const state = base64urlFromBytes(ports.drawBytes(pkceVerifierBytesCount));
  const challenge = await pkceChallengeFromVerifier(ports.digest, verifier);
  ports.transient.write(
    sessionTransactionKey,
    JSON.stringify({
      state,
      verifier,
      ...(returnPath === undefined ? {} : { returnPath }),
    }),
  );
  ports.redirect(
    authorizeUrl(configuration, endpoints, { state, verifier, challenge }),
  );
}

interface SessionTransaction {
  readonly state: string;
  readonly verifier: string;
  readonly returnPath: string | undefined;
}

function sessionTakeTransaction(
  inner: SessionInner,
): SessionTransaction | undefined {
  const stored = inner.ports.transient.read(sessionTransactionKey);
  inner.ports.transient.remove(sessionTransactionKey);
  if (stored === null) return undefined;
  try {
    const parsed: unknown = JSON.parse(stored);
    if (typeof parsed !== "object" || parsed === null) return undefined;
    const fields = parsed as {
      state?: unknown;
      verifier?: unknown;
      returnPath?: unknown;
    };
    if (typeof fields.state !== "string" || typeof fields.verifier !== "string")
      return undefined;
    return {
      state: fields.state,
      verifier: fields.verifier,
      returnPath:
        typeof fields.returnPath === "string" ? fields.returnPath : undefined,
    };
  } catch {
    return undefined;
  }
}

async function sessionCallbackAnswered(
  inner: SessionInner,
  location: SessionLocation,
): Promise<SessionCallback> {
  const { configuration, endpoints } = inner;
  if (configuration === undefined || endpoints === undefined)
    return { result: "None" };
  const callback = sessionCallbackAt(configuration, location);
  if (callback.result === "None") return callback;
  const transaction = sessionTakeTransaction(inner);
  if (callback.result === "Denied") return callback;
  if (transaction === undefined || transaction.state !== callback.state)
    return {
      result: "Denied",
      reason: { id: "session-callback-mismatched" },
    };
  try {
    sessionSignedIn(
      inner,
      await inner.ports.fetchJson(
        tokenExchangeRequest(configuration, endpoints, {
          code: callback.code,
          verifier: transaction.verifier,
        }),
      ),
    );
    return { result: "SignedIn", returnPath: transaction.returnPath };
  } catch (failure: unknown) {
    return { result: "Denied", reason: sessionReason(failure) };
  }
}

async function sessionCompleteCallback(
  inner: SessionInner,
  location: SessionLocation,
): Promise<SessionCallback> {
  const answered = await sessionCallbackAnswered(inner, location);
  if (!inner.awaited) return answered;
  inner.awaited = false;
  if (answered.result !== "SignedIn") {
    sessionTakeStored(inner);
    sessionSettle(inner);
  }
  return answered;
}

async function sessionSignOut(
  inner: SessionInner,
  scope: SessionSignOutScope,
): Promise<void> {
  sessionFollow(inner);
  const held = sessionHeldNow(inner);
  if (held === undefined) return;
  sessionForget(inner, undefined);
  if (held.refreshToken !== undefined)
    await sessionRevoke(inner, held.refreshToken);
  const endSession = inner.endpoints?.endSession;
  if (scope === "Issuer" && endSession !== undefined)
    inner.ports.redirect(endSession);
}

function sessionRefuse(inner: SessionInner, reason: CopyOrData): void {
  inner.reason = reason;
  sessionAnnounce(inner);
}

function sessionRefreshDue(inner: SessionInner): number | undefined {
  if (inner.session.state !== "Held") return undefined;
  if (inner.session.held.accessToken === "") return undefined;
  return sessionRefreshDueAtMs(inner.session.held);
}

export function createSessionHolder(ports: SessionHolderPorts): SessionHolder {
  const inner: SessionInner = {
    ports,
    listeners: new Set<() => void>(),
    phase: "Loading",
    reason: undefined,
    configuration: undefined,
    endpoints: undefined,
    session: sessionSignedOut,
    mark: undefined,
    storeKeeps: false,
    era: 0,
    awaited: false,
    generation: 0,
    renewal: undefined,
    snapshot: {
      phase: "Loading",
      reason: undefined,
      configuration: undefined,
    },
  };
  ports.storedHeard?.(() => {
    sessionFollow(inner);
  });
  return {
    load: (location?: SessionLocation) => sessionLoad(inner, location),
    completeCallback: (location: SessionLocation) =>
      sessionCompleteCallback(inner, location),
    signIn: (returnPath?: string) => sessionSignIn(inner, returnPath),
    signOut: (scope: SessionSignOutScope = "Issuer") =>
      sessionSignOut(inner, scope),
    bearer: () => sessionBearer(inner),
    refresh: () => sessionRefresh(inner),
    refuse: (reason: CopyOrData) => {
      sessionRefuse(inner, reason);
    },
    refreshDueAtMs: () => sessionRefreshDue(inner),
    generation: () => inner.generation,
    snapshot: () => inner.snapshot,
    subscribe: (listener: () => void) => {
      inner.listeners.add(listener);
      return () => {
        inner.listeners.delete(listener);
      };
    },
  };
}
