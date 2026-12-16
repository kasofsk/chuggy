import assert from "node:assert/strict";
import { join } from "node:path";

import { boxActOf } from "../../ui/chuggy-ui/test/setupRunnerBox.ts";
import { rosterLines } from "../../ui/chuggy-ui/test/setupRunnerRoster.ts";
import type { PlacementRoute } from "../../src/contract/rosters.ts";
import {
  setupSiteAt,
  setupSiteMember,
} from "../../ui/chuggy-ui/test/setupSite.ts";

import {
  machineAskers,
  machineLoginSecret,
  machineStoodIn,
} from "./machine.ts";
import type { Machine } from "./machine.ts";
import { machineNamePart } from "./machineShape.ts";
import { dialect, making, program, signedIn, userSaid } from "./program.ts";
import type { Home, Ran } from "./program.ts";
import type { StandIn } from "./standIn.ts";

const made = making();

export interface Stood {
  readonly installation: StandIn;
  readonly home: Home;
  readonly machine: Machine;
}

export const stoodAll: Stood[] = [];

export const runnerAlone = [
  "runner",
  "--workspace",
  "acme",
  "--project",
  "widgets",
];
export const runner = [...runnerAlone, "--chat-host", "yes"];
export const flags = "--workspace acme --project widgets";
export const personalFile = `acme.${machineNamePart(setupSiteMember)}.json`;
export const unit = `chuggy-linux-acme.${machineNamePart(setupSiteMember)}.service`;
export const user = "1000";
export const mint =
  "program POST /api/v1/tenants/acme/personal-runner-registration-tokens";
export const redemption = "runner POST /api/v1/personal-runner-registrations";
export const serve = [
  "program PUT /api/v1/tenants/acme/personal-runner/projects/widgets",
];
export const chatFile = `acme.${machineNamePart(setupSiteMember)}.chat.host.json`;
export const chatUnit = `chuggy-linux-acme.${machineNamePart(setupSiteMember)}.chat.host.service`;
export const next = `next: node ${program} ${flags}`;
export const again = `rule: Run node ${program} runner ${flags} --chat-host yes only `;

export const mcp = ["mcp", "--workspace", "acme", "--project", "widgets"];

export async function stood(
  chats: PlacementRoute = "InCluster",
  served = true,
): Promise<Stood> {
  const installation = await made.installation();
  const home = made.machine();
  const machine = machineStoodIn(home, installation);
  const done = await signedIn(installation, home);
  assert.equal(done.code, 0, done.stdout);
  installation.world = setupSiteAt("Configured");
  for (const project of installation.world.projects) project.threads = chats;
  if (served) {
    const installed = await home.run(mcp, { [userSaid]: user });
    assert.equal(installed.code, 0, installed.stdout);
  }
  installation.asked.length = 0;
  machine.forget();
  const on = { installation, home, machine };
  stoodAll.push(on);
  return on;
}

function secrets(on: Stood): readonly string[] {
  return [
    ...on.installation.world.secrets,
    ...on.installation.issued,
    machineLoginSecret,
  ];
}

export function stoodSearched(): void {
  const handed = stoodAll.flatMap((on) => on.installation.world.secrets);
  for (const kind of ["registration", "credential"])
    assert.ok(
      handed.some((secret) => secret.includes(kind)),
      kind,
    );
  for (const on of stoodAll) {
    const wrote = on.home.written.join("\n");
    assert.ok(wrote.length > 0);
    for (const secret of secrets(on)) {
      assert.ok(secret.length >= 16, secret);
      assert.ok(!wrote.includes(secret));
    }
  }
}

export async function ran(
  on: Stood,
  argv: readonly string[] = runner,
  environment?: Readonly<Record<string, string>>,
): Promise<Ran> {
  const done = await on.home.run(argv, { [userSaid]: user, ...environment });
  dialect(done, done.stdout);
  for (const secret of secrets(on))
    assert.ok(!done.stdout.includes(secret), done.stdout);
  return done;
}

export function lines(on: Stood, engine: "docker" | "podman" = "docker") {
  return rosterLines({
    command: join(on.machine.prefix, "bin", "chuggy-linux"),
    settings: on.machine.settings,
    login: on.machine.login,
    personal: join(on.machine.pools, personalFile),
    unit,
    chat: join(on.machine.pools, chatFile),
    chatUnit,
    engine,
  });
}

export function acts(on: Stood): readonly string[] {
  return on.machine
    .calls()
    .flatMap((call) => boxActOf([call.name, ...call.argv]) ?? []);
}

export function words(on: Stood, name: string): readonly (readonly string[])[] {
  return on.machine
    .calls()
    .filter((call) => call.name === name)
    .map((call) => call.argv);
}

export function unasked(on: Stood): void {
  const calls = on.machine.calls();
  assert.ok(calls.length > 0);
  for (const call of calls) {
    const said = JSON.stringify(call);
    assert.equal(call.stdin, "/dev/null", said);
    assert.ok(!machineAskers.some((asker) => asker === call.name), said);
    assert.ok(call.leads, said);
    if (call.argv.includes("enable-linger"))
      assert.equal(call.argv[0], "--no-ask-password", said);
  }
}

export const first = [
  "services",
  "docker",
  "register",
  "doctor",
  "service",
  "linger",
  "lingerOn",
  "linger",
  "enabled",
  "active",
  "reload",
  "start",
  "shown",
];

export const probes = [
  "services",
  "docker",
  "doctor",
  "linger",
  "enabled",
  "active",
];

export const rerun = [...probes.slice(0, 3), "service", ...probes.slice(3)];

export function cleared(on: Stood): void {
  on.machine.forget();
  on.installation.writes.length = 0;
}
