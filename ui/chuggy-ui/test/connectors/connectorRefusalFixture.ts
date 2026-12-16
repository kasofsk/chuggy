import { connectorNameSchema } from "../../../../src/contract/connectors.ts";
import { connectorWriteRequestSchema } from "../../../../src/contract/connectorAdministration.ts";
import type { z } from "zod";

function connectorRefusalBody(issues: readonly z.core.$ZodIssue[]): unknown {
  return {
    error: {
      code: "InvalidRequest",
      message: issues
        .map((issue) => {
          const at = issue.path.join(".");
          return at.length === 0 ? issue.message : `${at}: ${issue.message}`;
        })
        .join("\n"),
    },
  };
}

export function connectorInvalidNameBody(name: string): unknown {
  const read = connectorNameSchema.safeParse(name);
  if (read.success) throw new Error(`${name} is a connector name`);
  return connectorRefusalBody(read.error.issues);
}

export function connectorInvalidSettingsBody(written: unknown): unknown {
  const read = connectorWriteRequestSchema.safeParse(written);
  if (read.success) throw new Error("the write is one the contract takes");
  return connectorRefusalBody(read.error.issues);
}
