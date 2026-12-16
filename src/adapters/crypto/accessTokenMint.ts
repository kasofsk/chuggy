import { createHash, randomBytes, randomUUID } from "node:crypto";

import { accessTokenPrefix } from "../../contract/accessToken.ts";
import type {
  AccessTokenSecretMinted,
  AccessTokenSecrets,
} from "../../interpreter/accessToken.ts";

const accessTokenSecretBytes = 32;

export function accessTokenSecretDigest(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

export function accessTokenSecrets(): AccessTokenSecrets {
  return {
    mint: (): AccessTokenSecretMinted => {
      const secret = `${accessTokenPrefix}${randomBytes(accessTokenSecretBytes).toString("base64url")}`;
      return {
        token: randomUUID(),
        secret,
        secretDigest: accessTokenSecretDigest(secret),
      };
    },
  };
}
