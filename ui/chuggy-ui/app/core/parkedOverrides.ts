import {
  configurationOverridesSchema,
  parkedTicketOverrideFields,
} from "../../../../src/contract/configurationOverrides.ts";
import type { ConfigurationOverrides } from "../../../../src/contract/configurationOverrides.ts";
import type { PublicMutation } from "../../../../src/contract/requests.ts";
import type {
  NativeActionResponse,
  TicketResponse,
} from "../../../../src/contract/responses.ts";

import { operationAbandonWords, operationRefusalLabel } from "./codeLabels.ts";
import { configurationCatalogOf } from "./configurationCatalog.ts";
import type { OperationStep } from "./operationFollow.ts";
import { projectAbilityRefused } from "./projectAbilities.ts";
import type { ProjectAbilities } from "./projectAbilities.ts";
import { overridesHeldOf, overridesNestedOf } from "./ticketOverrides.ts";
import type { CreationOverrides, OverrideField } from "./ticketOverrides.ts";
import type { CopyText } from "./copy.ts";

export const parkedOverrideFields: readonly OverrideField[] =
  parkedTicketOverrideFields;

function parkedOverrideFieldDrawn(field: string): boolean {
  return parkedOverrideFields.some((drawn) => drawn === field);
}

export function parkedOverridesFence(
  ticket: TicketResponse,
  open: readonly NativeActionResponse[] | undefined,
): NativeActionResponse | undefined {
  if (ticket.phase !== "Escalated" || ticket.escalation === undefined)
    return undefined;
  if (ticket.escalation.kind === "FinalizationUnavailableEscalated")
    return undefined;
  return open?.find(
    (action) =>
      action.kind === "TicketEscalation" && action.admits.includes("Resume"),
  );
}

export function parkedSetupOverridable(
  fence: NativeActionResponse | undefined,
  canonical: string | undefined,
  abilities: ProjectAbilities,
): boolean {
  return (
    fence !== undefined &&
    canonical !== undefined &&
    configurationCatalogOf(canonical) === undefined &&
    !projectAbilityRefused(abilities, "overrideTicketConfig")
  );
}

export function parkedOverridesHeld(
  overrides: ConfigurationOverrides | undefined,
): CreationOverrides {
  return Object.fromEntries(
    Object.entries(overridesHeldOf(overrides)).filter(([field]) =>
      parkedOverrideFieldDrawn(field),
    ),
  );
}

export interface ParkedOverridesTyped {
  readonly action: string;
  readonly overrides: CreationOverrides;
}

export function parkedOverridesShown(
  typed: ParkedOverridesTyped | undefined,
  fence: NativeActionResponse,
  overrides: ConfigurationOverrides | undefined,
): CreationOverrides {
  return typed?.action === fence.action
    ? typed.overrides
    : parkedOverridesHeld(overrides);
}

function parkedOverridesSame(
  left: CreationOverrides,
  right: CreationOverrides,
): boolean {
  return parkedOverrideFields.every(
    (field) => JSON.stringify(left[field]) === JSON.stringify(right[field]),
  );
}

export function parkedOverridesUnsaved(
  typed: ParkedOverridesTyped | undefined,
  fence: NativeActionResponse | undefined,
  overrides: ConfigurationOverrides | undefined,
): boolean {
  return (
    fence !== undefined &&
    typed?.action === fence.action &&
    !parkedOverridesSame(typed.overrides, parkedOverridesHeld(overrides))
  );
}

export type ParkedOverridesChange =
  | { readonly change: "Mutation"; readonly mutation: PublicMutation }
  | { readonly change: "Invalid" };

export function parkedOverridesChange(
  ticket: TicketResponse,
  fence: NativeActionResponse,
  shown: CreationOverrides,
): ParkedOverridesChange {
  const kept = Object.fromEntries(
    Object.entries(overridesHeldOf(ticket.overrides)).filter(
      ([field]) => !parkedOverrideFieldDrawn(field),
    ),
  );
  const parsed = configurationOverridesSchema.safeParse(
    overridesNestedOf({ ...kept, ...shown }) ?? {},
  );
  if (!parsed.success) return { change: "Invalid" };
  return {
    change: "Mutation",
    mutation: {
      mutation: "ChangeTicketOverrides",
      ticket: ticket.ticket,
      action: fence.action,
      authorizingSequence: fence.authorizingSequence,
      overrides: parsed.data,
    },
  };
}

export function parkedOverridesRefusal(
  step: OperationStep,
  text: CopyText,
): string | undefined {
  if (step.step === "Abandoned")
    return text({
      id: "ticket-overrides-not-saved-because",
      args: { reason: operationAbandonWords(step.cause).word },
    });
  if (step.step !== "Settled")
    return text({ id: "ticket-overrides-not-saved" });
  if (step.refusal !== undefined)
    return text({
      id: "ticket-overrides-not-saved-because",
      args: { reason: operationRefusalLabel(step.refusal.type) },
    });
  return step.state === "Answered"
    ? undefined
    : text({ id: "ticket-overrides-not-saved" });
}
