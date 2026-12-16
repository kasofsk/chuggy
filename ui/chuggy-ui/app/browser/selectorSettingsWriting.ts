import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { SelectorProjectSettingsResponse } from "../../../../src/contract/responses.ts";
import { apiWriteSelectorSettings } from "../core/apiRoutes.ts";
import { consoleWriteKey } from "../core/consoleWrite.ts";
import type { ConsoleWrite } from "../core/consoleWrite.ts";
import type { CopyOrData, CopyText } from "../core/copy.ts";
import { useCopyText } from "../copy/CopyProvider.tsx";
import { selectorSettingsQuery } from "../core/projectQueries.ts";
import {
  selectorSettingsConflictOf,
  selectorSettingsDraft,
  selectorSettingsRebased,
  selectorSettingsRefusal,
} from "../core/selectorSettingsForm.ts";
import type {
  SelectorProjectOverrides,
  SelectorSettingsDraft,
} from "../core/selectorSettingsForm.ts";
import { useConsoleWrite } from "./consoleWrite.tsx";
import type { ConsoleWriting } from "./consoleWrite.tsx";
import { nowMs } from "./ports.ts";

export interface SelectorSettingsHeld {
  readonly draft: SelectorSettingsDraft;
  readonly setDraft: (draft: SelectorSettingsDraft) => void;
}

export function useSelectorSettingsDraft(
  settings: SelectorProjectSettingsResponse,
): SelectorSettingsHeld {
  const [draft, setDraft] = useState<SelectorSettingsDraft>(() =>
    selectorSettingsDraft(settings),
  );
  const [seen, setSeen] = useState(settings.revision);
  if (seen !== settings.revision) {
    setSeen(settings.revision);
    const rebased = selectorSettingsRebased(draft, settings);
    setDraft(rebased);
    return { draft: rebased, setDraft };
  }
  return { draft, setDraft };
}

export interface SelectorSettingsPressed<TWriter extends string> {
  readonly writer: TWriter;
  readonly expectedRevision: number;
  readonly overrides: SelectorProjectOverrides;
}

export type SelectorSettingsLandedSaid<TWriter extends string> = (
  settings: SelectorProjectSettingsResponse,
  pressed: SelectorSettingsPressed<TWriter>,
) => CopyOrData;

function selectorSettingsSaveWrite<TWriter extends string>(
  partition: PartitionIdentity,
  text: CopyText,
  said: SelectorSettingsLandedSaid<TWriter> | undefined,
): ConsoleWrite<
  SelectorSettingsPressed<TWriter>,
  SelectorProjectSettingsResponse
> {
  return {
    mutationKey: consoleWriteKey(
      "selector-settings",
      partition.tenant,
      partition.project,
    ),
    write: (ports, pressed) =>
      apiWriteSelectorSettings(ports, partition, {
        expectedRevision: pressed.expectedRevision,
        overrides: pressed.overrides,
      }),
    refusal: (failure) => selectorSettingsRefusal(failure, nowMs(), text),
    landed: (client, settings) =>
      Promise.resolve(
        client.setQueryData(
          selectorSettingsQuery(partition).queryKey,
          settings,
        ),
      ),
    ...(said === undefined ? {} : { landedUnseen: said }),
  };
}

export type SelectorSettingsShown = Pick<
  ConsoleWriting<
    SelectorSettingsPressed<string>,
    SelectorProjectSettingsResponse
  >,
  "isPending" | "isSuccess" | "error" | "data"
>;

export interface SelectorSettingsWriting<TWriter extends string> {
  readonly saving: ConsoleWriting<
    SelectorSettingsPressed<TWriter>,
    SelectorProjectSettingsResponse
  >;
  readonly write: (
    writer: TWriter,
    overrides: SelectorProjectOverrides,
    wrote: () => void,
  ) => void;
  readonly reload: () => void;
}

export function useSelectorSettingsWriting<TWriter extends string>(
  partition: PartitionIdentity,
  held: SelectorSettingsHeld,
  said?: SelectorSettingsLandedSaid<TWriter>,
): SelectorSettingsWriting<TWriter> {
  const client = useQueryClient();
  const text = useCopyText();
  const saving = useConsoleWrite(
    selectorSettingsSaveWrite<TWriter>(partition, text, said),
    { drawn: true },
  );
  return {
    saving,
    reload: () => {
      void client.invalidateQueries({
        queryKey: selectorSettingsQuery(partition).queryKey,
      });
    },
    write: (writer, overrides, wrote) => {
      saving.mutate(
        { writer, expectedRevision: held.draft.revision, overrides },
        {
          onSuccess: wrote,
          onError: (refused) => {
            const conflict = selectorSettingsConflictOf(refused.failure);
            if (conflict !== undefined)
              held.setDraft(
                selectorSettingsRebased(held.draft, conflict.settings),
              );
          },
        },
      );
    },
  };
}

export function selectorSettingsShown<TWriter extends string>(
  writing: SelectorSettingsWriting<TWriter>,
  writer: TWriter,
): SelectorSettingsShown | undefined {
  return writing.saving.variables?.writer === writer
    ? writing.saving
    : undefined;
}
