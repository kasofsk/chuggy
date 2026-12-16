import type {
  MetricsFamily,
  MetricsHistogramSample,
  MetricsLabels,
} from "../../interpreter/metricsFamily.ts";

export const metricsExpositionContentType =
  "text/plain; version=0.0.4; charset=utf-8";

export const metricsExpositionOpenMetricsContentType =
  "application/openmetrics-text; version=1.0.0; charset=utf-8";

export type MetricsExpositionFormat = "Text" | "OpenMetrics";

const metricsExpositionAcceptRangesMax = 64;

const metricsExpositionWeightPattern =
  /^(?:0(?:\.[0-9]{0,3})?|1(?:\.0{0,3})?)$/u;

const metricNamePattern = /^[a-zA-Z_:][a-zA-Z0-9_:]*$/u;

const labelNamePattern = /^[a-zA-Z_][a-zA-Z0-9_]*$/u;

function metricsExpositionName(name: string): string {
  if (!metricNamePattern.test(name))
    throw new RangeError(
      `metrics: ${JSON.stringify(name)} is not a metric name`,
    );
  return name;
}

function metricsExpositionLabelName(name: string, histogram: boolean): string {
  if (
    !labelNamePattern.test(name) ||
    name.startsWith("__") ||
    (histogram && name === "le")
  )
    throw new RangeError(
      `metrics: ${JSON.stringify(name)} is not a label name`,
    );
  return name;
}

function metricsExpositionLabelValue(value: string): string {
  return value
    .replaceAll("\\", "\\\\")
    .replaceAll('"', '\\"')
    .replaceAll("\n", "\\n");
}

function metricsExpositionHelp(help: string): string {
  return help.replaceAll("\\", "\\\\").replaceAll("\n", "\\n");
}

function metricsExpositionNumber(value: number): string {
  if (Number.isNaN(value)) return "NaN";
  if (value === Infinity) return "+Inf";
  if (value === -Infinity) return "-Inf";
  return String(value);
}

function metricsExpositionLabels(
  labels: MetricsLabels,
  histogram: boolean,
  le?: string,
): string {
  const pairs = Object.entries(labels).map(
    ([name, value]) =>
      `${metricsExpositionLabelName(name, histogram)}="${metricsExpositionLabelValue(value)}"`,
  );
  if (le !== undefined) pairs.push(`le="${le}"`);
  return pairs.length === 0 ? "" : `{${pairs.join(",")}}`;
}

function metricsExpositionHistogram(
  name: string,
  bounds: readonly number[],
  sample: MetricsHistogramSample,
): readonly string[] {
  if (sample.bucketCounts.length !== bounds.length + 1)
    throw new RangeError(`metrics: ${name} has a sample of the wrong buckets`);
  const lines: string[] = [];
  let cumulative = 0;
  for (const [index, count] of sample.bucketCounts.entries()) {
    cumulative += count;
    const bound = bounds[index];
    const le = bound === undefined ? "+Inf" : metricsExpositionNumber(bound);
    lines.push(
      `${name}_bucket${metricsExpositionLabels(sample.labels, true, le)} ${metricsExpositionNumber(cumulative)}`,
    );
  }
  const labels = metricsExpositionLabels(sample.labels, true);
  lines.push(`${name}_sum${labels} ${metricsExpositionNumber(sample.sum)}`);
  lines.push(`${name}_count${labels} ${metricsExpositionNumber(cumulative)}`);
  return lines;
}

function metricsExpositionBoundsAscend(bounds: readonly number[]): boolean {
  return bounds.every(
    (bound, index) =>
      Number.isFinite(bound) && (bounds[index - 1] ?? -Infinity) < bound,
  );
}

function metricsExpositionFamily(family: MetricsFamily): readonly string[] {
  const name = metricsExpositionName(family.name);
  const head = [
    `# HELP ${name} ${metricsExpositionHelp(family.help)}`,
    `# TYPE ${name} ${family.type}`,
  ];
  if (family.type !== "histogram")
    return [
      ...head,
      ...family.samples.map(
        (sample) =>
          `${name}${metricsExpositionLabels(sample.labels, false)} ${metricsExpositionNumber(sample.value)}`,
      ),
    ];
  if (!metricsExpositionBoundsAscend(family.bounds))
    throw new RangeError(`metrics: ${name}'s bounds do not ascend`);
  return [
    ...head,
    ...family.samples.flatMap((sample) =>
      metricsExpositionHistogram(name, family.bounds, sample),
    ),
  ];
}

export function metricsExposition(families: readonly MetricsFamily[]): string {
  return families
    .flatMap(metricsExpositionFamily)
    .map((line) => `${line}\n`)
    .join("");
}

function metricsExpositionRange(
  range: string,
):
  | { readonly format: MetricsExpositionFormat; readonly weight: number }
  | undefined {
  const [type = "", ...parameters] = range
    .split(";")
    .map((part) => part.trim().toLowerCase());
  const named = new Map(
    parameters.map((parameter) => {
      const [name = "", value = ""] = parameter.split("=", 2);
      return [name.trim(), value.trim().replace(/^"(.*)"$/u, "$1")];
    }),
  );
  const q = named.get("q") ?? "1";
  const version = named.get("version");
  if (!metricsExpositionWeightPattern.test(q)) return undefined;
  const format: MetricsExpositionFormat | undefined =
    type === "application/openmetrics-text" &&
    (version === undefined || version === "1.0.0")
      ? "OpenMetrics"
      : (type === "text/plain" &&
            (version === undefined || version === "0.0.4")) ||
          type === "*/*"
        ? "Text"
        : undefined;
  return format === undefined ? undefined : { format, weight: Number(q) };
}

export function metricsExpositionNegotiated(
  accept: string | undefined,
): MetricsExpositionFormat {
  let chosen: { format: MetricsExpositionFormat; weight: number } = {
    format: "Text",
    weight: 0,
  };
  for (const range of (accept ?? "")
    .split(",")
    .slice(0, metricsExpositionAcceptRangesMax)) {
    const ranked = metricsExpositionRange(range);
    if (ranked !== undefined && ranked.weight > chosen.weight) chosen = ranked;
  }
  return chosen.format;
}

function metricsExpositionOpenMetricsHelp(help: string): string {
  return metricsExpositionHelp(help).replaceAll('"', '\\"');
}

function metricsExpositionOpenMetricsBound(bound: number): string {
  return Number.isInteger(bound)
    ? bound.toFixed(1)
    : metricsExpositionNumber(bound);
}

function metricsExpositionOpenMetricsCreated(
  name: string,
  labels: string,
  createdSecs: number | undefined,
): readonly string[] {
  if (createdSecs === undefined) return [];
  if (!Number.isFinite(createdSecs))
    throw new RangeError(`metrics: ${name} began at no finite time`);
  return [`${name}_created${labels} ${String(createdSecs)}`];
}

function metricsExpositionOpenMetricsHistogram(
  name: string,
  bounds: readonly number[],
  sample: MetricsHistogramSample,
): readonly string[] {
  if (sample.bucketCounts.length !== bounds.length + 1)
    throw new RangeError(`metrics: ${name} has a sample of the wrong buckets`);
  const labels = metricsExpositionLabels(sample.labels, true);
  let cumulative = 0;
  const buckets = sample.bucketCounts.map((count, index) => {
    cumulative += count;
    const bound = bounds[index];
    const le =
      bound === undefined ? "+Inf" : metricsExpositionOpenMetricsBound(bound);
    return `${name}_bucket${metricsExpositionLabels(sample.labels, true, le)} ${metricsExpositionNumber(cumulative)}`;
  });
  return [
    ...buckets,
    `${name}_count${labels} ${metricsExpositionNumber(cumulative)}`,
    `${name}_sum${labels} ${metricsExpositionNumber(sample.sum)}`,
    ...metricsExpositionOpenMetricsCreated(name, labels, sample.createdSecs),
  ];
}

const metricsExpositionOpenMetricsCounterSuffix = "_total";

function metricsExpositionOpenMetricsNames(family: MetricsFamily): {
  readonly name: string;
  readonly written: readonly string[];
} {
  const named = metricsExpositionName(family.name);
  switch (family.type) {
    case "counter": {
      const name = named.endsWith(metricsExpositionOpenMetricsCounterSuffix)
        ? named.slice(0, -metricsExpositionOpenMetricsCounterSuffix.length)
        : "";
      if (!metricNamePattern.test(name))
        throw new RangeError(`metrics: counter ${named} is not named _total`);
      return { name, written: [name, named, `${name}_created`] };
    }
    case "gauge":
      return { name: named, written: [named] };
    case "histogram":
      return {
        name: named,
        written: ["", "_bucket", "_count", "_sum", "_created"].map(
          (suffix) => `${named}${suffix}`,
        ),
      };
  }
}

function metricsExpositionOpenMetricsFamily(
  family: MetricsFamily,
  name: string,
): readonly string[] {
  const head = [
    `# TYPE ${name} ${family.type}`,
    `# HELP ${name} ${metricsExpositionOpenMetricsHelp(family.help)}`,
  ];
  if (family.type === "histogram") {
    if (!metricsExpositionBoundsAscend(family.bounds))
      throw new RangeError(`metrics: ${name}'s bounds do not ascend`);
    return [
      ...head,
      ...family.samples.flatMap((sample) =>
        metricsExpositionOpenMetricsHistogram(name, family.bounds, sample),
      ),
    ];
  }
  const sampled = family.type === "counter" ? `${name}_total` : name;
  return [
    ...head,
    ...family.samples.flatMap((sample) => {
      if (family.type === "gauge" && sample.createdSecs !== undefined)
        throw new RangeError(`metrics: gauge ${name} names when it began`);
      const labels = metricsExpositionLabels(sample.labels, false);
      return [
        `${sampled}${labels} ${metricsExpositionNumber(sample.value)}`,
        ...metricsExpositionOpenMetricsCreated(
          name,
          labels,
          sample.createdSecs,
        ),
      ];
    }),
  ];
}

export function metricsExpositionOpenMetrics(
  families: readonly MetricsFamily[],
): string {
  const written = new Set<string>();
  const lines = families.flatMap((family) => {
    const names = metricsExpositionOpenMetricsNames(family);
    for (const sample of names.written) {
      if (written.has(sample))
        throw new RangeError(`metrics: ${sample} is written by two families`);
      written.add(sample);
    }
    return metricsExpositionOpenMetricsFamily(family, names.name);
  });
  return [...lines, "# EOF"].map((line) => `${line}\n`).join("");
}

export function metricsExpositionPage(
  families: readonly MetricsFamily[],
  format: MetricsExpositionFormat,
): { readonly contentType: string; readonly page: string } {
  switch (format) {
    case "Text":
      return {
        contentType: metricsExpositionContentType,
        page: metricsExposition(families),
      };
    case "OpenMetrics":
      return {
        contentType: metricsExpositionOpenMetricsContentType,
        page: metricsExpositionOpenMetrics(families),
      };
  }
}
