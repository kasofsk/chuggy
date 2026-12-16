import {
  briefBranchCharsMax,
  briefBranchPrefix,
  briefChecksMax,
  briefFinalizationOpensProposal,
  briefImagesMax,
  briefIntentCharsMax,
  briefLandingIsWhole,
  briefLineCharsMax,
  briefLinkScheme,
  briefLinksMax,
  briefTitleCharsMax,
} from "../../../../src/contract/brief.ts";
import { imageMediaTypes } from "../../../../src/contract/http.ts";
import type { ImageMediaType } from "../../../../src/contract/http.ts";
import type {
  ConfigurationOverrides,
  WorkloadOverride,
} from "../../../../src/contract/configurationOverrides.ts";
import type { ConfigurationSelection } from "../../../../src/contract/configurationSelection.ts";
import { draftCreationSchema } from "../../../../src/contract/requests.ts";
import type { PublicMutation } from "../../../../src/contract/requests.ts";
import {
  bootstrapConfigurationName,
  bootstrapConfigurationRevisionPrefix,
} from "../../../../src/contract/responses.ts";
import type {
  ConfigurationSummary,
  DraftInitializationResponse,
  DraftResponse,
  ProjectRepositoryListedResponse,
  ProjectRepositoryResponse,
} from "../../../../src/contract/responses.ts";
import type { z } from "zod";

import type { ApiFailure } from "./apiRequest.ts";
import { operationAbandonWords } from "./codeLabels.ts";
import {
  finalizationChoiceKey,
  finalizationChoiceOf,
  finalizationTargetOf,
  type FinalizationChoice,
} from "./finalizationChoice.ts";
import { operationStateSentence } from "./codeSentences.ts";
import {
  configurationCatalogInitialization,
  configurationCatalogOf,
  configurationCatalogSelected,
  type ConfigurationCatalog,
} from "./configurationCatalog.ts";
import { configurationCommitShort, configurationLabel } from "./labels.ts";
import type { OperationStep } from "./operationFollow.ts";
import { projectAbilityRefused } from "./projectAbilities.ts";
import type {
  ProjectAbilities,
  ProjectAbilityRead,
} from "./projectAbilities.ts";
import {
  programPlanned,
  programShort,
  programShortOfCatalog,
} from "./programPlan.ts";
import { repositoryLabel } from "./projectRepositories.ts";
import { repositoryConfigurations } from "./repositoryConfigurations.ts";
import { sessionRunnerShortWord } from "./sessionRunners.ts";
import { threadUploadRefused } from "./threads.ts";
import {
  overrideFieldKind,
  overrideFieldLabel,
  overrideFields,
  overridesNestedOf,
  overridesSame,
} from "./ticketOverrides.ts";
import type { CreationOverrides, OverrideField } from "./ticketOverrides.ts";
import { draftReleaseAction } from "./ticketActions.ts";
import type { WorkRunner } from "./workRunner.ts";
import type { Copy } from "./copy.ts";

export type CreationAuthoring = DraftInitializationResponse["defaults"];

export type CreationStage = CreationAuthoring["program"][number];

export interface TicketCreationForm extends CreationAuthoring {
  readonly configuration: string;
  readonly title: string;
  readonly intent: string;
  readonly links: readonly string[];
  readonly images: readonly string[];
  readonly checks: readonly string[];
  readonly branchName: string;
  readonly targetBranchName: string;
  readonly repository: string;
  readonly finalization: FinalizationChoice;
  readonly overrides: CreationOverrides;
  readonly selection: ConfigurationSelection;
  readonly workloads: Readonly<Record<string, WorkloadOverride>>;
  readonly plans: NonNullable<ConfigurationOverrides["plans"]>;
  readonly epic: string;
}

export type CreationField =
  | "configuration"
  | "title"
  | "intent"
  | "links"
  | "images"
  | "checks"
  | "branch"
  | "target"
  | "finalization"
  | "repository"
  | "authoring"
  | "overrides"
  | "fence";

export interface CreationFault {
  readonly field: CreationField;
  readonly override?: OverrideField;
  readonly reason: Copy;
}

export type CreationAssembly =
  | {
      readonly assembled: "Body";
      readonly body: z.infer<typeof draftCreationSchema>;
    }
  | { readonly assembled: "Faults"; readonly faults: readonly CreationFault[] };

export function latestReadyConfiguration(
  configurations: readonly ConfigurationSummary[],
): ConfigurationSummary | undefined {
  return configurations.find(
    (summary) =>
      summary.readiness === "Ready" && !creationBootstrapIs(summary.revision),
  );
}

export interface CreationOfferListed {
  readonly name: string;
  readonly revision: string;
  readonly listed: ConfigurationSummary | undefined;
}

export interface CreationOffer {
  readonly name: string;
  readonly listed: ConfigurationSummary | undefined;
  readonly initialization: DraftInitializationResponse;
}

export function creationConfigurationName(
  configuration: ConfigurationSummary,
): string {
  const provenance = configuration.provenance;
  return provenance.source === "Repository"
    ? provenance.name
    : configuration.revision;
}

type CreationNameSpelling = (configuration: ConfigurationSummary) => string;

function creationNameQualified(
  spelled: (repository: string) => string,
): CreationNameSpelling {
  return (configuration) => {
    const provenance = configuration.provenance;
    return provenance.source === "Repository"
      ? `${provenance.name} · ${spelled(provenance.repository)}`
      : configuration.revision;
  };
}

const creationNameSpellings: readonly CreationNameSpelling[] = [
  creationConfigurationName,
  creationNameQualified(repositoryLabel),
  creationNameQualified((repository) => repository),
];

function creationOfferName(
  configuration: ConfigurationSummary,
  offered: readonly ConfigurationSummary[],
  taken: readonly string[],
): string {
  const apart = creationNameSpellings.find(
    (spelling) =>
      !taken.includes(spelling(configuration)) &&
      offered.every(
        (other) =>
          other === configuration ||
          spelling(other) !== spelling(configuration),
      ),
  );
  return (apart ?? creationConfigurationName)(configuration);
}

interface CreationBootstrap {
  readonly revision: string;
  readonly repository: string;
}

function creationHeld(
  repositories: readonly ProjectRepositoryListedResponse[],
): {
  readonly imported: readonly ProjectRepositoryListedResponse[];
  readonly bootstraps: readonly CreationBootstrap[];
} {
  const live = creationRepositories(repositories);
  const bootstraps = live.flatMap(({ repository, configurationsHeld: held }) =>
    held?.result === "Bootstrapped"
      ? [{ revision: held.revision, repository }]
      : [],
  );
  return {
    imported: live.filter(
      (binding) => binding.configurationsHeld?.result === "Imported",
    ),
    bootstraps: bootstraps.filter(
      (bootstrap, index) =>
        bootstraps.findIndex((one) => one.revision === bootstrap.revision) ===
        index,
    ),
  };
}

function creationBootstrapName(
  bootstrap: CreationBootstrap,
  bootstraps: readonly CreationBootstrap[],
): string {
  if (bootstraps.length === 1) return bootstrapConfigurationName;
  const short = repositoryLabel(bootstrap.repository);
  const apart = bootstraps.every(
    (other) =>
      other === bootstrap || repositoryLabel(other.repository) !== short,
  );
  return `${bootstrapConfigurationName} · ${apart ? short : bootstrap.repository}`;
}

export function creationConfigurationsOffered(
  configurations: readonly ConfigurationSummary[],
  repositories: readonly ProjectRepositoryListedResponse[],
): readonly CreationOfferListed[] {
  const { imported, bootstraps } = creationHeld(repositories);
  const newest = latestReadyConfiguration(configurations);
  const fallback = newest === undefined ? [] : [newest];
  const declared = imported
    .flatMap((binding) =>
      repositoryConfigurations(configurations, binding.repository),
    )
    .filter((summary) => summary.readiness === "Ready");
  const listed =
    imported.length === 0 && bootstraps.length === 0 ? fallback : declared;
  const bootstrapsNamed = bootstraps.map((bootstrap) => ({
    name: creationBootstrapName(bootstrap, bootstraps),
    revision: bootstrap.revision,
    listed: undefined,
  }));
  const offered: readonly CreationOfferListed[] = [
    ...listed.map((one) => ({
      name: creationOfferName(
        one,
        listed,
        bootstrapsNamed.map(({ name }) => name),
      ),
      revision: one.revision,
      listed: one,
    })),
    ...bootstrapsNamed,
  ];
  return offered.toSorted((left, right) => {
    if (left.name === right.name) return 0;
    return left.name < right.name ? -1 : 1;
  });
}

export function creationConfigurationsDecided(
  configurations: readonly ConfigurationSummary[],
  repositories: readonly ProjectRepositoryListedResponse[],
): boolean {
  const { imported, bootstraps } = creationHeld(repositories);
  if (imported.length > 0)
    return imported.every((binding) => {
      const newest = repositoryConfigurations(
        configurations,
        binding.repository,
      );
      return newest.length > 0 && newest.at(-1) !== configurations.at(-1);
    });
  return (
    bootstraps.length > 0 ||
    latestReadyConfiguration(configurations) !== undefined
  );
}

export function creationOfferOf(
  offers: readonly CreationOffer[],
  name: string,
): CreationOffer | undefined {
  return offers.find((offer) => offer.name === name);
}

export function creationCatalogOf(
  offer: CreationOffer | undefined,
): ConfigurationCatalog | undefined {
  return offer === undefined
    ? undefined
    : configurationCatalogOf(offer.initialization.configuration.canonical);
}

type CreationDrawing = Pick<
  TicketCreationForm,
  "configuration" | "selection" | "workloads" | "plans"
>;

export function creationOfferDrawn(
  offers: readonly CreationOffer[],
  form: CreationDrawing,
): CreationOffer | undefined {
  const offer = creationOfferOf(offers, form.configuration);
  return offer === undefined
    ? undefined
    : {
        ...offer,
        initialization: configurationCatalogInitialization(
          offer.initialization,
          form.selection,
          { workloads: form.workloads, plans: form.plans },
        ),
      };
}

export function creationConfigurationStart(
  offers: readonly CreationOffer[],
  preferred: string | undefined,
  partial = false,
): string {
  const sole = offers.length === 1 && !partial ? offers[0] : undefined;
  if (sole !== undefined) return sole.name;
  return creationOfferOf(offers, preferred ?? "")?.name ?? "";
}

export function creationConfigurationAsked(
  offers: readonly CreationOffer[],
  configuration: string,
): boolean {
  const sole = offers.length === 1 ? offers[0] : undefined;
  return sole?.name !== configuration;
}

export interface CreationLine {
  readonly text: Copy;
  readonly title: string;
}

export function creationConfigurationLabel(offer: CreationOffer): CreationLine {
  const held = offer.initialization.configuration;
  const version = offer.listed?.version ?? held.version;
  const label =
    version === undefined && offer.listed === undefined
      ? { text: offer.name, title: held.revision }
      : configurationLabel(held.revision, version);
  const commit =
    offer.listed === undefined
      ? undefined
      : configurationCommitShort(offer.listed.provenance);
  return {
    text:
      commit === undefined
        ? {
            id: "ticket-authoring-configuration-line",
            args: { name: label.text },
          }
        : {
            id: "ticket-authoring-configuration-line-commit",
            args: { name: label.text, commit },
          },
    title: label.title,
  };
}

export function creationBootstrapLine(offer: CreationOffer): Copy | undefined {
  const name =
    offer.listed === undefined
      ? offer.initialization.configuration.revision
      : creationConfigurationName(offer.listed);
  return creationBootstrapIs(name)
    ? { id: "ticket-authoring-bootstrap" }
    : undefined;
}

function creationBootstrapIs(name: string): boolean {
  return (
    name === bootstrapConfigurationName ||
    name.startsWith(bootstrapConfigurationRevisionPrefix)
  );
}

export function creationRepositories<Binding extends ProjectRepositoryResponse>(
  bound: readonly Binding[],
): readonly Binding[] {
  return bound.filter((binding) => binding.retiredAt === undefined);
}

export function creationRepositoryRequired(
  repositories: readonly ProjectRepositoryResponse[],
): boolean {
  return repositories.length > 0;
}

export function creationRepositoryDefault(
  repositories: readonly ProjectRepositoryResponse[],
): string {
  const sole = repositories.length === 1 ? repositories[0] : undefined;
  return sole?.repository ?? "";
}

const creationFinalizationUnbound: FinalizationChoice = {
  kind: "GitMerge",
  mode: "Push",
  policy: "Direct",
};

export function creationFinalizationDefault(
  repositories: readonly ProjectRepositoryResponse[],
  repository: string,
): FinalizationChoice {
  const bound = repositories.find((row) => row.repository === repository);
  return bound?.finalization ?? creationFinalizationUnbound;
}

const creationAuthoringUndrawn: CreationAuthoring = {
  dependencies: [],
  program: [],
};

export function creationFormFrom(
  offers: readonly CreationOffer[],
  repositories: readonly ProjectRepositoryResponse[],
  preferred?: string,
  partial = false,
): TicketCreationForm {
  const configuration = creationConfigurationStart(offers, preferred, partial);
  const drawn = creationOfferOf(offers, configuration);
  const repository = creationRepositoryDefault(repositories);
  return {
    ...(drawn?.initialization.defaults ?? creationAuthoringUndrawn),
    configuration,
    title: "",
    intent: "",
    links: [],
    images: [],
    checks: [],
    branchName: "",
    repository,
    ...creationFinalizationSeed(offers, repositories, {
      configuration,
      selection: {},
      repository,
    }),
    overrides: {},
    selection: {},
    workloads: {},
    plans: {},
    epic: "",
  };
}

type CreationFinalization = Pick<
  TicketCreationForm,
  "finalization" | "targetBranchName"
>;

function creationFinalizationSeed(
  offers: readonly CreationOffer[],
  repositories: readonly ProjectRepositoryResponse[],
  form: Pick<TicketCreationForm, "configuration" | "selection" | "repository">,
): CreationFinalization {
  const catalog = creationCatalogOf(
    creationOfferOf(offers, form.configuration),
  );
  const finalizer =
    catalog === undefined
      ? undefined
      : configurationCatalogSelected(catalog, form.selection).finalization;
  const finalization = catalog?.finalizers.find(
    (each) => each.name === finalizer,
  )?.finalization;
  if (finalization === undefined)
    return {
      finalization: creationFinalizationDefault(repositories, form.repository),
      targetBranchName: "",
    };
  const target = finalizationTargetOf(finalization) ?? "";
  return {
    finalization: finalizationChoiceOf(finalization),
    targetBranchName: target.startsWith(briefBranchPrefix)
      ? target.slice(briefBranchPrefix.length)
      : target,
  };
}

function creationFinalizationReseeded(
  form: TicketCreationForm,
  changed: TicketCreationForm,
  offers: readonly CreationOffer[],
  repositories: readonly ProjectRepositoryResponse[],
): TicketCreationForm {
  const seeded = creationFinalizationSeed(offers, repositories, form);
  const unmoved =
    finalizationChoiceKey(form.finalization) ===
      finalizationChoiceKey(seeded.finalization) &&
    form.targetBranchName === seeded.targetBranchName;
  return unmoved
    ? {
        ...changed,
        ...creationFinalizationSeed(offers, repositories, changed),
      }
    : changed;
}

export function creationRepositoryChosen(
  form: TicketCreationForm,
  repositories: readonly ProjectRepositoryResponse[],
  repository: string,
  offers: readonly CreationOffer[],
): TicketCreationForm {
  return creationFinalizationReseeded(
    form,
    { ...form, repository },
    offers,
    repositories,
  );
}

function creationProgramWidths(program: readonly CreationStage[]): string {
  return program.map((stage) => String(stage.evaluators.length)).join(",");
}

function creationDrawnChosen(
  form: TicketCreationForm,
  offers: readonly CreationOffer[],
  drawn: Partial<CreationDrawing> &
    Pick<CreationDrawing, "configuration" | "selection">,
  repositories: readonly ProjectRepositoryResponse[],
): TicketCreationForm {
  const seeded =
    creationOfferDrawn(offers, form)?.initialization.defaults ??
    creationAuthoringUndrawn;
  const chosen =
    creationOfferDrawn(offers, { ...form, ...drawn })?.initialization
      .defaults ?? creationAuthoringUndrawn;
  const unmoved =
    creationProgramWidths(form.program) ===
    creationProgramWidths(seeded.program);
  return creationFinalizationReseeded(
    form,
    { ...form, ...drawn, program: unmoved ? chosen.program : form.program },
    offers,
    repositories,
  );
}

export function creationConfigurationChosen(
  form: TicketCreationForm,
  offers: readonly CreationOffer[],
  name: string,
  repositories: readonly ProjectRepositoryResponse[],
): TicketCreationForm {
  return creationDrawnChosen(
    form,
    offers,
    { configuration: name, selection: {}, workloads: {}, plans: {} },
    repositories,
  );
}

export function creationSelectionChosen(
  form: TicketCreationForm,
  offers: readonly CreationOffer[],
  selection: ConfigurationSelection,
  repositories: readonly ProjectRepositoryResponse[],
  plans?: TicketCreationForm["plans"],
): TicketCreationForm {
  return creationDrawnChosen(
    form,
    offers,
    {
      configuration: form.configuration,
      selection,
      ...(plans === undefined ? {} : { plans }),
    },
    repositories,
  );
}

function creationIntentNormalized(intent: string): string {
  return intent.replaceAll("\r\n", "\n").replaceAll("\r", "\n");
}

export type CreationBranch =
  | { readonly named: "None" }
  | { readonly named: "Ref"; readonly ref: string }
  | { readonly named: "Prefixed" };

export function creationBranchOf(branchName: string): CreationBranch {
  const named = branchName.trim();
  if (named === "") return { named: "None" };
  if (named.startsWith(briefBranchPrefix)) return { named: "Prefixed" };
  return { named: "Ref", ref: `${briefBranchPrefix}${named}` };
}

export const creationBranchProposedCharsMax = 48;

export function creationBranchNameOf(title: string): string {
  const words =
    title
      .normalize("NFKC")
      .toLowerCase()
      .match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];
  const points = Array.from(words.join("-"));
  if (points.length <= creationBranchProposedCharsMax) return points.join("");
  const cut = points.slice(0, creationBranchProposedCharsMax).join("");
  const wordEnd =
    points[creationBranchProposedCharsMax] === "-"
      ? cut.length
      : cut.lastIndexOf("-");
  return wordEnd > 0 ? cut.slice(0, wordEnd) : cut;
}

export function creationBranchProposed(
  form: TicketCreationForm,
): string | undefined {
  if (!briefFinalizationOpensProposal(form.finalization)) return undefined;
  if (form.branchName !== "") return undefined;
  const name = creationBranchNameOf(form.title);
  return name === "" ? undefined : name;
}

export function creationFormProposed(
  form: TicketCreationForm,
): TicketCreationForm {
  const branchName = creationBranchProposed(form);
  return branchName === undefined ? form : { ...form, branchName };
}

export const creationBranchHint: Copy = {
  id: "ticket-authoring-branch-hint",
  args: { prefix: briefBranchPrefix },
};

function creationTargetBranchUnnamed(finalization: FinalizationChoice): Copy {
  if (finalization.kind === "None")
    return { id: "ticket-authoring-target-unnamed-none" };
  return briefFinalizationOpensProposal(finalization)
    ? { id: "ticket-authoring-target-unnamed-default" }
    : { id: "ticket-authoring-target-unnamed-worked" };
}

export function creationTargetBranchHint(
  finalization: FinalizationChoice,
): Copy {
  return {
    id: "ticket-authoring-target-hint",
    args: {
      prefix: briefBranchPrefix,
      unnamed: creationTargetBranchUnnamed(finalization),
    },
  };
}

export const creationBranchFieldHint: Copy = {
  id: "ticket-authoring-branch-field-hint",
};

export function creationTargetBranchFieldHint(
  finalization: FinalizationChoice,
): Copy {
  if (finalization.kind === "None")
    return { id: "ticket-authoring-target-field-none" };
  return briefFinalizationOpensProposal(finalization)
    ? { id: "ticket-authoring-target-field-default" }
    : { id: "ticket-authoring-target-field-above" };
}

export const creationBranchPrefixedSentence: Copy = {
  id: "ticket-authoring-branch-prefixed",
  args: { prefix: briefBranchPrefix },
};

export const creationImagesBoundSentence: Copy = {
  id: "ticket-authoring-images-bound",
  args: { count: String(briefImagesMax) },
};

export const creationImageTypesLabel = imageMediaTypes
  .map((type) => type.replace(/^image\//u, "").toUpperCase())
  .join(", ");

export function creationImageMediaType(
  type: string,
): ImageMediaType | undefined {
  return imageMediaTypes.find((admitted) => admitted === type);
}

export function creationImagesTaken<T extends { readonly type: string }>(
  heldCount: number,
  offered: readonly T[],
): { readonly taken: readonly T[]; readonly refused?: Copy } {
  const admitted = offered.filter(
    (file) => creationImageMediaType(file.type) !== undefined,
  );
  const room = Math.max(0, briefImagesMax - heldCount);
  const taken = admitted.slice(0, room);
  if (admitted.length > room)
    return { taken, refused: creationImagesBoundSentence };
  if (admitted.length < offered.length)
    return {
      taken,
      refused: {
        id: "ticket-authoring-images-types",
        args: { types: creationImageTypesLabel },
      },
    };
  return { taken };
}

export function creationImageUploadSentence(failure: ApiFailure): Copy {
  const cause = threadUploadRefused(failure).cause;
  return cause === undefined
    ? { id: "ticket-authoring-image-unattached" }
    : { id: "ticket-authoring-image-unattached-cause", args: { cause } };
}

export const creationFinalizationBranchSentence: Copy = {
  id: "ticket-authoring-finalization-branch",
};

export const creationFinalizationWholeSentence: Copy = {
  id: "ticket-authoring-finalization-whole",
};

export function creationFaultSentence(field: CreationField): Copy {
  switch (field) {
    case "configuration":
      return { id: "ticket-authoring-fault-configuration" };
    case "title":
      return {
        id: "ticket-authoring-fault-title",
        args: { chars: String(briefTitleCharsMax) },
      };
    case "intent":
      return {
        id: "ticket-authoring-fault-intent",
        args: { chars: String(briefIntentCharsMax) },
      };
    case "links":
      return {
        id: "ticket-authoring-fault-links",
        args: {
          scheme: briefLinkScheme,
          chars: String(briefLineCharsMax),
          count: String(briefLinksMax),
        },
      };
    case "images":
      return creationImagesBoundSentence;
    case "checks":
      return {
        id: "ticket-authoring-fault-checks",
        args: {
          chars: String(briefLineCharsMax),
          count: String(briefChecksMax),
        },
      };
    case "branch":
    case "target":
      return {
        id: "ticket-authoring-fault-branch",
        args: {
          prefix: briefBranchPrefix,
          chars: String(briefBranchCharsMax),
        },
      };
    case "finalization":
      return { id: "ticket-authoring-fault-finalization" };
    case "repository":
      return { id: "ticket-authoring-fault-repository" };
    case "authoring":
      return { id: "ticket-authoring-fault-authoring" };
    case "overrides":
      return { id: "ticket-authoring-fault-overrides" };
    case "fence":
      return { id: "ticket-authoring-fault-fence" };
  }
}

function creationFieldOf(
  path: readonly PropertyKey[],
): CreationField | undefined {
  if (path[0] === "authoring") return "authoring";
  if (path[0] === "overrides") return undefined;
  if (path[0] === "selection") return "configuration";
  if (path[0] !== "brief") return "fence";
  if (path[1] === "title") return "title";
  if (path[1] === "intent") return "intent";
  if (path[1] === "branch") return "branch";
  if (path[1] === "checks") return "checks";
  if (path[1] === "images") return "images";
  if (path[1] === "repository") return "repository";
  if (path[1] === "finalization")
    return path[2] === "target" ? "target" : "finalization";
  return path[1] === undefined ? undefined : "links";
}

export function creationOverrideFaultSentence(field: OverrideField): Copy {
  switch (overrideFieldKind(field)) {
    case "Mode":
      return { id: "ticket-authoring-fault-override-mode" };
    case "Lines":
      return { id: "ticket-authoring-fault-override-lines" };
    case "Files":
      return { id: "ticket-authoring-fault-override-files" };
  }
}

function creationOverrideOf(
  path: readonly PropertyKey[],
): OverrideField | undefined {
  return overrideFields.find((field) =>
    field.split(".").every((part, at) => path[at + 1] === part),
  );
}

function creationOverrideFaultsOf(
  issues: readonly { readonly path: readonly PropertyKey[] }[],
): readonly CreationFault[] {
  const about = issues.filter((issue) => issue.path[0] === "overrides");
  const fields = new Set(about.map((issue) => creationOverrideOf(issue.path)));
  return [...fields].map((override) =>
    override === undefined
      ? { field: "overrides", reason: creationFaultSentence("overrides") }
      : {
          field: "overrides",
          override,
          reason: {
            id: "ticket-authoring-fault-override",
            args: {
              field: overrideFieldLabel(override),
              reason: creationOverrideFaultSentence(override),
            },
          },
        },
  );
}

function creationIssuePaths(
  issue: z.core.$ZodIssue,
  at: readonly PropertyKey[],
): readonly (readonly PropertyKey[])[] {
  const path = [...at, ...issue.path];
  if (issue.code !== "invalid_union") return [path];
  const closest = issue.errors.reduce<readonly z.core.$ZodIssue[] | undefined>(
    (best, option) =>
      best === undefined || option.length < best.length ? option : best,
    undefined,
  );
  return closest === undefined || closest.length === 0
    ? [path]
    : closest.flatMap((option) => creationIssuePaths(option, path));
}

function creationFaultsOf(
  issues: readonly z.core.$ZodIssue[],
  stated: readonly CreationFault[],
): readonly CreationFault[] {
  const named = new Set(stated.map((fault) => fault.field));
  const fields = new Set(
    issues
      .flatMap((issue) => creationIssuePaths(issue, []))
      .map((path) => creationFieldOf(path))
      .filter((field) => field !== undefined),
  );
  return [
    ...stated,
    ...[...fields]
      .filter((field) => !named.has(field))
      .map((field) => ({ field, reason: creationFaultSentence(field) })),
    ...creationOverrideFaultsOf(issues),
  ];
}

interface CreationBranches {
  readonly branch: CreationBranch;
  readonly target: CreationBranch;
}

function creationBranchesOf(form: TicketCreationForm): CreationBranches {
  return {
    branch: creationBranchOf(form.branchName),
    target: creationBranchOf(form.targetBranchName),
  };
}

function creationFinalizationFault(
  form: TicketCreationForm,
  branches: CreationBranches,
): CreationFault | undefined {
  if (!briefFinalizationOpensProposal(form.finalization)) return undefined;
  if (branches.branch.named === "Prefixed") return undefined;
  if (branches.target.named === "Prefixed") return undefined;
  if (branches.branch.named !== "Ref")
    return { field: "branch", reason: creationFinalizationBranchSentence };
  if (branches.target.named !== "Ref") return undefined;
  return briefLandingIsWhole({
    branch: branches.branch.ref,
    finalization: { ...form.finalization, target: branches.target.ref },
  })
    ? undefined
    : { field: "target", reason: creationFinalizationWholeSentence };
}

function creationStatedFaults(
  form: TicketCreationForm,
  branches: CreationBranches,
  repositories: readonly ProjectRepositoryResponse[],
): readonly CreationFault[] {
  const stated: CreationFault[] = [];
  if (creationRepositoryRequired(repositories) && form.repository.trim() === "")
    stated.push({
      field: "repository",
      reason: creationFaultSentence("repository"),
    });
  if (branches.branch.named === "Prefixed")
    stated.push({ field: "branch", reason: creationBranchPrefixedSentence });
  if (form.finalization.kind === "None") return stated;
  if (branches.target.named === "Prefixed")
    stated.push({ field: "target", reason: creationBranchPrefixedSentence });
  const landing = creationFinalizationFault(form, branches);
  if (landing !== undefined) stated.push(landing);
  return stated;
}

function creationFinalizationOf(
  form: TicketCreationForm,
  branches: CreationBranches,
): Record<string, unknown> {
  const finalization = form.finalization;
  if (finalization.kind === "None") return { finalization };
  return {
    finalization: {
      ...finalization,
      ...(branches.target.named === "Ref"
        ? { target: branches.target.ref }
        : {}),
    },
  };
}

function creationBriefOf(
  form: TicketCreationForm,
  branches: CreationBranches,
  checksCommanded: boolean,
): unknown {
  const checks = checksCommanded
    ? form.checks.map((check) => check.trim()).filter((check) => check !== "")
    : [];
  const title = form.title.trim();
  const repository = form.repository.trim();
  return {
    ...(title === "" ? {} : { title }),
    ...(repository === "" ? {} : { repository }),
    intent: creationIntentNormalized(form.intent).trim(),
    links: form.links.map((link) => link.trim()).filter((link) => link !== ""),
    ...(form.images.length === 0 ? {} : { images: [...form.images] }),
    ...(checks.length === 0 ? {} : { checks }),
    ...(branches.branch.named === "Ref" ? { branch: branches.branch.ref } : {}),
    ...creationFinalizationOf(form, branches),
  };
}

function creationUndrawnFaults(
  brief: unknown,
  stated: readonly CreationFault[],
): CreationAssembly {
  const parsed = draftCreationSchema.pick({ brief: true }).safeParse({ brief });
  const unnamed: CreationFault = {
    field: "configuration",
    reason: creationFaultSentence("configuration"),
  };
  return {
    assembled: "Faults",
    faults: creationFaultsOf(parsed.success ? [] : parsed.error.issues, [
      unnamed,
      ...stated,
    ]),
  };
}

function creationChoicesOf(
  form: TicketCreationForm,
  offer: CreationOffer | undefined,
): { readonly overrides?: unknown; readonly selection?: unknown } {
  if (creationCatalogOf(offer) !== undefined) {
    const overrides = {
      ...(Object.keys(form.workloads).length === 0
        ? {}
        : { workloads: form.workloads }),
      ...(Object.keys(form.plans).length === 0 ? {} : { plans: form.plans }),
    };
    return {
      ...(Object.keys(form.selection).length === 0
        ? {}
        : { selection: form.selection }),
      ...(Object.keys(overrides).length === 0 ? {} : { overrides }),
    };
  }
  const overrides = overridesNestedOf(form.overrides);
  return overrides === undefined ? {} : { overrides };
}

export interface AuthoringStanding {
  readonly mayOverride: boolean;
  readonly held?: unknown;
  readonly maySkipPlanned?: boolean;
}

export function creationStandingOf(
  abilities: ProjectAbilities,
): AuthoringStanding {
  return {
    mayOverride: !projectAbilityRefused(abilities, "overrideTicketConfig"),
    maySkipPlanned: !projectAbilityRefused(abilities, "skipPlannedEvaluations"),
  };
}

const overridesRefusedReason: Copy = {
  id: "ticket-authoring-overrides-refused",
};

function creationOverridesFaults(
  overrides: unknown,
  standing: AuthoringStanding | undefined,
): readonly CreationFault[] {
  if (
    standing === undefined ||
    standing.mayOverride ||
    overrides === undefined ||
    overridesSame(overrides, standing.held)
  )
    return [];
  return [{ field: "overrides", reason: overridesRefusedReason }];
}

const programShortReason: Copy = { id: "ticket-authoring-program-short" };

function creationProgramFaults(
  drawn: DraftInitializationResponse,
  form: TicketCreationForm,
  standing: AuthoringStanding | undefined,
): readonly CreationFault[] {
  if (
    standing?.maySkipPlanned !== false ||
    (!programShort(programPlanned(drawn), form.program) &&
      !programShortOfCatalog(
        drawn.configuration.canonical,
        { workloads: form.workloads, plans: form.plans },
        form.selection,
        form.program,
      ))
  )
    return [];
  return [{ field: "authoring", reason: programShortReason }];
}

export function creationBodyFrom(
  offers: readonly CreationOffer[],
  form: TicketCreationForm,
  repositories: readonly ProjectRepositoryResponse[],
  standing?: AuthoringStanding,
): CreationAssembly {
  const offer = creationOfferDrawn(offers, form);
  const drawn = offer?.initialization;
  const branches = creationBranchesOf(form);
  const brief = creationBriefOf(
    form,
    branches,
    drawn?.commandedCheckStage !== undefined,
  );
  const stated = creationStatedFaults(form, branches, repositories);
  if (drawn === undefined) return creationUndrawnFaults(brief, stated);
  const candidate = {
    configurationRevision: drawn.configuration.revision,
    configurationDigest: drawn.fence.configurationDigest,
    expectedProjectSequence: drawn.fence.projectSequence,
    authoring: {
      dependencies: [...form.dependencies],
      program: [...form.program],
    },
    brief,
    ...creationChoicesOf(form, offer),
    ...(form.epic === "" ? {} : { epic: Number(form.epic) }),
  };
  const parsed = draftCreationSchema.safeParse(candidate);
  const refused = [
    ...creationOverridesFaults(
      parsed.success ? parsed.data.overrides : undefined,
      standing,
    ),
    ...creationProgramFaults(drawn, form, standing),
  ];
  if (parsed.success && stated.length === 0 && refused.length === 0)
    return { assembled: "Body", body: parsed.data };
  const issues = parsed.success ? [] : parsed.error.issues;
  return {
    assembled: "Faults",
    faults: [...creationFaultsOf(issues, stated), ...refused],
  };
}

export function creationReleaseMutation(draft: DraftResponse): PublicMutation {
  return draftReleaseAction(draft).mutation;
}

export function creationOffered<T>(
  offered: readonly T[],
  chosen: T,
  label: (value: T) => string,
): readonly T[] {
  const held = label(chosen);
  return offered.some((value) => label(value) === held)
    ? offered
    : [chosen, ...offered];
}

export type CreationStart = "Starts" | "Waits" | "NoRunner";

export function creationStart(
  dispatch: ProjectAbilityRead,
  runner: WorkRunner,
): CreationStart {
  if (dispatch !== "Asked" || runner === "Held") return "Waits";
  return runner === "NoRunner" ? "NoRunner" : "Starts";
}

export function creationSubmitEffect(start: CreationStart): Copy {
  switch (start) {
    case "Starts":
      return { id: "ticket-authoring-effect-starts" };
    case "Waits":
      return { id: "ticket-authoring-effect-waits" };
    case "NoRunner":
      return sessionRunnerShortWord("NoRunner");
  }
}

export type CreationMotion = "Release" | "Start" | "Update";

export function creationSubmitMotion(start: CreationStart): CreationMotion {
  return start === "Starts" ? "Start" : "Release";
}

function creationMotionWords(motion: CreationMotion): {
  readonly submitting: Copy;
  readonly following: Copy;
  readonly confirming: Copy;
  readonly settled: Copy;
} {
  switch (motion) {
    case "Release":
      return {
        submitting: { id: "ticket-authoring-step-submitting-release" },
        following: { id: "ticket-authoring-step-following-release" },
        confirming: { id: "ticket-authoring-step-confirming-release" },
        settled: { id: "ticket-authoring-step-released" },
      };
    case "Start":
      return {
        ...creationMotionWords("Release"),
        settled: { id: "ticket-authoring-step-starting" },
      };
    case "Update":
      return {
        submitting: { id: "ticket-authoring-step-submitting-update" },
        following: { id: "ticket-authoring-step-following-update" },
        confirming: { id: "ticket-authoring-step-confirming-update" },
        settled: { id: "ticket-authoring-step-updated" },
      };
  }
}

export function creationStepSentence(
  step: OperationStep,
  motion: CreationMotion = "Release",
): Copy {
  const words = creationMotionWords(motion);
  switch (step.step) {
    case "Submitting":
      return words.submitting;
    case "Backlogged":
      return {
        id: "ticket-authoring-step-backlogged",
        args: { seconds: String(step.retryAfterSeconds) },
      };
    case "Following":
      return words.following;
    case "Confirming":
      return words.confirming;
    case "Settled":
      return step.state === "Succeeded"
        ? words.settled
        : operationStateSentence(step.state);
    case "Abandoned":
      return operationAbandonWords(step.cause).word;
  }
}

export function creationStageOf(count: number, key: number): CreationStage {
  return {
    key,
    evaluators: Array.from({ length: count }, (_, index) => ({
      key: index + 1,
    })),
  };
}

export function creationStageLabel(stage: CreationStage): string {
  return String(stage.evaluators.length);
}
