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

export function setupSayable(name: string): boolean {
  return name !== "" && excerptFlat(name) === name;
}

export function setupExcerpt(text: string, secrets: readonly string[]): string {
  return excerptBounded(excerptFlat(excerptRedact(text, secrets)));
}

function setupShellWord(text: string): string {
  return /^[A-Za-z0-9_@%+=:,./-]+$/u.test(text)
    ? text
    : `'${text.replace(/'/gu, "'\\''")}'`;
}

export function setupCommandLine(words: readonly string[]): string {
  return words.map(setupShellWord).join(" ");
}
