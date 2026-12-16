import type {
  ProjectGrant,
  ProjectGrantSettings,
  ProjectGrantSubject,
  ProjectGrantWriter,
} from "../../interpreter/projectGrant.ts";
import { ketoRequest } from "./request.ts";

export const ketoAdminTuplesPath = "admin/relation-tuples";

export const ketoSubjectSetRelation = "";

type KetoGrantSubject =
  | { readonly subject_id: string }
  | {
      readonly subject_set: {
        readonly namespace: string;
        readonly object: string;
        readonly relation: string;
      };
    };

function ketoGrantSubject(holder: ProjectGrantSubject): KetoGrantSubject {
  switch (holder.subject) {
    case "Principal":
      return { subject_id: holder.principal };
    case "Object":
      return {
        subject_set: {
          namespace: holder.namespace,
          object: holder.object,
          relation: ketoSubjectSetRelation,
        },
      };
    case "Holders":
      return {
        subject_set: {
          namespace: holder.namespace,
          object: holder.object,
          relation: holder.relation,
        },
      };
  }
}

function ketoGrantBody(grant: ProjectGrant): Record<string, unknown> {
  return {
    namespace: grant.namespace,
    object: grant.object,
    relation: grant.relation,
    ...ketoGrantSubject(grant.holder),
  };
}

function ketoGrantQuery(grant: ProjectGrant, at: URL): URL {
  at.searchParams.set("namespace", grant.namespace);
  at.searchParams.set("object", grant.object);
  at.searchParams.set("relation", grant.relation);
  const subject = ketoGrantSubject(grant.holder);
  if ("subject_id" in subject)
    at.searchParams.set("subject_id", subject.subject_id);
  else {
    at.searchParams.set("subject_set.namespace", subject.subject_set.namespace);
    at.searchParams.set("subject_set.object", subject.subject_set.object);
    at.searchParams.set("subject_set.relation", subject.subject_set.relation);
  }
  return at;
}

export function ketoProjectGrants(
  settings: ProjectGrantSettings,
  fetcher: typeof fetch = fetch,
): ProjectGrantWriter {
  return {
    write: async (grant) => {
      await ketoRequest({
        url: new URL(ketoAdminTuplesPath, settings.writeUrl),
        method: "PUT",
        requestTimeoutMs: settings.requestTimeoutMs,
        fetcher,
        body: ketoGrantBody(grant),
      });
    },
    writeAll: async (named) => {
      if (named.length === 0) return;
      await ketoRequest({
        url: new URL(ketoAdminTuplesPath, settings.writeUrl),
        method: "PATCH",
        requestTimeoutMs: settings.requestTimeoutMs,
        fetcher,
        body: named.map((grant) => ({
          action: "insert",
          relation_tuple: ketoGrantBody(grant),
        })),
      });
    },
    remove: async (grant) => {
      await ketoRequest({
        url: ketoGrantQuery(
          grant,
          new URL(ketoAdminTuplesPath, settings.writeUrl),
        ),
        method: "DELETE",
        requestTimeoutMs: settings.requestTimeoutMs,
        fetcher,
      });
    },
  };
}
