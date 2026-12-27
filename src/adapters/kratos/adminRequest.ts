import type { z } from "zod";

import {
  AccessDirectoryUnavailable,
  type AccessDirectorySettings,
} from "../../interpreter/accessDirectory.ts";
import {
  boundedJsonRequest,
  BoundedJsonUnanswered,
  type BoundedJsonAnswer,
} from "../../interpreter/boundedJsonRequest.ts";

export const kratosResponseBytesMax = 1_048_576;

export const kratosResponseReadsMax = 1_024;

export async function kratosAsked(
  settings: AccessDirectorySettings,
  fetcher: typeof fetch,
  url: URL,
  body?: unknown,
): Promise<BoundedJsonAnswer> {
  try {
    return await boundedJsonRequest({
      fetcher,
      url,
      method: body === undefined ? "GET" : "POST",
      signal: AbortSignal.timeout(settings.requestTimeoutMs),
      bytesMax: kratosResponseBytesMax,
      readsMax: kratosResponseReadsMax,
      ...(body === undefined ? {} : { body }),
    });
  } catch (failure) {
    if (failure instanceof BoundedJsonUnanswered)
      throw new AccessDirectoryUnavailable(failure.message);
    throw failure;
  }
}

export function kratosRead<T>(
  answer: BoundedJsonAnswer,
  status: number,
  schema: z.ZodType<T>,
  what: string,
): T {
  if (answer.status !== status)
    throw new AccessDirectoryUnavailable(
      `${what} answered ${String(answer.status)}`,
    );
  const read = schema.safeParse(answer.json);
  if (!read.success)
    throw new AccessDirectoryUnavailable(`${what} answered an unreadable body`);
  return read.data;
}

export function kratosAdminUrl(
  settings: AccessDirectorySettings,
  path: string,
  query: readonly (readonly [string, string])[],
): URL {
  const url = new URL(path, settings.adminUrl);
  for (const [name, value] of query) url.searchParams.append(name, value);
  return url;
}
