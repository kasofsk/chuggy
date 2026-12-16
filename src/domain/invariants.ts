import { type Config } from "./config.ts";
import { releasedTicketBounded } from "./config.ts";
import { liveTickets, ticketAt } from "./ticketGraph.ts";
import { coveredSet, stuckSet, subsetOf } from "./derived.ts";
import type {
  LastDecision,
  Ticket,
  TicketGraph,
  TicketLedger,
} from "./generated/modelTypes.ts";
import { type TicketId } from "./ids.ts";
import { taskIdentityValid } from "./task.ts";
import { instanceEquals, instanceValid, stagesEqual } from "./evaluation.ts";
import { waitsOn } from "./enablement.ts";
import {
  artifactOf,
  evaluationSpawnTotal,
  ledgerInstances,
  liveTasks,
} from "./ticket.ts";
import {
  decisionValid,
  dependencyGraphAcyclic,
  graphInvariant,
} from "./decisionValid.ts";
import { evolve } from "./evolve.ts";
import { graphEquals, releasedTicketEquals } from "./equality.ts";
import { isPending, isTerminal } from "./phase.ts";
import { ledgerAt, type Ledgers } from "./ledger.ts";

export interface StepView {
  readonly pre: TicketGraph;
  readonly preLedgers: Ledgers;
  readonly last: LastDecision;
  readonly post: TicketGraph;
  readonly postLedgers: Ledgers;
}

export type Invariant = (config: Config, view: StepView) => boolean;

export interface NamedInvariant {
  readonly invariant: string;
  readonly holds: Invariant;
}

function everyLiveTicket(
  graph: TicketGraph,
  holds: (ticket: Ticket, id: TicketId) => boolean,
): boolean {
  return liveTickets(graph).every((id) => holds(ticketAt(graph, id), id));
}

function everyLiveLedger(
  view: StepView,
  holds: (ticket: Ticket, ledger: TicketLedger, id: TicketId) => boolean,
): boolean {
  return liveTickets(view.post).every((id) => {
    const ledger = view.postLedgers.get(id);
    return ledger !== undefined && holds(ticketAt(view.post, id), ledger, id);
  });
}

export const graphWellFormed: Invariant = (_config, view) =>
  graphInvariant(view.post);

export const completionExclusive: Invariant = (_config, view) =>
  everyLiveLedger(
    view,
    (t, l) =>
      l.completions <= 1 && (l.completions === 1) === (t.state === "Done"),
  );

export const revokedNeverCompletes: Invariant = (_config, view) =>
  everyLiveLedger(view, (t, l) => t.state !== "Revoked" || l.completions === 0);

export const artifactWellFormed: Invariant = (_config, view) =>
  everyLiveLedger(
    view,
    (t, l) => t.state !== "Done" || artifactOf(t, l) !== "NoArtifact",
  );

export const terminalsAbsorbing: Invariant = (_config, view) =>
  liveTickets(view.pre).every((id) => {
    const before = ticketAt(view.pre, id).state;
    if (!isTerminal(before)) return true;
    const after = view.post.tickets.get(id);
    return after !== undefined && after.state === before;
  });

export const evaluationsWellFormed: Invariant = (_config, view) =>
  everyLiveLedger(view, (t, l, id) => {
    const instances = ledgerInstances(t, l);
    return instances.every((instance, index) => {
      const previous = instances[index - 1];
      return (
        instanceValid(instance) &&
        instance.input.ticket === id &&
        stagesEqual(instance.plan.stages, t.definition.evaluationPlan.stages) &&
        instance.workCycle <= t.workCyclesStarted &&
        (previous === undefined || previous.workCycle < instance.workCycle)
      );
    });
  });

export const evaluationsMonotone: Invariant = (_config, view) =>
  [...view.preLedgers.keys()].every((id) => {
    const after = view.postLedgers.get(id);
    if (after === undefined) return false;
    const before = ledgerAt(view.preLedgers, id).closedEvaluations;
    return (
      after.closedEvaluations.length >= before.length &&
      before.every((instance, index) => {
        const kept = after.closedEvaluations[index];
        return kept !== undefined && instanceEquals(instance, kept);
      })
    );
  });

export const idsAccounted: Invariant = (_config, view) =>
  everyLiveLedger(
    view,
    (t, l) =>
      l.spawned ===
      t.workCyclesStarted + evaluationSpawnTotal(ledgerInstances(t, l)),
  );

export const taskIdentitiesValid: Invariant = (_config, view) =>
  everyLiveTicket(view.post, (t) => liveTasks(t).every(taskIdentityValid));

export const definitionsWellFormed: Invariant = (config, view) =>
  everyLiveTicket(view.post, (t) =>
    releasedTicketBounded(config, t.definition),
  );

export const revisionsAccounted: Invariant = (_config, view) =>
  everyLiveTicket(view.post, (t, id) => {
    const before = view.pre.tickets.get(id);
    if (before === undefined) return t.revision === 1;
    const kept =
      releasedTicketEquals(t.definition, before.definition) &&
      t.revision === before.revision;
    const updated =
      isPending(before.state) &&
      isPending(t.state) &&
      t.revision === before.revision + 1;
    return kept || updated;
  });

export const decisionsValid: Invariant = (_config, view) => {
  if (view.last === "NoDecision") return true;
  if (view.last.type === "Refused") {
    return (
      decisionValid(view.pre, {
        type: "TicketRefused",
        value: view.last.value,
      }) && graphEquals(view.post, view.pre)
    );
  }
  return decisionValid(view.pre, {
    type: "TicketDecided",
    value: view.last.value,
  });
};

export const eventsNeverIdentity: Invariant = (_config, view) =>
  view.last === "NoDecision" ||
  view.last.type !== "Decided" ||
  !graphEquals(evolve(view.pre, view.last.value.event), view.pre);

export const depsAcyclic: Invariant = (_config, view) => {
  const live = new Set<number>(liveTickets(view.post));
  return (
    liveTickets(view.post).every((id) =>
      [...waitsOn(view.post, id)].every((d) => live.has(d)),
    ) && dependencyGraphAcyclic(view.post)
  );
};

export const ticketIdsWellFormed: Invariant = (config, view) => {
  const universeCeiling = config.nTickets * 2;
  const live = liveTickets(view.post);
  return (
    live.every((id) => id >= 1 && id <= universeCeiling) &&
    live.length <= config.nTickets &&
    view.postLedgers.size === live.length &&
    live.every((id) => view.postLedgers.has(id))
  );
};

export const stuckSubsetCovered: Invariant = (_config, view) =>
  subsetOf(stuckSet(view.post), coveredSet(view.post));

export const invariantBundle: readonly NamedInvariant[] = [
  { invariant: "graphWellFormed", holds: graphWellFormed },
  { invariant: "completionExclusive", holds: completionExclusive },
  { invariant: "revokedNeverCompletes", holds: revokedNeverCompletes },
  { invariant: "artifactWellFormed", holds: artifactWellFormed },
  { invariant: "terminalsAbsorbing", holds: terminalsAbsorbing },
  { invariant: "evaluationsWellFormed", holds: evaluationsWellFormed },
  { invariant: "evaluationsMonotone", holds: evaluationsMonotone },
  { invariant: "idsAccounted", holds: idsAccounted },
  { invariant: "taskIdentitiesValid", holds: taskIdentitiesValid },
  { invariant: "definitionsWellFormed", holds: definitionsWellFormed },
  { invariant: "revisionsAccounted", holds: revisionsAccounted },
  { invariant: "decisionsValid", holds: decisionsValid },
  { invariant: "eventsNeverIdentity", holds: eventsNeverIdentity },
  { invariant: "depsAcyclic", holds: depsAcyclic },
  { invariant: "ticketIdsWellFormed", holds: ticketIdsWellFormed },
  { invariant: "stuckSubsetCovered", holds: stuckSubsetCovered },
];

export function failedInvariants(
  config: Config,
  view: StepView,
): readonly string[] {
  return invariantBundle
    .filter((member) => !member.holds(config, view))
    .map((member) => member.invariant);
}

export function allInvariants(config: Config, view: StepView): boolean {
  return invariantBundle.every((member) => member.holds(config, view));
}
