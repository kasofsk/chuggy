import type { FastifyInstance } from "fastify";

const idleSweepMs = 100;

async function planeClosed(app: FastifyInstance): Promise<void> {
  const sweep = setInterval(() => {
    app.server.closeIdleConnections();
  }, idleSweepMs);
  try {
    await app.close();
  } finally {
    clearInterval(sweep);
  }
}

export function planeAuthorityClosing(
  app: FastifyInstance,
  authority: { close(): void },
): void {
  app.addHook("onClose", (_closed, done) => {
    authority.close();
    done();
  });
}

export function planeStopping(
  app: FastifyInstance,
  plane: string,
  pool?: { end(): Promise<void> },
  authority?: { close(): void },
): void {
  if (pool !== undefined) app.addHook("onClose", () => pool.end());
  if (authority !== undefined) planeAuthorityClosing(app, authority);
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      void planeClosed(app).catch((failure: unknown) => {
        const message =
          failure instanceof Error ? failure.message : "unknown failure";
        process.stderr.write(`${plane} shutdown: ${message}\n`);
        process.exitCode = 1;
      });
    });
  }
}
