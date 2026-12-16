/**
 * The one place text is made fit for a line the setup program prints.
 *
 * A line is `<word>: <text>` and nothing else, so whatever a server, a file,
 * the folder's git remote or the command line gave is printed flat: each run
 * of characters that are not printed as themselves becomes one plain space,
 * and what is left can neither end a line nor hold what a terminal would
 * obey. This module imports only `src/contract/excerpt.ts`, which the program's
 * bundle carries and which imports nothing, because the report is read before
 * the program knows the Node under it can run anything else.
 */

import {
  excerptBounded,
  excerptFlat,
  excerptRedact,
} from "../../../../src/contract/excerpt.ts";

export {
  excerptCharsMax as setupExcerptCharsMax,
  excerptFlat as setupFlat,
  excerptRedacted as setupRedacted,
} from "../../../../src/contract/excerpt.ts";

/** Whether a name is printed as it is, which is whether a command that carries it names the same thing when it is run. */
export function setupSayable(name: string): boolean {
  return name !== "" && excerptFlat(name) === name;
}

/**
 * Another program's words made fit to print beside this program's own: each
 * secret this run knows and everything shaped like one replaced, what is left
 * flattened, and no more than a line's worth kept.
 */
export function setupExcerpt(text: string, secrets: readonly string[]): string {
  return excerptBounded(excerptFlat(excerptRedact(text, secrets)));
}

/** A word a shell reads as itself, quoted where it would read it as anything else. */
function setupShellWord(text: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/u.test(text)
    ? text
    : `'${text.replace(/'/gu, "'\\''")}'`;
}

export function setupCommandLine(words: readonly string[]): string {
  return words.map(setupShellWord).join(" ");
}
