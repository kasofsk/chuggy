import { useParams } from "@tanstack/react-router";
import type { QueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type {
  ExecutionPlacementResponse,
  SessionPlacementResponse,
} from "../../../../../src/contract/responses.ts";
import type {
  PlacementRoute,
  SessionRunnerStanding,
} from "../../../../../src/contract/rosters.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  apiWriteExecutionPlacement,
  apiWriteSessionPlacement,
} from "../../core/apiRoutes.ts";
import {
  ConsoleWriteProgress,
  consoleWriteAnswered,
  consoleWriteKey,
} from "../../core/consoleWrite.ts";
import type { ConsoleWrite } from "../../core/consoleWrite.ts";
import type { Copy, CopyText } from "../../core/copy.ts";
import {
  executionPlacementQuery,
  sessionPlacementQuery,
} from "../../core/projectQueries.ts";
import type { ProjectQueryKeyOf } from "../../core/projectQueryKeys.ts";
import { settingsRoutes } from "../../core/settingsNav.ts";
import {
  runnerRouteLabel,
  runnerRouteSourceLabel,
  runnersPlacementDraft,
  runnersPlacementMoved,
  runnersPlacementOptions,
  runnersPlacementRefusal,
  runnersPlacementUnhosted,
  runnersPlacementWrites,
  runnerStandingLabel,
} from "../../core/runners.ts";
import type {
  RunnersPlacementDraft,
  RunnersPlacementMoves,
  RunnersPlacementOption,
  RunnersPlacementWrites,
} from "../../core/runners.ts";
import { usePanelState } from "../api.ts";
import { useConsoleWrite, useConsoleWriteProgress } from "../consoleWrite.tsx";
import type { ConsoleWriting } from "../consoleWrite.tsx";
import { PanelUnready } from "../DataPanel.tsx";
import { useSessionPlacement } from "../sessionPlacement.tsx";
import { settingsSectionRefusalOf } from "../settingsSectionRefusal.tsx";
import { Notice } from "../ui/Notice.tsx";
import { Panel } from "../ui/Panel.tsx";
import { RadioGroup } from "../ui/RadioGroup.tsx";
import { SettingsSection } from "../ui/SettingsSection.tsx";
import type { SettingsSectionRefusal } from "../ui/SettingsSection.tsx";
import { Table } from "../ui/Table.tsx";
import { SettingsPage } from "./SettingsPage.tsx";

interface PlacementRow {
  readonly kind: PlacementKind;
  readonly resolved: ExecutionPlacementResponse["work"];
  readonly runners: SessionRunnerStanding | undefined;
}

function PlacementTable(props: {
  readonly execution: ExecutionPlacementResponse;
  readonly session: SessionPlacementResponse;
}): ReactNode {
  const text = useCopyText();
  const { execution, session } = props;
  const rows: readonly PlacementRow[] = [
    { kind: "work", resolved: execution.work, runners: undefined },
    {
      kind: "evaluation",
      resolved: execution.evaluation,
      runners: undefined,
    },
    {
      kind: "thread",
      resolved: session.thread,
      runners: session.runners.mine,
    },
  ];
  return (
    <Table
      caption={text({ id: "runners-placement-title" })}
      stacked={{
        columns: [
          {
            key: "kind",
            label: text({ id: "runners-placement-col-kind" }),
            rowHeader: true,
          },
          { key: "on", label: text({ id: "runners-placement-col-runs-on" }) },
          { key: "by", label: text({ id: "runners-placement-col-set-by" }) },
          {
            key: "runner",
            label: text({ id: "runners-placement-col-runner" }),
          },
        ],
        rows: rows.map((row) => {
          const runner =
            row.runners === undefined || row.resolved.route !== "Pool"
              ? undefined
              : row.runners;
          return {
            key: row.kind,
            cells: {
              kind: text(placementKindLabels[row.kind]),
              on: text(runnerRouteLabel(row.resolved.route)),
              by: text(runnerRouteSourceLabel(row.resolved.source)),
              runner:
                runner === undefined ? null : text(runnerStandingLabel(runner)),
            },
            empty: runner === undefined ? ["runner"] : [],
          };
        }),
      }}
    />
  );
}

function PlacementChoice(props: {
  readonly label: string;
  readonly value: PlacementRoute;
  readonly options: readonly RunnersPlacementOption[];
  readonly onChoose: (choice: PlacementRoute) => void;
}): ReactNode {
  const text = useCopyText();
  return (
    <div className="grid gap-1">
      <span className="text-sm text-ink-3">{props.label}</span>
      <RadioGroup
        label={props.label}
        value={props.value}
        options={props.options.map((option) => ({
          value: option.choice,
          text: text(runnerRouteLabel(option.choice)),
          disabled: !option.choosable,
        }))}
        onChoose={(value) => {
          const chosen = props.options.find(
            (option) => option.choice === value,
          );
          if (chosen?.choosable === true) props.onChoose(chosen.choice);
        }}
      />
    </div>
  );
}

function PlacementLanded(props: { readonly landed: boolean }): ReactNode {
  const text = useCopyText();
  return props.landed ? (
    <Notice
      tone="live"
      inline
      detail={text({ id: "runners-placement-landed" })}
    />
  ) : null;
}

type PlacementKind = keyof RunnersPlacementMoves;

const placementKindLabels: Readonly<Record<PlacementKind, Copy>> = {
  work: { id: "runners-placement-work" },
  evaluation: { id: "runners-placement-evaluation" },
  thread: { id: "runners-placement-chat" },
};

const placementEditorKinds = [
  ["work", "execution"],
  ["evaluation", "execution"],
  ["thread", "session"],
] as const;

function PlacementEditor(props: {
  readonly read: RunnersPlacementDraft;
  readonly draft: RunnersPlacementDraft;
  readonly choices: {
    readonly execution: readonly PlacementRoute[];
    readonly session: readonly PlacementRoute[];
  };
  readonly onMove: (moves: RunnersPlacementMoves) => void;
}): ReactNode {
  const text = useCopyText();
  return (
    <div className="grid gap-3">
      {placementEditorKinds.map(([kind, placement]) => (
        <PlacementChoice
          key={kind}
          label={text(placementKindLabels[kind])}
          value={props.draft[kind]}
          options={runnersPlacementOptions(
            props.read[kind],
            props.choices[placement],
          )}
          onChoose={(route) => {
            props.onMove({ [kind]: route });
          }}
        />
      ))}
    </div>
  );
}

type PlacementSaveStep = "ExecutionWritten";

interface PlacementSave {
  readonly writes: RunnersPlacementWrites;
  readonly progress: ConsoleWriteProgress<PlacementSaveStep>;
}

async function placementHeld<T>(
  client: QueryClient,
  key: ProjectQueryKeyOf<T>,
  placement: T,
): Promise<void> {
  await client.cancelQueries({ queryKey: key });
  client.setQueryData(key, placement);
}

function placementWrite(
  partition: PartitionIdentity,
  text: CopyText,
): ConsoleWrite<PlacementSave, SessionPlacementResponse | undefined> {
  return {
    mutationKey: consoleWriteKey(
      "runners-placement",
      partition.tenant,
      partition.project,
    ),
    write: async (ports, { writes, progress }, client) => {
      if (writes.execution !== undefined) {
        const execution = consoleWriteAnswered(
          await apiWriteExecutionPlacement(ports, partition, writes.execution),
          runnersPlacementRefusal,
          text,
        );
        await placementHeld(
          client,
          executionPlacementQuery(partition).queryKey,
          execution,
        );
        progress.report("ExecutionWritten");
      }
      if (writes.session === undefined)
        return { outcome: "Ok", value: undefined };
      return apiWriteSessionPlacement(ports, partition, writes.session);
    },
    refusal: runnersPlacementRefusal,
    landed: async (client, session) => {
      if (session !== undefined)
        await placementHeld(
          client,
          sessionPlacementQuery(partition).queryKey,
          session,
        );
    },
    landedUnseen: () => ({ id: "runners-placement-saved" }),
  };
}

function usePlacementRefusal(
  saving: ConsoleWriting<PlacementSave, unknown>,
): SettingsSectionRefusal | undefined {
  const step = useConsoleWriteProgress(saving.variables?.progress);
  const failure = saving.error?.failure;
  return settingsSectionRefusalOf(
    saving.error,
    failure !== undefined && runnersPlacementUnhosted(failure)
      ? "parked"
      : "danger",
    <PlacementLanded landed={step === "ExecutionWritten"} />,
  );
}

function PlacementSection(props: {
  readonly partition: PartitionIdentity;
  readonly execution: ExecutionPlacementResponse;
  readonly session: SessionPlacementResponse;
}): ReactNode {
  const text = useCopyText();
  const saving = useConsoleWrite(placementWrite(props.partition, text), {
    drawn: true,
  });
  const refusal = usePlacementRefusal(saving);
  const [editing, setEditing] = useState(false);
  const [moves, setMoves] = useState<RunnersPlacementMoves>({});
  const read = runnersPlacementDraft(props.execution, props.session);
  const draft = runnersPlacementMoved(read, moves);
  const writes = runnersPlacementWrites(read, draft);
  const choices = {
    execution: props.execution.choices,
    session: props.session.choices,
  };
  return (
    <SettingsSection
      title={text({ id: "runners-placement-title" })}
      about={text({ id: "runners-placement-about" })}
      editing={editing}
      editable={choices.execution.length > 0 && choices.session.length > 0}
      changed={writes.execution !== undefined || writes.session !== undefined}
      saving={saving.isPending}
      refusal={refusal}
      footLead={null}
      onEdit={() => {
        setMoves({});
        saving.reset();
        setEditing(true);
      }}
      onCancel={() => {
        setEditing(false);
      }}
      onSave={() => {
        saving.mutate(
          { writes, progress: new ConsoleWriteProgress() },
          {
            onSuccess: () => {
              setEditing(false);
            },
          },
        );
      }}
    >
      {editing ? (
        <PlacementEditor
          read={read}
          draft={draft}
          choices={choices}
          onMove={(moved) => {
            setMoves({ ...moves, ...moved });
          }}
        />
      ) : (
        <PlacementTable execution={props.execution} session={props.session} />
      )}
    </SettingsSection>
  );
}

export function PlacementSettingsPage(): ReactNode {
  const text = useCopyText();
  const title = text({ id: "runners-placement-title" });
  const params = useParams({ from: settingsRoutes.project.placement });
  const partition: PartitionIdentity = {
    tenant: params.tenant,
    project: params.project,
  };
  const placement = usePanelState(executionPlacementQuery(partition));
  const sessions = useSessionPlacement(partition);
  return (
    <SettingsPage title={title}>
      {placement.state === "Ready" && sessions.state === "Ready" ? (
        <PlacementSection
          partition={partition}
          execution={placement.value}
          session={sessions.value}
        />
      ) : (
        <Panel variant="section" title={title}>
          <PanelUnready
            state={placement.state === "Ready" ? sessions : placement}
          />
        </Panel>
      )}
    </SettingsPage>
  );
}
