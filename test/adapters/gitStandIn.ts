import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { gitCredentialSecretVariable } from "../../src/adapters/git/gitRun.ts";

export type GitStandInFault =
  "Whole" | "Killed" | "Failed" | "Said" | "Refused" | "Echoed" | "Stalled";

export const gitStandInEchoed = "fatal: refused";

export const gitStandInMarker = "git-stand-in-said-r4t8w2";

function gitStandInText(git: string, verbs: readonly string[]): string {
  return [
    "#!/bin/sh",
    'here=$(dirname "$0")',
    'read faulted fault rest < "$here/faulted"',
    'for arg in "$@"; do',
    '  case "$arg" in',
    `  ${verbs.join(" | ")})`,
    '    echo "$arg" >> "$here/calls"',
    '    [ "$arg" = "$faulted" ] || break',
    '    [ -z "$rest" ] || echo "$faulted $rest" > "$here/faulted"',
    '    case "$fault" in',
    "    Killed) kill -KILL $$ ;;",
    "    Failed) exit 128 ;;",
    `    Said) echo '${gitStandInMarker}' >&2; exit 128 ;;`,
    `    Refused) echo '${gitStandInMarker}' >&2; exit 1 ;;`,
    `    Echoed) echo "${gitStandInEchoed} $${gitCredentialSecretVariable}" >&2; exit 128 ;;`,
    "    Stalled)",
    "      deadline=$(($(date +%s) + 4))",
    '      while [ ! -e "$here/released" ] && [ -d "$here" ] && [ "$(date +%s)" -lt "$deadline" ]; do',
    "        sleep 0.01",
    "      done",
    `      '${git}' "$@"; code=$?; echo ended >> "$here/calls"; exit $code ;;`,
    "    esac",
    "    break ;;",
    "  esac",
    "done",
    `exec '${git}' "$@"`,
    "",
  ].join("\n");
}

export function gitStandInFaulted(
  directory: string,
  verb: string,
  ...faults: readonly [GitStandInFault, ...GitStandInFault[]]
): void {
  writeFileSync(join(directory, "faulted"), `${verb} ${faults.join(" ")}\n`);
}

export function gitStandInReleased(directory: string): void {
  writeFileSync(join(directory, "released"), "");
}

export function gitStandInOpen(
  directory: string,
  verbs: readonly string[],
): string {
  mkdirSync(directory);
  const git = execFileSync("sh", ["-c", "command -v git"], {
    encoding: "utf8",
  }).trim();
  writeFileSync(join(directory, "git"), gitStandInText(git, verbs), {
    mode: 0o755,
  });
  gitStandInFaulted(directory, verbs[0] ?? "", "Whole");
  return `${directory}:${process.env["PATH"] ?? ""}`;
}

export function gitStandInLines(directory: string): readonly string[] {
  const calls = join(directory, "calls");
  if (!existsSync(calls)) return [];
  return readFileSync(calls, "utf8").split("\n").filter(Boolean);
}
