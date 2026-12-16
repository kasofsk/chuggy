import type { ConfigurationOverrides } from "../contract/configurationOverrides.ts";
import type { ConfigurationSelection } from "../contract/configurationSelection.ts";
import {
  draftReleaseReadiness,
  draftReleaseRefusalCode,
  type CanonicalConfiguration,
  type ConfigurationRepository,
  type DraftReleaseRefusalCode,
  type ReleaseAuthoring,
  type ReleaseConfigurationFault,
} from "./authoring.ts";
import type { DraftBrief } from "./ticketBrief.ts";
import {
  materialDigest,
  ticketDefinitionMaterial,
} from "./ticketDefinition.ts";

export interface ParkedTicketResolution {
  readonly configuration: CanonicalConfiguration;
  readonly configurationRepository: ConfigurationRepository | undefined;
  readonly authoring: ReleaseAuthoring;
  readonly brief: DraftBrief | undefined;
  readonly selection?: ConfigurationSelection | undefined;
}

export type ParkedOverridesVerdict =
  | { readonly verdict: "Admitted" }
  | {
      readonly verdict: "Refused";
      readonly code: DraftReleaseRefusalCode | "OverridesMoveDefinition";
    };

export function parkedOverridesDefinitionDigest(
  ticket: ParkedTicketResolution,
  overrides: ConfigurationOverrides | undefined,
):
  | { readonly resolved: "Resolved"; readonly digest: string }
  | {
      readonly resolved: "Unready";
      readonly fault: ReleaseConfigurationFault;
    } {
  const readiness = draftReleaseReadiness(
    ticket.configuration,
    ticket.brief,
    ticket.configurationRepository,
    overrides,
    ticket.selection,
    ticket.authoring.prog,
  );
  if (readiness.readiness === "Incomplete")
    return { resolved: "Unready", fault: readiness.fault };
  return {
    resolved: "Resolved",
    digest: materialDigest(
      ticketDefinitionMaterial({
        authoring: ticket.authoring,
        ticket: readiness.ticket,
        ...(ticket.brief === undefined ? {} : { brief: ticket.brief }),
      }),
    ),
  };
}

export function parkedOverridesVerdict(
  ticket: ParkedTicketResolution,
  held: ConfigurationOverrides | undefined,
  offered: ConfigurationOverrides,
): ParkedOverridesVerdict {
  const moved = parkedOverridesDefinitionDigest(ticket, offered);
  if (moved.resolved === "Unready")
    return { verdict: "Refused", code: draftReleaseRefusalCode(moved.fault) };
  const kept = parkedOverridesDefinitionDigest(ticket, held);
  return kept.resolved === "Resolved" && kept.digest === moved.digest
    ? { verdict: "Admitted" }
    : { verdict: "Refused", code: "OverridesMoveDefinition" };
}
