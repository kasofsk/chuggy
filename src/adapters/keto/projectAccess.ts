import {
  memberAuthority,
  ProjectAccessUnavailable,
  projectAccessNamespace,
  projectAccessPermits,
  projectAccessObject,
  projectAccessProbe,
  projectAccessSiteNamespace,
  projectAccessSiteObject,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  siteAccessPermits,
  tenantAccessPermits,
  type ProjectAccess,
  type ProjectAccessSettings,
} from "../../interpreter/projectAccess.ts";
import type { Authority } from "../../interpreter/operationInbox.ts";
import type { TenantClaims } from "../../interpreter/projectCreation.ts";
import { projectTenantRelation } from "../../interpreter/projectGrant.ts";
import type { Principal } from "../../interpreter/principal.ts";
import { ketoSubjectSetRelation } from "./projectGrants.ts";
import { ketoRequest } from "./request.ts";

const ketoCheckPath = "relation-tuples/check/openapi";

export const ketoTuplesPath = "relation-tuples";

const ketoReadyPath = "health/ready";

function ketoAllowed(answered: unknown, what: string): boolean {
  if (
    typeof answered !== "object" ||
    answered === null ||
    !("allowed" in answered) ||
    typeof answered.allowed !== "boolean"
  )
    throw new ProjectAccessUnavailable(`${what} answered no verdict`);
  return answered.allowed;
}

function ketoListed(answered: unknown): boolean {
  if (
    typeof answered !== "object" ||
    answered === null ||
    !("relation_tuples" in answered) ||
    !Array.isArray(answered.relation_tuples)
  )
    throw new ProjectAccessUnavailable("the tuple listing answered no tuples");
  return answered.relation_tuples.length > 0;
}

function ketoCheckUrl(
  readUrl: string,
  namespace: string,
  object: string,
  relation: string,
  subject: string,
): URL {
  const url = new URL(ketoCheckPath, readUrl);
  url.searchParams.set("namespace", namespace);
  url.searchParams.set("object", object);
  url.searchParams.set("relation", relation);
  url.searchParams.set("subject_id", subject);
  return url;
}

export function ketoProjectAccess(
  settings: ProjectAccessSettings,
  fetcher: typeof fetch = fetch,
): ProjectAccess {
  const checked = async (
    principal: Principal,
    namespace: string,
    object: string,
    permit: string,
  ): Promise<Authority | undefined> => {
    const answered = await ketoRequest({
      url: ketoCheckUrl(settings.readUrl, namespace, object, permit, principal),
      method: "GET",
      requestTimeoutMs: settings.requestTimeoutMs,
      fetcher,
    });
    return ketoAllowed(answered, "the access check")
      ? memberAuthority(principal)
      : undefined;
  };
  return {
    authorize: (principal, partition, access) =>
      checked(
        principal,
        projectAccessNamespace,
        projectAccessObject(partition),
        projectAccessPermits[access],
      ),
    authorizeTenant: (principal, tenant, access) =>
      checked(
        principal,
        projectAccessTenantNamespace,
        projectAccessTenantObject(tenant),
        tenantAccessPermits[access],
      ),
    authorizeSite: (principal, access) =>
      checked(
        principal,
        projectAccessSiteNamespace,
        projectAccessSiteObject,
        siteAccessPermits[access],
      ),
  };
}

export function ketoTenantClaims(
  settings: ProjectAccessSettings,
  fetcher: typeof fetch = fetch,
): TenantClaims {
  const listed = async (
    query: Readonly<Record<string, string>>,
  ): Promise<boolean> => {
    const url = new URL(ketoTuplesPath, settings.readUrl);
    for (const [name, value] of Object.entries(query))
      url.searchParams.set(name, value);
    url.searchParams.set("page_size", "1");
    return ketoListed(
      await ketoRequest({
        url,
        method: "GET",
        requestTimeoutMs: settings.requestTimeoutMs,
        fetcher,
      }),
    );
  };
  return {
    claimed: async (tenant) => {
      const object = projectAccessTenantObject(tenant);
      return (
        (await listed({ namespace: projectAccessTenantNamespace, object })) ||
        (await listed({
          namespace: projectAccessNamespace,
          relation: projectTenantRelation,
          "subject_set.namespace": projectAccessTenantNamespace,
          "subject_set.object": object,
          "subject_set.relation": ketoSubjectSetRelation,
        }))
      );
    },
  };
}

export function ketoReadiness(
  settings: ProjectAccessSettings,
  fetcher: typeof fetch = fetch,
): { ready(): Promise<boolean> } {
  const ask = (url: URL): Promise<unknown> =>
    ketoRequest({
      url,
      method: "GET",
      requestTimeoutMs: settings.requestTimeoutMs,
      fetcher,
    });
  const listing = (namespace: string): URL => {
    const url = new URL(ketoTuplesPath, settings.readUrl);
    url.searchParams.set("namespace", namespace);
    url.searchParams.set("page_size", "1");
    return url;
  };
  const probe = (namespace: string, permit: string): URL =>
    ketoCheckUrl(
      settings.readUrl,
      namespace,
      projectAccessProbe,
      permit,
      projectAccessProbe,
    );
  const probed: readonly (readonly [string, string])[] = [
    ...[...new Set(Object.values(projectAccessPermits))].map(
      (permit) => [projectAccessNamespace, permit] as const,
    ),
    ...[...new Set(Object.values(tenantAccessPermits))].map(
      (permit) => [projectAccessTenantNamespace, permit] as const,
    ),
    ...[...new Set(Object.values(siteAccessPermits))].map(
      (permit) => [projectAccessSiteNamespace, permit] as const,
    ),
  ];
  return {
    ready: async () => {
      try {
        await ask(new URL(ketoReadyPath, settings.readUrl));
        for (const namespace of [
          projectAccessNamespace,
          projectAccessTenantNamespace,
          projectAccessSiteNamespace,
        ])
          await ask(listing(namespace));
        for (const [namespace, permit] of probed)
          ketoAllowed(
            await ask(probe(namespace, permit)),
            `the ${namespace} ${permit} probe`,
          );
        return true;
      } catch {
        return false;
      }
    },
  };
}
