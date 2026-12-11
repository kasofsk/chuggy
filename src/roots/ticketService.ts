/**
 * The ticket service as a process.
 *
 * TWO COPIES SHARE THE WORK, AND NOTHING NEW HOLDS THEM APART. A project's
 * turn is taken under its own lease, and every decision commits in one
 * transaction that holds the project row and refuses a lease that is not the
 * row's, whose fencing epoch has moved, or whose head is not the journal's.
 * What a turn does outside that transaction only reads, so a copy fenced
 * mid-turn has done nothing another must undo, and each input is decided
 * once. Copies sharing one configured `owner` are one holder to that lease, so
 * each may take a project from the other mid-turn rather than wait, and the
 * turn it was taken from commits nothing.
 */

import { pathToFileURL } from "node:url";

import { z } from "zod";

import type {
  ServiceRuntime,
  ServiceStopResult,
} from "../interpreter/serviceRuntime.ts";
import {
  commandDatabaseConfig,
  commandDatabaseSchema,
  commandRuntimeSchema,
  decodedCommandConfiguration,
  positiveInteger,
} from "./commandConfig.ts";
import { domainConfigurationSchema } from "../interpreter/domainConfiguration.ts";
import { asRepositoryId } from "../interpreter/finalizer.ts";
import {
  ticketServiceProcessRoot,
  type TicketServiceProcessRootConfig,
} from "./controlPlane.ts";

const configurationVariable = "CHUG_TICKET_SERVICE_CONFIG";

const positiveNumber = z.number().positive().finite();
const configurationSchema = z
  .object({
    database: commandDatabaseSchema,
    runtime: commandRuntimeSchema,
    pass: z
      .object({
        projectsPerPassMax: positiveInteger,
        projectLeaseSeconds: positiveNumber,
      })
      .strict(),
    domain: domainConfigurationSchema,
    rework: z.object({ cyclesMax: z.number().int().nonnegative() }).strict(),
    owner: z.string().min(1),
    artifacts: z.object({ root: z.string().min(1) }).strict(),
    forge: z
      .object({
        appId: z.string().min(1),
        keyFile: z.string().min(1),
        apiUrl: z.string().min(1).optional(),
        timeoutMs: positiveInteger.optional(),
      })
      .strict()
      .optional(),
    source: z
      .object({
        scratchDirectory: z.string().min(1),
        identity: z
          .object({ name: z.string().min(1), email: z.string().min(1) })
          .strict(),
        environment: z.record(z.string(), z.string().optional()),
        sources: z
          .array(
            z
              .object({
                repository: z.string().min(1),
                credentialReference: z.string().min(1).optional(),
                path: z.string().min(1),
              })
              .strict(),
          )
          .optional(),
        credentialBytesMax: positiveInteger.optional(),
        credentialUsername: z.string().min(1).optional(),
        localTimeoutSecsMax: positiveInteger.optional(),
        remoteTimeoutSecsMax: positiveInteger.optional(),
        promotionTimeoutSecsMax: positiveInteger.optional(),
      })
      .strict(),
    ticket: z
      .object({
        agingIntervalSeconds: positiveNumber,
        ordinarySoftLimit: positiveInteger,
        mailboxHardLimit: positiveInteger,
        writerDecisionQuantum: positiveInteger,
        writerTimeQuantumMilliseconds: positiveNumber,
        backpressureRetryAfterSeconds: positiveNumber,
      })
      .strict()
      .optional(),
  })
  .strict();

export type TicketServiceCommandResult =
  | { readonly outcome: "Stopped"; readonly stop: ServiceStopResult }
  | {
      readonly outcome: "CouldNotRun";
      readonly precondition: string;
      readonly verdict: "Refused" | "Undecided";
      readonly why: string;
    }
  | { readonly outcome: "Failed"; readonly failure: string };

export interface TicketServiceCommandExit {
  readonly code: 0 | 1 | 2 | 3;
  readonly diagnostic?: string;
}

interface ProcessSignals {
  once(signal: NodeJS.Signals, listener: () => void): unknown;
  removeListener(signal: NodeJS.Signals, listener: () => void): unknown;
}

export function ticketServiceConfiguration(
  environment: NodeJS.ProcessEnv,
): TicketServiceProcessRootConfig {
  const data = decodedCommandConfiguration(
    configurationVariable,
    configurationSchema,
    environment,
  );
  if (
    data.ticket !== undefined &&
    data.ticket.ordinarySoftLimit >= data.ticket.mailboxHardLimit
  )
    throw new Error(`${configurationVariable}.ticket count bounds are invalid`);
  const sources = data.source.sources ?? [];
  if (data.forge === undefined && sources.length === 0)
    throw new Error(
      `${configurationVariable}.forge or ${configurationVariable}.source.sources is required`,
    );
  return {
    database: commandDatabaseConfig(data.database),
    runtime: data.runtime,
    pass: data.pass,
    domain: data.domain,
    rework: data.rework,
    owner: data.owner,
    artifacts: { root: data.artifacts.root },
    source: {
      scratchDirectory: data.source.scratchDirectory,
      identity: data.source.identity,
      environment: data.source.environment,
      sources: sources.map((source) => ({
        repository: asRepositoryId(source.repository),
        path: source.path,
        ...(source.credentialReference === undefined
          ? {}
          : { credentialReference: source.credentialReference }),
      })),
      ...(data.source.credentialBytesMax === undefined
        ? {}
        : { credentialBytesMax: data.source.credentialBytesMax }),
      ...(data.source.credentialUsername === undefined
        ? {}
        : { credentialUsername: data.source.credentialUsername }),
      ...(data.source.localTimeoutSecsMax === undefined
        ? {}
        : { localTimeoutSecsMax: data.source.localTimeoutSecsMax }),
      ...(data.source.remoteTimeoutSecsMax === undefined
        ? {}
        : { remoteTimeoutSecsMax: data.source.remoteTimeoutSecsMax }),
      ...(data.source.promotionTimeoutSecsMax === undefined
        ? {}
        : { promotionTimeoutSecsMax: data.source.promotionTimeoutSecsMax }),
    },
    ...(data.forge === undefined
      ? {}
      : {
          forge: {
            appId: data.forge.appId,
            keyFile: data.forge.keyFile,
            ...(data.forge.apiUrl === undefined
              ? {}
              : { apiUrl: data.forge.apiUrl }),
            ...(data.forge.timeoutMs === undefined
              ? {}
              : { requestTimeoutMs: data.forge.timeoutMs }),
          },
        }),
    ...(data.ticket === undefined ? {} : { ticket: data.ticket }),
  };
}

export async function runTicketService(
  runtime: ServiceRuntime,
  signals: ProcessSignals = process,
): Promise<TicketServiceCommandResult> {
  let stop: Promise<ServiceStopResult> | undefined;
  let signalReceived!: () => void;
  const signal = new Promise<void>((resolve) => {
    signalReceived = resolve;
  });
  const terminate = (): void => {
    stop ??= runtime.stop();
    signalReceived();
  };
  for (const name of ["SIGINT", "SIGTERM"] as const)
    signals.once(name, terminate);
  try {
    const started = await Promise.race([
      runtime.start(),
      signal.then(() => ({ started: "Stopped" }) as const),
    ]);
    if (started.started === "CouldNotRun") {
      await runtime.stop();
      return {
        outcome: "CouldNotRun",
        precondition: started.precondition,
        verdict: started.verdict,
        why: started.why,
      };
    }
    if (started.started === "Stopped")
      return { outcome: "Stopped", stop: await (stop ?? runtime.stop()) };
    const completion = await Promise.race([
      runtime
        .settled()
        .then((health) => ({ kind: "settled", health }) as const),
      signal.then(() => ({ kind: "signal" }) as const),
    ]);
    if (completion.kind === "settled" && !completion.health.live) {
      await runtime.stop();
      return {
        outcome: "Failed",
        failure: completion.health.failure ?? "unknown runtime failure",
      };
    }
    return { outcome: "Stopped", stop: await (stop ?? runtime.stop()) };
  } finally {
    for (const name of ["SIGINT", "SIGTERM"] as const)
      signals.removeListener(name, terminate);
  }
}

export async function ticketServiceMain(
  environment: NodeJS.ProcessEnv,
  root: (
    config: TicketServiceProcessRootConfig,
  ) => ServiceRuntime = ticketServiceProcessRoot,
  signals: ProcessSignals = process,
): Promise<TicketServiceCommandExit> {
  let config: TicketServiceProcessRootConfig;
  try {
    config = ticketServiceConfiguration(environment);
  } catch (failure) {
    const message =
      failure instanceof Error ? failure.message : "invalid configuration";
    return {
      code: 2,
      diagnostic: `ticket service configuration: ${message}`,
    };
  }
  let result: TicketServiceCommandResult;
  try {
    result = await runTicketService(root(config), signals);
  } catch (failure) {
    const message =
      failure instanceof Error ? failure.message : "unknown failure";
    return { code: 1, diagnostic: `ticket service failed: ${message}` };
  }
  if (result.outcome === "CouldNotRun") {
    return {
      code: 3,
      diagnostic: `ticket service could not run: ${result.precondition} ${result.verdict.toLowerCase()} — ${result.why}`,
    };
  }
  if (result.outcome === "Failed") {
    return { code: 1, diagnostic: `ticket service failed: ${result.failure}` };
  }
  if (result.stop.stopped === "DrainExpired")
    return {
      code: 1,
      diagnostic: "ticket service failed: shutdown drain expired",
    };
  return { code: 0 };
}

if (
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href
)
  await ticketServiceMain(process.env).then((result) => {
    if (result.diagnostic !== undefined)
      process.stderr.write(`${result.diagnostic}\n`);
    process.exitCode = result.code;
  });
