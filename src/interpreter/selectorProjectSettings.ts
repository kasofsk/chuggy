import {
  sessionEfforts,
  sessionModelSchema,
  textCodePointsCount,
  type SessionEffort,
} from "../contract/http.ts";
import { resolvedThreadStandingRules } from "../contract/threadSeeding.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { Principal, ProjectAccess } from "./nativeWeb.ts";
import type { Authority } from "./operationInbox.ts";
import type { Partition } from "./projectStore.ts";

export interface SelectorProjectOverrides {
  readonly northStar?: string;
  readonly threadStandingRules?: string;
  readonly threadModel?: string;
  readonly threadEffort?: SessionEffort;
}

export interface SelectorEffectiveSettings {
  readonly northStar?: string;
  readonly threadStandingRules: string;
}

export function selectorEffectiveSettings(
  overrides: SelectorProjectOverrides,
): SelectorEffectiveSettings {
  return {
    ...(overrides.northStar === undefined
      ? {}
      : { northStar: overrides.northStar }),
    threadStandingRules: resolvedThreadStandingRules(
      overrides.threadStandingRules,
    ),
  };
}

export interface SelectorProjectSettingsRecord {
  readonly partition: Partition;
  readonly revision: number;
  readonly overrides: SelectorProjectOverrides;
  readonly effective: SelectorEffectiveSettings;
}

export interface SelectorSettingsMovement {
  readonly administrator: Authority;
  readonly recordedAt: string;
}

export interface SelectorProjectSettingsStanding {
  readonly settings: SelectorProjectSettingsRecord;
  readonly movedBy?: SelectorSettingsMovement;
}

export interface SelectorProjectSettingsRevision {
  readonly revision: number;
  readonly overrides: SelectorProjectOverrides;
  readonly administrator: Authority;
  readonly recordedAt: string;
}

export type SelectorProjectSettingsRefusal = "SettingsWriteContended";

export type SelectorProjectSettingsWriteOutcome =
  | {
      readonly written: "Settings";
      readonly settings: SelectorProjectSettingsRecord;
    }
  | { readonly written: "FenceMoved" }
  | {
      readonly written: "Refused";
      readonly refusal: SelectorProjectSettingsRefusal;
    };

export interface SelectorProjectSettingsStore {
  read(partition: Partition): Promise<SelectorProjectSettingsStanding>;
  write(
    partition: Partition,
    expectedRevision: number,
    overrides: SelectorProjectOverrides,
    administrator: Authority,
  ): Promise<SelectorProjectSettingsWriteOutcome>;
  history(
    partition: Partition,
    beforeRevision: number | undefined,
    limit: number,
  ): Promise<readonly SelectorProjectSettingsRevision[]>;
}

export type SelectorProjectSettingsRead =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Found";
      readonly settings: SelectorProjectSettingsRecord;
    };

export type SelectorProjectSettingsWritten =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Conflict";
      readonly settings: SelectorProjectSettingsRecord;
      readonly movedBy?: SelectorSettingsMovement;
    }
  | {
      readonly result: "Written";
      readonly settings: SelectorProjectSettingsRecord;
    }
  | {
      readonly result: "Refused";
      readonly refusal: SelectorProjectSettingsRefusal;
    };

export type SelectorProjectSettingsHistoryRead =
  | { readonly result: "NotFound" }
  | {
      readonly result: "Found";
      readonly revisions: readonly SelectorProjectSettingsRevision[];
    };

export interface SelectorProjectSettingsAdministration {
  read(
    principal: Principal,
    partition: Partition,
  ): Promise<SelectorProjectSettingsRead>;
  write(
    principal: Principal,
    partition: Partition,
    expectedRevision: number,
    overrides: SelectorProjectOverrides,
  ): Promise<SelectorProjectSettingsWritten>;
  history(
    principal: Principal,
    partition: Partition,
    beforeRevision: number | undefined,
    limit: number,
  ): Promise<SelectorProjectSettingsHistoryRead>;
}

export const selectorProjectSettingsHistoryLimitMax = 100;

export const selectorProjectSettingsTextCharsMax = 65_536;

function checkedText(value: string | undefined, what: string): void {
  if (value === undefined) return;
  if (
    value.length < 1 ||
    textCodePointsCount(value) > selectorProjectSettingsTextCharsMax
  )
    throw new RangeError(`${what} must be bounded text`);
}

function checkedSessionModel(value: string | undefined, what: string): void {
  if (value === undefined) return;
  if (!sessionModelSchema.safeParse(value).success)
    throw new RangeError(`${what} must be a bounded model name`);
}

function checkedSessionEffort(value: string | undefined, what: string): void {
  if (value === undefined) return;
  if (!(sessionEfforts as readonly string[]).includes(value))
    throw new RangeError(`${what} must be one of ${sessionEfforts.join(", ")}`);
}

export function checkedSelectorProjectOverrides(
  overrides: SelectorProjectOverrides,
): SelectorProjectOverrides {
  checkedText(overrides.northStar, "selector north star");
  checkedText(overrides.threadStandingRules, "thread standing rules");
  checkedSessionModel(overrides.threadModel, "threadModel");
  checkedSessionEffort(overrides.threadEffort, "threadEffort");
  return overrides;
}

export function checkedSelectorProjectRevision(value: number): number {
  if (!Number.isSafeInteger(value) || value < 0)
    throw new RangeError(
      "selector project settings revision must be a non-negative safe integer",
    );
  return value;
}

function checkedHistoryLimit(value: number): number {
  if (
    !Number.isSafeInteger(value) ||
    value < 1 ||
    value > selectorProjectSettingsHistoryLimitMax
  )
    throw new RangeError("selector settings history limit is out of range");
  return value;
}

export function selectorProjectSettingsAdministration(
  access: ProjectAccess,
  store: SelectorProjectSettingsStore,
): SelectorProjectSettingsAdministration {
  const administrator = (principal: Principal, partition: Partition) =>
    access.authorize(principal, partition, "ManageProjectSelector");
  return {
    read: async (principal, partition) =>
      (await administrator(principal, partition)) === undefined
        ? { result: "NotFound" }
        : { result: "Found", settings: (await store.read(partition)).settings },
    write: async (principal, partition, expectedRevision, overrides) => {
      const authority = await administrator(principal, partition);
      if (authority === undefined) return { result: "NotFound" };
      const written = await store.write(
        partition,
        checkedSelectorProjectRevision(expectedRevision),
        checkedSelectorProjectOverrides(overrides),
        authority,
      );
      switch (written.written) {
        case "Settings":
          return { result: "Written", settings: written.settings };
        case "FenceMoved": {
          const standing = await store.read(partition);
          return {
            result: "Conflict",
            settings: standing.settings,
            ...(standing.movedBy === undefined
              ? {}
              : { movedBy: standing.movedBy }),
          };
        }
        case "Refused":
          return { result: "Refused", refusal: written.refusal };
        default:
          return assertNever(written);
      }
    },
    history: async (principal, partition, beforeRevision, limit) =>
      (await administrator(principal, partition)) === undefined
        ? { result: "NotFound" }
        : {
            result: "Found",
            revisions: await store.history(
              partition,
              beforeRevision === undefined
                ? undefined
                : checkedSelectorProjectRevision(beforeRevision),
              checkedHistoryLimit(limit),
            ),
          },
  };
}
