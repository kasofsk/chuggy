/**
 * The narrow SpiceDB client every adapter here takes, the constructor that
 * builds it, and the encoding each of them asks it in.
 *
 * EVERY OBJECT AND SUBJECT ID IS BASE64URL, UNPADDED, OF THE UTF-8 OF THE
 * STRING THE PORT ALREADY USES. Its alphabet sits inside the one SpiceDB
 * accepts, never yields its wildcard and reverses, so an encoded ID names one
 * string and no other. An ID whose encoding is past `spicedbIdBytesMax` is
 * refused before any request rather than truncated or hashed, since either
 * would let two strings name one object; the refusal names the ID's kind and
 * length and never its value.
 *
 * EVERY FAILURE IS `ProjectAccessUnavailable`, and its message names the call
 * and the gRPC status code alone, so neither the key nor whatever a server
 * echoed reaches a log.
 *
 * THE DEADLINE IS AN INTERCEPTOR ON THE CLIENT rather than an option per call,
 * because the promise form of a streaming call drops call options, and the
 * client adds a deadline of its own only to the service clients it makes
 * lazily, never to the one it connects first.
 */

import { deadlineInterceptor, v1 } from "@authzed/authzed-node";

import { ProjectAccessUnavailable } from "../../interpreter/projectAccess.ts";

/** What one adapter asks of SpiceDB, each answer a promise and each stream read whole. */
export interface SpicedbClient {
  checkPermission(
    request: v1.CheckPermissionRequest,
  ): Promise<v1.CheckPermissionResponse>;
  writeRelationships(
    request: v1.WriteRelationshipsRequest,
  ): Promise<v1.WriteRelationshipsResponse>;
  deleteRelationships(
    request: v1.DeleteRelationshipsRequest,
  ): Promise<v1.DeleteRelationshipsResponse>;
  readRelationships(
    request: v1.ReadRelationshipsRequest,
  ): Promise<readonly v1.ReadRelationshipsResponse[]>;
  diffSchema(request: v1.DiffSchemaRequest): Promise<v1.DiffSchemaResponse>;
  reflectSchema(
    request: v1.ReflectSchemaRequest,
  ): Promise<v1.ReflectSchemaResponse>;
  writeSchema(request: v1.WriteSchemaRequest): Promise<v1.WriteSchemaResponse>;
  readSchema(request: v1.ReadSchemaRequest): Promise<v1.ReadSchemaResponse>;
  close(): void;
}

/** Where SpiceDB is, the key it is asked with, and how long one call may take. */
export interface SpicedbSettings {
  readonly endpoint: string;
  readonly key: string;
  readonly requestTimeoutMs: number;
}

/** A client over a plaintext channel, whose every call is bounded by the settings' timeout. */
export function spicedbClient(settings: SpicedbSettings): SpicedbClient {
  const client = v1.NewClient(
    settings.key,
    settings.endpoint,
    v1.ClientSecurity.INSECURE_PLAINTEXT_CREDENTIALS,
    undefined,
    { interceptors: [deadlineInterceptor(settings.requestTimeoutMs)] },
  );
  let closed = false;
  const open = (): v1.ZedPromiseClientInterface => {
    if (closed)
      throw new ProjectAccessUnavailable("the SpiceDB client is closed");
    return client.promises;
  };
  return {
    checkPermission: async (request) => open().checkPermission(request),
    writeRelationships: async (request) => open().writeRelationships(request),
    deleteRelationships: async (request) => open().deleteRelationships(request),
    readRelationships: async (request) => open().readRelationships(request),
    diffSchema: async (request) => open().diffSchema(request),
    reflectSchema: async (request) => open().reflectSchema(request),
    writeSchema: async (request) => open().writeSchema(request),
    readSchema: async (request) => open().readSchema(request),
    close: () => {
      closed = true;
      client.close();
    },
  };
}

/** One call's answer, or `ProjectAccessUnavailable` naming the call and its status code. */
export async function spicedbAsked<Answer>(
  what: string,
  call: () => Promise<Answer>,
): Promise<Answer> {
  try {
    return await call();
  } catch (failure) {
    if (failure instanceof ProjectAccessUnavailable) throw failure;
    const code =
      typeof failure === "object" &&
      failure !== null &&
      "code" in failure &&
      typeof failure.code === "number"
        ? `gRPC status ${String(failure.code)}`
        : "no gRPC status";
    throw new ProjectAccessUnavailable(`${what} failed with ${code}`);
  }
}

/** Every read is answered at the newest revision, so a grant just written is one a check sees. */
export const spicedbFullyConsistent = v1.Consistency.create({
  requirement: { oneofKind: "fullyConsistent", fullyConsistent: true },
});

/** The most bytes SpiceDB takes in one object ID. */
export const spicedbIdBytesMax = 1024;

/** The most UTF-8 bytes whose unpadded base64url fits `spicedbIdBytesMax`. */
export const spicedbIdInputBytesMax = (spicedbIdBytesMax / 4) * 3;

/** The ID one port string is asked as, refused where it cannot be one. */
export function spicedbId(kind: string, value: string): string {
  if (!value.isWellFormed())
    throw new ProjectAccessUnavailable(`a ${kind} is not well-formed text`);
  const bytes = Buffer.from(value, "utf8");
  if (bytes.byteLength > spicedbIdInputBytesMax)
    throw new ProjectAccessUnavailable(
      `a ${kind} of ${String(bytes.byteLength)} bytes is past the ${String(spicedbIdInputBytesMax)} an ID encodes`,
    );
  return bytes.toString("base64url");
}

/** The port string an answered ID names, or a fault where it is not one `spicedbId` writes. */
export function spicedbIdText(id: string): string {
  const bytes = Buffer.from(id, "base64url");
  if (!/^[A-Za-z0-9_-]+$/u.test(id) || bytes.toString("base64url") !== id)
    throw new ProjectAccessUnavailable("an answered ID is not base64url");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new ProjectAccessUnavailable("an answered ID is not UTF-8");
  }
}

/** The object type each namespace of the port is a definition of. */
export const spicedbObjectTypes: Readonly<Record<string, string>> = {
  Project: "project",
  Tenant: "tenant",
  Site: "site",
};

/** The object type a principal is. */
export const spicedbPrincipalType = "user";

/** The object type one namespace maps to, or a fault where it maps to none. */
export function spicedbObjectType(namespace: string): string {
  const type = Object.hasOwn(spicedbObjectTypes, namespace)
    ? spicedbObjectTypes[namespace]
    : undefined;
  if (type === undefined)
    throw new ProjectAccessUnavailable(
      `the ${namespace} namespace maps to no definition`,
    );
  return type;
}

/** The namespace one answered object type is, or a fault where it is none the port names. */
export function spicedbNamespace(type: string): string {
  const found = Object.entries(spicedbObjectTypes).find(
    ([, known]) => known === type,
  );
  if (found === undefined)
    throw new ProjectAccessUnavailable(
      `an answered ${type} is no namespace's definition`,
    );
  return found[0];
}

/** One object of one namespace, its ID encoded. */
export function spicedbObject(
  namespace: string,
  object: string,
): v1.ObjectReference {
  return v1.ObjectReference.create({
    objectType: spicedbObjectType(namespace),
    objectId: spicedbId(`${namespace} object`, object),
  });
}

/** One principal as a subject. */
export function spicedbPrincipal(principal: string): v1.SubjectReference {
  return v1.SubjectReference.create({
    object: v1.ObjectReference.create({
      objectType: spicedbPrincipalType,
      objectId: spicedbId("principal", principal),
    }),
  });
}
