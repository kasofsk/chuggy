import type { ReactNode } from "react";

import type { TicketCreationQuery } from "../core/ticketCreationQuery.ts";
import { TicketCreation } from "./TicketCreation.tsx";
import { TicketCreationDraft } from "./TicketCreationDraft.tsx";
import { TicketDuplicate } from "./TicketDuplicate.tsx";

export function TicketCreationFrom(props: {
  readonly from?: TicketCreationQuery["from"] | undefined;
  readonly draft?: TicketCreationQuery["draft"] | undefined;
  readonly epic?: TicketCreationQuery["epic"] | undefined;
}): ReactNode {
  if (props.draft !== undefined)
    return (
      <TicketCreationDraft
        key={`draft/${String(props.draft)}`}
        draft={props.draft}
      />
    );
  return props.from === undefined ? (
    <TicketCreation
      key={props.epic === undefined ? "new" : `epic/${String(props.epic)}`}
      epic={props.epic}
    />
  ) : (
    <TicketDuplicate key={`from/${String(props.from)}`} from={props.from} />
  );
}
