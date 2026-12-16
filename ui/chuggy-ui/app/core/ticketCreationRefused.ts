import { ConsoleWriteRefused } from "./consoleWrite.ts";
import type {
  TicketCreationUnmade,
  TicketUpdateUnmade,
} from "./ticketCreationRun.ts";

export class TicketCreationRefused extends ConsoleWriteRefused {
  readonly ended: TicketCreationUnmade;

  constructor(sentence: string, ended: TicketCreationUnmade) {
    super(
      sentence,
      ended.created === "Refused"
        ? (ended.unread ?? ended.released)
        : undefined,
    );
    this.ended = ended;
  }
}

export class TicketUpdateRefused extends ConsoleWriteRefused {
  readonly ended: TicketUpdateUnmade;

  constructor(sentence: string, ended: TicketUpdateUnmade) {
    super(sentence, ended.created === "Refused" ? ended.released : undefined);
    this.ended = ended;
  }
}
