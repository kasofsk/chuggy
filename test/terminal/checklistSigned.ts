import assert from "node:assert/strict";
import { chmodSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { setupPluginId } from "../../ui/chuggy-ui/app/core/setupProgram.ts";
import type { SetupSite } from "../../ui/chuggy-ui/test/setupSite.ts";

import { dialect, making, program, shellWords, signedIn } from "./program.ts";
import type { Home, Ran } from "./program.ts";
import type { StandIn } from "./standIn.ts";

const made = making();

function plugged(machine: Home): void {
  const listed = JSON.stringify([
    {
      id: setupPluginId,
      version: "0.1.0",
      scope: "user",
      enabled: true,
      installPath: join(machine.home, ".claude", "plugins", "cache", "chuggy"),
    },
  ]);
  const claude = join(machine.bin, "claude");
  writeFileSync(
    claude,
    `#!/bin/sh\n[ "$*" = "plugin list --json" ] || exit 1\nprintf '%s\\n' '${listed}'\n`,
  );
  chmodSync(claude, 0o755);
}

interface Signed {
  readonly installation: StandIn;
  readonly machine: Home;
}

export async function signed(): Promise<Signed> {
  const installation = await made.installation();
  const machine = made.machine();
  const done = await signedIn(installation, machine);
  assert.equal(done.code, 0, done.stdout);
  machine.served(installation.site);
  plugged(machine);
  installation.asked.length = 0;
  return { installation, machine };
}

export async function read(
  session: Signed,
  world: SetupSite,
  argv: readonly string[] = [],
  environment?: Readonly<Record<string, string>>,
): Promise<Ran> {
  session.installation.world = world;
  const done = await session.machine.run(argv, environment);
  dialect(done, done.stdout);
  assert.equal(
    done.lines[0],
    `site: ${session.installation.site}, signed in`,
    done.stdout,
  );
  return done;
}

export function said(done: Ran, word: string): readonly string[] {
  return done.lines
    .filter((text) => text.startsWith(`${word}: `))
    .map((text) => text.slice(word.length + 2));
}

const ruleEnd =
  / with the (?:person's answer|command that tests this repository) after it,| with (?=--title )| only (?:once|if) the person /u;

export async function ruled(done: Ran): Promise<readonly string[]> {
  const [rule = ""] = said(done, "rule");
  assert.match(rule, ruleEnd, done.stdout);
  const command = rule.slice("Run ".length, rule.search(ruleEnd));
  const [runner, script, ...argv] = await shellWords(command);
  assert.deepEqual([runner, script], ["node", program], done.stdout);
  return argv;
}
