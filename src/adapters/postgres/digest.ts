import { createHash } from "node:crypto";

import type { DecisionCause } from "../../interpreter/projectDecision.ts";
import type { ConfigurationPin } from "../../interpreter/projectDecision.ts";
import type { Partition } from "../../interpreter/projectStore.ts";

const journalChainFormat = "chuggy:journal:v1";
const journalEnvelopeFormat = "chuggy:journal-envelope:v2";

export interface JournalIntegrityEnvelope {
  readonly entryText: string;
  readonly cause: DecisionCause;
  readonly configuration: ConfigurationPin;
  readonly eventSchemaVersion: number;
  readonly decisionSemanticsVersion: number;
}

function journalChainInput(parts: readonly string[]): string {
  return parts.map((part) => `${String(part.length)}:${part}`).join("");
}

export function journalChainGenesis(partition: Partition): string {
  return createHash("sha256")
    .update(
      journalChainInput([
        journalChainFormat,
        "genesis",
        partition.tenant,
        partition.project,
      ]),
    )
    .digest("hex");
}

export function journalChainDigest(
  partition: Partition,
  previous: string,
  entryText: string,
): string {
  return createHash("sha256")
    .update(
      journalChainInput([
        journalChainFormat,
        partition.tenant,
        partition.project,
        previous,
        entryText,
      ]),
    )
    .digest("hex");
}

export function journalEnvelopeDigest(
  partition: Partition,
  previous: string,
  envelope: JournalIntegrityEnvelope,
): string {
  const configuration = envelope.configuration;
  return createHash("sha256")
    .update(
      journalChainInput([
        journalEnvelopeFormat,
        partition.tenant,
        partition.project,
        previous,
        envelope.entryText,
        envelope.cause.kind,
        envelope.cause.id,
        String(envelope.eventSchemaVersion),
        String(envelope.decisionSemanticsVersion),
        configuration.configurationRevision,
        configuration.configurationDigest,
      ]),
    )
    .digest("hex");
}
