import { briefBranchPrefix } from "../../../../src/contract/brief.ts";
import { draftRevisionSchema } from "../../../../src/contract/requests.ts";
import type { PublicMutation } from "../../../../src/contract/requests.ts";
import type {
  DraftInitializationResponse,
  DraftResponse,
  ProjectRepositoryResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import type { z } from "zod";

import {
  creationBodyFrom,
  creationConfigurationName,
  creationFinalizationDefault,
} from "./ticketCreation.ts";
import { overridesHeldOf } from "./ticketOverrides.ts";
import {
  finalizationChoiceOf,
  finalizationTargetOf,
} from "./finalizationChoice.ts";
import type {
  AuthoringStanding,
  CreationFault,
  CreationOffer,
  TicketCreationForm,
} from "./ticketCreation.ts";

function editBranchName(ref: string | undefined): string {
  if (ref === undefined) return "";
  return ref.startsWith(briefBranchPrefix)
    ? ref.slice(briefBranchPrefix.length)
    : ref;
}

export function editConfigurationName(draft: DraftResponse): string {
  return draft.configurationVersion?.name ?? draft.configurationRevision;
}

function editOfferHeld(
  draft: DraftResponse,
  offers: readonly CreationOffer[],
): CreationOffer | undefined {
  const own = offers.find(
    (offer) =>
      offer.initialization.configuration.revision ===
      draft.configurationRevision,
  );
  if (own !== undefined) return own;
  const name = editConfigurationName(draft);
  const named = offers.filter(
    (offer) =>
      offer.listed !== undefined &&
      creationConfigurationName(offer.listed) === name,
  );
  return named.length === 1 ? named[0] : undefined;
}

export interface EditOffers {
  readonly offers: readonly CreationOffer[];
  readonly configuration: string;
}

export function editOfferListed(
  draft: DraftResponse,
  offers: readonly CreationOffer[],
): boolean {
  return editOfferHeld(draft, offers) !== undefined;
}

function editOfferDependencies(
  draft: DraftResponse,
  offer: CreationOffer,
): CreationOffer {
  const offered = new Set([
    ...offer.initialization.dependencyCandidates,
    ...draft.authoring.dependencies,
  ]);
  offered.delete(draft.ticket);
  return {
    ...offer,
    initialization: {
      ...offer.initialization,
      dependencyCandidates: [...offered].sort((left, right) => left - right),
    },
  };
}

export function editOffersFrom(
  draft: DraftResponse,
  offers: readonly CreationOffer[],
  own: DraftInitializationResponse | undefined,
): EditOffers {
  const drawn = offers.map((offer) => editOfferDependencies(draft, offer));
  const held = editOfferHeld(draft, drawn);
  if (held !== undefined) return { offers: drawn, configuration: held.name };
  if (own?.configuration.revision !== draft.configurationRevision)
    return { offers: drawn, configuration: "" };
  const name = editConfigurationName(draft);
  return {
    offers: [
      editOfferDependencies(draft, {
        name,
        listed: undefined,
        initialization: own,
      }),
      ...drawn,
    ],
    configuration: name,
  };
}

export function editFormFrom(
  draft: DraftResponse,
  repositories: readonly ProjectRepositoryResponse[],
  configuration: string,
): TicketCreationForm {
  const brief = draft.brief;
  const repository = brief?.repository ?? "";
  const finalization = brief?.finalization;
  return {
    dependencies: [...draft.authoring.dependencies],
    program: draft.authoring.program,
    configuration,
    title: brief?.title ?? "",
    intent: brief?.intent ?? "",
    links: brief?.links ?? [],
    images: brief?.images ?? [],
    checks: brief?.checks ?? [],
    branchName: editBranchName(brief?.branch),
    targetBranchName: editBranchName(
      finalization === undefined
        ? undefined
        : finalizationTargetOf(finalization),
    ),
    repository,
    finalization:
      finalization === undefined
        ? creationFinalizationDefault(repositories, repository)
        : finalizationChoiceOf(finalization),
    overrides: overridesHeldOf(draft.overrides),
    selection: draft.selection ?? {},
    workloads: draft.overrides?.workloads ?? {},
    plans: draft.overrides?.plans ?? {},
    epic: "",
  };
}

export function editFormOf(
  draft: DraftResponse,
  offers: readonly CreationOffer[],
  repositories: readonly ProjectRepositoryResponse[],
): TicketCreationForm {
  return editFormFrom(
    draft,
    repositories,
    editOffersFrom(draft, offers, undefined).configuration,
  );
}

export type EditAssembly =
  | {
      readonly assembled: "Body";
      readonly body: z.infer<typeof draftRevisionSchema>;
    }
  | { readonly assembled: "Faults"; readonly faults: readonly CreationFault[] };

export function editRevisionFrom(
  draft: DraftResponse,
  offers: readonly CreationOffer[],
  form: TicketCreationForm,
  repositories: readonly ProjectRepositoryResponse[],
  standing: Omit<AuthoringStanding, "held"> = { mayOverride: true },
): EditAssembly {
  const assembled = creationBodyFrom(offers, form, repositories, {
    ...standing,
    held: draft.overrides,
  });
  if (assembled.assembled === "Faults") return assembled;
  return {
    assembled: "Body",
    body: draftRevisionSchema.parse({
      expectedVersion: draft.authoringVersion,
      configurationRevision: assembled.body.configurationRevision,
      authoring: assembled.body.authoring,
      brief: assembled.body.brief,
      ...(assembled.body.overrides === undefined
        ? {}
        : { overrides: assembled.body.overrides }),
      ...(assembled.body.selection === undefined
        ? {}
        : { selection: assembled.body.selection }),
    }),
  };
}

export function ticketUpdateMutation(
  ticket: TicketResponse,
  draft: DraftResponse,
): PublicMutation {
  return {
    mutation: "UpdateTicket",
    ticket: ticket.ticket,
    expectedRevision: ticket.revision,
    authoringVersion: draft.authoringVersion,
    configurationRevision: draft.configurationRevision,
  };
}

export type DraftRelease =
  | { readonly release: "Unrecorded" }
  | { readonly release: "Current"; readonly released: number }
  | {
      readonly release: "Ahead";
      readonly released: number;
      readonly current: number;
    };

export function draftReleaseOf(draft: DraftResponse): DraftRelease {
  const released = draft.releasedAuthoringVersion;
  if (released === undefined) return { release: "Unrecorded" };
  return released < draft.authoringVersion
    ? { release: "Ahead", released, current: draft.authoringVersion }
    : { release: "Current", released };
}
