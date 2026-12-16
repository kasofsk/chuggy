import { briefTitleCharsMax } from "../../../../src/contract/brief.ts";
import type {
  DraftResponse,
  ExecutionsResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import type { ResumeOffer } from "./codeLabels.ts";
import type { CopyText } from "./copy.ts";
import type { ResumePoint } from "../../../../src/contract/rosters.ts";
import { ticketLedger } from "./ticketLedger.ts";
import type { Ledger as LedgerFacts, TicketProgram } from "./ticketLedger.ts";
import { ticketPlanOf } from "./ticketPlan.ts";
import type { TicketPlan } from "./ticketPlan.ts";

export function phaseIsRunning(phase: TicketResponse["phase"]): boolean {
  switch (phase) {
    case "Work":
    case "Evaluation":
    case "Finalization":
      return true;
    case "Pending":
    case "Done":
    case "Escalated":
    case "Revoked":
      return false;
  }
}

export interface TicketPageFacts {
  readonly program: TicketProgram | undefined;
  readonly plan: TicketPlan;
  readonly ledger: LedgerFacts | undefined;
  readonly resume: ResumeOffer;
  readonly truncated: boolean;
}

function resumeOfferOf(point: ResumePoint | undefined): ResumeOffer {
  return point === undefined ? { kind: "NoPoint" } : { kind: "Offered", point };
}

export function ticketPageFacts(
  ticket: TicketResponse | undefined,
  page: ExecutionsResponse | undefined,
  canonical: string | undefined,
  text: CopyText,
): TicketPageFacts {
  const program = ticket?.program;
  const plan = ticketPlanOf(canonical, ticket, text);
  const truncated = page?.nextCursor !== undefined;
  const resume = resumeOfferOf(ticket?.escalation?.resumeAt);
  if (program === undefined || page === undefined)
    return { program, plan, ledger: undefined, resume, truncated };
  const ledger = ticketLedger(page, program);
  return { program, plan, ledger, resume, truncated };
}

export type TicketPageDrawn =
  | { readonly drawn: "Ticket" }
  | { readonly drawn: "Draft"; readonly draft: DraftResponse }
  | {
      readonly drawn: "Departed";
      readonly draft: DraftResponse;
      readonly left: "Released" | "Deleted";
    };

export function ticketPageDrawn(
  ticket: TicketResponse | undefined,
  draft: DraftResponse | undefined,
  before: DraftResponse | undefined,
): TicketPageDrawn {
  if (ticket !== undefined) return { drawn: "Ticket" };
  if (draft?.state === "Draft" && draft.releasedAuthoringVersion === undefined)
    return { drawn: "Draft", draft };
  if (before === undefined) return { drawn: "Ticket" };
  const left =
    draft === undefined || draft.state === "Deleted" ? "Deleted" : "Released";
  return { drawn: "Departed", draft: before, left };
}

export function ticketDraftPageFacts(
  draft: DraftResponse,
  canonical: string | undefined,
  text: CopyText,
): TicketPageFacts {
  return {
    program: undefined,
    plan: ticketPlanOf(
      canonical,
      {
        selection: draft.selection,
        brief: draft.brief,
        program: draft.authoring.program,
        overrides: draft.overrides,
      },
      text,
    ),
    ledger: undefined,
    resume: resumeOfferOf(undefined),
    truncated: false,
  };
}

export function ticketDraftTitleOf(draft: DraftResponse): string | undefined {
  const brief = draft.brief;
  if (brief?.title !== undefined) return brief.title;
  const line = brief?.intent.split("\n").find((said) => said.trim() !== "");
  return line === undefined
    ? undefined
    : Array.from(line).slice(0, briefTitleCharsMax).join("");
}
