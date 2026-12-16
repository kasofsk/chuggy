import { z } from "zod";

import { textUtf8Bytes } from "./http.ts";
import { sessionEndedSchema } from "./sessionPlane.ts";
import { threadTicketWakeSettings } from "./threadWake.ts";
import { workerContractVersionOf } from "./workerContract.ts";
import {
  workerPoolAssignmentIdentitySchema,
  workerPoolSessionCapabilitiesSchema,
  workerPoolThreadClosedSchema,
} from "./workerPool.ts";
import { poolEnvelopeSchema } from "./workerTask.ts";

export const chatProtocolVersion = 4;

export const chatProtocolFrameBytesMax = 16_384;

export const chatHostSessionEnvelopeSchema = z.strictObject({
  ...poolEnvelopeSchema.omit({ workspace: true }).shape,
  timeoutSecsMax: poolEnvelopeSchema.shape.timeoutSecsMax.exactOptional(),
});

export const chatHostCredentialSchema = z.strictObject({
  agent: z.enum(["Claude", "Codex"]),
  type: z.enum(["OAuth", "ApiKey", "Bedrock", "Vertex", "Foundry"]),
  name: z.string().regex(/^[A-Za-z0-9_-]{1,64}$/u),
});

export const chatHostSettingsSchema = z.strictObject({
  sessionCapabilities: workerPoolSessionCapabilitiesSchema.exactOptional(),
  ticketWakes: z.enum(threadTicketWakeSettings).exactOptional(),
});

export const chatHostStartSchema = z.strictObject({
  frame: z.literal("Start"),
  assignment: workerPoolAssignmentIdentitySchema,
  envelope: chatHostSessionEnvelopeSchema,
  credential: chatHostCredentialSchema.exactOptional(),
  thread: workerPoolThreadClosedSchema.exactOptional(),
});

export const chatHostStopSchema = z.strictObject({
  frame: z.literal("Stop"),
  assignment: workerPoolAssignmentIdentitySchema,
});

export const chatHostDrainSchema = z.strictObject({
  frame: z.literal("Drain"),
});

export const chatHostForgetSchema = z.strictObject({
  frame: z.literal("Forget"),
  thread: workerPoolThreadClosedSchema,
});

export const chatHostFrameSchema = z.discriminatedUnion("frame", [
  chatHostStartSchema,
  chatHostStopSchema,
  chatHostDrainSchema,
  chatHostForgetSchema,
]);

export const chatSupervisorReadySchema = z.object({
  frame: z.literal("Ready"),
  protocols: z.array(z.number().int().positive().safe()).min(1),
  sessionsMax: z.number().int().positive().safe(),
  contractRelease: z
    .string()
    .refine((release) => workerContractVersionOf(release) !== undefined),
});

export const chatSupervisorStartedSchema = z.strictObject({
  frame: z.literal("Started"),
  assignment: workerPoolAssignmentIdentitySchema,
});

export const chatSupervisorRefusals = [
  "Full",
  "Draining",
  "Duplicate",
  "Unprepared",
  "Stopped",
] as const;
export type ChatSupervisorRefusal = (typeof chatSupervisorRefusals)[number];

export const chatSupervisorRefusedSchema = z.strictObject({
  frame: z.literal("Refused"),
  assignment: workerPoolAssignmentIdentitySchema,
  reason: z.enum(chatSupervisorRefusals),
});

export const chatSupervisorEndedSchema = z.strictObject({
  frame: z.literal("Ended"),
  assignment: workerPoolAssignmentIdentitySchema,
  phase: sessionEndedSchema.shape.phase,
});

export const chatSupervisorDrainedSchema = z.strictObject({
  frame: z.literal("Drained"),
});

export const chatSupervisorForgottenSchema = z.strictObject({
  frame: z.literal("Forgotten"),
  thread: workerPoolThreadClosedSchema,
});

export const chatSupervisorFrameSchema = z.discriminatedUnion("frame", [
  chatSupervisorReadySchema,
  chatSupervisorStartedSchema,
  chatSupervisorRefusedSchema,
  chatSupervisorEndedSchema,
  chatSupervisorDrainedSchema,
  chatSupervisorForgottenSchema,
]);

export type ChatHostSessionEnvelope = z.infer<
  typeof chatHostSessionEnvelopeSchema
>;
export type ChatHostCredential = z.infer<typeof chatHostCredentialSchema>;
export type ChatHostSettings = z.infer<typeof chatHostSettingsSchema>;
export type ChatHostFrame = z.infer<typeof chatHostFrameSchema>;
export type ChatSupervisorReady = z.infer<typeof chatSupervisorReadySchema>;
export type ChatSupervisorFrame = z.infer<typeof chatSupervisorFrameSchema>;

export function chatProtocolSpoken(ready: ChatSupervisorReady): boolean {
  return ready.protocols.includes(chatProtocolVersion);
}

function chatProtocolLineBounded(line: string): string {
  if (textUtf8Bytes(line) > chatProtocolFrameBytesMax)
    throw new RangeError("a chat frame is longer than its bound");
  return line;
}

function chatProtocolLineJson(line: string): unknown {
  const bounded = chatProtocolLineBounded(line);
  try {
    return JSON.parse(bounded) as unknown;
  } catch {
    throw new SyntaxError("a chat frame is not JSON");
  }
}

export function parseChatHostFrame(line: string): ChatHostFrame {
  return chatHostFrameSchema.parse(chatProtocolLineJson(line));
}

export function parseChatSupervisorFrame(line: string): ChatSupervisorFrame {
  return chatSupervisorFrameSchema.parse(chatProtocolLineJson(line));
}

export function chatProtocolLine(
  frame: ChatHostFrame | ChatSupervisorFrame,
): string {
  return `${chatProtocolLineBounded(JSON.stringify(frame))}\n`;
}
