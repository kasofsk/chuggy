import assert from "node:assert/strict";
import http from "node:http";
import net from "node:net";
import { setTimeout as delay } from "node:timers/promises";

export interface Held {
  readonly status: number;
  readonly headers: http.IncomingHttpHeaders;
  body(): string;
  closed(): boolean;

  failed(): boolean;
  close(): void;
}

export function requestsClosedCounted(server: http.Server): () => number {
  let closed = 0;
  server.on("request", (request: http.IncomingMessage) => {
    request.once("close", () => {
      closed += 1;
    });
  });
  return () => closed;
}

export function held(
  port: number,
  path: string,
  headers: Readonly<Record<string, string>>,
): Promise<Held> {
  return new Promise((resolve, reject) => {
    let body = "";
    const request = http.request(
      { host: "127.0.0.1", port, path, headers },
      (response) => {
        let ended = false;
        let failed = false;
        response.on("error", () => {
          failed = true;
        });
        response.setEncoding("utf8");
        response.on("data", (chunk: string) => {
          body += chunk;
        });
        response.on("end", () => {
          ended = true;
        });
        resolve({
          status: response.statusCode ?? 0,
          headers: response.headers,
          body: () => body,
          closed: () => ended,
          failed: () => failed,
          close: () => {
            request.destroy();
          },
        });
      },
    );
    request.on("error", reject);
    request.end();
  });
}

export function abandoning(
  port: number,
  path: string,
  headers: Readonly<Record<string, string>>,
): http.ClientRequest {
  const request = http.request({ host: "127.0.0.1", port, path, headers });
  request.on("error", () => undefined);
  request.end();
  return request;
}

export function unreading(
  port: number,
  path: string,
  headers: Readonly<Record<string, string>>,
): net.Socket {
  const socket = net.connect({ host: "127.0.0.1", port });
  socket.pause();
  socket.on("error", () => undefined);
  const head = Object.entries({ host: "127.0.0.1", ...headers })
    .map(([name, value]) => `${name}: ${value}\r\n`)
    .join("");
  socket.write(`GET ${path} HTTP/1.1\r\n${head}\r\n`);
  return socket;
}

export function readOut(socket: net.Socket): Promise<number> {
  return new Promise((resolve) => {
    let bytes = 0;
    if (socket.destroyed) {
      resolve(bytes);
      return;
    }
    socket.on("data", (chunk: Buffer) => {
      bytes += chunk.length;
    });
    for (const ended of ["error", "end", "close"] as const)
      socket.once(ended, () => {
        resolve(bytes);
      });
    socket.resume();
  });
}

const pollAttemptsMax = 400;
const pollIntervalMs = 10;

export async function reaches(reading: () => boolean): Promise<boolean> {
  for (let attempt = 0; attempt < pollAttemptsMax; attempt += 1) {
    if (reading()) return true;
    await delay(pollIntervalMs);
  }
  return false;
}

function lines(found: Held): string[] {
  return found.body().split("\n").slice(0, -1);
}

export function payloads(found: Held): unknown[] {
  return lines(found)
    .filter((line) => line.startsWith("data: "))
    .map((line) => JSON.parse(line.slice("data: ".length)) as unknown);
}

export function identities(found: Held): string[] {
  return lines(found)
    .filter((line) => line.startsWith("event: ") || line.startsWith("id: "))
    .map((line) => line.trim());
}

export async function assertServerBusy(refused: Held): Promise<void> {
  assert.equal(refused.status, 503);
  assert.equal(refused.headers["retry-after"], "1");
  assert.ok(
    (refused.headers["content-type"] ?? "").includes("vnd.chuggy.v1+json"),
  );
  assert.ok(await reaches(() => refused.body().includes("ServerBusy")));
}
