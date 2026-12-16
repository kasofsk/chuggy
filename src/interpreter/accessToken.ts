import {
  accessTokenLifetimeDaysMax,
  accessTokenPattern,
  isAccessTokenName,
  type AccessTokenAccess,
  type AccessTokenMintRequest,
} from "../contract/accessToken.ts";
import { assertNever } from "../domain/assertNever.ts";
import type { AccessTokenVia } from "./operationInbox.ts";
import type { Principal } from "./principal.ts";
import type { ProjectAccess } from "./projectAccess.ts";
import type { Partition } from "./projectStore.ts";

declare const accessTokenBearerSecretBrand: unique symbol;

export type AccessTokenBearerSecret = string & {
  readonly [accessTokenBearerSecretBrand]: true;
};

export function asAccessTokenBearerSecret(
  value: string,
): AccessTokenBearerSecret {
  if (!accessTokenPattern.test(value))
    throw new RangeError(
      "access token secret: text outside the token language is no token",
    );
  return value as AccessTokenBearerSecret;
}

export interface AccessTokenBearerIdentity extends AccessTokenVia {
  readonly partition: Partition;
  readonly access: AccessTokenAccess;
  readonly principal: Principal;
  readonly expiresAt: string;
}

export interface AccessTokenBearerAuthority {
  authenticate(
    secret: AccessTokenBearerSecret,
  ): Promise<AccessTokenBearerIdentity | undefined>;
}

export interface AccessTokenRecord {
  readonly token: string;
  readonly name: string;
  readonly access: AccessTokenAccess;
  readonly maker: Principal;
  readonly createdAt: string;
  readonly expiresAt: string;
}

export interface AccessTokenSecretMinted {
  readonly token: string;
  readonly secret: string;
  readonly secretDigest: string;
}

export interface AccessTokenSecrets {
  mint(): AccessTokenSecretMinted;
}

export type AccessTokenWritten =
  | { readonly written: "Minted"; readonly record: AccessTokenRecord }
  | { readonly written: "NotFound" }
  | { readonly written: "LimitReached"; readonly bound: "Held" | "Project" }
  | { readonly written: "NameTaken" };

export interface AccessTokenMinting {
  readonly token: string;
  readonly name: string;
  readonly access: AccessTokenAccess;
  readonly maker: Principal;
  readonly secretDigest: string;
  readonly lifetimeDays: number;
}

export interface AccessTokenStore {
  mint(
    partition: Partition,
    minting: AccessTokenMinting,
  ): Promise<AccessTokenWritten>;
  listed(
    partition: Partition,
    maker: Principal | undefined,
  ): Promise<readonly AccessTokenRecord[]>;
  deleted(
    partition: Partition,
    token: string,
    maker: Principal | undefined,
  ): Promise<boolean>;
}

export type AccessTokenMinted =
  | { readonly result: "NotFound" }
  | { readonly result: "Forbidden" }
  | { readonly result: "LimitReached"; readonly bound: "Held" | "Project" }
  | { readonly result: "NameTaken" }
  | {
      readonly result: "Minted";
      readonly value: AccessTokenRecord & { readonly secret: string };
    };

export type AccessTokensListed =
  | { readonly result: "NotFound" }
  | { readonly result: "Found"; readonly value: readonly AccessTokenRecord[] };

export type AccessTokenDeleted = "Deleted" | "NotFound";

export interface AccessTokenService {
  mint(
    principal: Principal,
    partition: Partition,
    request: AccessTokenMintRequest,
  ): Promise<AccessTokenMinted>;
  listed(
    principal: Principal,
    partition: Partition,
  ): Promise<AccessTokensListed>;
  deleted(
    principal: Principal,
    partition: Partition,
    token: string,
  ): Promise<AccessTokenDeleted>;
}

async function accessTokenReach(
  access: ProjectAccess,
  principal: Principal,
  partition: Partition,
): Promise<{ readonly maker: Principal | undefined } | undefined> {
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return undefined;
  const administers =
    (await access.authorize(principal, partition, "Administer")) !== undefined;
  return { maker: administers ? undefined : principal };
}

export async function accessTokenMint(
  access: ProjectAccess,
  store: AccessTokenStore,
  secrets: AccessTokenSecrets,
  principal: Principal,
  partition: Partition,
  request: AccessTokenMintRequest,
): Promise<AccessTokenMinted> {
  if (!isAccessTokenName(request.name))
    throw new RangeError("access token name is not one line of bounded text");
  if (
    !Number.isSafeInteger(request.lifetimeDays) ||
    request.lifetimeDays < 1 ||
    request.lifetimeDays > accessTokenLifetimeDaysMax
  )
    throw new RangeError("access token lifetime is past its bound");
  if ((await access.authorize(principal, partition, "Read")) === undefined)
    return { result: "NotFound" };
  if (
    (await access.authorize(principal, partition, "MakeAccessTokens")) ===
    undefined
  )
    return { result: "Forbidden" };
  const drawn = secrets.mint();
  if (!accessTokenPattern.test(drawn.secret))
    throw new Error("a drawn access token is outside the token language");
  const written = await store.mint(partition, {
    token: drawn.token,
    name: request.name,
    access: request.access,
    maker: principal,
    secretDigest: drawn.secretDigest,
    lifetimeDays: request.lifetimeDays,
  });
  switch (written.written) {
    case "Minted":
      return {
        result: "Minted",
        value: { ...written.record, secret: drawn.secret },
      };
    case "NotFound":
      return { result: "NotFound" };
    case "LimitReached":
      return { result: "LimitReached", bound: written.bound };
    case "NameTaken":
      return { result: "NameTaken" };
    default:
      return assertNever(written);
  }
}

export async function accessTokensListed(
  access: ProjectAccess,
  store: AccessTokenStore,
  principal: Principal,
  partition: Partition,
): Promise<AccessTokensListed> {
  const reach = await accessTokenReach(access, principal, partition);
  if (reach === undefined) return { result: "NotFound" };
  return { result: "Found", value: await store.listed(partition, reach.maker) };
}

export async function accessTokenDeleted(
  access: ProjectAccess,
  store: AccessTokenStore,
  principal: Principal,
  partition: Partition,
  token: string,
): Promise<AccessTokenDeleted> {
  const reach = await accessTokenReach(access, principal, partition);
  if (reach === undefined) return "NotFound";
  return (await store.deleted(partition, token, reach.maker))
    ? "Deleted"
    : "NotFound";
}

export function accessTokenService(input: {
  readonly access: ProjectAccess;
  readonly store: AccessTokenStore;
  readonly secrets: AccessTokenSecrets;
}): AccessTokenService {
  return {
    mint: (principal, partition, request) =>
      accessTokenMint(
        input.access,
        input.store,
        input.secrets,
        principal,
        partition,
        request,
      ),
    listed: (principal, partition) =>
      accessTokensListed(input.access, input.store, principal, partition),
    deleted: (principal, partition, token) =>
      accessTokenDeleted(
        input.access,
        input.store,
        principal,
        partition,
        token,
      ),
  };
}
