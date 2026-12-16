import { classify } from "../../../../src/contract/outcomes.ts";
import type { ApiOutcome } from "../../../../src/contract/outcomes.ts";
import { nativeHttpMediaType } from "../../../../src/contract/http.ts";
import { agreementRequiredCode } from "../../../../src/contract/rosters.ts";

import type { Copy, CopyOrData } from "./copy.ts";

export const apiTimeoutMsDefault = 15_000;
export const apiAttemptsMax = 3;

export interface ApiFetchInit {
  readonly method: string;
  readonly headers: Record<string, string>;
  readonly body?: string | Uint8Array<ArrayBuffer>;
  readonly signal: AbortSignal;
}

export type ApiFetchPort = (
  url: string,
  init: ApiFetchInit,
) => Promise<Response>;

export interface ApiPorts {
  readonly fetch: ApiFetchPort;
  readonly bearer: () => Promise<string | undefined>;
  readonly sleepMs: (
    ms: number,
    signal: AbortSignal | undefined,
  ) => Promise<void>;
  readonly renew?: () => Promise<boolean>;
  readonly refused?: () => Promise<void>;
  readonly agreementRequired?: () => void;
}

export interface ApiBytes {
  readonly mediaType: string;
  readonly content: Uint8Array<ArrayBuffer>;
}

export interface ApiRequest {
  readonly method: string;
  readonly path: string;
  readonly body?: unknown;
  readonly bytes?: ApiBytes;
  readonly idempotencyKey?: string;
  readonly timeoutMs?: number;
  readonly signal?: AbortSignal;
}

type ApiRefusal = Exclude<
  ApiOutcome,
  { readonly outcome: "Ok" } | { readonly outcome: "Accepted" }
>;

type ApiNoAnswer =
  | { readonly outcome: "Unreachable"; readonly reason: CopyOrData }
  | {
      readonly outcome: "Unreadable";
      readonly reason: CopyOrData;
      readonly shapeRefused?: true;
    };

export type ApiResult<T> =
  { readonly outcome: "Ok"; readonly value: T } | ApiRefusal | ApiNoAnswer;

export type ApiFailure = Exclude<
  ApiResult<unknown>,
  { readonly outcome: "Ok" }
>;

export class ApiOutcomeError extends Error {
  readonly result: ApiFailure;

  constructor(result: ApiFailure, message: string) {
    super(message);
    this.name = "ApiOutcomeError";
    this.result = result;
  }
}

export function apiOrThrow<T>(
  result: ApiResult<T>,
  reason: (failure: ApiFailure) => string,
): T {
  if (result.outcome === "Ok") return result.value;
  throw new ApiOutcomeError(result, reason(result));
}

export class ApiStopped extends Error {
  readonly copy: Copy;

  constructor(copy: Copy) {
    super(copy.id);
    this.name = "ApiStopped";
    this.copy = copy;
  }
}

interface ApiDeadline {
  readonly signal: AbortSignal;
  readonly done: () => void;
}

function apiDeadline(
  timeoutMs: number,
  caller: AbortSignal | undefined,
): ApiDeadline {
  const controller = new AbortController();
  const timer = setTimeout(() => {
    controller.abort(new ApiStopped({ id: "api-reason-deadline" }));
  }, timeoutMs);
  const relay = () => {
    controller.abort(new ApiStopped({ id: "api-reason-abandoned" }));
  };
  caller?.addEventListener("abort", relay, { once: true });
  return {
    signal: controller.signal,
    done: () => {
      clearTimeout(timer);
      caller?.removeEventListener("abort", relay);
    },
  };
}

function apiHeaders(
  bearer: string | undefined,
  request: ApiRequest,
  hasBody: boolean,
): Record<string, string> {
  const headers: Record<string, string> = { accept: nativeHttpMediaType };
  if (bearer !== undefined) headers["authorization"] = `Bearer ${bearer}`;
  if (request.bytes !== undefined)
    headers["content-type"] = request.bytes.mediaType;
  else if (hasBody) headers["content-type"] = nativeHttpMediaType;
  if (request.idempotencyKey !== undefined)
    headers["idempotency-key"] = request.idempotencyKey;
  return headers;
}

type ApiAnswer = ApiOutcome | ApiNoAnswer;

function apiAnswer(response: Response, text: string): ApiAnswer {
  const header = (name: string) => response.headers.get(name);
  if (text.trim() === "") return classify(response.status, header, undefined);
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch (failure: unknown) {
    const bare = classify(response.status, header, undefined);
    return bare.outcome === "Ok" || bare.outcome === "Accepted"
      ? { outcome: "Unreadable", reason: apiReason(failure) }
      : bare;
  }
  return classify(response.status, header, body);
}

async function apiOnce(
  ports: ApiPorts,
  request: ApiRequest,
): Promise<ApiAnswer> {
  const deadline = apiDeadline(
    request.timeoutMs ?? apiTimeoutMsDefault,
    request.signal,
  );
  try {
    const body =
      request.bytes?.content ??
      (request.body === undefined ? undefined : JSON.stringify(request.body));
    const response = await ports.fetch(request.path, {
      method: request.method,
      headers: apiHeaders(await ports.bearer(), request, body !== undefined),
      ...(body === undefined ? {} : { body }),
      signal: deadline.signal,
    });
    return apiAnswer(response, await response.text());
  } finally {
    deadline.done();
  }
}

function apiReason(failure: unknown): CopyOrData {
  if (failure instanceof ApiStopped) return failure.copy;
  return failure instanceof Error
    ? failure.message
    : { id: "api-reason-failed" };
}

async function apiAttempts(
  ports: ApiPorts,
  request: ApiRequest,
): Promise<ApiAnswer> {
  let last: ApiAnswer | undefined;
  for (let attempt = 0; attempt < apiAttemptsMax; attempt += 1) {
    try {
      last = await apiOnce(ports, request);
    } catch (failure: unknown) {
      return { outcome: "Unreachable", reason: apiReason(failure) };
    }
    if (last.outcome !== "Retryable") return last;
    if (attempt + 1 === apiAttemptsMax) return last;
    await ports.sleepMs(last.retryAfterSeconds * 1_000, request.signal);
  }
  return (
    last ?? { outcome: "Unreachable", reason: { id: "api-reason-unattempted" } }
  );
}

async function apiSendRenewed(
  ports: ApiPorts,
  request: ApiRequest,
): Promise<ApiAnswer> {
  const answered = await apiAttempts(ports, request);
  if (answered.outcome !== "Unauthenticated" || ports.renew === undefined)
    return answered;
  if (!(await ports.renew())) return answered;
  const again = await apiAttempts(ports, request);
  if (again.outcome === "Unauthenticated") await ports.refused?.();
  return again;
}

export function apiAgreementRequired(answer: ApiAnswer): boolean {
  return (
    answer.outcome === "Rejected" &&
    answer.status === 403 &&
    answer.code === agreementRequiredCode
  );
}

export async function apiSend(
  ports: ApiPorts,
  request: ApiRequest,
): Promise<ApiAnswer> {
  const answered = await apiSendRenewed(ports, request);
  if (apiAgreementRequired(answered)) ports.agreementRequired?.();
  return answered;
}

export async function apiRead<T>(
  ports: ApiPorts,
  request: ApiRequest,
  parse: (value: unknown) => T,
): Promise<ApiResult<T>> {
  const outcome = await apiSend(ports, request);
  if (outcome.outcome !== "Ok" && outcome.outcome !== "Accepted")
    return outcome;
  try {
    return { outcome: "Ok", value: parse(outcome.body) };
  } catch (failure: unknown) {
    return {
      outcome: "Unreadable",
      reason: apiReason(failure),
      shapeRefused: true,
    };
  }
}
