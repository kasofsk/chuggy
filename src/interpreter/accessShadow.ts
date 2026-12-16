/**
 * One project authority answering beside another it shadows: the authority's
 * answer is every caller's, and the shadow is written and asked beside it so
 * that where the two disagree is counted.
 *
 * A CHECK NEVER WAITS ON THE SHADOW. Both are asked at once, the caller is
 * handed the authority's promise alone, and the shadow's answer is compared
 * when it settles, and not where the authority faulted. Shadow questions in
 * flight are bounded per composition, and one past the bound is not asked.
 *
 * A WRITE REACHES THE AUTHORITY FIRST. Its failure is the caller's and leaves
 * the shadow unwritten; after it succeeds the shadow is written and awaited,
 * and a shadow failure is observed rather than raised.
 *
 * LISTINGS AND READINESS ARE THE AUTHORITY'S ALONE: a page token belongs to
 * one server, and a shadow in readiness would let its outage take pods down.
 *
 * AN OBSERVATION NAMES ONLY CLOSED ROSTERS, never a tenant, project,
 * principal, object or error, and reaches its sink through `observe`, so a
 * sink that throws fails no call.
 */

import type { AccessTupleReader } from "./accessPlane.ts";
import type {
  ProjectAccess,
  ProjectAccessKind,
  SiteAccessKind,
  TenantAccessKind,
} from "./projectAccess.ts";
import type { TenantClaims } from "./projectCreation.ts";
import type { ProjectGrantWriter } from "./projectGrant.ts";
import { observe } from "./ticketService.ts";
import type { AccessErasure } from "./unrunDeletion.ts";

/** The server one side of a composition is. */
export type AccessShadowServer = "Keto" | "Spicedb";

/** What a compared answer was asked of. */
export type AccessShadowQuestion = "Project" | "Tenant" | "Site" | "Claim";

/** A shadow call that asks. */
export type AccessShadowAsked = "Check" | "Claim";

/** A shadow call, asking or writing. */
export type AccessShadowCall =
  | AccessShadowAsked
  | "Write"
  | "WriteAll"
  | "Remove"
  | "ProjectErased"
  | "TenantErased";

/** A disagreement, by its question and that question's kind, the claim having none. */
export type AccessShadowDisagreement =
  | { readonly question: "Project"; readonly access: ProjectAccessKind }
  | { readonly question: "Tenant"; readonly access: TenantAccessKind }
  | { readonly question: "Site"; readonly access: SiteAccessKind }
  | { readonly question: "Claim" };

/** One thing a composition observed. */
export type AccessShadowObservation =
  | { readonly observed: "Agreed"; readonly question: AccessShadowQuestion }
  | ({
      readonly observed: "Disagreed";
      readonly allowedBy: AccessShadowServer;
    } & AccessShadowDisagreement)
  | {
      readonly observed: "Faulted";
      readonly server: AccessShadowServer;
      readonly call: AccessShadowCall;
    }
  | { readonly observed: "Shed"; readonly call: AccessShadowAsked };

/** Where a composition's observations go, and what ends them. */
export interface AccessShadowSink {
  observed(observation: AccessShadowObservation): void;
  close(): void;
}

/** The most shadow questions one composition has in flight. */
export const accessShadowInFlightMax = 256;

/** Every port that reads one side. */
export interface AccessShadowReading {
  readonly access: ProjectAccess;
  readonly claims: TenantClaims;
  readonly readiness: { ready(): Promise<boolean> };
  readonly tuples: AccessTupleReader;
}

/** The ports one side composes. */
export interface AccessShadowPorts {
  readonly reading: AccessShadowReading | undefined;
  readonly grants: ProjectGrantWriter | undefined;
  readonly erasure: AccessErasure | undefined;
}

/** One side of a composition, naming its server. */
export interface AccessShadowSide extends AccessShadowPorts {
  readonly server: AccessShadowServer;
}

/** What every wrapped port shares: both servers, the sink, and the shadow's questions in flight. */
interface AccessShadowState {
  readonly authority: AccessShadowServer;
  readonly shadow: AccessShadowServer;
  readonly sink: AccessShadowSink;
  readonly inFlightMax: number;
  inFlight: number;
}

function accessShadowObserved(
  state: AccessShadowState,
  observation: AccessShadowObservation,
): void {
  observe(() => {
    state.sink.observed(observation);
  });
}

/** The shadow's promise, a synchronous throw from its port rejecting the promise instead. */
function accessShadowCalled<Answer>(
  call: () => Promise<Answer>,
): Promise<Answer> {
  try {
    return call();
  } catch {
    return Promise.reject(new Error("access shadow: the shadow threw"));
  }
}

/**
 * Asks the authority and, where the bound admits it, the shadow at once,
 * answering with the authority's promise alone and comparing the shadow's
 * answer when it settles.
 */
function accessShadowAsked<Answer>(
  state: AccessShadowState,
  call: AccessShadowAsked,
  disagreement: AccessShadowDisagreement,
  allowed: (answer: Answer) => boolean,
  asks: { authority: () => Promise<Answer>; shadow: () => Promise<Answer> },
): Promise<Answer> {
  const asked = asks.authority();
  if (state.inFlight >= state.inFlightMax) {
    accessShadowObserved(state, { observed: "Shed", call });
    return asked;
  }
  state.inFlight += 1;
  void accessShadowCalled(asks.shadow)
    .finally(() => {
      state.inFlight -= 1;
    })
    .then(
      async (shadowAnswer) => {
        const answered = await asked.then(
          (answer) => ({ answer }),
          () => undefined,
        );
        if (answered === undefined) return;
        accessShadowCompared(
          state,
          disagreement,
          allowed(answered.answer),
          allowed(shadowAnswer),
        );
      },
      () => {
        accessShadowObserved(state, {
          observed: "Faulted",
          server: state.shadow,
          call,
        });
      },
    );
  return asked;
}

function accessShadowCompared(
  state: AccessShadowState,
  disagreement: AccessShadowDisagreement,
  authorityAllowed: boolean,
  shadowAllowed: boolean,
): void {
  accessShadowObserved(
    state,
    authorityAllowed === shadowAllowed
      ? { observed: "Agreed", question: disagreement.question }
      : {
          observed: "Disagreed",
          allowedBy: authorityAllowed ? state.authority : state.shadow,
          ...disagreement,
        },
  );
}

/** Writes the authority, then the shadow, a shadow failure observed and never raised. */
async function accessShadowWritten(
  state: AccessShadowState,
  call: AccessShadowCall,
  writes: { authority: () => Promise<void>; shadow: () => Promise<void> },
): Promise<void> {
  await writes.authority();
  try {
    await writes.shadow();
  } catch {
    accessShadowObserved(state, {
      observed: "Faulted",
      server: state.shadow,
      call,
    });
  }
}

const accessShadowAuthorized = (answer: unknown): boolean =>
  answer !== undefined;

const accessShadowClaimed = (answer: boolean): boolean => answer;

function accessShadowAccess(
  state: AccessShadowState,
  authority: ProjectAccess,
  shadow: ProjectAccess,
): ProjectAccess {
  return {
    authorize: (principal, partition, access) =>
      accessShadowAsked(
        state,
        "Check",
        { question: "Project", access },
        accessShadowAuthorized,
        {
          authority: () => authority.authorize(principal, partition, access),
          shadow: () => shadow.authorize(principal, partition, access),
        },
      ),
    authorizeTenant: (principal, tenant, access) =>
      accessShadowAsked(
        state,
        "Check",
        { question: "Tenant", access },
        accessShadowAuthorized,
        {
          authority: () => authority.authorizeTenant(principal, tenant, access),
          shadow: () => shadow.authorizeTenant(principal, tenant, access),
        },
      ),
    authorizeSite: (principal, access) =>
      accessShadowAsked(
        state,
        "Check",
        { question: "Site", access },
        accessShadowAuthorized,
        {
          authority: () => authority.authorizeSite(principal, access),
          shadow: () => shadow.authorizeSite(principal, access),
        },
      ),
  };
}

function accessShadowReading(
  state: AccessShadowState,
  authority: AccessShadowReading,
  shadow: AccessShadowReading,
): AccessShadowReading {
  return {
    access: accessShadowAccess(state, authority.access, shadow.access),
    claims: {
      claimed: (tenant) =>
        accessShadowAsked(
          state,
          "Claim",
          { question: "Claim" },
          accessShadowClaimed,
          {
            authority: () => authority.claims.claimed(tenant),
            shadow: () => shadow.claims.claimed(tenant),
          },
        ),
    },
    readiness: authority.readiness,
    tuples: authority.tuples,
  };
}

function accessShadowGrants(
  state: AccessShadowState,
  authority: ProjectGrantWriter,
  shadow: ProjectGrantWriter,
): ProjectGrantWriter {
  return {
    write: (grant) =>
      accessShadowWritten(state, "Write", {
        authority: () => authority.write(grant),
        shadow: () => shadow.write(grant),
      }),
    writeAll: (grants) =>
      accessShadowWritten(state, "WriteAll", {
        authority: () => authority.writeAll(grants),
        shadow: () => shadow.writeAll(grants),
      }),
    remove: (grant) =>
      accessShadowWritten(state, "Remove", {
        authority: () => authority.remove(grant),
        shadow: () => shadow.remove(grant),
      }),
  };
}

function accessShadowErasure(
  state: AccessShadowState,
  authority: AccessErasure,
  shadow: AccessErasure,
): AccessErasure {
  return {
    projectErased: (partition) =>
      accessShadowWritten(state, "ProjectErased", {
        authority: () => authority.projectErased(partition),
        shadow: () => shadow.projectErased(partition),
      }),
    tenantErased: (tenant) =>
      accessShadowWritten(state, "TenantErased", {
        authority: () => authority.tenantErased(tenant),
        shadow: () => shadow.tenantErased(tenant),
      }),
  };
}

/** One of `shadow`'s ports beside the authority's, refused where the shadow lacks one the authority has. */
function accessShadowBeside<Port, Wrapped>(
  name: string,
  authority: Port | undefined,
  shadow: Port | undefined,
  wrapped: (authority: Port, shadow: Port) => Wrapped,
): Wrapped | undefined {
  if (authority === undefined) return undefined;
  if (shadow === undefined)
    throw new RangeError(`access shadow: the shadow composes no ${name}`);
  return wrapped(authority, shadow);
}

/**
 * `authority`'s ports, each the shadow composes beside it asked or written
 * beside it as this module describes, observed into `sink`.
 */
export function accessShadow(
  authority: AccessShadowSide,
  shadow: AccessShadowSide,
  sink: AccessShadowSink,
  inFlightMax: number = accessShadowInFlightMax,
): AccessShadowPorts {
  if (!Number.isSafeInteger(inFlightMax) || inFlightMax < 1)
    throw new RangeError("access shadow: inFlightMax must be positive");
  if (authority.server === shadow.server)
    throw new RangeError("access shadow: a server cannot shadow itself");
  const state: AccessShadowState = {
    authority: authority.server,
    shadow: shadow.server,
    sink,
    inFlightMax,
    inFlight: 0,
  };
  return {
    reading: accessShadowBeside(
      "reading",
      authority.reading,
      shadow.reading,
      (a, s) => accessShadowReading(state, a, s),
    ),
    grants: accessShadowBeside(
      "grants",
      authority.grants,
      shadow.grants,
      (a, s) => accessShadowGrants(state, a, s),
    ),
    erasure: accessShadowBeside(
      "erasure",
      authority.erasure,
      shadow.erasure,
      (a, s) => accessShadowErasure(state, a, s),
    ),
  };
}

/** The fields one observation is logged and keyed by. */
function accessShadowFields(
  observation: AccessShadowObservation,
): Record<string, string> {
  return { ...observation };
}

/**
 * A sink writing one JSON object per line: a key's count on its first
 * observation and each time its count doubles, and every key's total in one
 * line at close, after which it writes nothing. Its keys are the closed
 * rosters' combinations, which bound what it remembers.
 */
export function accessShadowProcessLog(
  write: (line: string) => void,
): AccessShadowSink {
  const counted = new Map<
    string,
    { fields: Record<string, string>; count: number; writesAt: number }
  >();
  let closed = false;
  const line = (fields: Record<string, unknown>): void => {
    write(`${JSON.stringify(fields)}\n`);
  };
  return {
    observed: (observation) => {
      if (closed) return;
      const fields = accessShadowFields(observation);
      const key = JSON.stringify(fields);
      const prior = counted.get(key) ?? { fields, count: 0, writesAt: 1 };
      const count = prior.count + 1;
      const writes = count === prior.writesAt;
      counted.set(key, {
        fields,
        count,
        writesAt: writes ? prior.writesAt * 2 : prior.writesAt,
      });
      if (writes) line({ accessShadow: "Observed", ...fields, count });
    },
    close: () => {
      if (closed) return;
      closed = true;
      line({
        accessShadow: "Closed",
        totals: [...counted.values()].map(({ fields, count }) => ({
          ...fields,
          total: count,
        })),
      });
    },
  };
}
