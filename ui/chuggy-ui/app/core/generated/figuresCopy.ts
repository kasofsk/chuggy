export interface FiguresCopy {
  readonly "figures-absent-instant": Record<never, never>;
  readonly "figures-absent-run": Record<never, never>;
  readonly "figures-absent-cost": Record<never, never>;
  readonly "figures-absent-tokens": Record<never, never>;
  readonly "figures-absent-duration": Record<never, never>;
  readonly "figures-absent-revision": Record<never, never>;
  readonly "figures-absent-waiting": Record<never, never>;
  readonly "figures-basis-list": Record<never, never>;
  readonly "figures-basis-mixed": Record<never, never>;
  readonly "figures-basis-title": Record<never, never>;
  readonly "figures-cost-capped": {
    readonly spent: unknown;
    readonly cap: unknown;
  };
  readonly "figures-tokens": Record<never, never>;
  readonly "figures-ago": {
    readonly elapsed: unknown;
  };
  readonly "figures-since": {
    readonly happened: unknown;
    readonly elapsed: unknown;
  };
  readonly "figures-happened-started": Record<never, never>;
  readonly "figures-happened-prepared": Record<never, never>;
  readonly "figures-happened-asked": Record<never, never>;
  readonly "figures-happened-answered": Record<never, never>;
  readonly "figures-happened-withdrawn": Record<never, never>;
  readonly "figures-instant-in-year": {
    readonly month: unknown;
    readonly day: unknown;
    readonly clock: unknown;
  };
  readonly "figures-instant-span": {
    readonly from: unknown;
    readonly to: unknown;
  };
  readonly "figures-month-january": Record<never, never>;
  readonly "figures-month-february": Record<never, never>;
  readonly "figures-month-march": Record<never, never>;
  readonly "figures-month-april": Record<never, never>;
  readonly "figures-month-may": Record<never, never>;
  readonly "figures-month-june": Record<never, never>;
  readonly "figures-month-july": Record<never, never>;
  readonly "figures-month-august": Record<never, never>;
  readonly "figures-month-september": Record<never, never>;
  readonly "figures-month-october": Record<never, never>;
  readonly "figures-month-november": Record<never, never>;
  readonly "figures-month-december": Record<never, never>;
  readonly "figures-quantity": {
    readonly figure: unknown;
    readonly unit: unknown;
  };
  readonly "figures-unit-percent": Record<never, never>;
  readonly "figures-unit-hours": Record<never, never>;
  readonly "figures-unit-minutes": Record<never, never>;
  readonly "figures-unit-seconds": Record<never, never>;
  readonly "figures-unit-milliseconds": Record<never, never>;
  readonly "figures-unit-gibibytes": Record<never, never>;
  readonly "figures-unit-mebibytes": Record<never, never>;
  readonly "figures-unit-kibibytes": Record<never, never>;
  readonly "figures-unit-bytes": Record<never, never>;
  readonly "figures-unit-tokens": Record<never, never>;
  readonly "figures-unit-calls": Record<never, never>;
  readonly "figures-unit-tickets": Record<never, never>;
  readonly "figures-unit-pages": Record<never, never>;
  readonly "figures-unit-changes": {
    readonly count: unknown;
  };
}
