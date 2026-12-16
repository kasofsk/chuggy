import { z } from "zod";

import {
  WorkerPoolClientUnavailable,
  type WorkerPoolClients,
  type WorkerPoolClientSecret,
} from "../../interpreter/workerPool.ts";

const hydraClientsPath = "admin/clients";

export const hydraResponseBytesMax = 64 * 1024;

const hydraCreatedClientSchema = z.object({
  client_id: z.string().min(1),
  client_secret: z.string().min(1),
});

export interface HydraClientSettings {
  readonly adminUrl: string;
  readonly audience: string;
  readonly requestTimeoutMs: number;
}

export function checkedHydraClientSettings(
  input: HydraClientSettings,
): HydraClientSettings {
  const url = new URL(input.adminUrl);
  if (url.protocol !== "http:" && url.protocol !== "https:")
    throw new RangeError("Hydra admin URL must be HTTP or HTTPS");
  if (url.username !== "" || url.password !== "")
    throw new RangeError("Hydra admin URL must carry no credentials");
  if (input.audience.length === 0)
    throw new RangeError("Hydra client audience is empty");
  if (
    !Number.isSafeInteger(input.requestTimeoutMs) ||
    input.requestTimeoutMs < 1
  )
    throw new RangeError("Hydra admin timeout must be a positive integer");
  return { ...input, adminUrl: url.toString() };
}

async function hydraBoundedText(response: Response): Promise<string> {
  if (response.body === null) return "";
  const decoder = new TextDecoder("utf-8", { fatal: false });
  const reader = response.body.getReader();
  let text = "";
  let weighed = 0;
  for (let read = await reader.read(); !read.done; read = await reader.read()) {
    weighed += (read.value as Uint8Array).byteLength;
    if (weighed > hydraResponseBytesMax) {
      await reader.cancel("the issuer's answer is past its bound");
      throw new WorkerPoolClientUnavailable("the answer is past its bound");
    }
    text += decoder.decode(read.value as Uint8Array, { stream: true });
  }
  return text + decoder.decode();
}

async function hydraRequest(input: {
  readonly url: URL;
  readonly method: string;
  readonly settings: HydraClientSettings;
  readonly fetcher: typeof fetch;
  readonly body?: unknown;
  readonly absentIsDone?: boolean;
}): Promise<unknown> {
  const what = `${input.method} ${input.url.pathname}`;
  let answered: Response;
  try {
    answered = await input.fetcher(input.url, {
      method: input.method,
      signal: AbortSignal.timeout(input.settings.requestTimeoutMs),
      headers: {
        accept: "application/json",
        ...(input.body === undefined
          ? {}
          : { "content-type": "application/json" }),
      },
      ...(input.body === undefined ? {} : { body: JSON.stringify(input.body) }),
    });
  } catch (failure) {
    throw new WorkerPoolClientUnavailable(
      `${what} did not complete: ${failure instanceof Error ? failure.message : "unknown fault"}`,
    );
  }
  const text = await hydraBoundedText(answered);
  if (answered.status === 404 && input.absentIsDone === true) return undefined;
  if (!answered.ok)
    throw new WorkerPoolClientUnavailable(
      `${what} answered ${String(answered.status)}`,
    );
  if (text.length === 0) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new WorkerPoolClientUnavailable(`${what} answered no JSON`);
  }
}

function hydraPoolClientBody(
  clientId: string,
  settings: HydraClientSettings,
): Record<string, unknown> {
  return {
    client_id: clientId,
    client_name: clientId,
    grant_types: ["client_credentials"],
    response_types: [],
    audience: [settings.audience],
    token_endpoint_auth_method: "client_secret_basic",
    scope: "",
  };
}

export function hydraWorkerPoolClients(
  input: HydraClientSettings,
  fetcher: typeof fetch = fetch,
): WorkerPoolClients {
  const settings = checkedHydraClientSettings(input);
  return {
    create: async (clientId): Promise<WorkerPoolClientSecret> => {
      const created = hydraCreatedClientSchema.safeParse(
        await hydraRequest({
          url: new URL(hydraClientsPath, settings.adminUrl),
          method: "POST",
          settings,
          fetcher,
          body: hydraPoolClientBody(clientId, settings),
        }),
      );
      if (!created.success)
        throw new WorkerPoolClientUnavailable(
          "the issuer registered a client it returned no secret for",
        );
      return {
        clientId: created.data.client_id,
        clientSecret: created.data.client_secret,
      };
    },
    remove: async (clientId) => {
      await hydraRequest({
        url: new URL(
          `${hydraClientsPath}/${encodeURIComponent(clientId)}`,
          settings.adminUrl,
        ),
        method: "DELETE",
        settings,
        fetcher,
        absentIsDone: true,
      });
    },
  };
}
