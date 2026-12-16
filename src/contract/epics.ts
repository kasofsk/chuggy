import { z } from "zod";

import { fieldsOnly } from "./fields.ts";
import { isBoundedText, ticketSearchCharsMax } from "./http.ts";

export const epicTitleCharsMax = 200;
export const epicSummaryCharsMax = 600;
export const epicContentBytesMax = 65_536;
export const epicTicketsMax = 100;

export const epicVisibilitySchema = z.enum(["Active", "Archived"]);
export type EpicVisibility = z.infer<typeof epicVisibilitySchema>;

const epicPositiveSchema = z.number().int().min(1).safe();

export const epicTicketsSchema = z
  .array(epicPositiveSchema)
  .transform((tickets) =>
    [...new Set(tickets)].sort((left, right) => left - right),
  );

const epicSummarySchema = z
  .string()
  .optional()
  .transform((summary) =>
    summary === undefined || summary.trim() === "" ? undefined : summary,
  );

const epicContentShape = z.strictObject({
  title: z.string(),
  summary: epicSummarySchema,
  description: z.string(),
  visibility: epicVisibilitySchema,
  tickets: epicTicketsSchema,
});

export interface EpicContent {
  readonly title: string;
  readonly summary?: string;
  readonly description: string;
  readonly visibility: EpicVisibility;
  readonly tickets: readonly number[];
}

export const epicContentSchema = epicContentShape.transform(
  ({ summary, ...rest }): EpicContent =>
    summary === undefined ? rest : { ...rest, summary },
);

export const epicCreateRequestSchema = z.strictObject({
  kind: z.literal("Create"),
  content: epicContentSchema,
});

export const epicReviseRequestSchema = z.strictObject({
  kind: z.literal("Revise"),
  epic: epicPositiveSchema,
  expected: epicPositiveSchema,
  content: epicContentSchema,
});

export const epicWriteRequestSchema = z.discriminatedUnion("kind", [
  epicCreateRequestSchema,
  epicReviseRequestSchema,
]);
export type EpicWriteRequest = z.infer<typeof epicWriteRequestSchema>;

export const epicPageLimitMax = 50;
export const epicPageLimitDefault = 20;

export const epicListVisibilities = ["Active", "Archived", "All"] as const;
export const epicListSorts = ["newest", "oldest", "title"] as const;

function epicQueryInteger(minimum: number, maximum?: number) {
  return z
    .string()
    .regex(/^(?:0|[1-9][0-9]*)$/u)
    .transform(Number)
    .pipe(
      z
        .number()
        .int()
        .safe()
        .min(minimum)
        .max(maximum ?? Number.MAX_SAFE_INTEGER),
    );
}

const epicPageShape = {
  after: epicQueryInteger(0).optional(),
  limit: epicQueryInteger(1, epicPageLimitMax).default(epicPageLimitDefault),
};

function epicQuery<Shape extends z.ZodRawShape>(shape: Shape) {
  return z.preprocess(
    (value) => fieldsOnly(value, Object.keys(shape)),
    z.strictObject(shape),
  );
}

export const epicListQuerySchema = epicQuery({
  search: z
    .string()
    .refine((search) => isBoundedText(search, ticketSearchCharsMax))
    .optional(),
  visibility: z.enum(epicListVisibilities).optional(),
  ticket: epicQueryInteger(1).optional(),
  sort: z.enum(epicListSorts).optional(),
  ...epicPageShape,
});
export type EpicListQuery = z.infer<typeof epicListQuerySchema>;

export const epicRevisionFields = [
  "title",
  "summary",
  "description",
  "visibility",
] as const;
export type EpicRevisionField = (typeof epicRevisionFields)[number];

export const epicHistoryQuerySchema = epicQuery(epicPageShape);
export type EpicHistoryQuery = z.infer<typeof epicHistoryQuerySchema>;

export function epicWriteRequestParse(body: unknown): EpicWriteRequest {
  return epicWriteRequestSchema.parse(body);
}

export function epicListQueryParse(query: unknown): EpicListQuery {
  return epicListQuerySchema.parse(query);
}

export function epicHistoryQueryParse(query: unknown): EpicHistoryQuery {
  return epicHistoryQuerySchema.parse(query);
}

export const epicWriteEnvelopeBytesMax = 1_024;

export const epicWriteBodyBytesMax =
  epicContentBytesMax + epicWriteEnvelopeBytesMax;
