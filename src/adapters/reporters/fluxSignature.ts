import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import {
  actionReportDetailCharsMax,
  actionReportDocumentSchema,
  isActionReportLink,
} from "../../contract/actionReport.ts";
import type {
  ActionReportOutcome,
  ActionReportRequest,
  ActionReportSaid,
  ActionReporterSchemePort,
} from "../../interpreter/actionReport.ts";
import { asGitObjectId } from "../../interpreter/finalizer.ts";
import { reporterSecretBytes } from "./secretFile.ts";

export const fluxSignatureToleranceSecs = 300;

const fluxSignatureWritten = /^sha256=([0-9a-f]{64})$/u;

const fluxSignatureRevisionCommit = /(?:^|@)sha1:([0-9a-f]{40})$/u;

const fluxSignatureBlanks: readonly Buffer[] = [
  0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x20, 0x85, 0xa0, 0x1680, 0x2000, 0x2001,
  0x2002, 0x2003, 0x2004, 0x2005, 0x2006, 0x2007, 0x2008, 0x2009, 0x200a,
  0x2028, 0x2029, 0x202f, 0x205f, 0x3000,
].map((point) => Buffer.from(String.fromCodePoint(point), "utf8"));

function fluxSignaturePresented(
  headers: ActionReportRequest["headers"],
): Buffer | undefined {
  const signature = headers["x-signature"];
  if (typeof signature !== "string") return undefined;
  const hex = fluxSignatureWritten.exec(signature)?.[1];
  return hex === undefined ? undefined : Buffer.from(hex, "hex");
}

function fluxSignatureBlank(key: Buffer, ending: boolean): Buffer | undefined {
  return fluxSignatureBlanks.find((blank) =>
    (ending
      ? key.subarray(-blank.length)
      : key.subarray(0, blank.length)
    ).equals(blank),
  );
}

function fluxSignatureKey(written: Buffer): Buffer {
  let key = written;
  for (
    let blank = fluxSignatureBlank(key, false);
    blank !== undefined;
    blank = fluxSignatureBlank(key, false)
  )
    key = key.subarray(blank.length);
  for (
    let blank = fluxSignatureBlank(key, true);
    blank !== undefined;
    blank = fluxSignatureBlank(key, true)
  )
    key = key.subarray(0, key.length - blank.length);
  return key;
}

const fluxSignatureText = z.string().optional().catch(undefined);

const fluxSignatureEventSchema = z.object({
  timestamp: actionReportDocumentSchema.shape.observedAt.unwrap(),
  severity: fluxSignatureText,
  reason: fluxSignatureText,
  message: fluxSignatureText,
  involvedObject: z
    .object({ kind: fluxSignatureText })
    .optional()
    .catch(undefined),
  metadata: z
    .object({
      revision: fluxSignatureText,
      originRevision: fluxSignatureText,
      link: fluxSignatureText,
    })
    .optional()
    .catch(undefined),
});
type FluxSignatureEvent = z.infer<typeof fluxSignatureEventSchema>;

function fluxSignatureEvent(body: Uint8Array): FluxSignatureEvent | undefined {
  let decoded: unknown;
  try {
    decoded = JSON.parse(new TextDecoder().decode(body));
  } catch {
    return undefined;
  }
  return fluxSignatureEventSchema.safeParse(decoded).data;
}

function fluxSignatureOutcome(
  event: FluxSignatureEvent,
):
  | { readonly outcome: ActionReportOutcome; readonly described?: string }
  | undefined {
  if (event.involvedObject?.kind !== "Kustomization") return undefined;
  const { severity, reason, message, metadata } = event;
  if (severity === "error")
    return {
      outcome: "Failed",
      ...(message === undefined ? {} : { described: message }),
    };
  if (severity !== "info" || reason !== "ReconciliationSucceeded")
    return undefined;
  const revision = metadata?.revision;
  return {
    outcome: "Succeeded",
    ...(revision === undefined ? {} : { described: revision }),
  };
}

const fluxSignatureUnheld = String.fromCodePoint(0xfffd);

function fluxSignatureDetail(described: string): string {
  return [...described.toWellFormed().replaceAll("\u0000", fluxSignatureUnheld)]
    .slice(0, actionReportDetailCharsMax)
    .join("");
}

function fluxSignatureSaid(
  event: FluxSignatureEvent,
  observedAtMs: number,
): ActionReportSaid {
  const found = fluxSignatureOutcome(event);
  if (found === undefined) return { said: "Ignored" };
  const commit = fluxSignatureRevisionCommit.exec(
    event.metadata?.originRevision ?? "",
  )?.[1];
  if (commit === undefined) return { said: "Refused" };
  const detail = fluxSignatureDetail(found.described ?? "");
  const link = event.metadata?.link;
  return {
    said: "Report",
    report: {
      commit: asGitObjectId(commit),
      outcome: found.outcome,
      observedAtMs,
      ...(detail === "" ? {} : { detail }),
      ...(link === undefined || !isActionReportLink(link) ? {} : { link }),
    },
  };
}

export function fluxSignatureReporters(
  nowMs: () => number,
): ActionReporterSchemePort {
  return {
    said: async (secretFile, request) => {
      const presented = fluxSignaturePresented(request.headers);
      if (presented === undefined) return undefined;
      const written = await reporterSecretBytes(secretFile);
      if (written === undefined) return undefined;
      const key = fluxSignatureKey(written);
      if (key.length === 0) return undefined;
      const signed = createHmac("sha256", key).update(request.body).digest();
      if (!timingSafeEqual(signed, presented)) return undefined;
      const event = fluxSignatureEvent(request.body);
      if (event === undefined) return undefined;
      const observedAtMs = Date.parse(event.timestamp);
      const apartMs = Math.abs(nowMs() - observedAtMs);
      if (!(apartMs <= fluxSignatureToleranceSecs * 1_000)) return undefined;
      return fluxSignatureSaid(event, observedAtMs);
    },
  };
}
