import { phaseTags, type Phase } from "./phase.ts";

export const epicTitleCharsMax = 200;

export const epicSummaryCharsMax = 600;

export const epicContentBytesMax = 65_536;

export const epicTicketsMax = 100;

export const epicVisibilities = ["Active", "Archived"] as const;
export type EpicVisibility = (typeof epicVisibilities)[number];

export interface EpicContent {
  readonly title: string;
  readonly summary?: string;
  readonly description: string;
  readonly visibility: EpicVisibility;
  readonly tickets: readonly number[];
}

export interface Epic {
  readonly revision: number;
  readonly content: EpicContent;
}

export type EpicState = ReadonlyMap<number, Epic>;

export type EpicCommand =
  | { readonly kind: "Create"; readonly content: EpicContent }
  | {
      readonly kind: "Revise";
      readonly epic: number;
      readonly expected: number;
      readonly content: EpicContent;
    };

export type EpicRefusal =
  | {
      readonly kind: "Refused";
      readonly reason:
        | "MissingEpic"
        | "ArchivedEpic"
        | "EmptyTitle"
        | "LongTitle"
        | "LongSummary"
        | "ManyTickets"
        | "LargeContent";
    }
  | {
      readonly kind: "Refused";
      readonly reason: "StaleRevision";
      readonly current: number;
    }
  | {
      readonly kind: "Refused";
      readonly reason: "UnknownTickets";
      readonly tickets: readonly number[];
    };

export type EpicOutcome =
  | {
      readonly kind: "Saved";
      readonly epic: number;
      readonly revision: number;
    }
  | EpicRefusal;

function epicCodePointsCount(text: string): number {
  return [...text].length;
}

function epicCanonicalJson(content: EpicContent): string {
  return JSON.stringify({
    description: content.description,
    ...(content.summary === undefined ? {} : { summary: content.summary }),
    tickets: content.tickets,
    title: content.title,
    visibility: content.visibility,
  });
}

function epicCanonicalBytes(content: EpicContent): number {
  return new TextEncoder().encode(epicCanonicalJson(content)).length;
}

function epicContentRefusal(
  content: EpicContent,
  isTicket: (ticket: number) => boolean,
): EpicRefusal | null {
  if (content.title.trim() === "") {
    return { kind: "Refused", reason: "EmptyTitle" };
  }
  if (epicCodePointsCount(content.title) > epicTitleCharsMax) {
    return { kind: "Refused", reason: "LongTitle" };
  }
  if (epicCodePointsCount(content.summary ?? "") > epicSummaryCharsMax) {
    return { kind: "Refused", reason: "LongSummary" };
  }
  if (content.tickets.length > epicTicketsMax) {
    return { kind: "Refused", reason: "ManyTickets" };
  }
  if (epicCanonicalBytes(content) > epicContentBytesMax) {
    return { kind: "Refused", reason: "LargeContent" };
  }
  const unknown = content.tickets.filter((ticket) => !isTicket(ticket));
  return unknown.length === 0
    ? null
    : { kind: "Refused", reason: "UnknownTickets", tickets: unknown };
}

function epicArchivedMembersChange(
  held: EpicContent,
  offered: EpicContent,
): boolean {
  return (
    held.visibility === "Archived" &&
    offered.visibility === "Archived" &&
    (held.tickets.length !== offered.tickets.length ||
      held.tickets.some((ticket, index) => ticket !== offered.tickets[index]))
  );
}

function decideEpicAsserted(state: EpicState, content: EpicContent): void {
  content.tickets.forEach((ticket, index) => {
    if (!Number.isSafeInteger(ticket) || ticket < 1)
      throw new Error(`decideEpic: ${String(ticket)} is not a ticket number`);
    const before = content.tickets[index - 1];
    if (before !== undefined && before >= ticket)
      throw new Error("decideEpic: tickets are not ascending and distinct");
  });
  if (content.summary !== undefined && content.summary.trim() === "")
    throw new Error("decideEpic: a blank summary is held as none");
  for (let number = 1; number <= state.size; number += 1)
    if (!state.has(number))
      throw new Error(`decideEpic: epic ${String(number)} is missing`);
}

export function decideEpic(
  state: EpicState,
  command: EpicCommand,
  isTicket: (ticket: number) => boolean,
): EpicOutcome {
  decideEpicAsserted(state, command.content);
  if (command.kind === "Create") {
    return (
      epicContentRefusal(command.content, isTicket) ?? {
        kind: "Saved",
        epic: state.size + 1,
        revision: 1,
      }
    );
  }
  const held = state.get(command.epic);
  if (held === undefined) {
    return { kind: "Refused", reason: "MissingEpic" };
  }
  if (command.expected !== held.revision) {
    return { kind: "Refused", reason: "StaleRevision", current: held.revision };
  }
  if (epicArchivedMembersChange(held.content, command.content)) {
    return { kind: "Refused", reason: "ArchivedEpic" };
  }
  return (
    epicContentRefusal(command.content, isTicket) ?? {
      kind: "Saved",
      epic: command.epic,
      revision: held.revision + 1,
    }
  );
}

export function applyEpic(
  state: EpicState,
  command: EpicCommand,
  outcome: EpicOutcome,
): EpicState {
  if (outcome.kind !== "Saved") {
    return state;
  }
  return new Map(state).set(outcome.epic, {
    revision: outcome.revision,
    content: command.content,
  });
}

export function epicDraftDeleted(state: EpicState, draft: number): EpicState {
  if (!Number.isSafeInteger(draft) || draft < 1)
    throw new Error(
      `epicDraftDeleted: ${String(draft)} is not a ticket number`,
    );
  const next = new Map(state);
  for (const [number, epic] of state) {
    if (!epic.content.tickets.includes(draft)) continue;
    next.set(number, {
      revision: epic.revision + 1,
      content: {
        ...epic.content,
        tickets: epic.content.tickets.filter((ticket) => ticket !== draft),
      },
    });
  }
  return next;
}

export type EpicPhaseCounts = Readonly<Record<Phase, number>>;

export type EpicMemberState = Phase | "Draft";

export interface EpicProgress {
  readonly byPhase: EpicPhaseCounts;
  readonly drafts: number;
  readonly done: number;
  readonly total: number;
}

export const epicStatuses = [
  "empty",
  "done",
  "attention",
  "not_started",
  "in_progress",
] as const;
export type EpicStatus = (typeof epicStatuses)[number];

export function epicProgress(
  members: readonly EpicMemberState[],
): EpicProgress {
  const counts = Object.fromEntries(phaseTags.map((phase) => [phase, 0])) as {
    -readonly [P in Phase]: number;
  };
  let drafts = 0;
  for (const member of members) {
    if (member === "Draft") drafts += 1;
    else counts[member] += 1;
  }
  return {
    byPhase: counts,
    drafts,
    done: counts.Done,
    total: members.length - counts.Revoked,
  };
}

export function epicStatus(progress: EpicProgress): EpicStatus {
  const { byPhase, drafts, done, total } = progress;
  if (total === 0) {
    return "empty";
  }
  if (done === total) {
    return "done";
  }
  if (byPhase.Escalated > 0) {
    return "attention";
  }
  if (byPhase.Pending + drafts === total) {
    return "not_started";
  }
  return "in_progress";
}
