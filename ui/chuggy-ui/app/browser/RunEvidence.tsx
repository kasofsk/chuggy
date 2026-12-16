import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { runErrorQuery } from "../core/executionQueries.ts";
import { runReasonOf } from "../core/runReason.ts";
import type { RunReason } from "../core/runReason.ts";
import { usePanelState } from "./api.ts";

export function useRunReason(
  partition: PartitionIdentity,
  execution: string,
  attempt: string,
): RunReason | undefined {
  const state = usePanelState(runErrorQuery(partition, execution, attempt));
  return state.state === "Ready" ? runReasonOf(state.value.content) : undefined;
}

export function RunReasonText(props: {
  readonly partition: PartitionIdentity;
  readonly execution: string;
  readonly attempt: string;
}): ReactNode {
  const reason = useRunReason(props.partition, props.execution, props.attempt);
  return reason === undefined ? null : (
    <p className="text-ink-2 text-sm whitespace-pre-wrap wrap-anywhere">
      {reason.full}
    </p>
  );
}
