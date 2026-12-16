import { createHash } from "node:crypto";
import { sql } from "@ts-safeql/sql-tag";
import type pg from "pg";

import {
  canonicalInputBundle,
  type CanonicalFinalization,
} from "../../interpreter/finalizerPreparation.ts";
import type {
  InputBundle,
  InputBundleId,
  InputBundleReference,
} from "../../interpreter/finalizer.ts";
import type { Partition } from "../../interpreter/projectStore.ts";

export function postgresInputBundleDigest(
  canonical: CanonicalFinalization,
): string {
  return createHash("sha256").update(canonical, "utf8").digest("hex");
}

export function postgresInputBundleOf(
  partition: Partition,
  bundle: InputBundleId,
  references: readonly InputBundleReference[],
): InputBundle {
  return {
    bundle,
    digest: postgresInputBundleDigest(
      canonicalInputBundle(partition, bundle, references),
    ),
    references,
  };
}

export async function postgresInputBundleWrite(
  client: pg.PoolClient,
  partition: Partition,
  bundle: InputBundle,
): Promise<void> {
  await client.query(
    sql`INSERT INTO input_bundle (tenant, project, bundle, digest)
     VALUES (${partition.tenant},${partition.project},${bundle.bundle},${bundle.digest})`,
  );
  const ordinals = bundle.references.map((_reference, index) => index + 1);
  const kinds = bundle.references.map((reference) => reference.kind);
  const references = bundle.references.map((reference) => reference.reference);
  const digests = bundle.references.map(
    (reference) => reference.digest ?? null,
  );
  await client.query(
    sql`INSERT INTO input_bundle_reference
       (tenant, project, bundle, ordinal, reference_kind, reference_id, reference_digest)
     SELECT ${partition.tenant}, ${partition.project}, ${bundle.bundle},
            ordinal, kind, reference, digest
       FROM unnest(${ordinals}::integer[], ${kinds}::text[], ${references}::text[],
                   ${digests}::text[])
         AS r(ordinal, kind, reference, digest)`,
  );
}
