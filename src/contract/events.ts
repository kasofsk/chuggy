import { z } from "zod";

import {
  changeResourceSchema,
  countSchema,
  partitionSchema,
  sessionIdentityCharsMax,
  sessionKindCharsMax,
  sessionStoreBatchesMax,
  sessionStoreStreamCharsMax,
} from "./http.ts";
import { sessionStates } from "./rosters.ts";
import {
  configurationResponseSchema,
  draftResponseSchema,
  executionSummarySchema,
  operationResponseSchema,
  ticketNativeActionsResponseSchema,
  ticketResponseSchema,
} from "./responses.ts";

export const projectStreamVersion = 1;

export const projectChangeKinds = [
  "Operation",
  "Ticket",
  "Draft",
  "Configuration",
  "Project",
  "Execution",
  "NativeAction",
  "Session",
] as const;
export type ProjectChangeKind = (typeof projectChangeKinds)[number];

export const projectStreamControlEvents = ["ready", "reset", "source"] as const;
export type ProjectStreamControlEvent =
  (typeof projectStreamControlEvents)[number];

export const projectSourceStates = ["live", "degraded"] as const;
export type ProjectSourceState = (typeof projectSourceStates)[number];

const versionSchema = z.literal(projectStreamVersion);

export const projectChangeRepresentationSchemas = {
  Operation: operationResponseSchema,
  Ticket: ticketResponseSchema,
  Draft: draftResponseSchema,
  Configuration: configurationResponseSchema,
  Project: partitionSchema,
  Execution: executionSummarySchema,
  NativeAction: ticketNativeActionsResponseSchema,
  Session: z.null(),
} as const satisfies Record<ProjectChangeKind, z.ZodType>;

export type ProjectChangeRepresentation<Kind extends ProjectChangeKind> =
  z.infer<(typeof projectChangeRepresentationSchemas)[Kind]>;

const sessionResourceIdentitySchema = z
  .string()
  .min(1)
  .max(sessionIdentityCharsMax);

export const sessionChangeResourceSchema = z.union([
  z.strictObject({
    session: sessionResourceIdentitySchema,
    kind: z.string().min(1).max(sessionKindCharsMax),
    turn: sessionResourceIdentitySchema,
  }),
  z.strictObject({
    session: sessionResourceIdentitySchema,
    kind: z.string().min(1).max(sessionKindCharsMax),
    stream: z.string().min(1).max(sessionStoreStreamCharsMax),
    batch: countSchema.max(sessionStoreBatchesMax),
  }),
  z.strictObject({
    session: sessionResourceIdentitySchema,
    kind: z.string().min(1).max(sessionKindCharsMax),
    state: z.enum(sessionStates),
  }),
]);

export type SessionChangeResource = z.infer<typeof sessionChangeResourceSchema>;

const changeDataSchema = <Representation extends z.ZodType>(
  representation: Representation,
) =>
  z.strictObject({
    version: versionSchema,
    resource: changeResourceSchema,
    representation: representation.nullable(),
  });

export const projectChangeDataSchemas = {
  Operation: changeDataSchema(projectChangeRepresentationSchemas.Operation),
  Ticket: changeDataSchema(projectChangeRepresentationSchemas.Ticket),
  Draft: changeDataSchema(projectChangeRepresentationSchemas.Draft),
  Configuration: changeDataSchema(
    projectChangeRepresentationSchemas.Configuration,
  ),
  Project: changeDataSchema(projectChangeRepresentationSchemas.Project),
  Execution: changeDataSchema(projectChangeRepresentationSchemas.Execution),
  NativeAction: changeDataSchema(
    projectChangeRepresentationSchemas.NativeAction,
  ),
  Session: changeDataSchema(projectChangeRepresentationSchemas.Session),
} as const;

export type ProjectChangeData<Kind extends ProjectChangeKind> = z.infer<
  (typeof projectChangeDataSchemas)[Kind]
>;

export const projectReadyDataSchema = z.strictObject({
  version: versionSchema,
});
export type ProjectReadyData = z.infer<typeof projectReadyDataSchema>;

export const projectResetDataSchema = z.strictObject({
  version: versionSchema,
});
export type ProjectResetData = z.infer<typeof projectResetDataSchema>;

export const projectSourceDataSchema = z.strictObject({
  version: versionSchema,
  state: z.enum(projectSourceStates),
});
export type ProjectSourceData = z.infer<typeof projectSourceDataSchema>;

export type ProjectChangeEvent = {
  [Kind in ProjectChangeKind]: {
    readonly event: Kind;
    readonly sequence: number;
    readonly data: ProjectChangeData<Kind>;
  };
}[ProjectChangeKind];

export type ProjectStreamEvent =
  | ProjectChangeEvent
  | {
      readonly event: "ready";
      readonly sequence?: number;
      readonly data: ProjectReadyData;
    }
  | {
      readonly event: "reset";
      readonly sequence?: number;
      readonly data: ProjectResetData;
    }
  | { readonly event: "source"; readonly data: ProjectSourceData };

export interface ProjectStreamFrame {
  readonly event: string;
  readonly id?: string | undefined;
  readonly data: unknown;
}

const sequenceSchema = z
  .string()
  .regex(/^(?:0|[1-9][0-9]*)$/u)
  .transform(Number)
  .pipe(countSchema);

function projectChangeEvent(
  kind: ProjectChangeKind,
  frame: ProjectStreamFrame,
): ProjectChangeEvent {
  if (frame.id === undefined)
    throw new RangeError("a project change frame carries no sequence");
  const sequence = sequenceSchema.parse(frame.id);
  const body: unknown = frame.data;
  const schemas = projectChangeDataSchemas;
  switch (kind) {
    case "Operation":
      return { event: kind, sequence, data: schemas.Operation.parse(body) };
    case "Ticket":
      return { event: kind, sequence, data: schemas.Ticket.parse(body) };
    case "Draft":
      return { event: kind, sequence, data: schemas.Draft.parse(body) };
    case "Configuration":
      return { event: kind, sequence, data: schemas.Configuration.parse(body) };
    case "Project":
      return { event: kind, sequence, data: schemas.Project.parse(body) };
    case "Execution":
      return { event: kind, sequence, data: schemas.Execution.parse(body) };
    case "NativeAction":
      return { event: kind, sequence, data: schemas.NativeAction.parse(body) };
    case "Session":
      return { event: kind, sequence, data: schemas.Session.parse(body) };
  }
}

function projectControlSequence(frame: ProjectStreamFrame): {
  readonly sequence?: number;
} {
  return frame.id === undefined
    ? {}
    : { sequence: sequenceSchema.parse(frame.id) };
}

export function parseProjectStreamEvent(
  frame: ProjectStreamFrame,
): ProjectStreamEvent {
  switch (frame.event) {
    case "ready":
      return {
        event: "ready",
        ...projectControlSequence(frame),
        data: projectReadyDataSchema.parse(frame.data),
      };
    case "reset":
      return {
        event: "reset",
        ...projectControlSequence(frame),
        data: projectResetDataSchema.parse(frame.data),
      };
    case "source":
      return {
        event: "source",
        data: projectSourceDataSchema.parse(frame.data),
      };
    default: {
      const kind = projectChangeKinds.find((known) => known === frame.event);
      if (kind === undefined)
        throw new RangeError("a project stream frame names an unknown event");
      return projectChangeEvent(kind, frame);
    }
  }
}
