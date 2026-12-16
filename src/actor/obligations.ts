import type { Config } from "../domain/config.ts";
import { liveTickets } from "../domain/ticketGraph.ts";
import { graphEquals, ledgersEqual } from "../domain/equality.ts";
import { ledgerAt } from "../domain/ledger.ts";
import { journalLegalOn, replayJournal } from "./journal.ts";
import { memoryGraph, memoryLedgers, type ActorState } from "./state.ts";
import {
  journalCompletions,
  journalSpawns,
  worldCompletions,
  worldSpawns,
} from "./world.ts";

export type RefinementObligation = (
  config: Config,
  state: ActorState,
) => boolean;

export interface NamedObligation {
  readonly obligation: string;
  readonly holds: RefinementObligation;
}

export const journalLegal: RefinementObligation = (_config, state) =>
  journalLegalOn(state.journal);

export const recoveryComplete: RefinementObligation = (_config, state) => {
  const replayed = replayJournal(state.journal);
  return (
    graphEquals(replayed.graph, memoryGraph(state)) &&
    ledgersEqual(replayed.ledgers, memoryLedgers(state))
  );
};

export const executorSound: RefinementObligation = (_config, state) => {
  if (state.applied < 0 || state.applied > state.journal.length) return false;
  if (state.worldEffects.size > state.journal.length) return false;
  for (let seq = 1; seq <= state.worldEffects.size; seq++) {
    if (!state.worldEffects.has(seq)) return false;
  }
  return true;
};

export const journalCompletionsMatchLedger: RefinementObligation = (
  _config,
  state,
) =>
  liveTickets(memoryGraph(state)).every(
    (ticket) =>
      journalCompletions(state, ticket) ===
      ledgerAt(memoryLedgers(state), ticket).completions,
  );

export const journalCoversWorld: RefinementObligation = (_config, state) =>
  state.orphans.length === 0;

export const noDoubleSpentWork: RefinementObligation = (_config, state) =>
  liveTickets(memoryGraph(state)).every(
    (ticket) => worldSpawns(state, ticket) <= journalSpawns(state, ticket),
  );

export const noDuplicateCycle: RefinementObligation = (_config, state) =>
  liveTickets(memoryGraph(state)).every(
    (ticket) => worldCompletions(state, ticket) <= 1,
  );

export const refinementCore: readonly NamedObligation[] = [
  { obligation: "journalLegal", holds: journalLegal },
  { obligation: "recoveryComplete", holds: recoveryComplete },
  { obligation: "executorSound", holds: executorSound },
  {
    obligation: "journalCompletionsMatchLedger",
    holds: journalCompletionsMatchLedger,
  },
];

export const refinementInvariants: readonly NamedObligation[] = [
  ...refinementCore,
  { obligation: "journalCoversWorld", holds: journalCoversWorld },
  { obligation: "noDoubleSpentWork", holds: noDoubleSpentWork },
  { obligation: "noDuplicateCycle", holds: noDuplicateCycle },
];

export function failedObligations(
  config: Config,
  state: ActorState,
  bundle: readonly NamedObligation[],
): readonly string[] {
  return bundle
    .filter((member) => !member.holds(config, state))
    .map((member) => member.obligation);
}

export function obligationsHold(
  config: Config,
  state: ActorState,
  bundle: readonly NamedObligation[],
): boolean {
  return bundle.every((member) => member.holds(config, state));
}
