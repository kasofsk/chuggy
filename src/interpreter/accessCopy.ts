import { assertNever } from "../domain/assertNever.ts";
import {
  accessTupleLinkRelation,
  type AccessTuple,
  type AccessTupleReader,
} from "./accessPlane.ts";
import {
  projectAccessNamespace,
  projectAccessSiteNamespace,
  projectAccessTenantNamespace,
} from "./projectAccess.ts";
import {
  allProjectGrantRelations,
  allSiteGrantRelations,
  allTenantGrantRelations,
  type ProjectGrant,
  type ProjectGrantHolderRelation,
  type ProjectGrantSubject,
  type ProjectGrantWriter,
} from "./projectGrant.ts";
import { asPrincipal } from "./principal.ts";

export const accessCopyNamespaces = [
  projectAccessNamespace,
  projectAccessTenantNamespace,
  projectAccessSiteNamespace,
] as const;

export const accessCopyBatchGrantsMax = 500;

export const accessCopyPassesMax = 4;

export type AccessCopyRefusal =
  "UndeclaredRelation" | "SubjectType" | "Id" | "Unported";

export type AccessCopyAuditor = (
  namespace: string,
  tuple: AccessTuple,
) => AccessCopyRefusal | undefined;

export interface AccessCopyAudit {
  read(): Promise<AccessCopyAuditor>;
}

export interface AccessCopyPorts {
  readonly keto: AccessTupleReader;
  readonly spicedb: AccessTupleReader;
  readonly spicedbReadiness: { ready(): Promise<boolean> };
  readonly audit: AccessCopyAudit;
  readonly grants: ProjectGrantWriter;
}

export interface AccessCopySettings {
  readonly apply: boolean;
  readonly listingPagesMax: number;
}

export type AccessCopyStore = "Keto" | "SpiceDB";

export class AccessCopyListingCut extends Error {
  constructor(store: AccessCopyStore, namespace: string, pagesMax: number) {
    super(
      `the ${store} listing of ${namespace} is longer than ${String(pagesMax)} pages`,
    );
    this.name = "AccessCopyListingCut";
  }
}

export class AccessCopyUnready extends Error {
  constructor() {
    super("SpiceDB is not ready: it did not answer, or its schema differs");
    this.name = "AccessCopyUnready";
  }
}

export interface AccessCopyResult {
  readonly passes: number;
  readonly refused: number;
  readonly differing: boolean;
}

const accessCopyHolderRelations: ReadonlySet<string> = new Set<string>([
  ...allProjectGrantRelations,
  ...allTenantGrantRelations,
  ...allSiteGrantRelations,
]);

function accessCopyHolder(
  subject: AccessTuple["subject"],
): ProjectGrantSubject | undefined {
  switch (subject.subject) {
    case "Id":
      try {
        return { subject: "Principal", principal: asPrincipal(subject.id) };
      } catch {
        return undefined;
      }
    case "Set":
      if (subject.relation === accessTupleLinkRelation)
        return {
          subject: "Object",
          namespace: subject.namespace,
          object: subject.object,
        };
      return accessCopyHolderRelations.has(subject.relation)
        ? {
            subject: "Holders",
            namespace: subject.namespace,
            object: subject.object,
            relation: subject.relation as ProjectGrantHolderRelation,
          }
        : undefined;
    default:
      return assertNever(subject);
  }
}

export function accessCopyGrant(
  namespace: string,
  tuple: AccessTuple,
): ProjectGrant | undefined {
  const holder = accessCopyHolder(tuple.subject);
  return holder === undefined
    ? undefined
    : { namespace, object: tuple.object, relation: tuple.relation, holder };
}

interface AccessCopyEntry {
  readonly namespace: string;
  readonly tuple: AccessTuple;
}

function accessCopyKey(entry: AccessCopyEntry): string {
  const { subject } = entry.tuple;
  return JSON.stringify([
    entry.namespace,
    entry.tuple.object,
    entry.tuple.relation,
    ...(subject.subject === "Id"
      ? [subject.id]
      : [subject.namespace, subject.object, subject.relation]),
  ]);
}

async function accessCopyListed(
  reader: AccessTupleReader,
  store: AccessCopyStore,
  namespace: string,
  pagesMax: number,
): Promise<ReadonlyMap<string, AccessCopyEntry>> {
  const listed = new Map<string, AccessCopyEntry>();
  let token: string | undefined;
  for (let pages = 0; pages < pagesMax; pages += 1) {
    const page = await reader.page({ query: "Namespace", namespace }, token);
    for (const tuple of page.tuples) {
      const entry = { namespace, tuple };
      listed.set(accessCopyKey(entry), entry);
    }
    token = page.next === "" ? undefined : page.next;
    if (token === undefined) return listed;
  }
  throw new AccessCopyListingCut(store, namespace, pagesMax);
}

async function accessCopyStoreListed(
  reader: AccessTupleReader,
  store: AccessCopyStore,
  pagesMax: number,
): Promise<ReadonlyMap<string, ReadonlyMap<string, AccessCopyEntry>>> {
  const listed = new Map<string, ReadonlyMap<string, AccessCopyEntry>>();
  for (const namespace of accessCopyNamespaces)
    listed.set(
      namespace,
      await accessCopyListed(reader, store, namespace, pagesMax),
    );
  return listed;
}

const accessCopyRefusalText: Readonly<Record<AccessCopyRefusal, string>> = {
  UndeclaredRelation: "SpiceDB's schema declares no such relation there",
  SubjectType: "the relation takes no subject of its type",
  Id: "an ID is not text SpiceDB can hold",
  Unported: "no port carries its subject",
};

const accessCopyNamed: ReadonlySet<string> = new Set(accessCopyNamespaces);

function accessCopySubjectShape(subject: AccessTuple["subject"]): string {
  switch (subject.subject) {
    case "Id":
      return "a principal";
    case "Set": {
      const object = accessCopyNamed.has(subject.namespace)
        ? `:${subject.object}`
        : "";
      const relation =
        subject.relation === accessTupleLinkRelation
          ? ""
          : `#${subject.relation}`;
      return `${subject.namespace}${object}${relation}`;
    }
    default:
      return assertNever(subject);
  }
}

export function accessCopyRefusedLine(
  pass: number,
  namespace: string,
  tuple: AccessTuple,
  refusal: AccessCopyRefusal,
): string {
  return `pass ${String(pass)} refused ${namespace}:${tuple.object}#${tuple.relation} from ${accessCopySubjectShape(tuple.subject)}: ${accessCopyRefusalText[refusal]}`;
}

interface AccessCopyCounts {
  readonly keto: number;
  readonly spicedb: number;
  readonly refused: number;
  readonly missing: number;
  readonly extra: number;
  readonly written: number;
  readonly removed: number;
}

function accessCopyCountsLine(
  pass: number,
  namespace: string,
  counts: AccessCopyCounts,
  apply: boolean,
): string {
  const changed = apply
    ? `, ${String(counts.written)} written, ${String(counts.removed)} removed`
    : "";
  return `pass ${String(pass)} ${namespace}: ${String(counts.keto)} listed in Keto, ${String(counts.spicedb)} in SpiceDB, ${String(counts.refused)} refused, ${String(counts.missing)} missing, ${String(counts.extra)} extra${changed}`;
}

interface AccessCopyDifference {
  readonly refused: number;
  readonly missing: readonly ProjectGrant[];
  readonly extra: readonly AccessCopyEntry[];
}

function accessCopyDifference(
  keto: ReadonlyMap<string, AccessCopyEntry>,
  spicedb: ReadonlyMap<string, AccessCopyEntry>,
  auditor: AccessCopyAuditor,
  refused: (entry: AccessCopyEntry, refusal: AccessCopyRefusal) => void,
): AccessCopyDifference {
  const accepted = new Set<string>();
  const missing: ProjectGrant[] = [];
  let refusedCount = 0;
  for (const [key, entry] of keto) {
    const refusal = auditor(entry.namespace, entry.tuple);
    const grant =
      refusal === undefined
        ? accessCopyGrant(entry.namespace, entry.tuple)
        : undefined;
    if (grant === undefined) {
      refusedCount += 1;
      refused(entry, refusal ?? "Unported");
      continue;
    }
    accepted.add(key);
    if (!spicedb.has(key)) missing.push(grant);
  }
  const extra = [...spicedb]
    .filter(([key]) => !accepted.has(key))
    .map(([, entry]) => entry);
  return { refused: refusedCount, missing, extra };
}

async function accessCopyChanged(
  grants: ProjectGrantWriter,
  difference: AccessCopyDifference,
): Promise<{ readonly written: number; readonly removed: number }> {
  for (
    let start = 0;
    start < difference.missing.length;
    start += accessCopyBatchGrantsMax
  )
    await grants.writeAll(
      difference.missing.slice(start, start + accessCopyBatchGrantsMax),
    );
  let removed = 0;
  for (const entry of difference.extra) {
    const grant = accessCopyGrant(entry.namespace, entry.tuple);
    if (grant === undefined) continue;
    await grants.remove(grant);
    removed += 1;
  }
  return { written: difference.missing.length, removed };
}

async function accessCopyPass(
  ports: AccessCopyPorts,
  settings: AccessCopySettings,
  pass: number,
  reported: (line: string) => void,
): Promise<AccessCopyResult> {
  const auditor = await ports.audit.read();
  const spicedb = await accessCopyStoreListed(
    ports.spicedb,
    "SpiceDB",
    settings.listingPagesMax,
  );
  const keto = await accessCopyStoreListed(
    ports.keto,
    "Keto",
    settings.listingPagesMax,
  );
  let refused = 0;
  let differing = false;
  for (const namespace of accessCopyNamespaces) {
    const ketoListed = keto.get(namespace) ?? new Map();
    const spicedbListed = spicedb.get(namespace) ?? new Map();
    const difference = accessCopyDifference(
      ketoListed,
      spicedbListed,
      auditor,
      (entry, refusal) => {
        reported(accessCopyRefusedLine(pass, namespace, entry.tuple, refusal));
      },
    );
    const changed = settings.apply
      ? await accessCopyChanged(ports.grants, difference)
      : { written: 0, removed: 0 };
    refused += difference.refused;
    differing ||= difference.missing.length + difference.extra.length > 0;
    reported(
      accessCopyCountsLine(
        pass,
        namespace,
        {
          keto: ketoListed.size,
          spicedb: spicedbListed.size,
          refused: difference.refused,
          missing: difference.missing.length,
          extra: difference.extra.length,
          ...changed,
        },
        settings.apply,
      ),
    );
  }
  return { passes: pass, refused, differing };
}

export async function accessCopied(
  ports: AccessCopyPorts,
  settings: AccessCopySettings,
  reported: (line: string) => void,
): Promise<AccessCopyResult> {
  if (!Number.isSafeInteger(settings.listingPagesMax))
    throw new RangeError("access copy: the listing bound is no integer");
  if (settings.listingPagesMax < 1)
    throw new RangeError("access copy: the listing bound is below one");
  if (!(await ports.spicedbReadiness.ready())) throw new AccessCopyUnready();
  const passesMax = settings.apply ? accessCopyPassesMax : 1;
  let found = await accessCopyPass(ports, settings, 1, reported);
  while (found.differing && found.passes < passesMax)
    found = await accessCopyPass(ports, settings, found.passes + 1, reported);
  return found;
}

export function accessCopyExitCode(result: AccessCopyResult): 0 | 1 {
  return result.differing || result.refused > 0 ? 1 : 0;
}
