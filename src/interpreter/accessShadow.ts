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

export type AccessShadowServer = "Keto" | "Spicedb";

export type AccessShadowQuestion = "Project" | "Tenant" | "Site" | "Claim";

export type AccessShadowAsked = "Check" | "Claim";

export type AccessShadowCall =
  | AccessShadowAsked
  | "Write"
  | "WriteAll"
  | "Remove"
  | "ProjectErased"
  | "TenantErased";

export type AccessShadowDisagreement =
  | { readonly question: "Project"; readonly access: ProjectAccessKind }
  | { readonly question: "Tenant"; readonly access: TenantAccessKind }
  | { readonly question: "Site"; readonly access: SiteAccessKind }
  | { readonly question: "Claim" };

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

export interface AccessShadowSink {
  observed(observation: AccessShadowObservation): void;
  close(): void;
}

export const accessShadowInFlightMax = 256;

export interface AccessShadowReading {
  readonly access: ProjectAccess;
  readonly claims: TenantClaims;
  readonly readiness: { ready(): Promise<boolean> };
  readonly tuples: AccessTupleReader;
}

export interface AccessShadowPorts {
  readonly reading: AccessShadowReading | undefined;
  readonly grants: ProjectGrantWriter | undefined;
  readonly erasure: AccessErasure | undefined;
}

export interface AccessShadowSide extends AccessShadowPorts {
  readonly server: AccessShadowServer;
}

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

function accessShadowCalled<Answer>(
  call: () => Promise<Answer>,
): Promise<Answer> {
  try {
    return call();
  } catch {
    return Promise.reject(new Error("access shadow: the shadow threw"));
  }
}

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

function accessShadowFields(
  observation: AccessShadowObservation,
): Record<string, string> {
  return { ...observation };
}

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
