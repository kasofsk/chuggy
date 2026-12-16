import {
  briefBranchCharsMax,
  briefChecksMax,
  briefFinalizationForward,
  briefFinalizationOpensProposal,
  briefImagesMax,
  briefIntentCharsMax,
  briefLandingIsWhole,
  briefLineCharsMax,
  briefLinkScheme,
  briefLinksMax,
  briefTitleCharsMax,
} from "../contract/brief.ts";
import { textCodePointsCount } from "../contract/http.ts";
import {
  briefFinalizationKinds,
  briefFinalizationModeOf,
  briefFinalizationModes,
  briefGitMergeModes,
  briefGitMergePolicies,
  type BriefFinalizationKind,
  type BriefFinalizationMode,
  type BriefGitMergeMode,
  type BriefGitMergePolicy,
} from "../contract/rosters.ts";
import {
  asRepositoryId,
  parsedGitRefName,
  type GitRefName,
  type RepositoryId,
} from "./finalizer.ts";
import {
  asProjectArtifactId,
  type ProjectArtifactId,
} from "./finalizerPreparation.ts";
import type { Partition } from "./projectStore.ts";
import {
  taskConfigurationLineFault,
  taskConfigurationLineUnreadable,
} from "../contract/taskConfiguration.ts";

declare const briefTitleBrand: unique symbol;
declare const briefIntentBrand: unique symbol;
declare const briefLinkUrlBrand: unique symbol;
declare const briefCheckLineBrand: unique symbol;

export type BriefTitle = string & { readonly [briefTitleBrand]: true };
export type BriefIntent = string & { readonly [briefIntentBrand]: true };
export type BriefLinkUrl = string & { readonly [briefLinkUrlBrand]: true };
export type BriefCheckLine = string & { readonly [briefCheckLineBrand]: true };

export interface BriefGitMergeFinalization {
  readonly kind: Extract<BriefFinalizationKind, "GitMerge">;
  readonly mode: BriefGitMergeMode;
  readonly target?: GitRefName;
  readonly policy: BriefGitMergePolicy;
}

export interface BriefPullRequestFinalization {
  readonly kind: Extract<BriefFinalizationKind, "PullRequest">;
  readonly target?: GitRefName;
}

export interface BriefNoFinalization {
  readonly kind: Extract<BriefFinalizationKind, "None">;
}

export type BriefFinalization =
  | BriefGitMergeFinalization
  | BriefPullRequestFinalization
  | BriefNoFinalization;

export const briefFinalizationDefault: BriefFinalization = {
  kind: "GitMerge",
  mode: "Push",
  policy: "Direct",
};

export function briefFinalizationTarget(
  finalization: BriefFinalization | undefined,
): GitRefName | undefined {
  return finalization === undefined || finalization.kind === "None"
    ? undefined
    : finalization.target;
}

export function briefLandsOn(
  brief: Pick<DraftBrief, "finalization" | "branch">,
): GitRefName | undefined {
  return briefFinalizationOpensProposal(brief.finalization)
    ? brief.branch
    : (briefFinalizationTarget(brief.finalization) ?? brief.branch);
}

export function briefQueuesOn(
  brief: Pick<DraftBrief, "finalization" | "branch">,
): GitRefName | undefined {
  return briefFinalizationOpensProposal(brief.finalization)
    ? briefFinalizationTarget(brief.finalization)
    : briefLandsOn(brief);
}

export interface DraftBrief {
  readonly title?: BriefTitle;
  readonly intent: BriefIntent;
  readonly links: readonly BriefLinkUrl[];
  readonly images: readonly ProjectArtifactId[];
  readonly checks: readonly BriefCheckLine[];
  readonly repository?: RepositoryId;
  readonly branch?: GitRefName;
  readonly finalization?: BriefFinalization;
}

export interface BriefFinalizationByMode {
  readonly mode: BriefFinalizationMode;
  readonly target?: GitRefName;
}

export function briefFinalizationByMode(
  finalization: BriefFinalization,
): BriefFinalizationByMode {
  const target = briefFinalizationTarget(finalization);
  return {
    mode: briefFinalizationModeOf(finalization),
    ...(target === undefined ? {} : { target }),
  };
}

export type DraftBriefByMode = Omit<DraftBrief, "finalization"> & {
  readonly finalization?: BriefFinalizationByMode;
  readonly landing?: Exclude<BriefGitMergePolicy, "Direct">;
};

export function draftBriefByMode(brief: DraftBrief): DraftBriefByMode {
  const { finalization, ...rest } = brief;
  if (finalization === undefined) return rest;
  return {
    ...rest,
    finalization: briefFinalizationByMode(finalization),
    ...(finalization.kind === "GitMerge" && finalization.policy !== "Direct"
      ? { landing: finalization.policy }
      : {}),
  };
}

export type ReleaseBrief = Pick<
  DraftBrief,
  "finalization" | "checks" | "repository"
>;

export function briefIntentLines(intent: BriefIntent): readonly string[] {
  return intent.split("\n").filter((line) => line.trim().length > 0);
}

function briefIntentNormalized(value: string): string {
  return value.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
}

export function asBriefTitle(value: string): BriefTitle {
  if (
    value.trim().length === 0 ||
    textCodePointsCount(value) > briefTitleCharsMax ||
    taskConfigurationLineFault(value) !== undefined
  )
    throw new RangeError("ticket title: the value is not one printable line");
  return value as BriefTitle;
}

export function asBriefIntent(value: string): BriefIntent {
  const normalized = briefIntentNormalized(value);
  if (normalized.trim().length === 0)
    throw new RangeError(
      "ticket intent: the statement is blank, so say what the ticket is for",
    );
  if (textCodePointsCount(normalized) > briefIntentCharsMax)
    throw new RangeError(
      `ticket intent: the statement is longer than the ${String(briefIntentCharsMax)} characters an intent holds`,
    );
  if (normalized.split("\n").some(taskConfigurationLineUnreadable))
    throw new RangeError(
      "ticket intent: the statement carries a character that does not print: an intent holds no control character but a newline, so write a tab as spaces",
    );
  return normalized as BriefIntent;
}

export function asBriefLinkUrl(value: string): BriefLinkUrl {
  if (
    !value.startsWith(briefLinkScheme) ||
    taskConfigurationLineFault(value) !== undefined
  )
    throw new RangeError("ticket link: the URL is not a printable https URL");
  return value as BriefLinkUrl;
}

export function asBriefCheckLine(value: string, index: number): BriefCheckLine {
  const fault = taskConfigurationLineFault(value);
  if (fault !== undefined)
    throw new RangeError(
      `brief.checks.${String(index)}: ${asBriefCheckLineRefusal(fault)}`,
    );
  return value as BriefCheckLine;
}

function asBriefCheckLineRefusal(
  fault: NonNullable<ReturnType<typeof taskConfigurationLineFault>>,
): string {
  switch (fault) {
    case "EmptyLine":
      return "a check line is empty";
    case "TextTooLong":
      return `a check line is longer than ${String(briefLineCharsMax)} characters`;
    case "TextUnreadable":
      return "a check line holds a tab, a line break or another character a briefing cannot print, and is one command line with none";
    case "TooManyLines":
      throw new Error("ticket check: one line was refused as a list of them");
  }
}

export function asBriefBranch(value: string): GitRefName {
  const ref =
    textCodePointsCount(value) > briefBranchCharsMax
      ? undefined
      : parsedGitRefName(value);
  if (ref === undefined)
    throw new RangeError("ticket branch: the value is not a reference name");
  return ref;
}

export function asBriefFinalization(value: {
  readonly kind: string;
  readonly mode?: string | undefined;
  readonly target?: string | undefined;
  readonly policy?: string | undefined;
}): BriefFinalization {
  const kind = briefFinalizationKinds.find((known) => known === value.kind);
  if (kind === undefined)
    throw new RangeError(
      "ticket finalization: the kind is not one this tree lands under",
    );
  const target =
    value.target === undefined ? undefined : asBriefBranch(value.target);
  const targeted = target === undefined ? {} : { target };
  switch (kind) {
    case "None":
      if (value.target !== undefined)
        throw new RangeError(
          "ticket finalization: a landing that lands nothing lands on no reference",
        );
      if (value.mode !== undefined || value.policy !== undefined)
        throw new RangeError(
          "ticket finalization: a landing that lands nothing names no mode and no policy",
        );
      return { kind };
    case "PullRequest":
      if (value.mode !== undefined || value.policy !== undefined)
        throw new RangeError(
          "ticket finalization: a pull request a person merges names no mode and no policy",
        );
      return { kind, ...targeted };
    case "GitMerge":
      return {
        kind,
        mode: asBriefGitMergeMode(value.mode),
        ...targeted,
        policy: asBriefGitMergePolicy(value.policy),
      };
  }
}

function asBriefGitMergeMode(value: string | undefined): BriefGitMergeMode {
  const mode = briefGitMergeModes.find((known) => known === value);
  if (mode === undefined)
    throw new RangeError(
      "ticket finalization: the mode is not one a git merge lands by",
    );
  return mode;
}

function asBriefGitMergePolicy(value: string | undefined): BriefGitMergePolicy {
  const policy = briefGitMergePolicies.find((known) => known === value);
  if (policy === undefined)
    throw new RangeError(
      "ticket finalization: the policy is not one this tree orders landings by",
    );
  return policy;
}

export function asBriefFinalizationByMode(
  value:
    { readonly mode: string; readonly target?: string | undefined } | undefined,
  landing: string | undefined,
): BriefFinalization | undefined {
  const mode =
    value === undefined
      ? undefined
      : briefFinalizationModes.find((known) => known === value.mode);
  if (value !== undefined && mode === undefined)
    throw new RangeError(
      "ticket finalization: the mode is not one this tree lands under",
    );
  if (mode === "None" && value?.target !== undefined)
    throw new RangeError(
      "ticket finalization: a landing that lands nothing lands on no reference",
    );
  const forward = briefFinalizationForward(
    mode === undefined || value === undefined
      ? undefined
      : {
          mode,
          ...(value.target === undefined ? {} : { target: value.target }),
        },
    landing === undefined ? undefined : asBriefGitMergePolicy(landing),
  );
  if (forward.forward === "Refused")
    throw new RangeError(`ticket finalization: ${forward.reason}`);
  return forward.finalization === undefined
    ? undefined
    : asBriefFinalization(forward.finalization);
}

function asDraftBriefFinalization(
  value: Pick<Parameters<typeof asDraftBrief>[0], "finalization" | "landing">,
): BriefFinalization | undefined {
  const { finalization, landing } = value;
  if (finalization === undefined || !("kind" in finalization))
    return asBriefFinalizationByMode(finalization, landing);
  if (landing !== undefined)
    throw new RangeError(
      "ticket brief: a finalization naming its kind names its own policy, so no landing is named beside it",
    );
  return asBriefFinalization(finalization);
}

export function asDraftBrief(value: {
  readonly title?: string;
  readonly intent: string;
  readonly links: readonly string[];
  readonly images?: readonly string[];
  readonly checks?: readonly string[];
  readonly repository?: string;
  readonly branch?: string;
  readonly finalization?:
    | Parameters<typeof asBriefFinalization>[0]
    | { readonly mode: string; readonly target?: string | undefined };
  readonly landing?: string;
}): DraftBrief {
  if (value.links.length > briefLinksMax)
    throw new RangeError("ticket brief: more links than one brief carries");
  const images = value.images ?? [];
  if (images.length > briefImagesMax)
    throw new RangeError("ticket brief: more images than one brief carries");
  const checks = value.checks ?? [];
  if (checks.length > briefChecksMax)
    throw new RangeError("ticket brief: more checks than one brief appends");
  const finalization = asDraftBriefFinalization(value);
  const brief: DraftBrief = {
    ...(value.title === undefined ? {} : { title: asBriefTitle(value.title) }),
    intent: asBriefIntent(value.intent),
    links: value.links.map(asBriefLinkUrl),
    images: images.map(asProjectArtifactId),
    checks: checks.map((check, index) => asBriefCheckLine(check, index)),
    ...(value.repository === undefined
      ? {}
      : { repository: asRepositoryId(value.repository) }),
    ...(value.branch === undefined
      ? {}
      : { branch: asBriefBranch(value.branch) }),
    ...(finalization === undefined ? {} : { finalization }),
  };
  if (!briefLandingIsWhole(brief))
    throw new RangeError(
      "ticket brief: a pull request opens from a branch of its own, into another where it names one",
    );
  return brief;
}

function storedPolicyUnkinded(
  finalization: Parameters<typeof asDraftBrief>[0]["finalization"],
  landing: string | undefined,
): boolean {
  if (landing === undefined) return false;
  if (finalization === undefined) return true;
  return (
    !("kind" in finalization) &&
    !briefGitMergeModes.some((mode) => mode === finalization.mode)
  );
}

export interface StoredDraftBrief {
  readonly brief: DraftBrief;
  readonly stored: DraftBriefByMode;
}

export function asStoredDraftBrief(
  value: Parameters<typeof asDraftBrief>[0],
): StoredDraftBrief {
  if (
    value.landing === undefined ||
    !storedPolicyUnkinded(value.finalization, value.landing)
  ) {
    const brief = asDraftBrief(value);
    return { brief, stored: draftBriefByMode(brief) };
  }
  const { landing, ...rest } = value;
  const brief = asDraftBrief(rest);
  const policy = asBriefGitMergePolicy(landing);
  return {
    brief,
    stored: {
      ...draftBriefByMode(brief),
      ...(policy === "Direct" ? {} : { landing: policy }),
    },
  };
}

export interface TicketBriefPort {
  brief(partition: Partition, ticket: number): Promise<DraftBrief | undefined>;
}
