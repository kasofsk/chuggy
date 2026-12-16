import type { ReactNode } from "react";

import type { PartitionIdentity } from "../../../../../src/contract/http.ts";
import { ticketDeliveryRead } from "../../core/ticketDelivery.ts";
import type {
  TicketDeliveryLine,
  TicketDeliveryState,
} from "../../core/ticketDelivery.ts";
import { ticketDeliveryQuery } from "../../core/ticketQueries.ts";
import { actionReachArm } from "../../core/tones.ts";
import { usePanelState } from "../api.ts";
import { DataSection } from "../DataPanel.tsx";
import { Identity } from "../ui/Identity.tsx";
import { StatusBadge } from "../ui/StatusBadge.tsx";
import { useCopyText } from "../../copy/CopyProvider.tsx";

import "./ticket.css";

export function useTicketDelivery(
  partition: PartitionIdentity,
  ticket: number,
): TicketDeliveryState {
  return ticketDeliveryRead(
    usePanelState(ticketDeliveryQuery(partition, ticket)),
  );
}

function DeliveryLine(props: { readonly line: TicketDeliveryLine }): ReactNode {
  const line = props.line;
  const text = useCopyText();
  const arm = actionReachArm(line.reach);
  return (
    <li className="ticket-delivery-line">
      <span className="ticket-delivery-name">{line.name}</span>
      <span className="ticket-delivery-mark">
        <StatusBadge tone={arm.tone} size="small">
          {text(arm.word)}
        </StatusBadge>
      </span>
      <span className="ticket-delivery-report">
        {line.commit === undefined ? null : <Identity label={line.commit} />}
        {line.link === undefined ? null : (
          <a href={line.link.href} rel="noopener noreferrer" target="_blank">
            {line.link.host}
          </a>
        )}
      </span>
      {line.detail === undefined ? null : (
        <p className="ticket-delivery-detail">{line.detail}</p>
      )}
    </li>
  );
}

export function TicketDelivery(props: {
  readonly state: TicketDeliveryState;
}): ReactNode {
  return (
    <DataSection state={props.state}>
      {(lines) => (
        <ul className="ticket-delivery">
          {lines.map((line) => (
            <DeliveryLine key={line.action} line={line} />
          ))}
        </ul>
      )}
    </DataSection>
  );
}
