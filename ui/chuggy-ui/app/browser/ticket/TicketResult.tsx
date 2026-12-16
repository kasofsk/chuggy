import { useQueries } from "@tanstack/react-query";
import { useState } from "react";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type {
  ExecutionResponse,
  OutputContentResponse,
} from "../../../../../src/contract/responses.ts";
import { outputContentQuery } from "../../core/executionQueries.ts";
import type { PanelState } from "../../core/freshness.ts";
import {
  runResultCommandsRead,
  runResultOpenedOf,
  runResultOpenedSettled,
} from "../../core/runResult.ts";
import type {
  RunCommand,
  RunCommandEnd,
  RunResultOpened,
} from "../../core/runResult.ts";
import { runCommandTone } from "../../core/tones.ts";
import {
  panelQueryState,
  usePanelQueryOptions,
  usePanelState,
} from "../api.ts";
import { PanelUnready } from "../DataPanel.tsx";
import { Disclosure } from "../ui/Disclosure.tsx";
import { MarkdownReport } from "../ui/MarkdownReport.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import type { Copy } from "../../core/copy.ts";

import "../ExecutionArtifacts.css";

function runCommandEndLabel(end: RunCommandEnd): Copy {
  switch (end) {
    case "Passed":
      return { id: "ticket-verdict-passed" };
    case "Failed":
      return { id: "ticket-verdict-failed" };
    case "Killed":
      return { id: "ticket-verdict-killed" };
  }
}

function useRunResultOutput(
  partition: PartitionIdentity,
  execution: string,
  ordinal: number,
): PanelState<OutputContentResponse> {
  return usePanelState(outputContentQuery(partition, execution, ordinal));
}

export function useRunResultOpened(
  partition: PartitionIdentity,
  execution: string,
  read: ExecutionResponse | undefined,
): RunResultOpened | undefined {
  const opened = read === undefined ? undefined : runResultOpenedOf(read);
  const commands = opened?.opened === "Commands" ? opened.commands : undefined;
  const options = usePanelQueryOptions();
  const [held] = useQueries({
    queries: (commands === undefined ? [] : [commands]).map((ordinal) => ({
      ...options(outputContentQuery(partition, execution, ordinal)),
      enabled: false,
    })),
    combine: (answers) => answers.map((answer) => panelQueryState(answer)),
  });

  return opened === undefined
    ? undefined
    : runResultOpenedSettled(opened, held);
}

function runResultText(
  state: PanelState<OutputContentResponse>,
): string | undefined {
  return state.state === "Ready" && state.value.encoding === "Utf8"
    ? state.value.content
    : undefined;
}

function RunResultSummary(props: {
  readonly partition: PartitionIdentity;
  readonly execution: string;
  readonly summary: number;
  readonly report: string;
}): ReactNode {
  const state = useRunResultOutput(
    props.partition,
    props.execution,
    props.summary,
  );
  if (state.state === "Pending") return <PanelUnready state={state} />;
  return <MarkdownReport text={runResultText(state) ?? props.report} bare />;
}

function RunResultCommand(props: {
  readonly command: RunCommand;
  readonly report: string | undefined;
  readonly last: boolean;
}): ReactNode {
  const command = props.command;
  const [shown, setShown] = useState(command.open);
  const ended = command.truncated && props.last ? props.report : undefined;
  const text = useCopyText();
  return (
    <li className="flex flex-wrap items-baseline gap-2" data-end={command.end}>
      <StatusBadge tone={runCommandTone(command.end)} size="small">
        {text(runCommandEndLabel(command.end))}
      </StatusBadge>
      <Disclosure
        open={shown}
        onOpenChange={setShown}
        label={<code>{command.command}</code>}
        look={{ variant: "quiet", size: "sm" }}
      >
        <div className="basis-full grid gap-2">
          <pre className="preview">{command.output}</pre>
          {command.truncated ? (
            <p className="text-ink-3 text-xs">
              {text({ id: "ticket-result-end-cut" })}
            </p>
          ) : null}
          {ended === undefined ? null : (
            <p className="text-ink-2 text-sm whitespace-pre-wrap wrap-anywhere">
              {ended}
            </p>
          )}
        </div>
      </Disclosure>
    </li>
  );
}

function RunResultCommands(props: {
  readonly partition: PartitionIdentity;
  readonly execution: string;
  readonly commands: number;
  readonly report: string | undefined;
}): ReactNode {
  const state = useRunResultOutput(
    props.partition,
    props.execution,
    props.commands,
  );
  if (state.state === "Pending") return <PanelUnready state={state} />;
  const commands = runResultCommandsRead(state);
  if (commands === undefined) return null;
  return (
    <ul className="grid gap-2">
      {commands.map((command, index) => (
        <RunResultCommand
          key={index}
          command={command}
          report={props.report}
          last={index === commands.length - 1}
        />
      ))}
    </ul>
  );
}

export function RunResultOpenedBody(props: {
  readonly partition: PartitionIdentity;
  readonly execution: string;
  readonly opened: RunResultOpened;
}): ReactNode {
  const opened = props.opened;
  return (
    <div className="grid gap-2">
      {opened.opened === "Commands" ? (
        <RunResultCommands
          partition={props.partition}
          execution={props.execution}
          commands={opened.commands}
          report={opened.report}
        />
      ) : opened.summary === undefined ? (
        <MarkdownReport text={opened.report} bare />
      ) : (
        <RunResultSummary
          partition={props.partition}
          execution={props.execution}
          summary={opened.summary}
          report={opened.report}
        />
      )}
    </div>
  );
}
