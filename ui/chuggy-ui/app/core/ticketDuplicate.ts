import type {
  DraftResponse,
  ProjectRepositoryResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";

import type { Copy } from "./copy.ts";
import type { PanelState } from "./freshness.ts";
import { repositoryLabel } from "./projectRepositories.ts";
import {
  creationConfigurationStart,
  creationRepositories,
} from "./ticketCreation.ts";
import type { CreationOffer, TicketCreationForm } from "./ticketCreation.ts";
import {
  editConfigurationName,
  editFormFrom,
  editOffersFrom,
} from "./ticketEdit.ts";
import { overridesHeldOf } from "./ticketOverrides.ts";

export interface TicketDuplicateDropped {
  readonly repository: string | undefined;
  readonly dependencies: readonly number[];
  readonly configuration: string | undefined;
}

export interface TicketDuplicateSeed {
  readonly form: TicketCreationForm;
  readonly dropped: TicketDuplicateDropped;
}

export function ticketDuplicateRevoked(
  dependencies: readonly number[],
  states: readonly PanelState<TicketResponse>[],
): readonly number[] | undefined {
  if (states.some((state) => state.state === "Pending")) return undefined;
  return dependencies.filter((_, index) => {
    const state = states[index];
    return state?.state === "Ready" && state.value.phase === "Revoked";
  });
}

export function ticketDuplicateSeed(input: {
  readonly draft: DraftResponse;
  readonly ticket?: TicketResponse | undefined;
  readonly offers: readonly CreationOffer[];
  readonly bound: readonly ProjectRepositoryResponse[];
  readonly revoked: readonly number[];
  readonly preferred: string | undefined;
  readonly partial: boolean;
}): TicketDuplicateSeed {
  const { draft, offers } = input;
  const repositories = creationRepositories(input.bound);
  const held = editOffersFrom(draft, offers, undefined).configuration;
  const configuration =
    held === ""
      ? creationConfigurationStart(offers, input.preferred, input.partial)
      : held;
  const edited = editFormFrom(draft, repositories, configuration);
  const offered = repositories.some(
    (binding) => binding.repository === edited.repository,
  );
  const repository =
    edited.repository === "" || offered ? undefined : edited.repository;
  const dependencies = edited.dependencies.filter((dependency) =>
    input.revoked.includes(dependency),
  );
  const ticket = input.ticket;
  return {
    form: {
      ...edited,
      ...(ticket === undefined || ticket.phase === "Pending"
        ? {}
        : {
            overrides: overridesHeldOf(ticket.overrides),
            selection: ticket.selection ?? {},
          }),
      ...(held === "" ? { selection: {} } : {}),
      dependencies: edited.dependencies.filter(
        (dependency) => !input.revoked.includes(dependency),
      ),
      ...(repository === undefined ? {} : { repository: "" }),
    },
    dropped: {
      repository,
      dependencies,
      configuration: held === "" ? editConfigurationName(draft) : undefined,
    },
  };
}

export function ticketDuplicateDroppedSentence(
  dropped: TicketDuplicateDropped,
): Copy | undefined {
  const parts: readonly Copy[] = [
    ...(dropped.repository === undefined
      ? []
      : [
          {
            id: "ticket-authoring-dropped-repository" as const,
            args: { repository: repositoryLabel(dropped.repository) },
          },
        ]),
    ...dropped.dependencies.map((ticket) => ({
      id: "ticket-authoring-dropped-dependency" as const,
      args: { ticket: String(ticket) },
    })),
    ...(dropped.configuration === undefined
      ? []
      : [
          {
            id: "ticket-authoring-dropped-configuration" as const,
            args: { configuration: dropped.configuration },
          },
        ]),
  ];
  const joined = parts.reduce<Copy | undefined>(
    (first, second) =>
      first === undefined
        ? second
        : { id: "ticket-authoring-joined", args: { first, second } },
    undefined,
  );
  return joined === undefined
    ? undefined
    : { id: "ticket-authoring-dropped", args: { parts: joined } };
}
