import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import type {
  DraftResponse,
  ProjectRepositoryResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";
import type {
  draftCreationSchema,
  draftRevisionSchema,
} from "../../../../src/contract/requests.ts";
import type { z } from "zod";

import {
  apiCreateDraft,
  apiDraft,
  apiDraftInitialization,
  apiProjectRepositories,
  apiReviseDraft,
  apiTicketDispatchView,
} from "./apiRoutes.ts";
import type { ApiFailure, ApiPorts, ApiResult } from "./apiRequest.ts";
import { operationAbandonWords } from "./codeLabels.ts";
import {
  draftRevisionFailureSentence,
  draftRevisionRefusalSentence,
  operationFailureSentence,
  operationRefusalSentence,
  operationStateSentence,
} from "./codeSentences.ts";
import {
  followOperation,
  operationAbandonFailure,
  operationFinished,
} from "./operationFollow.ts";
import type { OperationStep } from "./operationFollow.ts";
import { readProjectConfigurations } from "./repositoryConfigurations.ts";
import { manualDispatchActionOf } from "./ticketActions.ts";
import {
  creationConfigurationsDecided,
  creationConfigurationsOffered,
  creationReleaseMutation,
  creationRepositories,
} from "./ticketCreation.ts";
import type { CreationOffer, CreationOfferListed } from "./ticketCreation.ts";
import { ticketUpdateMutation } from "./ticketEdit.ts";
import type { Copy, CopyText } from "./copy.ts";

export type CreationContext =
  | {
      readonly context: "Ready";
      readonly offers: readonly CreationOffer[];
      readonly partial: boolean;
      readonly repositories: readonly ProjectRepositoryResponse[];
    }
  | { readonly context: "NoRepository" }
  | { readonly context: "NoReadyConfiguration" }
  | { readonly context: "ReadyConfigurationUnknown" };

export function creationContextSentence(
  context: Exclude<CreationContext, { context: "Ready" }>,
): Copy {
  switch (context.context) {
    case "NoRepository":
      return { id: "ticket-authoring-context-no-repository" };
    case "NoReadyConfiguration":
      return { id: "ticket-authoring-context-no-configuration" };
    case "ReadyConfigurationUnknown":
      return { id: "ticket-authoring-context-unknown" };
  }
}

type CreationBody = z.infer<typeof draftCreationSchema>;

export interface DraftHeld {
  readonly draft: DraftResponse;
}

export interface CreationDraftHeld extends DraftHeld {
  readonly origin: "Created" | "Followed";
  readonly body: CreationBody | undefined;
  readonly operation: string;
  readonly unsettled: boolean;
}

export type CreationDraftsHeld = Readonly<Record<string, CreationDraftHeld>>;

export function creationDraftHeldOf(
  helds: CreationDraftsHeld,
  storeKey: string,
): CreationDraftHeld | undefined {
  return helds[storeKey];
}

export function creationDraftsHeldWith(
  helds: CreationDraftsHeld,
  storeKey: string,
  held: CreationDraftHeld | undefined,
): CreationDraftsHeld {
  const written: Record<string, CreationDraftHeld> = { ...helds };
  if (held === undefined) delete written[storeKey];
  else written[storeKey] = held;
  return written;
}

export interface TicketCreationRequest {
  readonly body: CreationBody;
  readonly operation: string;
  readonly held?: CreationDraftHeld | undefined;
  readonly dispatchOperation?: string | undefined;
  readonly expectedVersion?: number | undefined;
}

export type TicketCreated<Held extends DraftHeld = DraftHeld> =
  | { readonly created: "Created"; readonly ticket: number }
  | { readonly created: "Stale"; readonly reason: string }
  | {
      readonly created: "Refused";
      readonly reason: string;
      readonly held: Held | undefined;
      readonly unread?: ApiFailure | undefined;
      readonly released?: ApiFailure | undefined;
    };

export type TicketCreationEnded =
  | TicketCreated<CreationDraftHeld>
  | {
      readonly created: "Exists";
      readonly ticket: number;
      readonly held: CreationDraftHeld;
    };

export type TicketCreationUnmade = Exclude<
  TicketCreationEnded,
  { readonly created: "Created" }
>;

export type TicketUpdateUnmade = Exclude<
  TicketCreated,
  { readonly created: "Created" }
>;

export const creationStaleSentence: Copy = { id: "ticket-authoring-stale" };

export const creationStaleUnreadSentence: Copy = {
  id: "ticket-authoring-stale-unread",
};

export const creationProjectNotActiveSentence: Copy = {
  id: "ticket-authoring-project-inactive",
};

export const creationDraftChangedSentence: Copy = {
  id: "ticket-authoring-draft-changed",
};

export function creationDraftHeldSentence(held: CreationDraftHeld): Copy {
  const args = { ticket: String(held.draft.ticket) };
  if (held.origin === "Followed")
    return held.unsettled
      ? { id: "ticket-authoring-draft-followed-unsettled", args }
      : { id: "ticket-authoring-draft-followed-unreleased", args };
  return held.unsettled
    ? { id: "ticket-authoring-draft-kept-unsettled", args }
    : { id: "ticket-authoring-draft-kept-unreleased", args };
}

export const creationDraftUnreadSentence: Copy = {
  id: "ticket-authoring-draft-unread",
};

export function creationDraftDeletedSentence(held: CreationDraftHeld): Copy {
  const args = { ticket: String(held.draft.ticket) };
  return held.origin === "Followed"
    ? { id: "ticket-authoring-draft-deleted-followed", args }
    : { id: "ticket-authoring-draft-deleted-created", args };
}

export function creationTicketExistsSentence(held: CreationDraftHeld): Copy {
  return {
    id: "ticket-authoring-ticket-exists",
    args: { ticket: String(held.draft.ticket) },
  };
}

export const creationOffersMax = 32;

async function creationOffersRead(
  ports: ApiPorts,
  partition: PartitionIdentity,
  offered: readonly CreationOfferListed[],
): Promise<
  ApiResult<{
    readonly offers: readonly CreationOffer[];
    readonly unread: boolean;
  }>
> {
  const read = await Promise.all(
    offered.map(async (one) => ({
      one,
      initialized: await apiDraftInitialization(ports, partition, one.revision),
    })),
  );
  const offers: CreationOffer[] = [];
  let failed: ApiFailure | undefined;
  for (const { one, initialized } of read) {
    if (initialized.outcome === "Ok")
      offers.push({
        name: one.name,
        listed: one.listed,
        initialization: initialized.value,
      });
    else failed ??= initialized;
  }
  if (failed !== undefined && offers.length === 0) return failed;
  return { outcome: "Ok", value: { offers, unread: failed !== undefined } };
}

function creationContextUnoffered(
  repositories: readonly ProjectRepositoryResponse[],
  partial: boolean,
): CreationContext {
  if (partial) return { context: "ReadyConfigurationUnknown" };
  return {
    context:
      creationRepositories(repositories).length === 0
        ? "NoRepository"
        : "NoReadyConfiguration",
  };
}

export async function readCreationContext(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<ApiResult<CreationContext>> {
  const bound = await apiProjectRepositories(ports, partition, {
    reach: false,
  });
  if (bound.outcome !== "Ok") return bound;
  const repositories = bound.value.repositories;
  const walked = await readProjectConfigurations(
    ports,
    partition,
    true,
    (held) => creationConfigurationsDecided(held, repositories),
  );
  if (walked.outcome !== "Ok") return walked;
  const { configurations, partial } = walked.value;
  const offered = creationConfigurationsOffered(configurations, repositories);
  if (offered.length === 0)
    return {
      outcome: "Ok",
      value: creationContextUnoffered(repositories, partial),
    };
  const read = await creationOffersRead(
    ports,
    partition,
    offered.slice(0, creationOffersMax),
  );
  if (read.outcome !== "Ok") return read;
  return {
    outcome: "Ok",
    value: {
      context: "Ready",
      offers: read.value.offers,
      partial:
        partial || read.value.unread || offered.length > creationOffersMax,
      repositories,
    },
  };
}

export function epicDraftRefusal(failure: ApiFailure): Copy | undefined {
  if (failure.outcome !== "Conflict") return undefined;
  if (failure.code === "MissingEpic") return { id: "epics-draft-missing" };
  if (failure.code === "ArchivedEpic") return { id: "epics-draft-archived" };
  if (failure.code === "ManyTickets" || failure.code === "LargeContent")
    return { id: "epics-draft-full" };
  return undefined;
}

async function creationDraftCreated(
  ports: ApiPorts,
  partition: PartitionIdentity,
  request: TicketCreationRequest,
  text: CopyText,
): Promise<CreationDraftHeld | TicketCreationEnded> {
  const { body, operation } = request;
  const answered = await apiCreateDraft(ports, partition, body);
  if (answered.outcome === "Ok")
    return {
      draft: answered.value,
      origin: "Created",
      body,
      operation,
      unsettled: false,
    };
  const epicRefusal =
    body.epic === undefined ? undefined : epicDraftRefusal(answered);
  if (epicRefusal !== undefined)
    return { created: "Refused", reason: text(epicRefusal), held: undefined };
  if (answered.outcome === "Conflict" && answered.code !== "ProjectNotActive")
    return { created: "Stale", reason: text(creationStaleSentence) };
  return {
    created: "Refused",
    reason:
      answered.outcome === "Conflict"
        ? text(creationProjectNotActiveSentence)
        : text(operationFailureSentence(answered)),
    held: undefined,
  };
}

function creationRevisionOf(
  body: CreationBody,
): Omit<z.infer<typeof draftRevisionSchema>, "expectedVersion"> {
  return {
    configurationRevision: body.configurationRevision,
    authoring: body.authoring,
    brief: body.brief,
    ...(body.overrides === undefined ? {} : { overrides: body.overrides }),
    ...(body.selection === undefined ? {} : { selection: body.selection }),
  };
}

export function creationRevisionAt(
  body: CreationBody,
  expectedVersion: number,
): z.infer<typeof draftRevisionSchema> {
  return { expectedVersion, ...creationRevisionOf(body) };
}

export type DraftSaveEnded =
  | { readonly saved: "Saved"; readonly draft: DraftResponse }
  | { readonly saved: "Refused"; readonly reason: string };

export async function draftRevisionSaved(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
  revision: z.infer<typeof draftRevisionSchema>,
  text: CopyText,
): Promise<DraftSaveEnded> {
  const revised = await apiReviseDraft(ports, partition, ticket, revision);
  if (revised.outcome === "Ok") return { saved: "Saved", draft: revised.value };
  return {
    saved: "Refused",
    reason:
      revised.outcome === "Conflict" && revised.code === "DraftChanged"
        ? text(creationDraftChangedSentence)
        : text(draftRevisionFailureSentence(revised)),
  };
}

function creationDraftHolds(
  held: CreationDraftHeld,
  body: CreationBody,
): boolean {
  if (held.body === undefined) return false;
  return (
    JSON.stringify(creationRevisionOf(held.body)) ===
    JSON.stringify(creationRevisionOf(body))
  );
}

function creationRefused(
  reason: string,
  held: CreationDraftHeld,
  text: CopyText,
  failed: { readonly unread?: ApiFailure; readonly released?: ApiFailure } = {},
): TicketCreationEnded {
  return {
    created: "Refused",
    reason: text({
      id: "ticket-authoring-joined",
      args: { first: reason, second: creationDraftHeldSentence(held) },
    }),
    held,
    ...failed,
  };
}

function creationDraftClosed(
  draft: DraftResponse,
  held: CreationDraftHeld,
  text: CopyText,
): TicketCreationEnded | undefined {
  switch (draft.state) {
    case "Draft":
      return undefined;
    case "Released":
      return { created: "Exists", ticket: draft.ticket, held };
    case "Deleted":
      return {
        created: "Refused",
        reason: text(creationDraftDeletedSentence(held)),
        held: undefined,
      };
  }
}

async function creationDraftRevised(
  ports: ApiPorts,
  partition: PartitionIdentity,
  request: TicketCreationRequest,
  held: CreationDraftHeld,
  text: CopyText,
): Promise<CreationDraftHeld | TicketCreationEnded> {
  const { body, operation } = request;
  const ticket = held.draft.ticket;
  const read = await apiDraft(ports, partition, ticket);
  if (read.outcome !== "Ok")
    return creationRefused(text(creationDraftUnreadSentence), held, text, {
      unread: read,
    });
  const closed = creationDraftClosed(read.value, held, text);
  if (closed !== undefined) return closed;
  const revised = await apiReviseDraft(ports, partition, ticket, {
    expectedVersion: request.expectedVersion ?? read.value.authoringVersion,
    ...creationRevisionOf(body),
  });
  if (revised.outcome === "Ok")
    return { ...held, draft: revised.value, body, operation };
  if (revised.outcome !== "Conflict")
    return creationRefused(
      text(draftRevisionFailureSentence(revised)),
      held,
      text,
    );
  return revised.code === "DraftChanged"
    ? creationRefused(text(creationDraftChangedSentence), held, text)
    : creationRefused(
        text(draftRevisionFailureSentence(revised)),
        { ...held, unsettled: true },
        text,
      );
}

async function creationDraftWritten(
  ports: ApiPorts,
  partition: PartitionIdentity,
  request: TicketCreationRequest,
  text: CopyText,
): Promise<CreationDraftHeld | TicketCreationEnded> {
  const { body, held } = request;
  if (held === undefined)
    return creationDraftCreated(ports, partition, request, text);
  if (creationDraftHolds(held, body)) return held;
  return creationDraftRevised(ports, partition, request, held, text);
}

function releasedTicket<Held extends DraftHeld>(
  step: OperationStep,
  held: Held,
  text: CopyText,
): TicketCreated<Held> {
  if (step.step === "Abandoned") {
    const released = operationAbandonFailure(step);
    return {
      created: "Refused",
      reason: text(operationAbandonWords(step.cause).word),
      held,
      ...(released === undefined ? {} : { released }),
    };
  }
  if (step.step !== "Settled")
    return {
      created: "Refused",
      reason: text({ id: "ticket-authoring-release-unfinished" }),
      held,
    };
  if (step.state === "Succeeded")
    return { created: "Created", ticket: held.draft.ticket };
  return {
    created: "Refused",
    reason: text(
      step.refusal === undefined
        ? operationStateSentence(step.state)
        : operationRefusalSentence(step.refusal),
    ),
    held,
  };
}

function creationReleaseUnsettled(
  step: OperationStep,
  accepted: boolean,
  written: CreationDraftHeld,
): boolean {
  if (step.step === "Settled")
    return step.state === "Refused" ? false : written.unsettled;
  const declined = step.step === "Abandoned" && step.refused && !accepted;
  return declined ? written.unsettled : true;
}

async function creationDraftFencedOut(
  ports: ApiPorts,
  partition: PartitionIdentity,
  reason: string,
  written: CreationDraftHeld,
  text: CopyText,
): Promise<TicketCreationEnded> {
  const read = await apiDraft(ports, partition, written.draft.ticket);
  if (read.outcome !== "Ok")
    return creationRefused(reason, { ...written, unsettled: true }, text);
  return (
    creationDraftClosed(read.value, written, text) ??
    creationRefused(
      reason,
      { ...written, body: undefined, unsettled: false },
      text,
    )
  );
}

async function creationTicketDispatched(
  ports: ApiPorts,
  partition: PartitionIdentity,
  ticket: number,
  operation: string,
  attempts: number,
): Promise<void> {
  const view = await apiTicketDispatchView(ports, partition, ticket);
  if (view.outcome !== "Ok") return;
  const dispatch = manualDispatchActionOf(ticket, view.value);
  if (dispatch === undefined) return;
  const deferred = new AbortController();
  await followOperation(
    ports,
    partition,
    { operation, mutation: dispatch.mutation },
    ticket,
    (step) => {
      if (step.step === "Backlogged") deferred.abort();
    },
    deferred.signal,
    { step: "Submitting", attempts },
  );
}

export async function createAndReleaseTicket(
  ports: ApiPorts,
  partition: PartitionIdentity,
  request: TicketCreationRequest,
  onStep: (step: OperationStep) => void,
  text: CopyText,
): Promise<TicketCreationEnded> {
  const written = await creationDraftWritten(ports, partition, request, text);
  if ("created" in written) return written;
  const seen = { accepted: false, attempts: 0 };
  const followed = await followOperation(
    ports,
    partition,
    {
      operation: written.operation,
      mutation: creationReleaseMutation(written.draft),
    },
    written.draft.ticket,
    (step) => {
      if (step.step === "Following") seen.accepted = true;
      if (!operationFinished(step)) seen.attempts = step.attempts;
      onStep(step);
    },
  );
  const step = followed.step;
  const released = releasedTicket(step, written, text);
  const dispatchOperation = request.dispatchOperation;
  if (released.created === "Created" && dispatchOperation !== undefined)
    await creationTicketDispatched(
      ports,
      partition,
      released.ticket,
      dispatchOperation,
      seen.attempts,
    );
  if (released.created !== "Refused") return released;
  if (step.step === "Settled" && step.refusal?.type === "AuthoringChanged")
    return creationDraftFencedOut(
      ports,
      partition,
      released.reason,
      written,
      text,
    );
  return creationRefused(
    released.reason,
    {
      ...written,
      unsettled: creationReleaseUnsettled(step, seen.accepted, written),
    },
    text,
    released.released === undefined ? {} : { released: released.released },
  );
}

export interface TicketUpdateRequest {
  readonly ticket: TicketResponse;
  readonly body: z.infer<typeof draftRevisionSchema>;
  readonly operation: string;
}

export async function reviseAndUpdateTicket(
  ports: ApiPorts,
  partition: PartitionIdentity,
  request: TicketUpdateRequest,
  onStep: (step: OperationStep) => void,
  text: CopyText,
): Promise<TicketCreated> {
  const ticket = request.ticket.ticket;
  const revised = await apiReviseDraft(ports, partition, ticket, request.body);
  if (revised.outcome !== "Ok")
    return revised.outcome === "Conflict" && revised.code === "DraftChanged"
      ? {
          created: "Stale",
          reason: text(draftRevisionRefusalSentence("DraftChanged")),
        }
      : {
          created: "Refused",
          reason: text(draftRevisionFailureSentence(revised)),
          held: undefined,
        };
  const followed = await followOperation(
    ports,
    partition,
    {
      operation: request.operation,
      mutation: ticketUpdateMutation(request.ticket, revised.value),
    },
    ticket,
    onStep,
  );
  return releasedTicket(followed.step, { draft: revised.value }, text);
}
