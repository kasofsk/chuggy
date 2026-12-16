export type MetricsLabels = Readonly<Record<string, string>>;

export interface MetricsValueSample {
  readonly labels: MetricsLabels;
  readonly value: number;
  readonly createdSecs?: number;
}

export interface MetricsHistogramSample {
  readonly labels: MetricsLabels;
  readonly bucketCounts: readonly number[];
  readonly sum: number;
  readonly createdSecs?: number;
}

export type MetricsFamily =
  | {
      readonly type: "counter" | "gauge";
      readonly name: string;
      readonly help: string;
      readonly samples: readonly MetricsValueSample[];
    }
  | {
      readonly type: "histogram";
      readonly name: string;
      readonly help: string;
      readonly bounds: readonly number[];
      readonly samples: readonly MetricsHistogramSample[];
    };

export function metricsFamilySeries(
  families: readonly MetricsFamily[],
): number {
  return families.reduce(
    (series, family) =>
      series +
      family.samples.length *
        (family.type === "histogram" ? family.bounds.length + 3 : 1) +
      family.samples.filter((sample) => sample.createdSecs !== undefined)
        .length,
    0,
  );
}
