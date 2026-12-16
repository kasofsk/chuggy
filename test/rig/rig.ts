import { execFile, spawn } from "node:child_process";
import type { ChildProcess } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

import { expect, test as base } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { nativeHttpMediaType } from "../../src/contract/http.ts";
import {
  configurationsResponseSchema,
  draftInitializationResponseSchema,
  draftResponseSchema,
} from "../../src/contract/responses.ts";
import { rigCouldNotRunPrefix } from "./verdict.ts";

const runCommand = promisify(execFile);

export interface RigEnvironment {
  readonly consoleUrl: string;
  readonly apiUrl: string;
  readonly user: string;
  readonly password: string;
  readonly tenant: string;
  readonly project: string;
  readonly ssh: string;
  readonly evidenceDir: string;
}

export const acceptanceIntentPrefix = "rig acceptance";

export const frameTimeoutMs = 30_000;

export const mutationTimeoutMs = 90_000;

export const signInTimeoutMs = 90_000;

export const recoveryTimeoutMs = 180_000;

export const rigCommandTimeoutMs = 60_000;

export const restartAttemptsMax = 20;
export const restartAttemptWaitMs = 3_000;

export const rigNamespace = "chuggy";
export const rigDeploymentKind = "deployment";
export const rigApiDeployment = "chuggy-api";
export const rigActorDeployment = "chuggy-ticket-service";
export const rigDatabasePod = "postgres-0";
export const rigDatabase = "chuggy";

export const streamConnectionsVariable = "CHUG_API_STREAM_CONNECTIONS_MAX";

export const listenerTerminationQuery =
  "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query='LISTEN chuggy_project_change'";

function required(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.length === 0)
    throw new Error(
      `${name} is required; \`just acceptance\` names the whole set`,
    );
  return value;
}

function environment(): RigEnvironment {
  return {
    consoleUrl: required("CHUG_RIG_CONSOLE_URL").replace(/\/+$/u, ""),
    apiUrl: required("CHUG_RIG_API_URL").replace(/\/+$/u, ""),
    user: required("CHUG_RIG_USER"),
    password: required("CHUG_RIG_PASSWORD"),
    tenant: required("CHUG_RIG_TENANT"),
    project: required("CHUG_RIG_PROJECT"),
    ssh: required("CHUG_RIG_SSH"),
    evidenceDir:
      process.env["CHUG_RIG_EVIDENCE_DIR"] ??
      join(tmpdir(), "chuggy-rig-acceptance"),
  };
}

export const rig = environment();

export function projectUrl(): string {
  return `${rig.consoleUrl}/${rig.tenant}/${rig.project}`;
}

function projectPath(): string {
  return `/tenants/${rig.tenant}/projects/${rig.project}`;
}

function quoted(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function couldNotAsk(command: readonly string[], failure: unknown): Error {
  const said =
    failure instanceof Error && "stderr" in failure
      ? failure.stderr
      : undefined;
  const detail = typeof said === "string" && said.trim().length > 0 ? said : "";
  return new Error(
    `${rigCouldNotRunPrefix}: ${command.join(" ")}${detail === "" ? "" : ` — ${detail.trim()}`}`,
  );
}

export async function onRig(command: readonly string[]): Promise<string> {
  try {
    const done = await runCommand(
      "ssh",
      [rig.ssh, command.map(quoted).join(" ")],
      { timeout: rigCommandTimeoutMs },
    );
    return done.stdout;
  } catch (failure: unknown) {
    throw couldNotAsk(command, failure);
  }
}

export async function deploymentReady(name: string): Promise<boolean> {
  const replicas = await onRig([
    "kubectl",
    "-n",
    rigNamespace,
    "get",
    rigDeploymentKind,
    name,
    "-o",
    "jsonpath={.status.readyReplicas}",
  ]);
  return Number(replicas.trim()) > 0;
}

export async function apiRevision(): Promise<string> {
  const said = await onRig([
    "kubectl",
    "-n",
    rigNamespace,
    "get",
    rigDeploymentKind,
    rigApiDeployment,
    "-o",
    "jsonpath={.metadata.annotations.deployment\\.kubernetes\\.io/revision}",
  ]);
  return said.trim();
}

export async function streamConnectionsMax(whenUnset: number): Promise<number> {
  const said = await onRig([
    "kubectl",
    "-n",
    rigNamespace,
    "get",
    rigDeploymentKind,
    rigApiDeployment,
    "-o",
    `jsonpath={.spec.template.spec.containers[0].env[?(@.name=="${streamConnectionsVariable}")].value}`,
  ]);
  const named = Number(said.trim());
  return Number.isSafeInteger(named) && named > 0 ? named : whenUnset;
}

export async function terminateListener(): Promise<number> {
  const said = await onRig([
    "kubectl",
    "-n",
    rigNamespace,
    "exec",
    rigDatabasePod,
    "--",
    "psql",
    "-U",
    "postgres",
    "-d",
    rigDatabase,
    "-tAc",
    listenerTerminationQuery,
  ]);
  return said.split("\n").filter((line) => line.trim().length > 0).length;
}

export async function evidence(page: Page, name: string): Promise<void> {
  await mkdir(rig.evidenceDir, { recursive: true });
  await page.screenshot({
    path: join(rig.evidenceDir, `${name}.png`),
    fullPage: true,
  });
}

export function panel(page: Page, title: string): Locator {
  return page.locator("section.panel", {
    has: page.getByRole("heading", { name: title, exact: true }),
  });
}

export function ticketLink(within: Locator, ticket: number): Locator {
  return within.getByRole("link", { name: String(ticket), exact: true });
}

export function notLiveBanner(page: Page): Locator {
  return page.locator(".banner");
}

export function briefIntent(page: Page): Locator {
  return page.locator("p.intent");
}

export function inboxBadge(page: Page): Locator {
  return page.locator(".nav-count");
}

export async function inboxCount(page: Page): Promise<number> {
  const badge = inboxBadge(page);
  if ((await badge.count()) === 0) return 0;
  return Number.parseInt(await badge.innerText(), 10);
}

export async function signIn(page: Page): Promise<void> {
  await page.goto(`${rig.consoleUrl}/`);
  await page
    .getByRole("button", { name: "Sign in" })
    .click({ timeout: signInTimeoutMs });
  const identifier = page.locator('input[name="identifier"]');
  await identifier.waitFor({ state: "attached", timeout: signInTimeoutMs });
  await page.waitForLoadState("load", { timeout: signInTimeoutMs });
  const asked = page.locator('a[href="#use-password"]');
  if (await asked.isVisible()) await asked.click({ timeout: signInTimeoutMs });
  await identifier.waitFor({ timeout: signInTimeoutMs });
  await identifier.fill(rig.user);
  await page.locator('input[name="password"]').fill(rig.password);
  await page.locator('button[name="method"][value="password"]').click();
  await expect(page.locator(".brand")).toHaveText("chuggy", {
    timeout: signInTimeoutMs,
  });
}

export async function awaitLive(page: Page): Promise<void> {
  await expect(page.locator(".shell")).toHaveAttribute("data-stream", "live", {
    timeout: recoveryTimeoutMs,
  });
}

export async function openProject(page: Page): Promise<void> {
  await page.goto(projectUrl());
  await expect(panel(page, "up next")).toBeVisible({ timeout: frameTimeoutMs });
  await awaitLive(page);
}

export async function openTicketPage(
  page: Page,
  ticket: number,
): Promise<void> {
  await page.goto(`${projectUrl()}/tickets/${String(ticket)}`);
  await expect(panel(page, "brief")).toBeVisible({ timeout: frameTimeoutMs });
}

export async function openTicket(page: Page, ticket: number): Promise<void> {
  await openTicketPage(page, ticket);
  await awaitLive(page);
}

export function isStreamRequest(url: URL): boolean {
  return url.pathname.endsWith("/events");
}

const ticketPathPattern = /\/tickets\/(\d+)$/u;

export async function createTicket(
  page: Page,
  intent: string,
  dependsOn?: number,
): Promise<number> {
  await page.goto(`${projectUrl()}/tickets/new`);
  await page
    .getByPlaceholder("what this ticket is for")
    .fill(`${acceptanceIntentPrefix}, ${intent}`, { timeout: frameTimeoutMs });
  if (dependsOn !== undefined) {
    await page.getByText("Advanced", { exact: true }).click();
    await page
      .getByLabel(`Ticket ${String(dependsOn)}`, { exact: true })
      .check();
  }
  await page.getByRole("button", { name: "Create ticket" }).click();
  await page.waitForURL(ticketPathPattern, { timeout: mutationTimeoutMs });
  const found = ticketPathPattern.exec(new URL(page.url()).pathname);
  const ticket = found?.[1];
  if (ticket === undefined)
    throw new Error(
      `the address after creation names no ticket: ${page.url()}`,
    );
  return Number(ticket);
}

async function apiCall(
  bearer: string,
  method: string,
  path: string,
  body?: unknown,
): Promise<unknown> {
  const written =
    body === undefined ? {} : { "content-type": nativeHttpMediaType };
  const answered = await fetch(`${rig.apiUrl}${path}`, {
    method,
    headers: {
      authorization: `Bearer ${bearer}`,
      accept: nativeHttpMediaType,
      ...written,
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const said = await answered.text();
  if (!answered.ok)
    throw new Error(
      `${method} ${path} answered ${String(answered.status)}: ${said}`,
    );
  return said.length === 0 ? undefined : JSON.parse(said);
}

export async function readProjectStatus(bearer: string): Promise<number> {
  const answered = await fetch(`${rig.apiUrl}${projectPath()}?limit=1`, {
    headers: {
      authorization: `Bearer ${bearer}`,
      accept: nativeHttpMediaType,
    },
  });
  return answered.status;
}

async function readyRevision(bearer: string): Promise<string> {
  const answered = configurationsResponseSchema.parse(
    await apiCall(bearer, "GET", `${projectPath()}/configurations?limit=50`),
  );
  const ready = answered.configurations.find(
    (summary) => summary.readiness === "Ready",
  );
  if (ready === undefined)
    throw new Error(
      `${rig.tenant}/${rig.project} has no ready configuration to shape a draft with`,
    );
  return ready.revision;
}

function draftPath(ticket: number): string {
  return `${projectPath()}/drafts/${String(ticket)}`;
}

export async function createDraft(
  bearer: string,
  intent: string,
): Promise<number> {
  const revision = await readyRevision(bearer);
  const initialized = draftInitializationResponseSchema.parse(
    await apiCall(
      bearer,
      "GET",
      `${projectPath()}/draft-initializations/${revision}`,
    ),
  );
  const created = draftResponseSchema.parse(
    await apiCall(bearer, "POST", `${projectPath()}/drafts`, {
      configurationRevision: revision,
      configurationDigest: initialized.fence.configurationDigest,
      expectedProjectSequence: initialized.fence.projectSequence,
      authoring: initialized.defaults,
      brief: { intent: `${acceptanceIntentPrefix}, ${intent}`, links: [] },
    }),
  );
  return created.ticket;
}

export async function reviseDraftIntent(
  bearer: string,
  ticket: number,
  intent: string,
): Promise<string> {
  const path = draftPath(ticket);
  const written = `${acceptanceIntentPrefix}, ${intent}`;
  const draft = draftResponseSchema.parse(await apiCall(bearer, "GET", path));
  await apiCall(bearer, "PUT", path, {
    expectedVersion: draft.authoringVersion,
    configurationRevision: draft.configurationRevision,
    authoring: draft.authoring,
    brief: { links: [], ...draft.brief, intent: written },
  });
  return written;
}

export async function deleteDraft(
  bearer: string,
  ticket: number,
): Promise<void> {
  const path = draftPath(ticket);
  const draft = draftResponseSchema.parse(await apiCall(bearer, "GET", path));
  await apiCall(
    bearer,
    "DELETE",
    `${path}?expectedVersion=${String(draft.authoringVersion)}`,
  );
}

export async function throughRestart<T>(call: () => Promise<T>): Promise<T> {
  let last: unknown;
  for (let attempt = 0; attempt < restartAttemptsMax; attempt += 1) {
    try {
      return await call();
    } catch (failure: unknown) {
      last = failure;
      await new Promise((resolve) => setTimeout(resolve, restartAttemptWaitMs));
    }
  }
  throw last instanceof Error
    ? last
    : new Error("the call did not answer across the restart");
}

export interface HeldStreams {
  readonly connected: number;
  readonly close: () => void;
}

function streamProcess(bearer: string): ChildProcess {
  return spawn(
    "curl",
    [
      "-sS",
      "-N",
      "--http1.1",
      "-H",
      `authorization: Bearer ${bearer}`,
      "-H",
      "accept: text/event-stream",
      `${rig.apiUrl}${projectPath()}/events`,
    ],
    { stdio: ["ignore", "pipe", "ignore"] },
  );
}

export const streamOpeningFrame = "event: ready";

export async function holdStreams(
  bearer: string,
  count: number,
  answerWaitMsMax: number,
): Promise<HeldStreams> {
  const held: ChildProcess[] = [];
  const answered = new Set<number>();
  const all = Promise.withResolvers<undefined>();
  for (let opened = 0; opened < count; opened += 1) {
    const child = streamProcess(bearer);
    const at = opened;
    child.stdout?.on("data", (chunk: Buffer) => {
      if (!chunk.toString("utf8").includes(streamOpeningFrame)) return;
      answered.add(at);
      if (answered.size === count) all.resolve(undefined);
    });
    held.push(child);
  }
  if (count === 0) all.resolve(undefined);
  const bound = setTimeout(() => {
    all.resolve(undefined);
  }, answerWaitMsMax);
  await all.promise;
  clearTimeout(bound);
  return {
    connected: answered.size,
    close: () => {
      for (const child of held) child.kill("SIGKILL");
    },
  };
}

function bearerWatch(page: Page): () => string {
  let held: string | undefined;
  page.on("request", (request) => {
    const authorization = request.headers()["authorization"];
    if (authorization !== undefined && authorization.startsWith("Bearer "))
      held = authorization.slice("Bearer ".length);
  });
  return () => {
    if (held === undefined)
      throw new Error("the console has sent no bearer to read");
    return held;
  };
}

export interface SignedIn {
  readonly page: Page;
  readonly bearer: () => string;
}

export const drill = base.extend<{ readonly signedIn: SignedIn }>({
  signedIn: async ({ page }, use) => {
    const bearer = bearerWatch(page);
    await signIn(page);
    await use({ page, bearer });
  },
});
