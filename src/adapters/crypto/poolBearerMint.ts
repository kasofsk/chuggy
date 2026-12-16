import { randomBytes } from "node:crypto";

export function poolBearerMint(): string {
  return randomBytes(32).toString("hex");
}
