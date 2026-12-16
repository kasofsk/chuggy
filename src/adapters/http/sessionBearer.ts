import {
  accessTokenPattern,
  accessTokenPrefix,
} from "../../contract/accessToken.ts";
import {
  sessionBearerPattern,
  sessionBearerPrefix,
} from "../../contract/sessionPlane.ts";
import {
  asAccessTokenBearerSecret,
  type AccessTokenBearerAuthority,
  type AccessTokenBearerIdentity,
} from "../../interpreter/accessToken.ts";
import {
  asSessionBearerSecret,
  type SessionBearerAuthority,
  type SessionBearerIdentity,
} from "../../interpreter/agentSession.ts";
import type {
  BearerAuthentication,
  PrincipalAuthentication,
} from "./server.ts";

async function threeBearerAccessToken(
  tokens: AccessTokenBearerAuthority,
  token: string,
): Promise<BearerAuthentication> {
  if (!accessTokenPattern.test(token)) return { authenticated: "InvalidToken" };
  const secret = asAccessTokenBearerSecret(token);
  let identity: AccessTokenBearerIdentity | undefined;
  try {
    identity = await tokens.authenticate(secret);
  } catch {
    return { authenticated: "AuthorityUnavailable" };
  }
  if (identity === undefined) return { authenticated: "InvalidToken" };
  return {
    authenticated: "Bearer",
    bearer: {
      principal: identity.principal,
      viaToken: {
        token: identity.token,
        name: identity.name,
        access: identity.access,
        partition: identity.partition,
        expiresAt: identity.expiresAt,
      },
    },
  };
}

export function threeBearerAuthentication(
  oidc: PrincipalAuthentication,
  sessions: SessionBearerAuthority,
  tokens: AccessTokenBearerAuthority,
): PrincipalAuthentication {
  return {
    authenticateBearer: async (token) => {
      if (token.startsWith(accessTokenPrefix))
        return threeBearerAccessToken(tokens, token);
      if (!token.startsWith(sessionBearerPrefix))
        return oidc.authenticateBearer(token);
      if (!sessionBearerPattern.test(token))
        return { authenticated: "InvalidToken" };
      const secret = asSessionBearerSecret(token);
      let identity: SessionBearerIdentity | undefined;
      try {
        identity = await sessions.authenticate(secret);
      } catch {
        return { authenticated: "AuthorityUnavailable" };
      }
      if (identity === undefined) return { authenticated: "InvalidToken" };
      return {
        authenticated: "Bearer",
        bearer: {
          principal: identity.principal,
          viaSession: {
            session: identity.session,
            partition: identity.partition,
            scope: identity.scope,
            capabilities: identity.capabilities,
          },
        },
      };
    },
  };
}
