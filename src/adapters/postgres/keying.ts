import { createHmac } from "node:crypto";

import type {
  AuthorityKind,
  IdempotencyKey,
  OperationCommand,
} from "../../interpreter/operationInbox.ts";
import type { Partition } from "../../interpreter/projectStore.ts";

export interface IdempotencyKeyVersion {
  readonly version: string;
  readonly secret: string;
}

export interface IdempotencyKeying {
  readonly current: string;
  readonly versions: readonly IdempotencyKeyVersion[];
}

export interface IdempotencyScope {
  readonly partition: Partition;
  readonly authorityKind: AuthorityKind;
}

const idempotencyLabel = "chuggy:idempotency:v1";

function idempotencyCanonical(parts: readonly string[]): string {
  return parts
    .map((part) => `${String(Buffer.byteLength(part, "utf8"))}:${part}`)
    .join("");
}

function idempotencySecret(keying: IdempotencyKeying, version: string): string {
  const found = keying.versions.find((each) => each.version === version);
  if (found === undefined) {
    throw new Error(
      `postgres keying: version ${version} is not one this process holds a secret for`,
    );
  }
  return found.secret;
}

function idempotencyDigest(
  keying: IdempotencyKeying,
  version: string,
  purpose: string,
  scope: IdempotencyScope,
  value: string,
): string {
  return createHmac("sha256", idempotencySecret(keying, version))
    .update(
      idempotencyCanonical([
        idempotencyLabel,
        purpose,
        version,
        scope.partition.tenant,
        scope.partition.project,
        scope.authorityKind,
        value,
      ]),
    )
    .digest("hex");
}

export function idempotencyKeyDigestCurrent(
  keying: IdempotencyKeying,
  scope: IdempotencyScope,
  key: IdempotencyKey,
): string {
  return idempotencyDigest(keying, keying.current, "key", scope, key);
}

export function idempotencyKeyDigests(
  keying: IdempotencyKeying,
  scope: IdempotencyScope,
  key: IdempotencyKey,
): readonly string[] {
  return keying.versions.map((each) =>
    idempotencyDigest(keying, each.version, "key", scope, key),
  );
}

export function idempotencyPayloadDigest(
  keying: IdempotencyKeying,
  version: string,
  scope: IdempotencyScope,
  command: OperationCommand,
): string {
  return idempotencyDigest(keying, version, "payload", scope, command);
}
