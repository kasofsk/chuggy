import type {
  TicketEscalation,
  TicketLandingsResponse,
} from "../../../../src/contract/responses.ts";
import type {
  FinalizationUnavailableKind,
  TicketLandingState,
} from "../../../../src/contract/rosters.ts";
import {
  changeProposalCreationLabel,
  changeProposalMergeabilityLabel,
  changeProposalMergeLabel,
  changeProposalMergeReasonLabel,
  changeProposalMergeWaitLabel,
  changeProposalStatusLabel,
  evaluationUnstackedReasonLabel,
  finalizationFailureKindLabel,
  finalizationRecheckReasonLabel,
  finalizationUnavailableKindLabel,
  ticketLandingStateLabel,
} from "./codeLabels.ts";
import type { Copy, CopyOrData, CopyText } from "./copy.ts";
import { agoText } from "./figures.ts";
import type { PanelState } from "./freshness.ts";
import { httpsUrl } from "./httpsUrl.ts";
import { branchName, commitLabel } from "./labels.ts";
import type { Label } from "./labels.ts";
import type { TicketDeliveryLink } from "./ticketDelivery.ts";
import { ticketLandingTone } from "./tones.ts";
import type { Tone } from "./tones.ts";

type TicketLandingRead = TicketLandingsResponse["landings"][number];

export const ticketLandingsPolledMs = 30_000;

export function ticketLandingsListName(ticket: number): string {
  return `landings:${String(ticket)}`;
}

export interface TicketLandingHeads {
  readonly merged: Label;
  readonly evaluated: Label;
}

export interface TicketLandingProposal {
  readonly head: string;
  readonly base: string;
  readonly creation: string | undefined;
  readonly status: string | undefined;
  readonly merge: string | undefined;
  readonly mergeReason: string | undefined;
  readonly mergeability: string | undefined;
  readonly mergeState: string | undefined;
  readonly mergeCommit: Label | undefined;
  readonly heads: TicketLandingHeads | undefined;
}

export interface TicketLandingRecheck {
  readonly reason: string;
  readonly base: string | undefined;
}

export interface TicketLandingDetail {
  readonly targetRef: string | undefined;
  readonly targetCommit: Label | undefined;
  readonly candidateCommit: Label | undefined;
  readonly preparedAt: string | undefined;
  readonly attempts: number;
  readonly conflicts: readonly string[];
  readonly conflictsCut: boolean;
  readonly proposal: TicketLandingProposal | undefined;
  readonly recheck: TicketLandingRecheck | undefined;
  readonly checkedAt: string | undefined;
}

export interface TicketLandingHold {
  readonly kind: FinalizationUnavailableKind;
  readonly label: string;
  readonly since: string;
  readonly removal: string | undefined;
  readonly refused: readonly string[] | undefined;
  readonly failedChecks: string | undefined;
}

export interface TicketLandingWait {
  readonly label: string;
  readonly mergeState: string | undefined;
  readonly checkedAt: string;
}

export interface TicketLanding {
  readonly key: string;
  readonly cycle: number;
  readonly state: TicketLandingState;
  readonly word: string;
  readonly summary: string;
  readonly tone: Tone;
  readonly failure: string | undefined;
  readonly conflictCount: number;
  readonly failedChecks: string | undefined;
  readonly hold: TicketLandingHold | undefined;
  readonly wait: TicketLandingWait | undefined;
  readonly link: TicketDeliveryLink | undefined;
  readonly landedCommit: Label | undefined;
  readonly detail: TicketLandingDetail;
}

export type TicketLandingsState = PanelState<readonly TicketLanding[]>;

export function ticketLandingLink(
  url: string | undefined,
): TicketDeliveryLink | undefined {
  if (url === undefined) return undefined;
  const parsed = httpsUrl(url);
  return parsed === undefined
    ? undefined
    : { href: parsed.href, host: parsed.host };
}

function ticketLandingHeads(
  proposal: TicketLandingRead["proposal"],
): TicketLandingHeads | undefined {
  return proposal?.mergedHead === undefined
    ? undefined
    : {
        merged: commitLabel(proposal.mergedHead),
        evaluated: commitLabel(proposal.headCommit),
      };
}

function ticketLandingProposal(
  read: TicketLandingRead,
  text: CopyText,
): TicketLandingProposal | undefined {
  const proposal = read.proposal;
  if (proposal === undefined) return undefined;
  const mergeCommit =
    proposal.mergeCommit ??
    (read.state === "Landed" ? read.landedCommit : undefined);
  return {
    head: proposal.headRef,
    base: proposal.baseRef,
    creation:
      proposal.creation === undefined
        ? undefined
        : text(changeProposalCreationLabel(proposal.creation)),
    status:
      proposal.status === undefined || !ticketLandingLive(read.state)
        ? undefined
        : text(changeProposalStatusLabel(proposal.status)),
    merge:
      proposal.merge === undefined
        ? undefined
        : text(changeProposalMergeLabel(proposal.merge)),
    mergeReason:
      proposal.mergeReason === undefined
        ? undefined
        : text(changeProposalMergeReasonLabel(proposal.mergeReason)),
    mergeability:
      proposal.mergeability === undefined
        ? undefined
        : text(changeProposalMergeabilityLabel(proposal.mergeability)),
    mergeState: proposal.mergeState,
    mergeCommit:
      mergeCommit === undefined ? undefined : commitLabel(mergeCommit),
    heads: ticketLandingHeads(proposal),
  };
}

type TicketLandingHoldRead = NonNullable<
  Extract<TicketLandingRead, { state: "Held" | "Unavailable" }>["hold"]
>;

function ticketLandingFailedChecksText(
  failed:
    | { readonly names: readonly string[]; readonly truncated: boolean }
    | undefined,
): string | undefined {
  return failed === undefined
    ? undefined
    : [...failed.names, ...(failed.truncated ? ["…"] : [])].join(", ");
}

function ticketLandingRemovalText(
  removal: NonNullable<TicketLandingHoldRead["removal"]>,
  text: CopyText,
): string {
  return removal.actor === undefined
    ? removal.reason
    : text({
        id: "ticket-finalization-removal-by",
        args: { reason: removal.reason, actor: removal.actor },
      });
}

function ticketLandingHoldOf(
  read: TicketLandingRead,
  text: CopyText,
): TicketLandingHold | undefined {
  const hold =
    read.state === "Held" || read.state === "Unavailable"
      ? read.hold
      : undefined;
  if (hold === undefined) return undefined;
  const removal =
    hold.removal === undefined
      ? undefined
      : ticketLandingRemovalText(hold.removal, text);
  const label =
    hold.kind === "ProposalAbsent" && read.proposal?.status === "Closed"
      ? changeProposalStatusLabel(read.proposal.status)
      : finalizationUnavailableKindLabel(hold.kind);
  return {
    kind: hold.kind,
    label: text(
      removal === undefined
        ? label
        : {
            id: "ticket-finalization-hold-removal",
            args: { hold: label, removal },
          },
    ),
    since: hold.since,
    removal,
    refused:
      hold.refused === undefined
        ? undefined
        : [...hold.refused.paths, ...(hold.refused.truncated ? ["…"] : [])],
    failedChecks: ticketLandingFailedChecksText(hold.failedChecks),
  };
}

function ticketLandingRecheckOf(
  read: TicketLandingRead,
  text: CopyText,
): TicketLandingRecheck | undefined {
  const recheck = read.attempt?.recheck;
  return recheck === undefined
    ? undefined
    : {
        reason: text(finalizationRecheckReasonLabel(recheck.reason)),
        base:
          recheck.baseRef === undefined
            ? undefined
            : branchName(recheck.baseRef),
      };
}

function ticketLandingFailureOf(
  read: TicketLandingRead,
  text: CopyText,
): string | undefined {
  const attempt = read.attempt;
  if (attempt?.failureKind === undefined) return undefined;
  return attempt.failureKind === "RecheckRequired" &&
    attempt.recheck !== undefined
    ? text({
        id: "ticket-finalization-recheck-required",
        args: {
          reason: finalizationRecheckReasonLabel(attempt.recheck.reason),
        },
      })
    : text(finalizationFailureKindLabel(attempt.failureKind));
}

function ticketLandingDetail(
  read: TicketLandingRead,
  text: CopyText,
): TicketLandingDetail {
  const attempt = read.attempt;
  return {
    targetRef: attempt?.targetRef,
    targetCommit:
      attempt === undefined ? undefined : commitLabel(attempt.targetCommit),
    candidateCommit:
      attempt?.candidateCommit === undefined
        ? undefined
        : commitLabel(attempt.candidateCommit),
    preparedAt: attempt?.preparedAt,
    attempts: read.attempts,
    conflicts: read.conflict?.paths ?? [],
    conflictsCut: read.conflict?.truncated ?? false,
    proposal: ticketLandingProposal(read, text),
    recheck: ticketLandingRecheckOf(read, text),
    checkedAt: read.state === "AwaitingMerge" ? read.wait.checkedAt : undefined,
  };
}

export function ticketLandingOf(
  read: TicketLandingRead,
  text: CopyText,
): TicketLanding {
  return {
    key: `${String(read.cycle)}/${String(read.generation)}`,
    cycle: read.cycle,
    state: read.state,
    word: text(ticketLandingStateLabel(read.state)),
    summary: text(ticketLandingSummaryLabel(read.state)),
    tone: ticketLandingTone(read.state),
    failure: ticketLandingFailureOf(read, text),
    conflictCount: read.conflict?.paths.length ?? 0,
    failedChecks: ticketLandingFailedChecksText(read.attempt?.failedChecks),
    hold: ticketLandingHoldOf(read, text),
    wait:
      read.state === "AwaitingMerge"
        ? {
            label: text(changeProposalMergeWaitLabel(read.wait.reason)),
            mergeState: read.proposal?.mergeState,
            checkedAt: read.wait.checkedAt,
          }
        : undefined,
    link: ticketLandingLink(read.proposal?.url),
    landedCommit:
      read.state === "Landed" ? commitLabel(read.landedCommit) : undefined,
    detail: ticketLandingDetail(read, text),
  };
}

export function ticketLandingsRead(
  state: PanelState<TicketLandingsResponse>,
  text: CopyText,
): TicketLandingsState {
  return state.state === "Ready"
    ? {
        ...state,
        value: state.value.landings.map((read) => ticketLandingOf(read, text)),
      }
    : state;
}

type TicketLandingStackRead = NonNullable<
  TicketLandingsResponse["stacks"]
>["cycles"][number];

export interface TicketLandingStackBeneath {
  readonly ticket: number;
  readonly commit: Label;
}

export type TicketLandingStack =
  | {
      readonly prepared: "Stacked";
      readonly beneath: readonly TicketLandingStackBeneath[];
      readonly reference: string;
      readonly tip: Label;
    }
  | { readonly prepared: "Unstacked"; readonly reason: string };

export type TicketLandingStacks = ReadonlyMap<number, TicketLandingStack>;

function ticketLandingStackOf(
  read: TicketLandingStackRead,
  text: CopyText,
): TicketLandingStack {
  return read.prepared === "Stacked"
    ? {
        prepared: "Stacked",
        beneath: read.beneath.map((member) => ({
          ticket: member.ticket,
          commit: commitLabel(member.commit),
        })),
        reference: read.reference,
        tip: commitLabel(read.tip),
      }
    : {
        prepared: "Unstacked",
        reason: text(evaluationUnstackedReasonLabel(read.reason)),
      };
}

export function ticketLandingStacksRead(
  state: PanelState<TicketLandingsResponse>,
  text: CopyText,
): TicketLandingStacks {
  const cycles = state.state === "Ready" ? state.value.stacks?.cycles : [];
  return new Map(
    (cycles ?? []).map((read) => [
      read.cycle,
      ticketLandingStackOf(read, text),
    ]),
  );
}

export function ticketLandingsHeld(
  state: TicketLandingsState,
): readonly TicketLanding[] {
  return state.state === "Ready" ? state.value : [];
}

function ticketLandingHeldFor(hold: TicketLandingHold, nowMs: number): Copy {
  const sinceMs = Date.parse(hold.since);
  return Number.isFinite(sinceMs)
    ? {
        id: "ticket-finalization-held-for",
        args: { age: agoText(nowMs, sinceMs), hold: hold.label },
      }
    : { id: "ticket-finalization-held", args: { hold: hold.label } };
}

function ticketLandingWaitText(
  wait: TicketLandingWait,
  nowMs: number,
): CopyOrData {
  const checkedMs = Date.parse(wait.checkedAt);
  const waits: CopyOrData =
    wait.mergeState === undefined ||
    wait.mergeState.toLowerCase() === wait.label.toLowerCase()
      ? wait.label
      : {
          id: "ticket-finalization-wait-state",
          args: { wait: wait.label, state: wait.mergeState },
        };
  return Number.isFinite(checkedMs)
    ? {
        id: "ticket-finalization-wait-checked",
        args: {
          wait: waits,
          checked: {
            id: "figures-ago",
            args: { elapsed: agoText(nowMs, checkedMs) },
          },
        },
      }
    : waits;
}

export interface TicketLandingCommit {
  readonly name: Copy | undefined;
  readonly label: Label;
}

export interface TicketLandingFragment {
  readonly text: CopyOrData | undefined;
  readonly link: TicketDeliveryLink | undefined;
  readonly commit: TicketLandingCommit | undefined;
  readonly caveat: Copy | undefined;
}

function ticketLandingLandedAt(
  landing: TicketLanding,
): Pick<TicketLandingFragment, "commit" | "caveat"> {
  if (landing.landedCommit === undefined)
    return { commit: undefined, caveat: undefined };
  return landing.detail.proposal?.heads === undefined
    ? {
        commit: { name: undefined, label: landing.landedCommit },
        caveat: undefined,
      }
    : {
        commit: {
          name: { id: "ticket-finalization-merged" },
          label: landing.landedCommit,
        },
        caveat: { id: "ticket-finalization-unevaluated-head" },
      };
}

function ticketLandingFailedText(
  landing: TicketLanding,
): CopyOrData | undefined {
  if (landing.failure === undefined) return undefined;
  if (landing.failedChecks !== undefined)
    return {
      id: "ticket-finalization-failure-checks",
      args: {
        failure: landing.failure,
        checks: {
          id: "ticket-finalization-failed-checks",
          args: { checks: landing.failedChecks },
        },
      },
    };
  return landing.conflictCount === 0
    ? landing.failure
    : {
        id: "ticket-finalization-failure-files",
        args: {
          failure: landing.failure,
          files: {
            id: "ticket-file-count",
            args: { count: landing.conflictCount },
          },
        },
      };
}

export function ticketLandingFragment(
  landing: TicketLanding,
  nowMs: number,
): TicketLandingFragment {
  switch (landing.state) {
    case "Failed":
      return {
        text: ticketLandingFailedText(landing),
        link: undefined,
        commit: undefined,
        caveat: undefined,
      };
    case "Held":
      return {
        text:
          landing.hold === undefined
            ? undefined
            : ticketLandingHeldFor(landing.hold, nowMs),
        link: landing.link,
        commit: undefined,
        caveat: undefined,
      };
    case "AwaitingMerge":
      return {
        text:
          landing.wait === undefined
            ? undefined
            : ticketLandingWaitText(landing.wait, nowMs),
        link: landing.link,
        commit: undefined,
        caveat: undefined,
      };
    case "Running":
    case "Proposed":
    case "Landed":
      return {
        text: undefined,
        link: landing.link,
        ...ticketLandingLandedAt(landing),
      };
    case "Unavailable":
      return {
        text: landing.hold?.label,
        link: undefined,
        commit: undefined,
        caveat: undefined,
      };
    case "Invalidated":
      return {
        text: undefined,
        link: undefined,
        commit: undefined,
        caveat: undefined,
      };
  }
}

export function ticketLandingFragmentSays(
  fragment: TicketLandingFragment,
): boolean {
  return (
    fragment.text !== undefined ||
    fragment.link !== undefined ||
    fragment.commit !== undefined
  );
}

export function ticketLandingSummary(landing: TicketLanding): string {
  return landing.summary;
}

function ticketLandingSummaryLabel(state: TicketLandingState): Copy {
  switch (state) {
    case "Running":
      return { id: "ticket-finalization-summary-running" };
    case "Held":
      return { id: "ticket-finalization-summary-held" };
    case "AwaitingMerge":
      return { id: "ticket-finalization-summary-waiting" };
    case "Failed":
      return { id: "ticket-finalization-summary-failed" };
    case "Unavailable":
      return { id: "ticket-finalization-summary-escalated" };
    case "Landed":
      return ticketLandingStateLabel(state);
    case "Proposed":
      return { id: "ticket-finalization-summary-proposed" };
    case "Invalidated":
      return { id: "ticket-finalization-summary-invalidated" };
  }
}

export function ticketLandingEscalatedRemoval(
  landings: readonly TicketLanding[],
  evidence: TicketEscalation["evidence"],
): Copy | undefined {
  const newest = landings.at(-1);
  const hold = newest?.state === "Unavailable" ? newest.hold : undefined;
  if (hold === undefined || hold.kind !== evidence) return undefined;
  const checks: Copy | undefined =
    hold.failedChecks === undefined
      ? undefined
      : {
          id: "ticket-finalization-failed-checks",
          args: { checks: hold.failedChecks },
        };
  if (hold.removal === undefined) return checks;
  return checks === undefined
    ? {
        id: "ticket-finalization-queue-removal",
        args: { removal: hold.removal },
      }
    : {
        id: "ticket-finalization-queue-removal-checks",
        args: { removal: hold.removal, checks },
      };
}

export function ticketLandingEscalatedRefused(
  landings: readonly TicketLanding[],
  evidence: TicketEscalation["evidence"],
): Copy | undefined {
  const newest = landings.at(-1);
  const hold = newest?.state === "Unavailable" ? newest.hold : undefined;
  return hold?.refused === undefined || hold.kind !== evidence
    ? undefined
    : {
        id: "ticket-finalization-target-paths-refused",
        args: { paths: hold.refused.join(", ") },
      };
}

export interface TicketLandingsJoined {
  readonly byCycle: ReadonlyMap<number, readonly TicketLanding[]>;
  readonly unheld: readonly TicketLanding[];
}

export function ticketLandingsJoined(
  landings: readonly TicketLanding[],
  cycles: readonly number[],
): TicketLandingsJoined {
  const held = new Set(cycles);
  const byCycle = new Map<number, readonly TicketLanding[]>();
  const unheld: TicketLanding[] = [];
  for (const landing of landings) {
    if (!held.has(landing.cycle)) {
      unheld.push(landing);
      continue;
    }
    byCycle.set(landing.cycle, [
      ...(byCycle.get(landing.cycle) ?? []),
      landing,
    ]);
  }
  return { byCycle, unheld };
}

function ticketLandingLive(state: TicketLandingState): boolean {
  switch (state) {
    case "Running":
    case "Held":
    case "AwaitingMerge":
      return true;
    case "Failed":
    case "Unavailable":
    case "Landed":
    case "Proposed":
    case "Invalidated":
      return false;
  }
}

export function ticketLandingPullLabel(
  link: TicketDeliveryLink,
  text: CopyText,
): string {
  const numbered = /\/pull\/(\d+)\/?$/u.exec(new URL(link.href).pathname);
  return numbered === null
    ? link.host
    : text({
        id: "ticket-finalization-pull-number",
        args: { number: numbered[1] ?? "" },
      });
}

export function ticketLandingLinkLabel(link: TicketDeliveryLink): string {
  const named = /^\/([^/]+)\/([^/]+)\/pulls?\/([0-9]+)/u.exec(
    new URL(link.href).pathname,
  );
  return named === null
    ? link.host
    : `${named[1] ?? ""}/${named[2] ?? ""}#${named[3] ?? ""}`;
}
