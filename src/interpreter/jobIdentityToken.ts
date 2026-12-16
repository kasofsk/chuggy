import { textCodePointsCount } from "../contract/http.ts";
import type { JsonValue } from "./sessionTranscript.ts";

export interface JobIdentityTarget {
  readonly audience: string;
  readonly subjectBytesMax: number;
  readonly claims: Readonly<Record<string, JsonValue>>;
}

export interface JobIdentitySubject {
  readonly tenant: string;
  readonly project: string;
  readonly workload: string;
  readonly task:
    | { readonly taskKind: "Work" }
    | { readonly taskKind: "Evaluation"; readonly evaluator: number };
  readonly ticket: number;
  readonly repository?: string;
}

declare const jobIdentityIssuerBrand: unique symbol;

export type JobIdentityIssuer = string & {
  readonly [jobIdentityIssuerBrand]: true;
};

export const jobIdentityIssuerCharsMax = 255;

export const jobIdentityLifetimeSecs = 3600;

export const jobIdentityCoreClaims = [
  "iss",
  "sub",
  "aud",
  "iat",
  "exp",
  "tenant",
  "project",
  "workload",
  "task_kind",
  "evaluator",
  "ticket",
  "repository",
] as const;

const jobIdentitySafeName = /^[A-Za-z0-9._-]+$/u;

export function isJobIdentitySafeName(value: string): boolean {
  return jobIdentitySafeName.test(value);
}

export type JobIdentityRefusal =
  | { readonly reason: "TenantUnsafe" }
  | { readonly reason: "IssuerTooLong" }
  | { readonly reason: "ProjectUnsafe" }
  | { readonly reason: "WorkloadUnsafe" }
  | { readonly reason: "SubjectTooLong" }
  | { readonly reason: "ClaimReserved"; readonly claim: string };

export type JobIdentityIssuerBuilt =
  | { readonly result: "Issuer"; readonly issuer: JobIdentityIssuer }
  | {
      readonly result: "Refused";
      readonly refusal: Extract<
        JobIdentityRefusal,
        { readonly reason: "TenantUnsafe" | "IssuerTooLong" }
      >;
    };

export function jobIdentityIssuer(
  issuerBaseUrl: string,
  tenant: string,
): JobIdentityIssuerBuilt {
  if (issuerBaseUrl === "" || issuerBaseUrl.endsWith("/"))
    throw new RangeError(
      "job identity: an issuer base URL is empty or ends in a slash",
    );
  if (!isJobIdentitySafeName(tenant))
    return { result: "Refused", refusal: { reason: "TenantUnsafe" } };
  const issuer = `${issuerBaseUrl}/${tenant}`;
  if (textCodePointsCount(issuer) > jobIdentityIssuerCharsMax)
    return { result: "Refused", refusal: { reason: "IssuerTooLong" } };
  return { result: "Issuer", issuer: issuer as JobIdentityIssuer };
}

export type JobIdentityClaims = Readonly<Record<string, JsonValue>>;

export type JobIdentityClaimsBuilt =
  | { readonly result: "Claims"; readonly claims: JobIdentityClaims }
  | { readonly result: "Refused"; readonly refusal: JobIdentityRefusal };

function jobIdentityClaimsAsserted(
  subject: JobIdentitySubject,
  target: JobIdentityTarget,
  issuedAtEpochMs: number,
): void {
  if (
    !Number.isSafeInteger(target.subjectBytesMax) ||
    target.subjectBytesMax < 1
  )
    throw new RangeError(
      "job identity: a target's subject bound is no positive integer",
    );
  if (target.audience === "")
    throw new RangeError("job identity: a target's audience is empty");
  if (!Number.isSafeInteger(subject.ticket) || subject.ticket < 0)
    throw new RangeError("job identity: a ticket number is no natural number");
  if (
    subject.task.taskKind === "Evaluation" &&
    (!Number.isSafeInteger(subject.task.evaluator) ||
      subject.task.evaluator < 0)
  )
    throw new RangeError(
      "job identity: an evaluator's key is no natural number",
    );
  if (!Number.isFinite(issuedAtEpochMs) || issuedAtEpochMs < 0)
    throw new RangeError("job identity: the issue time is no instant");
}

function jobIdentityClaimsRefusal(
  subject: JobIdentitySubject,
  target: JobIdentityTarget,
  sub: string,
): JobIdentityRefusal | undefined {
  if (!isJobIdentitySafeName(subject.project))
    return { reason: "ProjectUnsafe" };
  if (!isJobIdentitySafeName(subject.workload))
    return { reason: "WorkloadUnsafe" };
  if (new TextEncoder().encode(sub).byteLength > target.subjectBytesMax)
    return { reason: "SubjectTooLong" };
  const reserved: readonly string[] = jobIdentityCoreClaims;
  const claim = Object.keys(target.claims).find((name) =>
    reserved.includes(name),
  );
  if (claim !== undefined) return { reason: "ClaimReserved", claim };
  return undefined;
}

export function jobIdentityClaims(
  subject: JobIdentitySubject,
  issuerBaseUrl: string,
  target: JobIdentityTarget,
  issuedAtEpochMs: number,
): JobIdentityClaimsBuilt {
  jobIdentityClaimsAsserted(subject, target, issuedAtEpochMs);
  const issuer = jobIdentityIssuer(issuerBaseUrl, subject.tenant);
  if (issuer.result === "Refused") return issuer;
  const taskKind = subject.task.taskKind === "Work" ? "work" : "evaluation";
  const sub = `project:${subject.project}:workload:${subject.workload}:task:${taskKind}`;
  const refusal = jobIdentityClaimsRefusal(subject, target, sub);
  if (refusal !== undefined) return { result: "Refused", refusal };
  const iat = Math.floor(issuedAtEpochMs / 1000);
  const core: [string, JsonValue][] = [
    ["iss", issuer.issuer],
    ["sub", sub],
    ["aud", target.audience],
    ["iat", iat],
    ["exp", iat + jobIdentityLifetimeSecs],
    ["tenant", subject.tenant],
    ["project", subject.project],
    ["workload", subject.workload],
    ["task_kind", taskKind],
  ];
  if (subject.task.taskKind === "Evaluation")
    core.push(["evaluator", subject.task.evaluator]);
  core.push(["ticket", subject.ticket]);
  if (subject.repository !== undefined)
    core.push(["repository", subject.repository]);
  return {
    result: "Claims",
    claims: Object.fromEntries([...core, ...Object.entries(target.claims)]),
  };
}

export interface JobIdentityDiscovery {
  readonly issuer: JobIdentityIssuer;
  readonly jwks_uri: string;
  readonly response_types_supported: readonly ["id_token"];
  readonly subject_types_supported: readonly ["public"];
  readonly id_token_signing_alg_values_supported: readonly ["RS256"];
  readonly claims_supported: readonly string[];
}

export function jobIdentityDiscovery(
  issuer: JobIdentityIssuer,
): JobIdentityDiscovery {
  return {
    issuer,
    jwks_uri: `${issuer}/jwks`,
    response_types_supported: ["id_token"],
    subject_types_supported: ["public"],
    id_token_signing_alg_values_supported: ["RS256"],
    claims_supported: [...jobIdentityCoreClaims],
  };
}

export interface JobIdentityPublicKey {
  readonly kty: "RSA";
  readonly n: string;
  readonly e: string;
  readonly kid: string;
  readonly alg: "RS256";
  readonly use: "sig";
}

export interface JobIdentityKeySet {
  readonly keys: readonly JobIdentityPublicKey[];
}

export interface JobIdentitySigner {
  sign(claims: JobIdentityClaims): Promise<string>;
  keySet(): JobIdentityKeySet;
}
