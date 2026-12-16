import { screen } from "@testing-library/react";

import type { ProjectAbilitiesResponse } from "../../../src/contract/responses.ts";
import { answer } from "./screenHarness.tsx";

export const abilitiesEvery: ProjectAbilitiesResponse = {
  principal: "issuer reader",
  mutate: true,
  dispatch: true,
  manageSelector: true,
  overrideTicketConfig: true,
  skipPlannedEvaluations: true,
  mergeProposals: true,
  makeAccessTokens: true,
  administer: true,
  writeEpic: true,
};

export const abilitiesNone: ProjectAbilitiesResponse = {
  principal: "issuer reader",
  mutate: false,
  dispatch: false,
  manageSelector: false,
  overrideTicketConfig: false,
  skipPlannedEvaluations: false,
  mergeProposals: false,
  makeAccessTokens: false,
  administer: false,
  writeEpic: false,
};

export function abilitiesAsked(url: string): boolean {
  return url.endsWith("/abilities");
}

export function unanswered(): Promise<Response> {
  return new Promise<Response>(() => undefined);
}

export function abilitiesAnswered(
  url: string,
  abilities: ProjectAbilitiesResponse,
): Response | undefined {
  return abilitiesAsked(url) ? answer(abilities) : undefined;
}

export type AbilitiesAnswer =
  ProjectAbilitiesResponse | undefined | Promise<Response>;

export function abilitiesFetch(
  abilities: AbilitiesAnswer,
  served: typeof fetch,
): typeof fetch {
  return ((url: string, init?: RequestInit) => {
    if (!abilitiesAsked(url)) return served(url, init);
    if (abilities instanceof Promise) return abilities;
    return abilities === undefined
      ? unanswered()
      : Promise.resolve(answer(abilities));
  }) as typeof fetch;
}

export function abilitiesOver(
  abilities: AbilitiesAnswer,
): (served: typeof fetch) => typeof fetch {
  return (served) => abilitiesFetch(abilities, served);
}

export const abilitiesUnrefusing: readonly (readonly [
  string,
  ProjectAbilitiesResponse | undefined,
])[] = [
  ["said may", abilitiesEvery],
  ["has not answered for", undefined],
];

export function addressesKept(served: typeof fetch): {
  readonly fetch: typeof fetch;
  readonly sentTo: (part: string) => number;
} {
  const sent: string[] = [];
  return {
    fetch: ((url: string, init?: RequestInit) => {
      sent.push(url);
      return served(url, init);
    }) as typeof fetch,
    sentTo: (part) => sent.filter((url) => url.includes(part)).length,
  };
}

export function draftPanelText(): string | null {
  return screen.getByRole("region", { name: "Draft" }).textContent;
}
