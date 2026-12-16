import type { InboxEntryResponse } from "../../../../src/contract/responses.ts";

export const inboxGroupKinds = ["Approvals", "Questions"] as const;

export type InboxGroupKind = (typeof inboxGroupKinds)[number];

export interface InboxGroup {
  readonly kind: InboxGroupKind;
  readonly entries: readonly InboxEntryResponse[];
}

export interface InboxItem {
  readonly kind: InboxGroupKind;
  readonly ticket: number;
}

export function inboxEntryGroupKind(entry: InboxEntryResponse): InboxGroupKind {
  if (entry.actions.some((action) => action.kind === "EvaluationApproval"))
    return "Approvals";
  return "Questions";
}

export function inboxGroups(
  entries: readonly InboxEntryResponse[],
): readonly InboxGroup[] {
  return inboxGroupKinds.flatMap((kind) => {
    const held = entries.filter((entry) => inboxEntryGroupKind(entry) === kind);
    return held.length === 0 ? [] : [{ kind, entries: held }];
  });
}

function inboxGroupOf(
  groups: readonly InboxGroup[],
  kind: InboxGroupKind,
): InboxGroup | undefined {
  return groups.find((group) => group.kind === kind);
}

export function inboxGroupsHold(
  groups: readonly InboxGroup[],
  item: InboxItem,
): boolean {
  return (
    inboxGroupOf(groups, item.kind)?.entries.some(
      (entry) => entry.ticket.ticket === item.ticket,
    ) === true
  );
}

export type InboxFocusTarget =
  | { readonly to: "Item"; readonly item: InboxItem }
  | { readonly to: "Group"; readonly kind: InboxGroupKind }
  | { readonly to: "Clear" };

export function inboxFocusAfter(
  before: readonly InboxGroup[],
  after: readonly InboxGroup[],
  left: InboxItem,
): InboxFocusTarget {
  if (inboxGroupsHold(after, left))
    throw new Error("the item focus is moved from is still drawn");
  const was = inboxGroupOf(before, left.kind)?.entries ?? [];
  const at = was.findIndex((entry) => entry.ticket.ticket === left.ticket);
  const next = was
    .slice(at + 1)
    .map((entry) => ({ kind: left.kind, ticket: entry.ticket.ticket }))
    .find((item) => inboxGroupsHold(after, item));
  if (next !== undefined) return { to: "Item", item: next };
  if (inboxGroupOf(after, left.kind) !== undefined)
    return { to: "Group", kind: left.kind };
  const first = after[0];
  return first === undefined
    ? { to: "Clear" }
    : { to: "Group", kind: first.kind };
}
