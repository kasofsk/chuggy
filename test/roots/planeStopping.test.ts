import assert from "node:assert/strict";
import { test } from "node:test";

import { signalledCommandRun } from "./harness.ts";

const neverEnded = 3;

const giveUpMs = 10_000;

const sweptAskMs = 5;
const sweptWaitMsMax = 5_000;

const program = (pooled: boolean): string => `
  const { planeStopping } = await import('./src/roots/planeStopping.ts');
  const { default: fastify } = await import('fastify');
  const http = await import('node:http');
  const seen = [];
  const app = fastify();
  /** A sweep is a close of connections once the server has stopped listening; its own close of the idle ones comes while it still is. */
  let swept = 0;
  for (const closing of ['closeIdleConnections', 'closeAllConnections']) {
    const closes = app.server[closing].bind(app.server);
    app.server[closing] = () => {
      if (!app.server.listening) swept += 1;
      closes();
    };
  }
  app.get('/held', async () => {
    process.stdout.write('held\\n');
    const deadline = Date.now() + ${String(sweptWaitMsMax)};
    while ((app.server.listening || swept === 0) && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, ${String(sweptAskMs)}));
    seen.push(swept === 0 ? 'no sweep came' : 'answered');
    return {};
  });
  planeStopping(
    app,
    'a plane',
    ${pooled ? "{ end: () => { seen.push('pool ended'); return Promise.resolve(); } }" : "undefined"},
  );
  process.on('exit', () => {
    process.stdout.write(JSON.stringify(seen));
  });
  setTimeout(() => process.exit(${String(neverEnded)}), ${String(giveUpMs)}).unref();
  await app.listen({ host: '127.0.0.1', port: 0 });
  const kept = new http.Agent({ keepAlive: true });
  http
    .get({ host: '127.0.0.1', port: app.server.address().port, path: '/held', agent: kept }, (heard) => {
      seen.push('heard ' + String(heard.statusCode));
      heard.resume();
    })
    .on('error', () => seen.push('heard nothing'));
`;

async function stopped(pooled: boolean): Promise<string[]> {
  const { code, stdout } = await signalledCommandRun(program(pooled), (out) =>
    out.includes("held\n"),
  );
  assert.equal(code, 0, stdout);
  return JSON.parse(stdout.slice("held\n".length)) as string[];
}

test("a signalled plane answers the request it holds, ends its pool once it has, and exits though its caller kept the connection", async () => {
  const seen = await stopped(true);
  assert.deepEqual(
    seen.filter((each) => !each.startsWith("heard")),
    ["answered", "pool ended"],
  );
  assert.deepEqual(
    seen.filter((each) => each.startsWith("heard")),
    ["heard 200"],
  );
});

test("a signalled plane with no pool answers the request it holds and exits", async () => {
  assert.deepEqual(await stopped(false), ["answered", "heard 200"]);
});
