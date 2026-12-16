import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type { SessionPlacementResponse } from "../../../../src/contract/responses.ts";
import { useCopyText } from "../copy/CopyProvider.tsx";
import type { PanelState } from "../core/freshness.ts";
import { sessionPlacementQuery } from "../core/projectQueries.ts";
import {
  sessionPlacementShort,
  sessionRunnerNoticeWord,
} from "../core/sessionRunners.ts";
import type { SessionRunnerShort } from "../core/sessionRunners.ts";
import { settingsRoutes } from "../core/settingsNav.ts";
import { usePanelAnswers, usePanelState } from "./api.ts";
import { Notice } from "./ui/Notice.tsx";

export function useSessionPlacement(
  partition: PartitionIdentity,
): PanelState<SessionPlacementResponse> {
  return usePanelState(sessionPlacementQuery(partition));
}

export function useSessionRunnerShort(
  partition: PartitionIdentity,
  runners: keyof SessionPlacementResponse["runners"],
): SessionRunnerShort | undefined {
  const placement = useSessionPlacement(partition);
  return sessionPlacementShort(
    placement.state === "Ready" ? placement.value : undefined,
    runners,
  );
}

export function useSessionPlacementReads(partition: PartitionIdentity): number {
  return usePanelAnswers(sessionPlacementQuery(partition).queryKey);
}

function SessionRunnerAddLink(props: {
  readonly partition: PartitionIdentity;
}): ReactNode {
  const text = useCopyText();
  return (
    <Link to={settingsRoutes.project.myRunner} params={props.partition}>
      {text({ id: "runners-personal-link" })}
    </Link>
  );
}

function SessionRunnerNoticeLine(props: {
  readonly short: SessionRunnerShort;
  readonly add: ReactNode;
}): ReactNode {
  const text = useCopyText();
  return (
    <Notice
      tone="parked"
      inline
      detail={text(sessionRunnerNoticeWord(props.short))}
    >
      <span className="text-ink-3">
        {" · "}
        {props.add}
      </span>
    </Notice>
  );
}

export function SessionRunnerNotice(props: {
  readonly partition: PartitionIdentity;
  readonly short: SessionRunnerShort;
}): ReactNode {
  return (
    <SessionRunnerNoticeLine
      short={props.short}
      add={<SessionRunnerAddLink partition={props.partition} />}
    />
  );
}

export function ChatHostNotice(props: {
  readonly tenant: string;
  readonly short: SessionRunnerShort;
}): ReactNode {
  const text = useCopyText();
  return (
    <SessionRunnerNoticeLine
      short={props.short}
      add={
        <Link
          to={settingsRoutes.workspace.myRunner}
          params={{ tenant: props.tenant }}
        >
          {text({ id: "runners-personal-link" })}
        </Link>
      }
    />
  );
}
