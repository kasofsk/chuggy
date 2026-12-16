import type { QueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { PublicMutation } from "../../../../../src/contract/requests.ts";
import type {
  NativeActionResponse,
  TicketResponse,
} from "../../../../../src/contract/responses.ts";
import { operationAbandonWords } from "../../core/codeLabels.ts";
import { configurationQuery } from "../../core/configurationQueries.ts";
import { base64urlFromBytes } from "../../core/base64url.ts";
import {
  operationFailureSentence,
  operationRefusalSentence,
} from "../../core/codeSentences.ts";
import {
  ConsoleWriteProgress,
  ConsoleWriteRefused,
  consoleWriteKey,
} from "../../core/consoleWrite.ts";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import {
  operationAbandonFailure,
  operationFinished,
  operationIdBytesCount,
  operationSubmitting,
} from "../../core/operationFollow.ts";
import type { OperationStep } from "../../core/operationFollow.ts";
import { followOperationProgressed } from "../../core/operationProgress.ts";
import {
  parkedOverrideFields,
  parkedOverridesChange,
  parkedOverridesRefusal,
  parkedOverridesShown,
  parkedOverridesUnsaved,
} from "../../core/parkedOverrides.ts";
import type { ParkedOverridesTyped } from "../../core/parkedOverrides.ts";
import { projectAbilityRefused } from "../../core/projectAbilities.ts";
import { ticketQuery } from "../../core/ticketQueries.ts";
import { overrideDocumentOf } from "../../core/ticketOverrides.ts";
import { usePanelState } from "../api.ts";
import { useConsoleWrite, useConsoleWriteProgress } from "../consoleWrite.tsx";
import { ConfigurationOverrides } from "../ConfigurationOverrides.tsx";
import { PanelUnready } from "../DataPanel.tsx";
import { drawBytes } from "../ports.ts";
import { useProjectAbilities } from "../projectAbilities.tsx";
import { Button } from "../ui/Button.tsx";
import { Notice } from "../ui/Notice.tsx";
import { WordDetail } from "../ui/WordDetail.tsx";
import { Panel } from "../ui/Panel.tsx";
import { configurationCatalogOf } from "../../core/configurationCatalog.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { CopyText } from "../../core/copy.ts";

function ParkedOverridesNote(props: {
  readonly step: OperationStep | undefined;
  readonly invalid: boolean;
}): ReactNode {
  const step = props.step;
  const text = useCopyText();
  if (props.invalid)
    return (
      <Notice
        tone="danger"
        inline
        role="alert"
        detail={text({ id: "ticket-overrides-invalid" })}
      />
    );
  if (step === undefined) return null;
  if (!operationFinished(step))
    return (
      <Notice
        tone="live"
        inline
        role="status"
        detail={text({ id: "ticket-overrides-saving" })}
      />
    );
  const refused = parkedOverridesRefusal(step, text);
  if (refused === undefined)
    return (
      <Notice
        tone="info"
        inline
        role="status"
        detail={text({ id: "ticket-overrides-saved" })}
      />
    );
  const refusal = step.step === "Settled" ? step.refusal : undefined;
  return (
    <Notice
      tone="danger"
      inline
      role="alert"
      {...(refusal === undefined
        ? {}
        : { more: text(operationRefusalSentence(refusal)) })}
    >
      <WordDetail
        word={refused}
        detail={
          step.step === "Abandoned"
            ? operationAbandonWords(step.cause).detail
            : undefined
        }
      />
    </Notice>
  );
}

export interface ParkedOverridesSaving {
  readonly step: OperationStep | undefined;
  readonly busy: boolean;
  readonly save: (mutation: PublicMutation) => void;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

interface ParkedOverridesPressed {
  readonly mutation: PublicMutation;
  readonly operation: string;
  readonly progress: ConsoleWriteProgress<OperationStep>;
}

function parkedOverridesWrite(
  partition: PartitionIdentity,
  ticket: number,
  text: CopyText,
): ConsoleWrite<ParkedOverridesPressed, OperationStep> {
  const reread = (client: QueryClient): Promise<void> =>
    client.invalidateQueries({
      queryKey: ticketQuery(partition, ticket).queryKey,
      exact: true,
    });
  return {
    mutationKey: consoleWriteKey(
      "parked-overrides",
      partition.tenant,
      partition.project,
      ticket,
    ),
    write: async (ports, pressed, client) => {
      const step = await followOperationProgressed(
        ports,
        partition,
        { operation: pressed.operation, mutation: pressed.mutation },
        ticket,
        pressed.progress,
        text({ id: "ticket-overrides-save-failed" }),
      );
      const refused = parkedOverridesRefusal(step, text);
      if (refused === undefined) return { outcome: "Ok", value: step };
      if (step.step === "Settled") await reread(client);
      throw new ConsoleWriteRefused(refused, operationAbandonFailure(step));
    },
    refusal: (failure) =>
      text({
        id: "ticket-overrides-not-saved-because",
        args: { reason: operationFailureSentence(failure) },
      }),
    landed: (client) => reread(client),
  };
}

export function useParkedOverridesSave(
  partition: PartitionIdentity,
  ticket: number,
  drawn: boolean,
): ParkedOverridesSaving {
  const [asked, setAsked] = useState<boolean | undefined>(undefined);
  const text = useCopyText();
  const writing = useConsoleWrite(
    parkedOverridesWrite(partition, ticket, text),
    {
      drawn: drawn && asked !== false,
    },
  );
  const step = useConsoleWriteProgress(writing.variables?.progress);
  const shown = step ?? (writing.isPending ? operationSubmitting() : undefined);
  return {
    step: shown,
    open: asked ?? shown !== undefined,
    onOpenChange: setAsked,
    busy: writing.isPending,
    save: (mutation) => {
      writing.mutate({
        mutation,
        operation: base64urlFromBytes(drawBytes(operationIdBytesCount)),
        progress: new ConsoleWriteProgress<OperationStep>(),
      });
    },
  };
}

function ParkedOverridesEdit(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: TicketResponse;
  readonly fence: NativeActionResponse;
  readonly canonical: string;
  readonly typed: ParkedOverridesTyped | undefined;
  readonly onTyped: (typed: ParkedOverridesTyped | undefined) => void;
  readonly saving: ParkedOverridesSaving;
}): ReactNode {
  const { fence, ticket, typed, onTyped, saving } = props;
  const document = useMemo(
    () => overrideDocumentOf(props.canonical),
    [props.canonical],
  );
  const [invalid, setInvalid] = useState(false);
  const text = useCopyText();
  const shown = parkedOverridesShown(typed, fence, ticket.overrides);
  const unsaved = parkedOverridesUnsaved(typed, fence, ticket.overrides);
  const busy = saving.busy;
  const refused = projectAbilityRefused(
    useProjectAbilities(props.partition),
    "overrideTicketConfig",
  );
  return (
    <div className="grid gap-2">
      <ConfigurationOverrides
        document={document}
        overrides={shown}
        fields={parkedOverrideFields}
        onChange={(overrides) => {
          setInvalid(false);
          onTyped({ action: fence.action, overrides });
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        {refused ? null : (
          <Button
            size="sm"
            disabled={!unsaved || busy}
            onClick={() => {
              const change = parkedOverridesChange(ticket, fence, shown);
              if (change.change === "Invalid") {
                setInvalid(true);
                return;
              }
              saving.save(change.mutation);
            }}
          >
            {text({ id: "ticket-overrides-save" })}
          </Button>
        )}
        {unsaved && !busy && !refused ? (
          <Button
            size="sm"
            variant="quiet"
            onClick={() => {
              setInvalid(false);
              onTyped(undefined);
            }}
          >
            {text({ id: "ticket-overrides-discard" })}
          </Button>
        ) : null}
        <ParkedOverridesNote step={saving.step} invalid={invalid} />
      </div>
    </div>
  );
}

export function ParkedOverrides(props: {
  readonly partition: PartitionIdentity;
  readonly ticket: TicketResponse;
  readonly fence: NativeActionResponse;
  readonly typed: ParkedOverridesTyped | undefined;
  readonly onTyped: (typed: ParkedOverridesTyped | undefined) => void;
  readonly saving: ParkedOverridesSaving;
}): ReactNode {
  const revision = props.ticket.configurationRevision ?? "";
  const state = usePanelState(configurationQuery(props.partition, revision));
  const text = useCopyText();
  if (revision === "") return null;
  if (
    state.state === "Ready" &&
    configurationCatalogOf(state.value.canonical) !== undefined
  )
    return null;
  return (
    <Panel
      title={text({ id: "ticket-overrides-title" })}
      collapsible={{
        open: props.saving.open,
        onOpenChange: props.saving.onOpenChange,
      }}
    >
      <PanelUnready state={state} />
      {state.state === "Ready" ? (
        <ParkedOverridesEdit {...props} canonical={state.value.canonical} />
      ) : null}
    </Panel>
  );
}
