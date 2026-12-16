import assert from "node:assert/strict";

import type { FastifyInstance } from "fastify";

export function routerServed(app: FastifyInstance): readonly string[] {
  const served: string[] = [];
  const segments: string[] = [];
  for (const line of app.printRoutes().split("\n")) {
    if (line.trim() === "") continue;
    const node = /^((?:│ {3}| {4})*)[├└]── (\S+)(?: \(([A-Z, ]+)\))?$/u.exec(
      line,
    );
    assert.ok(node !== null, `a router line this suite cannot read: ${line}`);
    segments.length = (node[1] ?? "").length / 4;
    segments.push(node[2] ?? "");
    for (const method of node[3]?.split(", ") ?? [])
      served.push(`${method} ${segments.join("")}`);
  }
  return served.sort();
}
