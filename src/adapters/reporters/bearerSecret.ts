import { createHash, timingSafeEqual } from "node:crypto";

import { actionReportDocumentSchema } from "../../contract/actionReport.ts";
import type {
  ActionReaderSchemePort,
  ActionReportRequest,
  ActionReportSaid,
  ActionReporterSchemePort,
} from "../../interpreter/actionReport.ts";
import { asGitObjectId } from "../../interpreter/finalizer.ts";
import { reporterSecretBytes } from "./secretFile.ts";

function bearerSecretPresented(
  headers: ActionReportRequest["headers"],
): string | undefined {
  const authorization = headers["authorization"];
  if (typeof authorization !== "string") return undefined;
  return /^Bearer ([^ ]+)$/iu.exec(authorization)?.[1];
}

function bearerSecretBlank(byte: number | undefined): boolean {
  return byte === 0x20 || byte === 0x09 || byte === 0x0d || byte === 0x0a;
}

function bearerSecretHeld(written: Buffer): Buffer {
  let start = 0;
  while (bearerSecretBlank(written[start])) start += 1;
  let end = written.length;
  while (bearerSecretBlank(written[end - 1])) end -= 1;
  return written.subarray(start, end);
}

function bearerSecretDigest(secret: Uint8Array): Buffer {
  return createHash("sha256").update(secret).digest();
}

function bearerSecretDocumentSaid(body: Uint8Array): ActionReportSaid {
  let decoded: unknown;
  try {
    decoded = JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(body),
    );
  } catch {
    return { said: "Refused" };
  }
  const parsed = actionReportDocumentSchema.safeParse(decoded);
  if (!parsed.success) return { said: "Refused" };
  const { commit, outcome, observedAt, detail, link } = parsed.data;
  return {
    said: "Report",
    report: {
      commit: asGitObjectId(commit),
      outcome,
      ...(observedAt === undefined
        ? {}
        : { observedAtMs: Date.parse(observedAt) }),
      ...(detail === undefined ? {} : { detail }),
      ...(link === undefined ? {} : { link }),
    },
  };
}

async function bearerSecretVerifies(
  secretFile: string,
  headers: ActionReportRequest["headers"],
): Promise<boolean> {
  const presented = bearerSecretPresented(headers);
  if (presented === undefined) return false;
  const written = await reporterSecretBytes(secretFile);
  if (written === undefined) return false;
  return timingSafeEqual(
    bearerSecretDigest(Buffer.from(presented, "latin1")),
    bearerSecretDigest(bearerSecretHeld(written)),
  );
}

export function bearerSecretReporters(): ActionReporterSchemePort {
  return {
    said: async (secretFile, request) =>
      (await bearerSecretVerifies(secretFile, request.headers))
        ? bearerSecretDocumentSaid(request.body)
        : undefined,
  };
}

export function bearerSecretReaders(): ActionReaderSchemePort {
  return { verifies: bearerSecretVerifies };
}
