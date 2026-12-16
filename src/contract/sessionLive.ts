import { z } from "zod";

import {
  isBoundedText,
  jsonTextBytes,
  sessionLiveBlockCharsMax,
  sessionLiveBlocksMax,
  sessionLiveMessageCharsMax,
  sessionLiveTextBytesMax,
  sessionTurnToolNameCharsMax,
} from "./http.ts";

export const sessionLiveBlockKinds = ["Text", "Thinking", "ToolUse"] as const;
export type SessionLiveBlockKind = (typeof sessionLiveBlockKinds)[number];

const sessionLiveMessageSchema = z
  .string()
  .refine((value) => isBoundedText(value, sessionLiveMessageCharsMax));

const sessionLiveIndexSchema = z
  .number()
  .int()
  .nonnegative()
  .lt(sessionLiveBlocksMax);

export function isSessionLiveText(text: string): boolean {
  return (
    isBoundedText(text, sessionLiveTextBytesMax) &&
    jsonTextBytes(text) <= sessionLiveTextBytesMax
  );
}

export const sessionLiveBlockSchema = z
  .strictObject({
    live: z.literal("Block"),
    message: sessionLiveMessageSchema,
    index: sessionLiveIndexSchema,
    kind: z.enum(sessionLiveBlockKinds),
    name: z
      .string()
      .refine((value) => isBoundedText(value, sessionTurnToolNameCharsMax))
      .optional(),
  })
  .refine((block) => (block.kind === "ToolUse") === (block.name !== undefined));

export const sessionLiveTextSchema = z
  .strictObject({
    live: z.literal("Text"),
    message: sessionLiveMessageSchema,
    index: sessionLiveIndexSchema,
    offset: z.number().int().nonnegative().max(sessionLiveBlockCharsMax),
    text: z.string().refine((value) => isSessionLiveText(value)),
  })
  .refine(
    (event) => event.offset + event.text.length <= sessionLiveBlockCharsMax,
  );

export const sessionLiveEndSchema = z.strictObject({
  live: z.literal("End"),
});

export const sessionLiveEventSchema = z.union([
  sessionLiveBlockSchema,
  sessionLiveTextSchema,
  sessionLiveEndSchema,
]);
export type SessionLiveEvent = z.infer<typeof sessionLiveEventSchema>;
