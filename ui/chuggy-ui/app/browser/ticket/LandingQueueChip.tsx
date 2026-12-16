import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import type { LandingQueuesResponse } from "../../../../../src/contract/responses.ts";
import { useCopyText } from "../../copy/CopyProvider.tsx";
import {
  landingQueuePlaceFigure,
  landingQueuePlaceTone,
  landingQueuePlaceWords,
} from "../../core/landingQueues.ts";
import type { LandingQueuePlace } from "../../core/landingQueues.ts";
import { landingQueuesQuery } from "../../core/ticketQueries.ts";
import { usePanelState } from "../api.ts";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { Tooltip } from "../ui/Tooltip.tsx";
import { readValue } from "../../core/freshness.ts";

import "./ticket.css";

export function useLandingQueues(
  partition: PartitionIdentity,
): LandingQueuesResponse | undefined {
  return readValue(usePanelState(landingQueuesQuery(partition)));
}

export function LandingQueueChip(props: {
  readonly place: LandingQueuePlace | undefined;
  readonly inLink?: boolean | undefined;
}): ReactNode {
  const text = useCopyText();
  const place = props.place;
  if (place === undefined) return null;
  const tone = landingQueuePlaceTone(place);
  const words = text(landingQueuePlaceWords(place));
  const chip = (
    <span
      className="finalization-queue-chip"
      role="img"
      aria-label={words}
      data-holding={place.holding || undefined}
    >
      <StatusBadge tone={tone} size="small">
        {text(landingQueuePlaceFigure(place))}
      </StatusBadge>
    </span>
  );
  return props.inLink === true ? (
    chip
  ) : (
    <Tooltip trigger="abbreviation" text={words}>
      {chip}
    </Tooltip>
  );
}
