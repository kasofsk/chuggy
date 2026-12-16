/**
 * The `BearerSecret` scheme: a reporter that can shape its request presents
 * its secret as a bearer and this tree's own report document as the body. A
 * read presents the same bearer and no body.
 *
 * THE SECRET IS READ FOR EACH REQUEST AND NEVER HELD. A file that arrives
 * after the process started verifies from then on, and one that is emptied or
 * removed stops, with no restart either way.
 *
 * A FILE HOLDING NO SECRET VERIFIES NOTHING. One the read every scheme shares
 * answers nothing for is a reporter nobody can be; so is one holding only
 * blanks, because no bearer is the empty string.
 *
 * A SECRET IS BYTES AND IS NEVER READ AS TEXT. It is what its file holds
 * between the spaces, tabs and line ends at its two ends, and no other byte is
 * a blank: what a decoder trims includes the byte some characters end in. A
 * header arrives as its bytes, one to a character, so a bearer is turned back
 * into them.
 *
 * WHAT IS COMPARED IS A DIGEST OF EACH, in time that depends on neither, so a
 * refusal says nothing of how much of a guess was right or how long the secret
 * is.
 */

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

/** The bearer a request presents, which is never empty, and nothing where it presents none or more than one. */
function bearerSecretPresented(
  headers: ActionReportRequest["headers"],
): string | undefined {
  const authorization = headers["authorization"];
  if (typeof authorization !== "string") return undefined;
  return /^Bearer ([^ ]+)$/iu.exec(authorization)?.[1];
}

/** Whether a byte is a space, a tab, a carriage return or a line feed. */
function bearerSecretBlank(byte: number | undefined): boolean {
  return byte === 0x20 || byte === 0x09 || byte === 0x0d || byte === 0x0a;
}

/** The secret a file's bytes hold: what stands between the blanks at their two ends. */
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

/** What a body holding this tree's own report document says, read from its bytes. */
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

/** Whether the headers present the secret the file holds. */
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

/** The scheme for a read, which carries no body: it verifies where its bearer does. */
export function bearerSecretReaders(): ActionReaderSchemePort {
  return { verifies: bearerSecretVerifies };
}
