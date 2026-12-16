import { z } from "zod";

export const checkOutputName = "check-output";

export const checkOutputPath = ".chuggy/check-output.json";

const checkOutputExitedSchema = z.strictObject({
  command: z.string(),
  exitStatus: z.number().int(),
  truncated: z.boolean(),
  output: z.string(),
});

const checkOutputSignalledSchema = z.strictObject({
  command: z.string(),
  exitStatus: z.null(),
  signal: z.string().min(1),
  truncated: z.boolean(),
  output: z.string(),
});

export const checkOutputSchema = z.strictObject({
  checks: z.array(
    z.union([checkOutputExitedSchema, checkOutputSignalledSchema]),
  ),
});
export type CheckOutput = z.infer<typeof checkOutputSchema>;
export type CheckOutputEntry = CheckOutput["checks"][number];
