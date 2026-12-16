import { z } from "zod";

import { actionDocumentSchema } from "../contract/actionDocument.ts";
import type { ActionReportDocument } from "../contract/actionReport.ts";
import {
  isBoundedText,
  nativeHttpPathSegmentCharsMax,
} from "../contract/http.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { GitObjectId } from "./finalizer.ts";
import { asProjectId, asTenantId, type Partition } from "./projectStore.ts";
import type { RepositoryActionId } from "./repositoryAction.ts";
import { repositoryDeclarationsMax } from "../contract/repositoryDeclaration.ts";

declare const actionReporterNameBrand: unique symbol;

export type ActionReporterName = string & {
  readonly [actionReporterNameBrand]: true;
};

export const allActionReporterSchemes = [
  "BearerSecret",
  "FluxSignature",
] as const;
export type ActionReporterScheme = (typeof allActionReporterSchemes)[number];

export const actionReportersMax = 64;

export const actionReporterActionsMax = repositoryDeclarationsMax;

export const actionReporterNameCharsMax = 128;

export const actionReporterSecretFileCharsMax = 4_096;

export interface ActionReporterClaims {
  readonly reporter: ActionReporterName;
  readonly partition: Partition;
  readonly actions: readonly RepositoryActionId[];
}

export interface ActionReporter {
  readonly claims: ActionReporterClaims;
  readonly scheme: ActionReporterScheme;
  readonly secretFile: string;
}

export type ActionReporterRosterRead =
  | { readonly read: "Roster"; readonly reporters: readonly ActionReporter[] }
  | { readonly read: "Refused"; readonly why: string };

function actionReporterRosterText(charsMax: number) {
  return z.string().refine((value) => isBoundedText(value, charsMax));
}

const actionReporterRosterSchema = z
  .array(
    z.strictObject({
      reporter: actionReporterRosterText(actionReporterNameCharsMax),
      scheme: z.enum(allActionReporterSchemes),
      secretFile: actionReporterRosterText(actionReporterSecretFileCharsMax),
      tenant: actionReporterRosterText(nativeHttpPathSegmentCharsMax),
      project: actionReporterRosterText(nativeHttpPathSegmentCharsMax),
      actions: z
        .array(actionDocumentSchema.shape.action)
        .max(actionReporterActionsMax),
    }),
  )
  .max(actionReportersMax);

function actionReporterRosterRefused(why: string): ActionReporterRosterRead {
  return { read: "Refused", why };
}

type ActionReporterRosterEntry = z.infer<
  typeof actionReporterRosterSchema
>[number];

function actionReporterKeyShared(signing: string, other: string): string {
  return `names the secret file of the FluxSignature reporter ${signing} for the reporter ${other} as well`;
}

function actionReporterRosterBroken(
  entries: readonly ActionReporterRosterEntry[],
): string | undefined {
  const reported = new Set<string>();
  const keyed = new Map<string, ActionReporterRosterEntry>();
  for (const entry of entries) {
    if (entry.scheme === "FluxSignature" && entry.actions.length !== 1)
      return `names the FluxSignature reporter ${entry.reporter} for other than one action`;
    for (const action of entry.actions) {
      const identity = JSON.stringify([entry.tenant, entry.project, action]);
      if (reported.has(identity))
        return `names the action ${action} of ${entry.tenant}/${entry.project} twice`;
      reported.add(identity);
    }
    const sharing = keyed.get(entry.secretFile);
    if (sharing === undefined) keyed.set(entry.secretFile, entry);
    else if (sharing.scheme === "FluxSignature")
      return actionReporterKeyShared(sharing.reporter, entry.reporter);
    else if (entry.scheme === "FluxSignature")
      return actionReporterKeyShared(entry.reporter, sharing.reporter);
  }
  return undefined;
}

export function actionReporterRoster(
  encoded: string,
): ActionReporterRosterRead {
  let decoded: unknown;
  try {
    decoded = JSON.parse(encoded);
  } catch {
    return actionReporterRosterRefused("is not JSON");
  }
  const parsed = actionReporterRosterSchema.safeParse(decoded);
  if (!parsed.success)
    return actionReporterRosterRefused(
      `is not a roster of reporters at ${JSON.stringify(parsed.error.issues[0]?.path ?? [])}`,
    );
  const broken = actionReporterRosterBroken(parsed.data);
  if (broken !== undefined) return actionReporterRosterRefused(broken);
  return {
    read: "Roster",
    reporters: parsed.data.map((entry) => ({
      claims: {
        reporter: entry.reporter as ActionReporterName,
        partition: {
          tenant: asTenantId(entry.tenant),
          project: asProjectId(entry.project),
        },
        actions: entry.actions.map((action) => action as RepositoryActionId),
      },
      scheme: entry.scheme,
      secretFile: entry.secretFile,
    })),
  };
}

export interface ActionReportRequest {
  readonly tenant: string;
  readonly project: string;
  readonly action: string;
  readonly headers: Readonly<
    Record<string, string | readonly string[] | undefined>
  >;
  readonly body: Uint8Array;
}

export type ActionReportOutcome = ActionReportDocument["outcome"];

export interface ActionReport {
  readonly commit: GitObjectId;
  readonly outcome: ActionReportOutcome;
  readonly observedAtMs?: number;
  readonly detail?: string;
  readonly link?: string;
}

export type ActionReportSaid =
  | { readonly said: "Report"; readonly report: ActionReport }
  | { readonly said: "Ignored" }
  | { readonly said: "Refused" };

export interface ActionReporterVerified {
  readonly claims: ActionReporterClaims;
  readonly said: ActionReportSaid;
}

export interface ActionReporterPort {
  verified(
    request: ActionReportRequest,
  ): Promise<ActionReporterVerified | undefined>;
}

export interface ActionReporterSchemePort {
  said(
    secretFile: string,
    request: ActionReportRequest,
  ): Promise<ActionReportSaid | undefined>;
}

export type ActionReporterSchemes = Readonly<
  Partial<Record<ActionReporterScheme, ActionReporterSchemePort>>
>;

export type ActionAddress = Pick<
  ActionReportRequest,
  "tenant" | "project" | "action"
>;

export function actionReportClaimed(
  claims: ActionReporterClaims,
  request: ActionAddress,
): RepositoryActionId | undefined {
  if (
    claims.partition.tenant !== request.tenant ||
    claims.partition.project !== request.project
  )
    return undefined;
  return claims.actions.find((action) => action === request.action);
}

function actionReporterNamed(
  reporters: readonly ActionReporter[],
  address: ActionAddress,
): ActionReporter | undefined {
  return reporters.find(
    ({ claims }) => actionReportClaimed(claims, address) !== undefined,
  );
}

export function rosterActionReporters(
  reporters: readonly ActionReporter[],
  schemes: ActionReporterSchemes,
): ActionReporterPort {
  return {
    verified: async (request) => {
      const reporter = actionReporterNamed(reporters, request);
      if (reporter === undefined) return undefined;
      const said = await schemes[reporter.scheme]?.said(
        reporter.secretFile,
        request,
      );
      return said === undefined ? undefined : { claims: reporter.claims, said };
    },
  };
}

export type ActionReadRequest = Omit<ActionReportRequest, "body">;

export interface ActionReaderSchemePort {
  verifies(
    secretFile: string,
    headers: ActionReadRequest["headers"],
  ): Promise<boolean>;
}

export type ActionReaderSchemes = Readonly<
  Partial<Record<ActionReporterScheme, ActionReaderSchemePort>>
>;

export interface ActionReaderPort {
  verified(
    request: ActionReadRequest,
  ): Promise<ActionReporterClaims | undefined>;
}

export function rosterActionReaders(
  reporters: readonly ActionReporter[],
  schemes: ActionReaderSchemes,
): ActionReaderPort {
  return {
    verified: async (request) => {
      const reporter = actionReporterNamed(reporters, request);
      if (reporter === undefined) return undefined;
      const verifies = await schemes[reporter.scheme]?.verifies(
        reporter.secretFile,
        request.headers,
      );
      return verifies === true ? reporter.claims : undefined;
    },
  };
}

export interface ActionObservation {
  readonly partition: Partition;
  readonly action: RepositoryActionId;
  readonly reporter: ActionReporterName;
  readonly report: ActionReport;
}

export type ActionObservationRecorded = "Recorded" | "Repeated" | "Undeclared";

export interface ActionObservationStore {
  record(observation: ActionObservation): Promise<ActionObservationRecorded>;
}

export interface ActionReportPorts {
  readonly reporters: ActionReporterPort;
  readonly observations: ActionObservationStore;
}

export type ActionReported =
  | { readonly result: "Recorded" }
  | { readonly result: "Repeated" }
  | { readonly result: "Ignored" }
  | { readonly result: "NotFound" }
  | { readonly result: "Refused" }
  | { readonly result: "Unavailable" };

export interface ActionReports {
  report(request: ActionReportRequest): Promise<ActionReported>;
}

async function actionReportsRecorded(
  observations: ActionObservationStore,
  observation: ActionObservation,
): Promise<ActionReported> {
  let recorded: ActionObservationRecorded;
  try {
    recorded = await observations.record(observation);
  } catch {
    return { result: "Unavailable" };
  }
  switch (recorded) {
    case "Recorded":
    case "Repeated":
      return { result: recorded };
    case "Undeclared":
      return { result: "NotFound" };
    default:
      return assertNever(recorded);
  }
}

export function actionReports(ports: ActionReportPorts): ActionReports {
  return {
    report: async (request) => {
      const verified = await ports.reporters.verified(request);
      if (verified === undefined) return { result: "NotFound" };
      const action = actionReportClaimed(verified.claims, request);
      if (action === undefined) return { result: "NotFound" };
      const { said } = verified;
      switch (said.said) {
        case "Ignored":
        case "Refused":
          return { result: said.said };
        case "Report":
          return actionReportsRecorded(ports.observations, {
            partition: verified.claims.partition,
            action,
            reporter: verified.claims.reporter,
            report: said.report,
          });
        default:
          return assertNever(said);
      }
    },
  };
}
