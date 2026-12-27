import { deadlineInterceptor, v1 } from "@authzed/authzed-node";

import { ProjectAccessUnavailable } from "../../interpreter/projectAccess.ts";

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
  lookupResources(
    request: v1.LookupResourcesRequest,
  ): Promise<readonly v1.LookupResourcesResponse[]>;
  diffSchema(request: v1.DiffSchemaRequest): Promise<v1.DiffSchemaResponse>;
  reflectSchema(
    request: v1.ReflectSchemaRequest,
  ): Promise<v1.ReflectSchemaResponse>;
  writeSchema(request: v1.WriteSchemaRequest): Promise<v1.WriteSchemaResponse>;
  readSchema(request: v1.ReadSchemaRequest): Promise<v1.ReadSchemaResponse>;
  close(): void;
}

export interface SpicedbSettings {
  readonly endpoint: string;
  readonly key: string;
  readonly requestTimeoutMs: number;
}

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
    lookupResources: async (request) => open().lookupResources(request),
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

export const spicedbFullyConsistent = v1.Consistency.create({
  requirement: { oneofKind: "fullyConsistent", fullyConsistent: true },
});

export const spicedbIdBytesMax = 1024;

export const spicedbIdInputBytesMax = (spicedbIdBytesMax / 4) * 3;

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

export const spicedbObjectTypes: Readonly<Record<string, string>> = {
  Project: "project",
  Tenant: "tenant",
  Site: "site",
};

export const spicedbPrincipalType = "user";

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

export function spicedbObject(
  namespace: string,
  object: string,
): v1.ObjectReference {
  return v1.ObjectReference.create({
    objectType: spicedbObjectType(namespace),
    objectId: spicedbId(`${namespace} object`, object),
  });
}

export function spicedbPrincipal(principal: string): v1.SubjectReference {
  return v1.SubjectReference.create({
    object: v1.ObjectReference.create({
      objectType: spicedbPrincipalType,
      objectId: spicedbId("principal", principal),
    }),
  });
}
