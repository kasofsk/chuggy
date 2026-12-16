import { createHash, randomUUID } from "node:crypto";

import { sessionBearerPrefix } from "../../contract/sessionPlane.ts";
import {
  asSessionAttemptId,
  asSessionBearerId,
  asSessionBearerSecret,
} from "../../interpreter/agentSession.ts";
import type {
  SessionAttemptMint,
  SessionAttemptMinted,
} from "../../interpreter/sessionSchedulerRun.ts";

export function sessionBearerSecretDigest(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function sessionAttemptMint(): SessionAttemptMint {
  return {
    mint: (): SessionAttemptMinted => {
      const secret = `${sessionBearerPrefix}${randomUUID()}${randomUUID()}`;
      return {
        attempt: asSessionAttemptId(`session-attempt-${randomUUID()}`),
        bearer: {
          id: asSessionBearerId(`session-bearer-${randomUUID()}`),
          secret: asSessionBearerSecret(secret),
        },
        bearerSecretDigest: sessionBearerSecretDigest(secret),
      };
    },
  };
}
