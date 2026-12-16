import { createHash } from "node:crypto";

export function configurationRevisionDigest(canonical: string): string {
  return createHash("sha256").update(canonical).digest("hex");
}
