import { resultReportCharsMax, textCodePointsCount } from "../contract/http.ts";
import { briefingLineCharsMax } from "../contract/workerTask.ts";
import type { ChangeProposalStatus } from "./changeProposal.ts";
import type { FinalizationFailureKind } from "./finalizer.ts";
import type { QueueFailedChecks } from "./queueFailedChecks.ts";
import type {
  DependencyChange,
  DependencyDelivery,
  DependencyHistory,
  DependencyProposal,
  DependencyRepository,
} from "./dependencyDelivery.ts";

export type TaskPurpose = "Work" | "Review" | "Check";

export const allTaskPurposes: readonly TaskPurpose[] = [
  "Work",
  "Review",
  "Check",
];

export type BriefingCarrier = "Agent" | "Commands";

export const allBriefingCarriers: readonly BriefingCarrier[] = [
  "Agent",
  "Commands",
];

export type BriefingSectionId =
  | "Prompt"
  | "RoleInstructions"
  | "ProjectNorthStar"
  | "TicketIntent"
  | "TicketLinks"
  | "TicketImages"
  | "WhyItMatters"
  | "AcceptanceAndConstraints"
  | "DependencyDeliveries"
  | "FailedLanding"
  | "PriorEvaluationReports"
  | "PriorWorkReports"
  | "PurposeInstructions"
  | "CheckCommands"
  | "Practices"
  | "RuntimeContext"
  | "RequiredResult";

export const briefingSectionOrder: readonly BriefingSectionId[] = [
  "Prompt",
  "RoleInstructions",
  "ProjectNorthStar",
  "TicketIntent",
  "TicketLinks",
  "TicketImages",
  "WhyItMatters",
  "AcceptanceAndConstraints",
  "DependencyDeliveries",
  "FailedLanding",
  "PriorEvaluationReports",
  "PriorWorkReports",
  "PurposeInstructions",
  "CheckCommands",
  "Practices",
  "RuntimeContext",
  "RequiredResult",
];

export const briefingTemplateSections: readonly BriefingSectionId[] = [
  "RoleInstructions",
  "RequiredResult",
];

export const briefingTemplateVersion = 25;

export function briefingHeading(
  section: BriefingSectionId,
  purpose: TaskPurpose,
  carrier: BriefingCarrier,
): string {
  switch (section) {
    case "Prompt":
      return "Prompt";
    case "RoleInstructions":
      return carrier === "Commands" ? "What this stage is" : "Your role";
    case "ProjectNorthStar":
      return "This project's North Star";
    case "TicketIntent":
      return "What this ticket asks for";
    case "TicketLinks":
      return "What to read first";
    case "TicketImages":
      return "Images for this ticket";
    case "WhyItMatters":
      return "Why this ticket matters";
    case "AcceptanceAndConstraints":
      return "Acceptance criteria and constraints";
    case "DependencyDeliveries":
      return "What this ticket's dependencies delivered";
    case "FailedLanding":
      return "The change that failed to land";
    case "PriorEvaluationReports":
      return "What the last evaluation found";
    case "PriorWorkReports":
      return "Reports from the work tasks";
    case "PurposeInstructions":
      return purpose === "Work"
        ? "Implementation instructions"
        : purpose === "Review"
          ? "Review focus"
          : "Check instructions";
    case "CheckCommands":
      return "Commands this stage runs";
    case "Practices":
      return "Practices for this task";
    case "RuntimeContext":
      return "Runtime context";
    case "RequiredResult":
      return carrier === "Commands"
        ? "The result this stage reports"
        : "The result you must report";
  }
}

export const briefingLabels = {
  acceptanceCriteria: "Acceptance criteria:",
  constraints: "Constraints:",
  workspace: "Workspace:",
  readOnlyRepositories: "Other repositories of this project, read-only:",
  changedFiles: "Changed files:",
  handoff: "Handoff from the earlier task:",
  workReports: "Worker reports:",
  evaluationReports: "Evaluation reports:",
} as const;

function briefingPushPathsText(pushPathsRefused: readonly string[]): string {
  return pushPathsRefused.join(", ");
}

export function briefingPipelinesUnwritable(
  pushPathsRefused: readonly string[],
): readonly string[] {
  return [
    `This job cannot change ${briefingPushPathsText(pushPathsRefused)}: its repository's binding does not let it write pipelines, and a push carrying such a change is refused whole.`,
    "If the ticket needs a change there, report that rather than making it.",
  ];
}

export const briefingReworkPreface: readonly string[] = [
  "Evaluators of an earlier change made for this ticket reported the findings below.",
  "Address what the reports name before anything else the ticket asks for; where a report names a command, run it before you report.",
  "A finding about a commit's message is answered in the message of a new commit.",
];

export interface FailedLanding {
  readonly targetCommit: string;
  readonly changeCommit?: string;
  readonly conflicted: boolean;
  readonly failure?: FinalizationFailureKind;
  readonly proposalBase?: { readonly ref: string; readonly commit: string };
  readonly groupCommit?: string;
  readonly failedChecks?: QueueFailedChecks;
  readonly recheck?: string;
}

const briefingWorkerGit =
  "git -c user.name=worker -c user.email=worker@invalid";

export function briefingFailedChecksLine(
  failed: QueueFailedChecks | undefined,
): string {
  if (failed === undefined)
    return "Which check failed is not carried to this task.";
  const names = failed.names.join(", ");
  return failed.truncated
    ? `The checks that failed include ${names}, and others this task is not told of.`
    : `The checks that failed are ${names}.`;
}

function briefingFailedLandingQueueLines(
  landing: FailedLanding,
): readonly string[] {
  return [
    "Its pull request was put on its base's merge queue, which ran the required checks on that change merged onto the base, and they failed.",
    landing.recheck === undefined
      ? "It was then checked again on the base, passed its evaluation and went back on the queue, and the queue's checks failed again."
      : "This task is the check of that change again on the base, which the core could not merge and handed to you.",
    landing.groupCommit === undefined
      ? "The commit the queue built to run them on is not recorded."
      : `The queue ran them on commit ${landing.groupCommit}, which it built.`,
    briefingFailedChecksLine(landing.failedChecks),
  ];
}

function briefingFailedLandingReason(
  landing: FailedLanding,
): readonly string[] {
  if (
    landing.failure === "QueueChecksFailed" &&
    landing.proposalBase !== undefined
  )
    return briefingFailedLandingQueueLines(landing);
  if (landing.conflicted)
    return ["It failed to land on a merge conflict with the target."];
  if (landing.failure === "MergeConflict" && landing.proposalBase !== undefined)
    return [
      "Its pull request could not be merged on a conflict with its base.",
    ];
  return ["Why it failed to land is not carried to this task."];
}

function briefingFailedLandingClosingLines(
  landing: FailedLanding,
  onto: "target" | "base",
): readonly string[] {
  return [
    `A merge that stopped on a conflict is left in progress, with its files listed in the section the core adds. Where the ${onto}'s own merge stopped, the change is not merged yet, and that section says so.`,
    landing.failure === "QueueChecksFailed" &&
    landing.proposalBase !== undefined
      ? "Then run the checks on that tree and reproduce the failure there before changing anything to fix it. A failure that does not reproduce may have come from a change queued ahead of this one that never landed; say so in your report."
      : `Change nothing but what landing on this base forces, and that can include files git merged without a mark, such as a migration whose number the ${onto} has since used.`,
    `Commit what you change after the merge on top of it, with \`${briefingWorkerGit} commit -m <message>\` saying why each change was needed.`,
  ];
}

function briefingFailedLandingTargetLines(
  landing: FailedLanding,
): readonly string[] {
  const opening = [
    "The change this ticket already made passed its evaluation and could not be landed on the target.",
    ...briefingFailedLandingReason(landing),
    `This workspace started at the target's commit ${landing.targetCommit}.`,
  ];
  const change = landing.changeCommit;
  if (change === undefined) {
    return [
      ...opening,
      "The commit of that change is not recorded.",
      "Before you started, the core merged only the target into this workspace.",
    ];
  }
  return [
    ...opening,
    `That change ends at commit ${change}; it is everything between the target and that commit, and can be more than one commit.`,
    "Before you started, the core merged the target into this workspace and then that change.",
    ...briefingFailedLandingClosingLines(landing, "target"),
  ];
}

function briefingFailedLandingBaseLines(
  landing: FailedLanding,
  base: NonNullable<FailedLanding["proposalBase"]>,
): readonly string[] {
  const opening = [
    "The change this ticket already made passed its evaluation and its pull request could not be merged into its base.",
    ...briefingFailedLandingReason(landing),
    landing.recheck === undefined
      ? `This workspace started at commit ${landing.targetCommit}, which the failed landing was prepared against.`
      : `This workspace started at commit ${base.commit}, the base's commit when the failure was read.`,
    "The pull request stays open, and the change this task makes is adopted onto it.",
  ];
  const baseAt = `When the failure was read, the base was at commit ${base.commit}; it may have moved since.`;
  const change = landing.changeCommit ?? landing.recheck;
  if (change === undefined) {
    return [
      ...opening,
      "The commit of that change is not recorded.",
      `Before you started, the core merged only the base ${base.ref} into this workspace, as it stood when this task started.`,
      baseAt,
      `This ticket's change is what the commit this workspace started at has that the base lacks: \`git diff ${base.commit}...${landing.targetCommit}\`.`,
    ];
  }
  return [
    ...opening,
    `Before you started, the core merged into this workspace the base ${base.ref} as it stood when this task started, and then the change's commit ${change}.`,
    baseAt,
    `This ticket's change is what that commit has that the base lacks: \`git diff ${base.commit}...${change}\`. It is not everything between the commit this workspace started at and that one, which can hold what an earlier rework merged in from the base.`,
    ...briefingFailedLandingClosingLines(landing, "base"),
  ];
}

export function briefingFailedLandingLines(
  landing: FailedLanding,
): readonly string[] {
  return landing.proposalBase === undefined
    ? briefingFailedLandingTargetLines(landing)
    : briefingFailedLandingBaseLines(landing, landing.proposalBase);
}

export const briefingDependencyPreface =
  "This ticket depends on each ticket below, and each of them is done.";

const briefingProposalStatusWords: Record<ChangeProposalStatus, string> = {
  Open: "open",
  Closed: "closed",
  Merged: "merged",
  Superseded: "superseded",
};

function briefingDependencyRepositoryLine(
  repository: DependencyRepository,
  readable: boolean,
): string {
  if (repository.own)
    return `Repository: ${repository.repository}, the one this job works in.`;
  return readable
    ? `Repository: ${repository.repository}, another of this project's, which this job can read and fetch and never delivers to.`
    : `Repository: ${repository.repository}, which this job is not given.`;
}

function briefingDependencyLinkLines(
  proposal: DependencyProposal,
): readonly string[] {
  if (proposal.url === undefined) return [];
  const line = `Pull request: ${proposal.url}`;
  return textCodePointsCount(line) > briefingLineCharsMax ? [] : [line];
}

function briefingDependencyChangeLines(
  change: DependencyChange,
): readonly string[] {
  switch (change.change) {
    case "Landed": {
      const proposal = change.proposal;
      return [
        `Landed at commit ${change.commit} on ${change.ref}.`,
        ...(proposal === undefined
          ? []
          : [
              ...briefingDependencyLinkLines(proposal),
              `It landed when its pull request from ${proposal.headRef} was merged.`,
              ...(proposal.mergedHead === undefined
                ? []
                : [
                    `That pull request was merged at head ${proposal.mergedHead}, which is not the head ${proposal.headCommit} its evaluation passed.`,
                  ]),
            ]),
      ];
    }
    case "Proposed": {
      const proposal = change.proposal;
      const status =
        proposal.status === undefined
          ? ""
          : `, and was ${briefingProposalStatusWords[proposal.status]} when it was last read`;
      return [
        "Its landing opened a pull request and merged nothing.",
        ...briefingDependencyLinkLines(proposal),
        `The pull request is from ${proposal.headRef} at commit ${proposal.headCommit}.`,
        `It asks to merge into ${proposal.baseRef}${status}.`,
      ];
    }
    case "Committed":
      return [
        change.ref === undefined
          ? `Committed at ${change.commit}, and no landing carried it further.`
          : `Committed at ${change.commit} on ${change.ref}, and no landing carried it further.`,
      ];
    case "Unsourced":
      return ["Its work changed no repository."];
  }
}

function briefingDependencyHistoryLine(history: DependencyHistory): string {
  const began = history.startsAtBegan
    ? `${history.began}, the commit this job starts from`
    : `${history.began}, the commit this ticket's work began at`;
  switch (history.ancestry) {
    case "Ancestor":
      return `Commit ${history.commit} is in the history of ${began}.`;
    case "NotAncestor":
      return `Commit ${history.commit} is not in the history of ${began}.`;
    case "Unknown":
      return `Whether commit ${history.commit} is in the history of ${began}, was not found out.`;
  }
}

export function briefingDependencyLines(
  delivery: DependencyDelivery,
  readable: boolean,
): readonly string[] {
  return [
    ...(delivery.repository === undefined
      ? []
      : [briefingDependencyRepositoryLine(delivery.repository, readable)]),
    ...briefingDependencyChangeLines(delivery.change),
    ...(delivery.history === undefined
      ? []
      : [briefingDependencyHistoryLine(delivery.history)]),
  ];
}

export function briefingDependencyReportLine(report: string): string {
  return `Report: ${report}`;
}

export const briefingDependencyReportUncarried =
  "Report: not carried, because the reports before it fill the room this briefing gives them.";

export function briefingDependencyName(delivery: DependencyDelivery): string {
  return delivery.title === undefined
    ? `Ticket ${String(delivery.dependency)}`
    : `Ticket ${String(delivery.dependency)}: ${delivery.title}`;
}

const briefingNorthStarOpening =
  "What this project is for, as its members wrote it.";

export function briefingNorthStarPreface(purpose: TaskPurpose): string {
  return purpose === "Work"
    ? `${briefingNorthStarOpening} Where the ticket below leaves a choice open, such as a language, a dependency or a layout, make it the way this says; where the ticket asks otherwise, the ticket wins.`
    : `${briefingNorthStarOpening} Where the ticket leaves a choice open, the work should have made it the way this says; where it did not, say so.`;
}

export function briefingNorthStarUncarried(
  linesUnreadable: number,
  codePointsUncarried: number,
): string | undefined {
  const parts = [
    ...(linesUnreadable === 0
      ? []
      : [
          `${String(linesUnreadable)} of its lines, which hold a character this briefing cannot print`,
        ]),
    ...(codePointsUncarried === 0
      ? []
      : [
          `${String(codePointsUncarried)} of its characters, past the room this briefing gives it`,
        ]),
  ];
  return parts.length === 0
    ? undefined
    : `Not carried from the North Star above: ${parts.join("; and ")}.`;
}

const briefingCommandedRole: readonly string[] = [
  "This stage is the command list below, run in order by the worker.",
  "No agent runs this stage and nothing reads this briefing.",
];

const briefingCommandedResult: readonly string[] = [
  "The stage reports every command it ran and the status that command exited with.",
  "It passes only when every command exits zero, and stops at the first that does not.",
];

export function briefingRoleInstructions(
  purpose: TaskPurpose,
  carrier: BriefingCarrier,
): readonly string[] {
  if (carrier === "Commands") return briefingCommandedRole;
  switch (purpose) {
    case "Work":
      return [
        "You are implementing one task on this ticket, and nothing else on it.",
        "Read the code you are about to change before you change it.",
        "Change the least that satisfies the acceptance criteria below, and leave the rest alone.",
        "If the ticket cannot be satisfied as written, report that rather than satisfying something adjacent to it.",
        "Add commits on top of the commit this workspace is at, and bring another branch in by merging it; a rebased, squashed or amended commit is refused and the run's work is lost.",
        "Give each commit a message that says what that commit changes, written when you make it, since a commit's message cannot be changed afterwards.",
      ];
    case "Review":
      return [
        "You are reviewing a change made for this ticket, and you did not write it.",
        "Read the change itself rather than its author's account of what it does.",
        "Review code only: do not run tests or commands, and do not treat reported test results as proof.",
        "A separate CI evaluation owns executable checks; this review owns correctness found by reading.",
        "Judge it against the acceptance criteria and constraints below, and against nothing you would merely have preferred.",
        "If the change satisfies every criterion, say so; a finding that names no criterion is not a finding.",
      ];
    case "Check":
      return [
        "You are running the separate executable check stage for this ticket.",
        "Run only the commands named below and judge their actual exit status.",
        "Exit 2 means the check could not run and is not a pass.",
      ];
  }
}

const briefingRequiredResultReportBound = `Keep the manifest's report to at most ${String(resultReportCharsMax)} characters; a longer one is refused`;

export function briefingRequiredResult(
  purpose: TaskPurpose,
  carrier: BriefingCarrier,
): readonly string[] {
  if (carrier === "Commands") return briefingCommandedResult;
  switch (purpose) {
    case "Work":
      return [
        "Report one result manifest: a verdict, and a handoff for anything the reviewer will need.",
        "Report a pass only for work you have verified running; an unverified pass is a false verdict.",
        "Report a failure plainly, with the criterion you could not satisfy and what stopped you.",
        `${briefingRequiredResultReportBound}, and detail that does not fit belongs in the commit messages.`,
      ];
    case "Review":
      return [
        "Report one result manifest: a verdict, and one finding for each criterion or constraint the change fails.",
        "Give every finding a file, a line and the criterion or constraint it fails.",
        "Report a pass only when every criterion above is met by the change as it stands.",
        `${briefingRequiredResultReportBound}; the findings are the report, so state each finding briefly, and leave out notes on what was checked and not flagged before leaving out a finding.`,
      ];
    case "Check":
      return [
        "Report one result manifest with the command and its actual exit status.",
        "Report a pass only when every requested command exits cleanly.",
        `${briefingRequiredResultReportBound}.`,
      ];
  }
}
