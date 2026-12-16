import type { EscalationKind } from "../../src/contract/rosters.ts";
import type { Partition } from "../../src/interpreter/projectStore.ts";
import type { NativeActionResolution } from "../../src/interpreter/projectCommand.ts";
import {
  postgresHarnessSubmission,
  type PostgresHarness,
  type PostgresTransaction,
} from "./harness.ts";

export interface SeededAction {
  readonly ticket: number;
  readonly sequence: number;
  readonly escalation: EscalationKind;
  readonly offers: readonly NativeActionResolution[];
}

async function seededEpoch(harness: PostgresHarness): Promise<string> {
  const found = await harness.query(
    "SELECT epoch FROM recovery_epoch ORDER BY ordinal DESC LIMIT 1",
  );
  const epoch = found[0]?.["epoch"];
  if (typeof epoch !== "string")
    throw new Error("native action fixture: the harness established no epoch");
  return epoch;
}

const seededEvent: unknown = { type: "TicketRevoked", value: 1 };

async function seededFence(
  seeding: PostgresTransaction,
  partition: Partition,
  label: string,
  sequence: number,
  operation: string,
  epoch: string,
  event: unknown = seededEvent,
): Promise<void> {
  await seeding.query(
    `UPDATE decision_input SET state='Journaled', decided_seq=$3, terminal_at=now()
      WHERE tenant=$1 AND project=$2 AND input_kind='Operation' AND input_id=$4`,
    [partition.tenant, partition.project, sequence, operation],
  );
  await seeding.query(
    `INSERT INTO journal_entry
       (tenant,project,seq,entry,entry_digest,prev_digest,owner,fencing_epoch,
        recovery_epoch,cause_kind,cause_id)
     VALUES ($1,$2,$3,jsonb_build_object('seq',$3::bigint,'event',$7::jsonb)::text,
             $4,'genesis','owner',1,$5,'Operation',$6)`,
    [
      partition.tenant,
      partition.project,
      sequence,
      `digest-${label}`,
      epoch,
      operation,
      JSON.stringify(event),
    ],
  );
}

export async function seedJournalEntry(
  harness: PostgresHarness,
  partition: Partition,
  label: string,
  sequence: number,
  event: unknown = seededEvent,
): Promise<void> {
  const submission = postgresHarnessSubmission(partition, label);
  await harness.inbox.accept(submission);
  const epoch = await seededEpoch(harness);
  const seeding = await harness.begin();
  await seededFence(
    seeding,
    partition,
    label,
    sequence,
    submission.operation,
    epoch,
    event,
  );
  await seeding.commit();
}

export async function seedOpenAction(
  harness: PostgresHarness,
  partition: Partition,
  label: string,
  action: SeededAction,
): Promise<string> {
  const submission = postgresHarnessSubmission(partition, label);
  await harness.inbox.accept(submission);
  const epoch = await seededEpoch(harness);
  const seeding = await harness.begin();
  await seededFence(
    seeding,
    partition,
    label,
    action.sequence,
    submission.operation,
    epoch,
  );
  await seeding.query(
    `INSERT INTO ticket_projection (tenant,project,ticket,phase,seq,escalation)
     VALUES ($1,$2,$3,$4,$5,$6)`,
    [
      partition.tenant,
      partition.project,
      action.ticket,
      "Escalated",
      action.sequence,
      action.escalation,
    ],
  );
  await seeding.query(
    `INSERT INTO native_action
       (tenant,project,action,authorizing_seq,effect_position,ticket,
        action_version,kind,escalation,required_capability)
     VALUES ($1,$2,$3,$4,0,$5,$4,'TicketEscalation',$6,'ResolveTicket')`,
    [
      partition.tenant,
      partition.project,
      label,
      action.sequence,
      action.ticket,
      action.escalation,
    ],
  );
  for (const offered of action.offers)
    await seeding.query(
      `INSERT INTO native_action_resolution (tenant,project,action,resolution)
       VALUES ($1,$2,$3,$4)`,
      [partition.tenant, partition.project, label, offered],
    );
  await seeding.commit();
  return label;
}
