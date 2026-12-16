import type { DraftResponse } from "../../../../src/contract/responses.ts";

import type { CreationDraftHeld } from "./ticketCreationRun.ts";
import type { Copy } from "./copy.ts";

export interface DraftFollowHeld<Form> {
  readonly base: DraftResponse;
  readonly version: number;
  readonly edited: Form | undefined;
  readonly authored: boolean;
  readonly seeding: number;
}

export interface DraftFollowKept {
  readonly version: number | undefined;
}

export interface DraftFollowObserved {
  readonly current: DraftResponse;
  readonly own: DraftResponse | undefined;
  readonly busy: boolean;
}

export type DraftFollowClosed =
  | { readonly standing: "Released"; readonly ticket: number }
  | { readonly standing: "Deleted"; readonly ticket: number };

export type DraftFollowStanding =
  | { readonly standing: "Current" }
  | { readonly standing: "Behind"; readonly current: DraftResponse }
  | DraftFollowClosed;

export function draftFollowOpened<Form>(
  current: DraftResponse,
  kept: DraftFollowKept | undefined,
): DraftFollowHeld<Form> {
  const now = current.authoringVersion;
  return {
    base: current,
    version: Math.min(kept?.version ?? now, now),
    edited: undefined,
    authored: kept !== undefined,
    seeding: 0,
  };
}

function draftFollowAgrees<Form>(a: Form, b: Form): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

export function draftFollowTouched<Form>(
  held: DraftFollowHeld<Form>,
  formOf: (draft: DraftResponse) => Form,
): boolean {
  if (held.authored) return true;
  return (
    held.edited !== undefined &&
    !draftFollowAgrees(held.edited, formOf(held.base))
  );
}

export function draftFollowEdited<Form>(form: Form, initial: Form): boolean {
  return !draftFollowAgrees(form, initial);
}

export function draftFollowSaveable(standing: DraftFollowStanding): boolean {
  return standing.standing === "Current" || standing.standing === "Behind";
}

export function draftFollowNewest(
  a: DraftResponse | undefined,
  b: DraftResponse | undefined,
): DraftResponse | undefined {
  if (a === undefined) return b;
  if (b === undefined) return a;
  return a.authoringVersion >= b.authoringVersion ? a : b;
}

export function draftFollowClosedOf(
  draft: DraftResponse,
): DraftFollowClosed | undefined {
  switch (draft.state) {
    case "Draft":
      return undefined;
    case "Released":
      return { standing: "Released", ticket: draft.ticket };
    case "Deleted":
      return { standing: "Deleted", ticket: draft.ticket };
  }
}

function draftFollowClosedUnder<Form>(
  held: DraftFollowHeld<Form>,
  current: DraftResponse,
): DraftFollowClosed | undefined {
  if (current.state === "Released" && held.base.state !== "Draft")
    return undefined;
  return draftFollowClosedOf(current);
}

export function draftFollowStandingOf<Form>(
  held: DraftFollowHeld<Form>,
  observed: DraftFollowObserved,
  formOf: (draft: DraftResponse) => Form,
): DraftFollowStanding {
  if (observed.busy) return { standing: "Current" };
  const closed = draftFollowClosedUnder(held, observed.current);
  if (closed !== undefined) return closed;
  const behind =
    observed.current.authoringVersion > held.version &&
    draftFollowTouched(held, formOf);
  return behind
    ? { standing: "Behind", current: observed.current }
    : { standing: "Current" };
}

function draftFollowOnto<Form>(
  held: DraftFollowHeld<Form>,
  draft: DraftResponse,
): DraftFollowHeld<Form> {
  return { ...held, base: draft, version: draft.authoringVersion };
}

export function draftFollowTaken<Form>(
  held: DraftFollowHeld<Form>,
  current: DraftResponse,
): DraftFollowHeld<Form> {
  return {
    base: current,
    version: current.authoringVersion,
    edited: undefined,
    authored: false,
    seeding: held.seeding + 1,
  };
}

export function draftFollowKept<Form>(
  held: DraftFollowHeld<Form>,
  current: DraftResponse,
): DraftFollowHeld<Form> {
  return draftFollowOnto(held, current);
}

export function draftFollowed<Form>(
  held: DraftFollowHeld<Form>,
  observed: DraftFollowObserved,
  formOf: (draft: DraftResponse) => Form,
): DraftFollowHeld<Form> {
  const { current, own } = observed;
  if (observed.busy || draftFollowClosedUnder(held, current) !== undefined)
    return held;
  if (
    own !== undefined &&
    own.authoringVersion > held.version &&
    own.authoringVersion >= current.authoringVersion
  )
    return draftFollowOnto(held, own);
  if (current.authoringVersion <= held.version) return held;
  return draftFollowTouched(held, formOf)
    ? held
    : draftFollowTaken(held, current);
}

export function draftFollowCreationHeld(
  attempted: CreationDraftHeld | undefined,
  onto: { readonly base: DraftResponse; readonly version: number },
  operation: string,
): CreationDraftHeld {
  if (attempted === undefined)
    return {
      draft: onto.base,
      origin: "Followed",
      body: undefined,
      operation,
      unsettled: false,
    };
  return attempted.draft.authoringVersion < onto.version
    ? { ...attempted, body: undefined }
    : attempted;
}

export function draftFollowBehindSentence(ticket: number): Copy {
  return { id: "drafts-behind", args: { ticket: String(ticket) } };
}

export const draftFollowBehindChoice: Copy = { id: "drafts-behind-choice" };

export function draftFollowClosedSentence(closed: DraftFollowClosed): Copy {
  const args = { ticket: String(closed.ticket) };
  switch (closed.standing) {
    case "Released":
      return { id: "drafts-closed-released", args };
    case "Deleted":
      return { id: "drafts-closed-deleted", args };
  }
}
