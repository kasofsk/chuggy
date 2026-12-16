import type { KeyValuePort } from "../core/sessionHolder.ts";

export const schemeChoices = ["System", "Light", "Dark"] as const;

export type SchemeChoice = (typeof schemeChoices)[number];

export const schemeStoreKey = "chuggy-scheme";

export const schemeStoreKeyRetired = "chuggy-theme";

function schemeChoiceOf(held: string | null): SchemeChoice {
  return schemeChoices.find((candidate) => candidate === held) ?? "System";
}

export function schemeChoiceRead(store: KeyValuePort): SchemeChoice {
  const held = store.read(schemeStoreKey);
  if (held !== null) return schemeChoiceOf(held);
  const retired = store.read(schemeStoreKeyRetired);
  if (retired === null) return "System";
  const choice = schemeChoiceOf(retired);
  schemeChoiceWrite(store, choice);
  store.remove(schemeStoreKeyRetired);
  return choice;
}

export function schemeChoiceWrite(
  store: KeyValuePort,
  choice: SchemeChoice,
): void {
  if (choice === "System") store.remove(schemeStoreKey);
  else store.write(schemeStoreKey, choice);
}

export function schemeChoiceApply(
  root: HTMLElement,
  choice: SchemeChoice,
): void {
  if (choice === "System") root.removeAttribute("data-theme");
  else root.setAttribute("data-theme", choice.toLowerCase());
}
