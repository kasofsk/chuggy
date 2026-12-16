import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

export function telemetryObservations(silent: object): readonly string[] {
  return Object.keys(silent).sort();
}

type Observed = string | number | undefined;

function telemetrySink<Metrics>(
  names: readonly string[],
  body: (name: string) => (...args: Observed[]) => void,
): Metrics {
  return Object.fromEntries(
    names.map((name) => [name, body(name)]),
  ) as unknown as Metrics;
}

export function telemetryRecording<Metrics>(
  names: readonly string[],
  seen: string[],
): Metrics {
  return telemetrySink<Metrics>(names, (name) => (...args) => {
    seen.push([name, ...args.filter((arg) => arg !== undefined)].join(":"));
  });
}

export function telemetryThrowing<Metrics>(
  names: readonly string[],
  thrown: string[],
): Metrics {
  return telemetrySink<Metrics>(names, (name) => () => {
    thrown.push(name);
    throw new Error(`telemetry ${name} failed`);
  });
}

const telemetrySourceRoot = join(import.meta.dirname, "..", "..", "src");

export function telemetryEmitted(recorder: string): ReadonlySet<string> {
  const emitted = new Set<string>();
  for (const entry of readdirSync(telemetrySourceRoot, {
    recursive: true,
    encoding: "utf8",
  })) {
    if (!entry.endsWith(".ts")) continue;
    const source = readFileSync(join(telemetrySourceRoot, entry), "utf8");
    if (!source.includes(`${recorder}(`)) continue;
    for (const match of source.matchAll(/\bmetrics\.(\w+)\(/g)) {
      const name = match[1];
      if (name !== undefined) emitted.add(name);
    }
  }
  return emitted;
}
