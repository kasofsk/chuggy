import { z } from "zod";

import { nativeHttpPathSegmentCharsMax } from "../../contract/http.ts";
import type {
  AccessTuple,
  AccessTupleQuery,
  AccessTupleReader,
} from "../../interpreter/accessPlane.ts";
import { principalCharsMax } from "../../interpreter/principal.ts";
import {
  ProjectAccessUnavailable,
  projectAccessNamespace,
  projectAccessTenantNamespace,
  projectAccessTenantObject,
  type ProjectAccessSettings,
} from "../../interpreter/projectAccess.ts";
import { projectTenantRelation } from "../../interpreter/projectGrant.ts";
import { ketoTuplesPath } from "./projectAccess.ts";
import { ketoSubjectSetRelation } from "./projectGrants.ts";
import { ketoRequest, ketoResponseBytesMax } from "./request.ts";

const ketoEscapedUnitBytesMax = 6;

const ketoFixedBytesMax = 512;

const ketoObjectUnitsMax =
  String(nativeHttpPathSegmentCharsMax).length +
  1 +
  2 * nativeHttpPathSegmentCharsMax;

const ketoSubjectUnitsMax = Math.max(principalCharsMax, ketoObjectUnitsMax);

export const ketoTupleBytesMax =
  ketoFixedBytesMax +
  ketoEscapedUnitBytesMax * (ketoObjectUnitsMax + ketoSubjectUnitsMax);

export const ketoAccessPageTuplesMax = Math.floor(
  (ketoResponseBytesMax - ketoFixedBytesMax - ketoTupleBytesMax) /
    ketoTupleBytesMax,
);

const ketoTupleSchema = z.object({
  object: z.string(),
  relation: z.string(),
  subject_id: z.string().optional(),
  subject_set: z
    .object({ namespace: z.string(), object: z.string(), relation: z.string() })
    .optional(),
});

const ketoPageSchema = z.object({
  relation_tuples: z.array(ketoTupleSchema),
  next_page_token: z.string().optional(),
});

function ketoAccessQuery(
  query: AccessTupleQuery,
): Readonly<Record<string, string>> {
  switch (query.query) {
    case "Object":
      return {
        namespace: query.namespace,
        object: query.object,
        ...(query.relation === undefined ? {} : { relation: query.relation }),
      };
    case "TenantProjects":
      return {
        namespace: projectAccessNamespace,
        relation: projectTenantRelation,
        "subject_set.namespace": projectAccessTenantNamespace,
        "subject_set.object": projectAccessTenantObject(query.tenant),
        "subject_set.relation": ketoSubjectSetRelation,
      };
    case "Namespace":
      return { namespace: query.namespace };
    case "NamespaceRelation":
      return { namespace: query.namespace, relation: query.relation };
    case "NamespaceSubject":
      return { namespace: query.namespace, subject_id: query.principal };
  }
}

function ketoAccessTuple(tuple: z.infer<typeof ketoTupleSchema>): AccessTuple {
  if (tuple.subject_id !== undefined)
    return {
      object: tuple.object,
      relation: tuple.relation,
      subject: { subject: "Id", id: tuple.subject_id },
    };
  if (tuple.subject_set !== undefined)
    return {
      object: tuple.object,
      relation: tuple.relation,
      subject: {
        subject: "Set",
        namespace: tuple.subject_set.namespace,
        object: tuple.subject_set.object,
        relation: tuple.subject_set.relation,
      },
    };
  throw new ProjectAccessUnavailable("a listed tuple named no subject");
}

export function ketoAccessTuples(
  settings: ProjectAccessSettings,
  fetcher: typeof fetch = fetch,
): AccessTupleReader {
  return {
    page: async (query, token) => {
      const url = new URL(ketoTuplesPath, settings.readUrl);
      for (const [name, value] of Object.entries(ketoAccessQuery(query)))
        url.searchParams.set(name, value);
      url.searchParams.set("page_size", String(ketoAccessPageTuplesMax));
      if (token !== undefined) url.searchParams.set("page_token", token);
      const page = ketoPageSchema.safeParse(
        await ketoRequest({
          url,
          method: "GET",
          requestTimeoutMs: settings.requestTimeoutMs,
          fetcher,
        }),
      );
      if (!page.success)
        throw new ProjectAccessUnavailable(
          "the tuple listing answered no page",
        );
      return {
        tuples: page.data.relation_tuples.map(ketoAccessTuple),
        next: page.data.next_page_token,
      };
    },
  };
}
