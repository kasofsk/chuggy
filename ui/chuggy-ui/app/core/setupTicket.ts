import type { PartitionIdentity } from "../../../../src/contract/http.ts";
import { nativeHttpRoutes } from "../../../../src/contract/http.ts";
import { repositoryDeclarationRoot } from "../../../../src/contract/repositoryDeclaration.ts";
import { chuggyDocsIndex } from "../../../../src/contract/sessionTools.ts";

import type { ApiPorts } from "./apiRequest.ts";
import type { Copy, CopyText } from "./copy.ts";
import type { SetupTicketSaid, SetupTicketWorker } from "./setupArguments.ts";
import type { SetupTicketAnswered } from "./setupReport.ts";
import {
  creationBodyFrom,
  creationBootstrapLine,
  creationConfigurationStart,
  creationFormFrom,
  creationFormProposed,
  creationOfferOf,
} from "./ticketCreation.ts";
import type { CreationOffer } from "./ticketCreation.ts";
import {
  createAndReleaseTicket,
  creationContextSentence,
  readCreationContext,
} from "./ticketCreationRun.ts";
import type { CreationContext } from "./ticketCreationRun.ts";

export const setupTicketAgentsPath = `${repositoryDeclarationRoot}AGENTS.md`;

export const setupWatchPollMs = 5_000;

export function setupTicketWrites(
  partition: PartitionIdentity,
): readonly string[] {
  const at = (route: string): string =>
    route
      .replace(":tenant", encodeURIComponent(partition.tenant))
      .replace(":project", encodeURIComponent(partition.project));
  return [
    `POST ${at(nativeHttpRoutes.drafts)}`,
    `POST ${at(nativeHttpRoutes.operations)}`,
  ];
}

export interface SetupTicketOffers {
  readonly names: readonly string[];
  readonly choose: boolean;
  readonly bootstrap: boolean;
  readonly bootstrapOffered: boolean;
}

export function setupTicketOffersOf(
  context: CreationContext,
): SetupTicketOffers | undefined {
  if (context.context !== "Ready" || context.offers.length === 0)
    return undefined;
  const start = creationOfferOf(
    context.offers,
    creationConfigurationStart(context.offers, undefined, context.partial),
  );
  return {
    names: context.offers.map((offer) => offer.name),
    choose: start === undefined,
    bootstrap:
      start !== undefined && creationBootstrapLine(start) !== undefined,
    bootstrapOffered: context.offers.some(
      (offer) => creationBootstrapLine(offer) !== undefined,
    ),
  };
}

export async function setupTicketOffersRead(
  ports: ApiPorts,
  partition: PartitionIdentity,
): Promise<SetupTicketOffers | undefined> {
  const read = await readCreationContext(ports, partition);
  return read.outcome === "Ok" ? setupTicketOffersOf(read.value) : undefined;
}

export interface SetupTicketBrief {
  readonly said: SetupTicketSaid | undefined;
  readonly worker: SetupTicketWorker | undefined;
  readonly configuration: string | undefined;
}

export function setupTicketWritten(
  brief: Pick<SetupTicketBrief, "said" | "worker">,
  bootstrap: boolean,
  text: CopyText,
): SetupTicketSaid | SetupTicketAnswered {
  const said = brief.said ?? {
    title: text({ id: "setup-ticket-check-title" }),
    intent: text({ id: "setup-ticket-check-intent" }),
  };
  if (!bootstrap) return said;
  if (brief.worker === undefined)
    return setupTicketRefused({ id: "setup-ticket-imageless" });
  const paragraphs = [
    said.intent,
    text({
      id: "setup-ticket-agents",
      args: { agents: setupTicketAgentsPath, docs: chuggyDocsIndex },
    }),
    text({ id: "setup-ticket-image", args: { ...brief.worker } }),
  ];
  return { title: said.title, intent: paragraphs.join("\n\n") };
}

function setupTicketRefused(refusal: Copy): SetupTicketAnswered {
  return { answered: "Refused", refusal };
}

function setupTicketOffer(
  offers: readonly CreationOffer[],
  partial: boolean,
  named: string | undefined,
): CreationOffer | SetupTicketAnswered {
  const name = named ?? creationConfigurationStart(offers, undefined, partial);
  const offer = creationOfferOf(offers, name);
  if (offer !== undefined) return offer;
  return setupTicketRefused({
    id: named === undefined ? "setup-ticket-choose" : "setup-ticket-unoffered",
    args: { names: offers.map((one) => one.name).join(", ") },
  });
}

export function setupTicketFiledUnder(
  ticket: number,
  offer: CreationOffer,
): SetupTicketAnswered {
  return {
    answered: "Filed",
    ticket,
    configuration: offer.name,
    bootstrap: creationBootstrapLine(offer) !== undefined,
  };
}

export async function setupTicketFiled(
  ports: ApiPorts,
  partition: PartitionIdentity,
  brief: SetupTicketBrief,
  operations: { readonly release: string; readonly dispatch: string },
  text: CopyText,
): Promise<SetupTicketAnswered> {
  const read = await readCreationContext(ports, partition);
  if (read.outcome !== "Ok")
    return setupTicketRefused({ id: "setup-ticket-unread" });
  const context = read.value;
  if (context.context !== "Ready")
    return setupTicketRefused(creationContextSentence(context));
  const { offers, partial, repositories } = context;
  const offer = setupTicketOffer(offers, partial, brief.configuration);
  if ("answered" in offer) return offer;
  const written = setupTicketWritten(
    brief,
    creationBootstrapLine(offer) !== undefined,
    text,
  );
  if ("answered" in written) return written;
  const form = creationFormProposed({
    ...creationFormFrom(offers, repositories, offer.name, partial),
    ...written,
  });
  const assembled = creationBodyFrom(offers, form, repositories);
  if (assembled.assembled === "Faults")
    return setupTicketRefused({
      id: "setup-ticket-faults",
      args: {
        faults: assembled.faults.map((fault) => text(fault.reason)).join("; "),
      },
    });
  const created = await createAndReleaseTicket(
    ports,
    partition,
    {
      body: assembled.body,
      operation: operations.release,
      dispatchOperation: operations.dispatch,
    },
    () => undefined,
    text,
  );
  return created.created === "Created" || created.created === "Exists"
    ? setupTicketFiledUnder(created.ticket, offer)
    : setupTicketRefused({
        id: "setup-ticket-refused",
        args: { refusal: created.reason },
      });
}
