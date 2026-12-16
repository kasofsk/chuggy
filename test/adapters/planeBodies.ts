import assert from "node:assert/strict";
import http from "node:http";

import type { FastifyInstance } from "fastify";

import type { WorkerPlaneRoute } from "../../src/contract/workerPlane.ts";

const planeAnswerWaitMs = 10_000;

const planeUnendingChunkMs = 10;

const planeUnendingChunk = Buffer.alloc(1_024, "{");

const planeCharHeaviest = "\u{1F600}";

export interface PlaneHeaviest {
  readonly rest?: string;
  readonly headers: Readonly<Record<string, string>>;
  readonly payload: string | Buffer;
  readonly status: number;
}

export interface PlaneAnswered {
  readonly status: number;
  readonly body: string;
}

export async function planeListening(app: FastifyInstance): Promise<number> {
  await app.listen({ host: "127.0.0.1", port: 0 });
  const address = app.server.address();
  assert.ok(address !== null && typeof address !== "string");
  return address.port;
}

export function planeUnendingAnswered(
  port: number,
  method: string,
  path: string,
  headers: Readonly<Record<string, string>>,
): Promise<PlaneAnswered> {
  return new Promise((resolve, reject) => {
    const request = http.request({
      host: "127.0.0.1",
      port,
      method,
      path,
      headers: { ...headers, "transfer-encoding": "chunked" },
      signal: AbortSignal.timeout(planeAnswerWaitMs),
    });
    const writing = setInterval(
      () => request.write(planeUnendingChunk),
      planeUnendingChunkMs,
    );
    request.on("close", () => {
      clearInterval(writing);
    });
    request.on("error", (error) => {
      reject(
        new Error(`${method} ${path} was not answered while its body arrived`, {
          cause: error,
        }),
      );
    });
    request.on("response", (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => {
        resolve({
          status: response.statusCode ?? 0,
          body: Buffer.concat(chunks).toString(),
        });
        request.destroy();
      });
    });
  });
}

export function planeChunkedAnswered(
  port: number,
  method: string,
  path: string,
  headers: Readonly<Record<string, string>>,
  body = "",
): Promise<PlaneAnswered> {
  return new Promise((resolve, reject) => {
    const request = http.request({
      host: "127.0.0.1",
      port,
      method,
      path,
      headers: { ...headers, "transfer-encoding": "chunked" },
      signal: AbortSignal.timeout(planeAnswerWaitMs),
    });
    request.on("error", reject);
    request.on("response", (response) => {
      const chunks: Buffer[] = [];
      response.on("data", (chunk: Buffer) => chunks.push(chunk));
      response.on("end", () => {
        resolve({
          status: response.statusCode ?? 0,
          body: Buffer.concat(chunks).toString(),
        });
      });
    });
    request.end(body);
  });
}

export function planeTextHeaviest(chars: number): string {
  return planeCharHeaviest.repeat(chars);
}

export function planeJsonHeaviest(value: unknown): string {
  return JSON.stringify(value).replace(/[\u{10000}-\u{10FFFF}]/gu, (char) =>
    [...Array(char.length).keys()]
      .map((unit) => `\\u${char.charCodeAt(unit).toString(16)}`)
      .join(""),
  );
}

export async function planeHeaviestTaken<Name extends string>(
  app: Pick<FastifyInstance, "inject">,
  routes: Readonly<Record<Name, WorkerPlaneRoute>>,
  served: Readonly<Record<Name, { readonly bodyBytesMax: number }>>,
  heaviest: Readonly<Record<Name, PlaneHeaviest | undefined>>,
  caller: Readonly<Record<string, string>>,
): Promise<void> {
  for (const name of Object.keys(heaviest) as Name[]) {
    const call = heaviest[name];
    if (call === undefined) continue;
    const { method, path } = routes[name];
    const url = path.replace("*", call.rest ?? "");
    const headers = { ...caller, ...call.headers };
    const taken = await app.inject({
      method,
      url,
      headers,
      payload: call.payload,
    });
    assert.equal(taken.statusCode, call.status, `${name}: ${taken.body}`);
    const past = await app.inject({
      method,
      url,
      headers,
      payload: Buffer.alloc(served[name].bodyBytesMax + 1, " "),
    });
    assert.equal(past.statusCode, 413, name);
  }
}
