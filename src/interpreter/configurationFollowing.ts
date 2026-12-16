import { releaseConfigurationVersion } from "../contract/configurationDocument.ts";
import type { ConfigurationOverrides } from "../contract/configurationOverrides.ts";
import {
  configurationFollowingOf,
  type ConfigurationSelection,
} from "../contract/configurationSelection.ts";
import type { TicketFollowing } from "../contract/responses.ts";
import { assertNever } from "../domain/assertNever.ts";
import {
  declaredConfigurationIsCatalog,
  draftInitializationProgram,
  draftReleaseReadiness,
  draftReleaseRefusalCode,
  releaseConfigurationReadiness,
  ticketConfigurationReadiness,
  ticketRunsLessThanPlanned,
  type CanonicalConfiguration,
  type ReleaseConfigurationFault,
  type TicketConfiguration,
} from "./authoring.ts";
import type { ReleaseAuthoringProgram } from "../contract/authoring.ts";
import type { RepositoryId } from "./finalizer.ts";
import { parkedOverridesDefinitionDigest } from "./parkedOverrides.ts";
import type { DraftBrief } from "./ticketBrief.ts";
import { materialDigest } from "./ticketDefinition.ts";

export interface ConfigurationFollowingTicket {
  readonly held: CanonicalConfiguration;
  readonly head: CanonicalConfiguration;
  readonly brief: DraftBrief | undefined;
  readonly overrides: ConfigurationOverrides | undefined;
  readonly selection: ConfigurationSelection | undefined;
  readonly program: ReleaseAuthoringProgram;
  readonly dependencies: ReadonlySet<number>;
  readonly repository: RepositoryId;
}

export type ConfigurationFollowingVerdict =
  | { readonly verdict: "Current" }
  | { readonly verdict: "Moves"; readonly program: ReleaseAuthoringProgram }
  | { readonly verdict: "Held"; readonly fault: ReleaseConfigurationFault }
  | { readonly verdict: "Trimmed" };

function configurationFollowingSurface(ticket: TicketConfiguration): string {
  return ticket.version === 1
    ? materialDigest({})
    : materialDigest({
        finalizer: ticket.selection.finalizer,
        stages: ticket.selection.plan.stages.map((stage) => stage.name),
        outputs: ticket.configuration.outputs,
      });
}

function configurationFollowingDigest(
  ticket: ConfigurationFollowingTicket,
  configuration: CanonicalConfiguration,
  program: ReleaseAuthoringProgram,
): ReturnType<typeof parkedOverridesDefinitionDigest> {
  return parkedOverridesDefinitionDigest(
    {
      configuration,
      configurationRepository: {
        from: "Imported",
        repository: ticket.repository,
      },
      authoring: { deps: ticket.dependencies, prog: program },
      brief: ticket.brief,
      selection: ticket.selection,
    },
    ticket.overrides,
  );
}

function configurationFollowingRunsLess(
  ticket: ConfigurationFollowingTicket,
  configuration: CanonicalConfiguration,
  resolved: TicketConfiguration,
  program: ReleaseAuthoringProgram,
): boolean {
  return ticketRunsLessThanPlanned(
    configuration,
    ticket.overrides,
    ticket.selection,
    resolved,
    program,
  );
}

export function configurationFollowingVerdict(
  ticket: ConfigurationFollowingTicket,
): ConfigurationFollowingVerdict {
  const held = ticketConfigurationReadiness(
    ticket.held,
    ticket.brief,
    ticket.overrides,
    ticket.selection,
  );
  if (held.readiness === "Incomplete")
    return { verdict: "Held", fault: held.fault };
  if (
    configurationFollowingRunsLess(
      ticket,
      ticket.held,
      held.ticket,
      ticket.program,
    )
  )
    return { verdict: "Trimmed" };
  if (!declaredConfigurationIsCatalog(JSON.parse(ticket.head)))
    return { verdict: "Held", fault: "SelectionUnsupported" };
  const selected = ticketConfigurationReadiness(
    ticket.head,
    ticket.brief,
    ticket.overrides,
    ticket.selection,
  );
  if (selected.readiness === "Incomplete")
    return { verdict: "Held", fault: selected.fault };
  if (selected.ticket.version !== 2)
    throw new RangeError(
      "configuration following: a catalog read as a document",
    );
  const program = draftInitializationProgram(undefined, selected.ticket);
  const head = draftReleaseReadiness(
    ticket.head,
    ticket.brief,
    { from: "Imported", repository: ticket.repository },
    ticket.overrides,
    ticket.selection,
    program,
  );
  if (head.readiness === "Incomplete")
    return { verdict: "Held", fault: head.fault };
  const kept = configurationFollowingDigest(
    ticket,
    ticket.held,
    ticket.program,
  );
  if (kept.resolved === "Unready")
    return { verdict: "Held", fault: kept.fault };
  const moved = configurationFollowingDigest(ticket, ticket.head, program);
  if (moved.resolved === "Unready")
    return { verdict: "Held", fault: moved.fault };
  if (
    kept.digest === moved.digest &&
    configurationFollowingSurface(held.ticket) ===
      configurationFollowingSurface(head.ticket)
  )
    return { verdict: "Current" };
  return configurationFollowingRunsLess(
    ticket,
    ticket.head,
    head.ticket,
    program,
  )
    ? { verdict: "Trimmed" }
    : { verdict: "Moves", program };
}

export function configurationFollowingRead(
  ticket: ConfigurationFollowingTicket,
  holdsHead: boolean,
): TicketFollowing | undefined {
  const declared = releaseConfigurationReadiness(ticket.held);
  const defaults =
    declared.readiness === "Ready" &&
    declared.configuration.version !== releaseConfigurationVersion
      ? declared.configuration.defaults
      : undefined;
  if (configurationFollowingOf(ticket.selection, defaults) !== "Latest")
    return undefined;
  if (holdsHead) return { verdict: "Current" };
  const followed = configurationFollowingVerdict(ticket);
  switch (followed.verdict) {
    case "Current":
    case "Trimmed":
      return { verdict: followed.verdict };
    case "Moves":
      return { verdict: "Moves" };
    case "Held":
      return { verdict: "Held", code: draftReleaseRefusalCode(followed.fault) };
    default:
      return assertNever(followed);
  }
}
