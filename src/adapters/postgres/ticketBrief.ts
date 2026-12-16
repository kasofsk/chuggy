import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import {
  configurationOverridesSchema,
  type ConfigurationOverrides,
} from "../../contract/configurationOverrides.ts";
import {
  configurationSelectionSchema,
  type ConfigurationSelection,
} from "../../contract/configurationSelection.ts";
import { asRepositoryId } from "../../interpreter/finalizer.ts";
import { asProjectArtifactId } from "../../interpreter/finalizerPreparation.ts";
import type { Partition } from "../../interpreter/projectStore.ts";
import {
  asBriefBranch,
  asBriefCheckLine,
  asBriefFinalization,
  asStoredDraftBrief,
  asBriefIntent,
  asBriefLinkUrl,
  asBriefTitle,
  type BriefFinalization,
  type DraftBrief,
  type ReleaseBrief,
  type TicketBriefPort,
} from "../../interpreter/ticketBrief.ts";
import { releasedTicketBrief } from "../../interpreter/ticketDefinition.ts";

export interface DraftBriefFinalizationRow {
  readonly finalization_kind: string | null;
  readonly finalization_mode: string | null;
  readonly finalization_target: string | null;
  readonly finalization_policy: string | null;
}

export interface DraftBriefRow extends DraftBriefFinalizationRow {
  readonly title: string | null;
  readonly intent: string | null;
  readonly branch: string | null;
  readonly repository: string | null;
  readonly links: string[] | null;
  readonly images: string[] | null;
  readonly checks: string[] | null;
}

export function draftBriefFinalizationOf(
  row: DraftBriefFinalizationRow,
): BriefFinalization | undefined {
  if (row.finalization_kind === null) return undefined;
  return asBriefFinalization({
    kind: row.finalization_kind,
    mode: row.finalization_mode ?? undefined,
    target: row.finalization_target ?? undefined,
    policy: row.finalization_policy ?? undefined,
  });
}

export interface DraftBriefFinalizationColumns {
  readonly kind: string | null;
  readonly mode: string | null;
  readonly target: string | null;
  readonly policy: string | null;
}

export function draftBriefFinalizationColumns(
  brief: Pick<DraftBrief, "finalization">,
): DraftBriefFinalizationColumns {
  const finalization = brief.finalization;
  if (finalization === undefined)
    return { kind: null, mode: null, target: null, policy: null };
  switch (finalization.kind) {
    case "GitMerge":
      return {
        kind: finalization.kind,
        mode: finalization.mode,
        target: finalization.target ?? null,
        policy: finalization.policy,
      };
    case "PullRequest":
      return {
        kind: finalization.kind,
        mode: null,
        target: finalization.target ?? null,
        policy: null,
      };
    case "None":
      return {
        kind: finalization.kind,
        mode: null,
        target: null,
        policy: null,
      };
  }
}

export function draftReleaseBriefOf(
  row: DraftBriefFinalizationRow & {
    readonly intent: string | null;
    readonly checks: string[] | null;
    readonly repository: string | null;
  },
): ReleaseBrief | undefined {
  if (row.intent === null) return undefined;
  const finalization = draftBriefFinalizationOf(row);
  return {
    checks: (row.checks ?? []).map((check, index) =>
      asBriefCheckLine(check, index),
    ),
    ...(row.repository === null
      ? {}
      : { repository: asRepositoryId(row.repository) }),
    ...(finalization === undefined ? {} : { finalization }),
  };
}

export function draftBriefOf(row: DraftBriefRow): DraftBrief | undefined {
  if (row.intent === null) return undefined;
  const finalization = draftBriefFinalizationOf(row);
  return {
    ...(row.title === null ? {} : { title: asBriefTitle(row.title) }),
    intent: asBriefIntent(row.intent),
    links: (row.links ?? []).map(asBriefLinkUrl),
    images: (row.images ?? []).map(asProjectArtifactId),
    checks: (row.checks ?? []).map((check, index) =>
      asBriefCheckLine(check, index),
    ),
    ...(row.branch === null ? {} : { branch: asBriefBranch(row.branch) }),
    ...(row.repository === null
      ? {}
      : { repository: asRepositoryId(row.repository) }),
    ...(finalization === undefined ? {} : { finalization }),
  };
}

export function releasedBriefOf(stored: string | null): DraftBrief | undefined {
  return stored === null
    ? undefined
    : asStoredDraftBrief(
        JSON.parse(stored) as Parameters<typeof asStoredDraftBrief>[0],
      ).brief;
}

export function storedOverridesOf(
  stored: string | null,
): ConfigurationOverrides | undefined {
  return stored === null
    ? undefined
    : configurationOverridesSchema.parse(JSON.parse(stored));
}

export function storedOverridesText(
  overrides: ConfigurationOverrides | undefined,
): string | null {
  return overrides === undefined ? null : JSON.stringify(overrides);
}

export function storedSelectionOf(
  stored: string | null,
): ConfigurationSelection | undefined {
  return stored === null
    ? undefined
    : configurationSelectionSchema.parse(JSON.parse(stored));
}

export function storedSelectionText(
  selection: ConfigurationSelection | undefined,
): string | null {
  return selection === undefined || Object.keys(selection).length === 0
    ? null
    : JSON.stringify(selection);
}

export function postgresTicketBrief(pool: pg.Pool): TicketBriefPort {
  return {
    brief: async (partition: Partition, ticket: number) => {
      const found = await pool.query<{
        brief: string | null;
        content_digest: string | null;
      }>(
        sql`SELECT d.brief::text AS brief,
                   d.definition->'content'->>'digest' AS content_digest
              FROM ticket_definition d
             WHERE d.tenant=${partition.tenant} AND d.project=${partition.project}
               AND d.ticket=${ticket}`,
      );
      const row = found.rows[0];
      if (row === undefined) return undefined;
      if (row.content_digest === null)
        throw new Error(
          `ticket ${String(ticket)}: the released definition names no content digest`,
        );
      return releasedTicketBrief(
        row.brief === null ? undefined : (JSON.parse(row.brief) as unknown),
        row.content_digest,
      );
    },
  };
}
