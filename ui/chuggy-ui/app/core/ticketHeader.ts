import { phaseRoster } from "../../../../src/contract/rosters.ts";
import type { TicketPhase } from "../../../../src/contract/rosters.ts";
import type { TicketResponse } from "../../../../src/contract/responses.ts";
import { escalationDetail, phaseLabel } from "./codeLabels.ts";
import type { Copy, CopyText } from "./copy.ts";
import { branchName } from "./labels.ts";
import { ticketFilterStandings } from "./projectTableFilters.ts";
import { nativeActionAnswerApproval } from "./nativeActionAnswers.ts";
import type { RunTimed } from "./runTotals.ts";
import type { TicketAction, TicketActionName } from "./ticketActions.ts";
import { ticketLandingPullLabel } from "./ticketLandings.ts";
import type { TicketLanding } from "./ticketLandings.ts";
import type { TicketListStanding } from "./ticketListView.ts";
import type { TicketOffers } from "./ticketOffers.ts";
import type { TicketSlot } from "./ticketSituation.ts";
import { phaseTone } from "./tones.ts";
import type { Tone } from "./tones.ts";

export type TicketStateStanding = TicketListStanding | "Draft";

export interface TicketStateLabel {
  readonly standing: TicketStateStanding;
  readonly word: Copy;
  readonly tone: Tone;
}

export function ticketStateLabelOf(
  standing: TicketStateStanding,
): TicketStateLabel {
  switch (standing) {
    case "Draft":
      return {
        standing,
        word: { id: "standing-draft" },
        tone: "queued",
      };
    case "Ready":
      return {
        standing,
        word: { id: "standing-ready" },
        tone: "pass",
      };
    case "Blocked":
      return {
        standing,
        word: { id: "standing-blocked" },
        tone: "queued",
      };
    case "Work":
    case "Evaluation":
    case "Finalization":
    case "Escalated":
    case "Done":
    case "Revoked":
      return {
        standing,
        word: phaseLabel(standing),
        tone: phaseTone(standing),
      };
  }
}

export const ticketStateStandings: readonly TicketListStanding[] =
  phaseRoster.flatMap((phase) =>
    phase === "Pending" ? ticketFilterStandings : [phase],
  );

export function ticketStateAnnounced(
  previous: TicketStateStanding | undefined,
  next: TicketStateStanding,
): Copy | undefined {
  if (previous === undefined || previous === next) return undefined;
  return {
    id: "ticket-state-announced",
    args: { state: ticketStateLabelOf(next).word },
  };
}

export interface TicketHeaderLink {
  readonly href: string;
  readonly label: string;
}

export type TicketHeaderFragment =
  | { readonly fragment: "Words"; readonly words: string }
  | {
      readonly fragment: "Running";
      readonly step: string;
      readonly run: RunTimed;
    }
  | {
      readonly fragment: "Landed";
      readonly words: string;
      readonly link: TicketHeaderLink | undefined;
    }
  | { readonly fragment: "None" };

export interface TicketHeaderFragmentReads {
  readonly ticket: TicketResponse;
  readonly standing: TicketListStanding;
  readonly slot: TicketSlot;
  readonly landings: readonly TicketLanding[];
}

const ticketHeaderNone = { fragment: "None" } as const;

function ticketHeaderWords(words: string): TicketHeaderFragment {
  return { fragment: "Words", words };
}

export function ticketUnfinishedLine(
  open: number,
  revoked: number,
  text: CopyText,
): string {
  return [
    ...(open > 0 || revoked === 0
      ? [text({ id: "ticket-header-unfinished", args: { count: open } })]
      : []),
    ...(revoked > 0
      ? [text({ id: "ticket-header-revoked", args: { count: revoked } })]
      : []),
  ].join(" · ");
}

function ticketHeaderMoving(slot: TicketSlot): TicketHeaderFragment {
  switch (slot.slot) {
    case "Now":
      return {
        fragment: "Running",
        step: slot.running.step,
        run: slot.running.execution,
      };
    case "NeedsYou":
    case "Awaiting":
      return ticketHeaderWords(slot.detail);
    case "Nothing":
      return ticketHeaderNone;
  }
}

function ticketHeaderLinkOf(
  link: TicketLanding["link"],
  text: CopyText,
): TicketHeaderLink | undefined {
  return link === undefined
    ? undefined
    : { href: link.href, label: ticketLandingPullLabel(link, text) };
}

function ticketHeaderLanded(
  landings: readonly TicketLanding[],
  text: CopyText,
): TicketHeaderFragment {
  const newest = landings.at(-1);
  if (newest?.state !== "Landed" && newest?.state !== "Proposed")
    return ticketHeaderNone;
  const target = newest.detail.proposal?.base ?? newest.detail.targetRef;
  const base = target === undefined ? undefined : branchName(target);
  return {
    fragment: "Landed",
    words:
      newest.state === "Proposed"
        ? newest.word
        : base === undefined
          ? text({ id: "ticket-finalization-merged" })
          : text({ id: "ticket-header-merged-into", args: { base } }),
    link: ticketHeaderLinkOf(newest.link, text),
  };
}

export function ticketHeaderFragment(
  reads: TicketHeaderFragmentReads,
  text: CopyText,
): TicketHeaderFragment {
  const ticket = reads.ticket;
  switch (reads.standing) {
    case "Ready":
      return ticketHeaderWords(text({ id: "ticket-header-waiting-dispatch" }));
    case "Blocked":
      return ticketHeaderWords(
        ticketUnfinishedLine(
          ticket.openDependencies.length,
          ticket.revokedDependencies.length,
          text,
        ),
      );
    case "Work":
    case "Evaluation":
    case "Finalization":
      return ticketHeaderMoving(reads.slot);
    case "Escalated":
      return ticket.escalation === undefined
        ? ticketHeaderNone
        : ticketHeaderWords(text(escalationDetail(ticket.escalation)));
    case "Done":
      return ticketHeaderLanded(reads.landings, text);
    case "Revoked":
      return ticketHeaderNone;
  }
}

export type TicketHeaderDuplicate = "Main" | "Menu" | "None";

export interface TicketHeaderActions {
  readonly main: readonly TicketAction[];
  readonly revoke: TicketAction | undefined;
  readonly editable: boolean;
  readonly duplicate: TicketHeaderDuplicate;
}

const ticketHeaderMainOrder: readonly TicketActionName[] = [
  "ApproveEvaluation",
  "Reject",
  "Resume",
  "Dispatch",
];

function ticketHeaderApprovals(
  actions: readonly TicketAction[],
): ReadonlySet<string> {
  return new Set(
    actions.flatMap((action) =>
      nativeActionAnswerApproval(action.action) &&
      action.mutation.mutation === "ResolveNativeAction"
        ? [action.mutation.action]
        : [],
    ),
  );
}

export function ticketHeaderActionsOf(
  offers: TicketOffers,
  phase: TicketPhase,
  withheld: readonly TicketActionName[],
  duplicates: boolean,
): TicketHeaderActions {
  const offered =
    offers.offers === "Actions"
      ? offers.actions.filter((action) => !withheld.includes(action.action))
      : [];
  const approvals = ticketHeaderApprovals(offered).size;
  const actions = offered.filter(
    (action) => approvals <= 1 || !nativeActionAnswerApproval(action.action),
  );
  const main = ticketHeaderMainOrder.flatMap((name) =>
    actions.filter((action) => action.action === name),
  );
  const finished = phase === "Done" || phase === "Revoked";
  return {
    main,
    revoke: actions.find((action) => action.action === "Revoke"),
    editable: offers.offers === "Actions" && offers.editable,
    duplicate: !duplicates
      ? "None"
      : finished && main.length === 0
        ? "Main"
        : "Menu",
  };
}
