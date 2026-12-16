import type { z } from "zod";

import {
  connectorKinds,
  connectorNameCharsMax,
  connectorNameSchema,
  connectorSettingsSchemas,
  connectorsProjectMax,
  isConnectorName,
} from "../../../../src/contract/connectors.ts";
import type { ConnectorKind } from "../../../../src/contract/connectors.ts";
import {
  connectorLimitReachedCode,
  connectorStaleCode,
  connectorStaleResponseSchema,
  connectorWriteRequestSchema,
} from "../../../../src/contract/connectorAdministration.ts";
import type {
  ConnectorChangeResponse,
  ConnectorStandingResponse,
  ConnectorWriteRequest,
} from "../../../../src/contract/connectorAdministration.ts";
import { errorEnvelopeSchema } from "../../../../src/contract/http.ts";

import type { ApiFailure } from "./apiRequest.ts";
import type { Copy, CopyOrData } from "./copy.ts";
import { failureWords } from "./failureWords.ts";

export interface ConnectorTextField {
  readonly control: "Text";
  readonly label: Copy;
  readonly fault: Copy;
}

export interface ConnectorSwitchField {
  readonly control: "Switch";
  readonly label: Copy;
  readonly about: Copy;
  readonly cost: Copy;
}

export type ConnectorField = ConnectorTextField | ConnectorSwitchField;

type ConnectorSettingsOf<Kind extends ConnectorKind> = z.infer<
  (typeof connectorSettingsSchemas)[Kind]
>;

type ConnectorFieldOf<Value> = [NonNullable<Value>] extends [boolean]
  ? ConnectorSwitchField
  : ConnectorTextField;

type ConnectorFieldsOf<Kind extends ConnectorKind> = {
  readonly [Setting in keyof ConnectorSettingsOf<Kind>]-?: ConnectorFieldOf<
    ConnectorSettingsOf<Kind>[Setting]
  >;
};

const connectorIdentifierFault: Copy = { id: "connectors-fault-identifier" };

function connectorText(label: Copy, fault = connectorIdentifierFault) {
  return { control: "Text", label, fault } as const;
}

export const connectorFields: {
  readonly [Kind in ConnectorKind]: ConnectorFieldsOf<Kind>;
} = {
  Aws: {
    roleArn: connectorText(
      { id: "connectors-field-role-arn" },
      { id: "connectors-fault-role-arn" },
    ),
    sessionTags: {
      control: "Switch",
      label: { id: "connectors-field-session-tags" },
      about: { id: "connectors-session-tags-about" },
      cost: { id: "connectors-session-tags-cost" },
    },
  },
  Gcp: {
    projectNumber: connectorText(
      { id: "connectors-field-project-number" },
      { id: "connectors-fault-project-number" },
    ),
    pool: connectorText({ id: "connectors-field-pool" }),
    provider: connectorText({ id: "connectors-field-provider" }),
    serviceAccount: connectorText(
      { id: "connectors-field-service-account" },
      { id: "connectors-fault-email" },
    ),
  },
  Azure: {
    tenantId: connectorText({ id: "connectors-field-tenant-id" }),
    clientId: connectorText({ id: "connectors-field-client-id" }),
  },
  Anthropic: {
    organizationId: connectorText({ id: "connectors-field-organization-id" }),
    federationRuleId: connectorText({
      id: "connectors-field-federation-rule-id",
    }),
    serviceAccountId: connectorText({
      id: "connectors-field-service-account-id",
    }),
    workspaceId: connectorText({ id: "connectors-field-workspace-id" }),
  },
};

export function connectorKindLabel(kind: ConnectorKind): Copy {
  switch (kind) {
    case "Aws":
      return { id: "connectors-kind-aws" };
    case "Gcp":
      return { id: "connectors-kind-gcp" };
    case "Azure":
      return { id: "connectors-kind-azure" };
    case "Anthropic":
      return { id: "connectors-kind-anthropic" };
  }
}

export interface ConnectorFieldListed {
  readonly setting: string;
  readonly field: ConnectorField;
  readonly required: boolean;
}

function connectorSettingsRequired(kind: ConnectorKind): ReadonlySet<string> {
  const read = connectorSettingsSchemas[kind].safeParse({});
  if (read.success) return new Set();
  return new Set(
    read.error.issues.flatMap((issue) =>
      issue.path.length === 1 ? [String(issue.path[0])] : [],
    ),
  );
}

export function connectorFieldsOf(
  kind: ConnectorKind,
): readonly ConnectorFieldListed[] {
  const required = connectorSettingsRequired(kind);
  const fields: Readonly<Record<string, ConnectorField>> =
    connectorFields[kind];
  return Object.entries(fields).map(([setting, field]) => ({
    setting,
    field,
    required: required.has(setting),
  }));
}

export interface ConnectorDraft {
  readonly name: string;
  readonly kind: ConnectorKind;
  readonly texts: Readonly<Record<string, string>>;
  readonly switches: Readonly<Record<string, boolean>>;
  readonly revision: number | undefined;
}

export const connectorDraftBlank: ConnectorDraft = {
  name: "",
  kind: connectorKinds[0],
  texts: {},
  switches: {},
  revision: undefined,
};

export function connectorDraftOf(
  connector: ConnectorStandingResponse,
): ConnectorDraft {
  const texts: Record<string, string> = {};
  const switches: Record<string, boolean> = {};
  for (const [setting, value] of Object.entries(connector.settings))
    if (typeof value === "boolean") switches[setting] = value;
    else texts[setting] = value;
  return {
    name: connector.name,
    kind: connector.kind,
    texts,
    switches,
    revision: connector.revision,
  };
}

function connectorDraftSettings(
  draft: ConnectorDraft,
): Record<string, string | true> {
  const settings: Record<string, string | true> = {};
  for (const { setting, field } of connectorFieldsOf(draft.kind)) {
    if (field.control === "Switch") {
      if (draft.switches[setting] === true) settings[setting] = true;
      continue;
    }
    const typed = (draft.texts[setting] ?? "").trim();
    if (typed !== "") settings[setting] = typed;
  }
  return settings;
}

function connectorDraftBody(draft: ConnectorDraft): unknown {
  return {
    kind: draft.kind,
    settings: connectorDraftSettings(draft),
    ...(draft.revision === undefined
      ? {}
      : { expectedRevision: draft.revision }),
  };
}

export function connectorDraftName(draft: ConnectorDraft): string {
  return draft.name.trim();
}

export function connectorWriteOf(
  draft: ConnectorDraft,
): ConnectorWriteRequest | undefined {
  if (!isConnectorName(connectorDraftName(draft))) return undefined;
  const read = connectorWriteRequestSchema.safeParse(connectorDraftBody(draft));
  return read.success ? read.data : undefined;
}

export interface ConnectorFaults {
  readonly name: Copy | undefined;
  readonly settings: Readonly<Record<string, Copy>>;
  readonly form: Copy | undefined;
}

export const connectorFaultsNone: ConnectorFaults = {
  name: undefined,
  settings: {},
  form: undefined,
};

const connectorNameFault: Copy = {
  id: "connectors-fault-name",
  args: { chars: connectorNameCharsMax },
};

function connectorSettingFault(
  kind: ConnectorKind,
  setting: string,
): Copy | undefined {
  const fields: Readonly<Record<string, ConnectorField | undefined>> =
    connectorFields[kind];
  const field = fields[setting];
  return field?.control === "Text" ? field.fault : undefined;
}

export function connectorDraftFaults(draft: ConnectorDraft): ConnectorFaults {
  const name = connectorDraftName(draft);
  const settings: Record<string, Copy> = {};
  const read = connectorWriteRequestSchema.safeParse(connectorDraftBody(draft));
  if (!read.success)
    for (const issue of read.error.issues) {
      const [at, setting] = issue.path;
      if (at !== "settings" || typeof setting !== "string") continue;
      if ((draft.texts[setting] ?? "").trim() === "") continue;
      const fault = connectorSettingFault(draft.kind, setting);
      if (fault !== undefined) settings[setting] = fault;
    }
  return {
    name: name === "" || isConnectorName(name) ? undefined : connectorNameFault,
    settings,
    form: undefined,
  };
}

const connectorNameRefusedLine =
  connectorNameSchema.safeParse("").error?.issues[0]?.message;

function connectorShapeFaults(
  body: unknown,
  kind: ConnectorKind,
): ConnectorFaults {
  const read = errorEnvelopeSchema.safeParse(body);
  const lines = read.success ? read.data.error.message.split("\n") : [];
  const settings: Record<string, Copy> = {};
  let name: Copy | undefined;
  let form: Copy | undefined;
  for (const line of lines) {
    const setting = /^settings\.([A-Za-z]+): /u.exec(line)?.[1];
    const fault =
      setting === undefined ? undefined : connectorSettingFault(kind, setting);
    if (setting !== undefined && fault !== undefined) settings[setting] = fault;
    else if (line === connectorNameRefusedLine) name = connectorNameFault;
    else form = { id: "connectors-refused-shape" };
  }
  if (name === undefined && form === undefined && lines.length === 0)
    form = { id: "connectors-refused-shape" };
  return { name, settings, form };
}

export function connectorWriteRefusedAs(
  failure: ApiFailure,
): "Stale" | "Limit" | "Shape" | "Other" {
  if (failure.outcome === "Conflict" && failure.code === connectorStaleCode)
    return "Stale";
  if (
    failure.outcome === "Conflict" &&
    failure.code === connectorLimitReachedCode
  )
    return "Limit";
  if (failure.outcome === "Rejected" && failure.code === "InvalidRequest")
    return "Shape";
  return "Other";
}

export type ConnectorWriteRefusal =
  | { readonly refusal: "Stale"; readonly standing: number | undefined }
  | { readonly refusal: "Faults"; readonly faults: ConnectorFaults }
  | { readonly refusal: "Other" };

export function connectorWriteRefusal(
  failure: ApiFailure,
  sent: { readonly name: string; readonly kind: ConnectorKind },
  adding: boolean,
): ConnectorWriteRefusal {
  switch (connectorWriteRefusedAs(failure)) {
    case "Stale": {
      if (adding)
        return {
          refusal: "Faults",
          faults: {
            ...connectorFaultsNone,
            name: { id: "connectors-refused-taken", args: { name: sent.name } },
          },
        };
      const read = connectorStaleResponseSchema.safeParse(
        failure.outcome === "Conflict" ? failure.body : undefined,
      );
      return {
        refusal: "Stale",
        standing: read.success ? read.data.standing : undefined,
      };
    }
    case "Limit":
      return {
        refusal: "Faults",
        faults: {
          ...connectorFaultsNone,
          name: {
            id: "connectors-refused-limit",
            args: { count: connectorsProjectMax },
          },
        },
      };
    case "Shape":
      return {
        refusal: "Faults",
        faults: connectorShapeFaults(
          failure.outcome === "Rejected" ? failure.body : undefined,
          sent.kind,
        ),
      };
    case "Other":
      return { refusal: "Other" };
  }
}

export function connectorWriteRefusedLine(
  failure: ApiFailure,
  adding: boolean,
): Copy {
  switch (connectorWriteRefusedAs(failure)) {
    case "Stale":
      return adding
        ? { id: "connectors-refused-fields" }
        : { id: "connectors-refused-stale" };
    case "Limit":
    case "Shape":
      return { id: "connectors-refused-fields" };
    case "Other":
      return failureWords(failure).word;
  }
}

export function connectorRemovalGone(failure: ApiFailure): boolean {
  return failure.outcome === "Absent";
}

export function connectorRemovalRefusal(failure: ApiFailure): Copy {
  if (failure.outcome === "Conflict" && failure.code === connectorStaleCode)
    return { id: "connectors-refused-stale-removal" };
  return failureWords(failure).word;
}

export interface ConnectorSettingShown {
  readonly setting: string;
  readonly label: Copy;
  readonly value: CopyOrData | undefined;
}

export function connectorSettingsShown(connector: {
  readonly kind: ConnectorKind;
  readonly settings: Readonly<Record<string, string | boolean>>;
}): readonly ConnectorSettingShown[] {
  return connectorFieldsOf(connector.kind).map(({ setting, field }) => {
    const value = connector.settings[setting];
    if (field.control === "Switch")
      return {
        setting,
        label: field.label,
        value:
          value === true
            ? { id: "connectors-switch-on" }
            : { id: "connectors-switch-off" },
      };
    return {
      setting,
      label: field.label,
      value: typeof value === "string" ? value : undefined,
    };
  });
}

export function connectorChangeLine(change: ConnectorChangeResponse): Copy {
  const args = { name: change.name };
  switch (change.action) {
    case "Created":
      return { id: "connectors-history-created", args };
    case "Changed":
      return { id: "connectors-history-changed", args };
    case "Removed":
      return { id: "connectors-history-removed", args };
  }
}
