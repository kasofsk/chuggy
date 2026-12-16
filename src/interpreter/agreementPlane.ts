import {
  agreementPlanePoliciesSchema,
  type AgreementPolicies,
  type AgreementPolicyEntry,
  type AgreementRequest,
  type AgreementStanding,
} from "../contract/agreementPlane.ts";
import { oidcPrincipalSubject, type Principal } from "./principal.ts";

export interface AgreementEvidence {
  readonly clientAddress?: string | undefined;
  readonly userAgent?: string | undefined;
}

export interface AgreementRecorded {
  readonly policy: string;
  readonly version: string;
  readonly digest: string;
  readonly agreedAt: string;
}

export interface AgreementStore {
  agreed(
    principal: string,
    policies: readonly AgreementPolicyEntry[],
  ): Promise<readonly AgreementRecorded[]>;
  record(
    principal: string,
    policies: readonly AgreementPolicyEntry[],
    evidence: AgreementEvidence,
  ): Promise<void>;
}

export interface AgreementPlaneSettings {
  readonly issuer: string;
  readonly policies: readonly AgreementPolicyEntry[];
}

export type AgreementOutcome =
  | { readonly outcome: "Absent" }
  | { readonly outcome: "PoliciesChanged"; readonly current: AgreementPolicies }
  | { readonly outcome: "Agreed"; readonly standing: AgreementStanding };

export interface AgreementPlane {
  policies(): AgreementPolicies;
  standing(caller: Principal): Promise<AgreementStanding | undefined>;
  agreed(
    caller: Principal,
    request: AgreementRequest,
    evidence: AgreementEvidence,
  ): Promise<AgreementOutcome>;
  personStanding(principal: string): Promise<AgreementStanding>;
}

export function agreementPlanePoliciesRead(
  value: string | undefined,
): readonly AgreementPolicyEntry[] {
  if (value === undefined || value.length === 0) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new RangeError("is not JSON");
  }
  const read = agreementPlanePoliciesSchema.safeParse(parsed);
  if (!read.success)
    throw new RangeError(
      `is not a list of policies: ${read.error.issues[0]?.message ?? "malformed"}`,
    );
  return read.data;
}

function agreementPlaneKey(entry: {
  readonly policy: string;
  readonly version: string;
  readonly digest: string;
}): string {
  return JSON.stringify([entry.policy, entry.version, entry.digest]);
}

async function agreementPlaneStanding(
  store: AgreementStore,
  settings: AgreementPlaneSettings,
  principal: string,
): Promise<AgreementStanding> {
  if (settings.policies.length === 0) return { policies: [] };
  const rows = await store.agreed(principal, settings.policies);
  const agreedAt = new Map(
    rows.map((row) => [agreementPlaneKey(row), row.agreedAt]),
  );
  return {
    policies: settings.policies.map((entry) => {
      const at = agreedAt.get(agreementPlaneKey(entry));
      return at === undefined ? { ...entry } : { ...entry, agreedAt: at };
    }),
  };
}

function agreementPlaneCurrent(
  settings: AgreementPlaneSettings,
  request: AgreementRequest,
): readonly AgreementPolicyEntry[] | undefined {
  const current = new Map(
    settings.policies.map((entry) => [agreementPlaneKey(entry), entry]),
  );
  const named = request.agreements.flatMap((agreement) => {
    const entry = current.get(agreementPlaneKey(agreement));
    return entry === undefined ? [] : [entry];
  });
  return named.length === request.agreements.length ? named : undefined;
}

async function agreementPlaneAgreed(
  store: AgreementStore,
  settings: AgreementPlaneSettings,
  caller: Principal,
  request: AgreementRequest,
  evidence: AgreementEvidence,
): Promise<AgreementOutcome> {
  if (oidcPrincipalSubject(settings.issuer, caller) === undefined)
    return { outcome: "Absent" };
  const named = agreementPlaneCurrent(settings, request);
  if (named === undefined)
    return {
      outcome: "PoliciesChanged",
      current: { policies: [...settings.policies] },
    };
  await store.record(caller, named, evidence);
  return {
    outcome: "Agreed",
    standing: await agreementPlaneStanding(store, settings, caller),
  };
}

export function agreementPlane(
  store: AgreementStore,
  settings: AgreementPlaneSettings,
): AgreementPlane {
  return {
    policies: () => ({ policies: [...settings.policies] }),
    standing: async (caller) =>
      oidcPrincipalSubject(settings.issuer, caller) === undefined
        ? undefined
        : agreementPlaneStanding(store, settings, caller),
    agreed: (caller, request, evidence) =>
      agreementPlaneAgreed(store, settings, caller, request, evidence),
    personStanding: (principal) =>
      agreementPlaneStanding(store, settings, principal),
  };
}
