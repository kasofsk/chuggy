import { fireEvent, screen, within } from "@testing-library/react";
import { expect, test, vi } from "vitest";

import type {
  InboxEntryResponse,
  ProjectNativeActionResponse,
  ProjectTicket,
} from "../../../src/contract/responses.ts";
import { settled, turned } from "./screenHarness.tsx";
import { frame } from "./streamDouble.ts";
import { inboxEntry } from "./inboxFixture.ts";
import {
  inboxOutlet,
  inboxShellMounted,
  inboxShellEachCase,
  inboxShellServed,
} from "./inboxShellHarness.tsx";
import { ticketInstants } from "./ticketInstants.ts";

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsSettled(importOriginal),
);

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerShellStubbed(() => inboxOutlet()),
);

inboxShellEachCase();

const instructions = "Check the release notes.";

function asking(answerable: boolean): ProjectNativeActionResponse {
  return {
    ticket: 11,
    action: "action-eval",
    kind: "EvaluationApproval",
    authorizingSequence: 51,
    admits: ["Approve", "Reject"],
    answerable,
    approval: {
      execution: "e-approval",
      workCycle: 2,
      stage: 1,
      generation: 1,
      evaluator: 1,
      instructions,
      approvers: "Developer",
      rule: {
        inForce: "Workload",
        because: "NoDestructiveRule",
        approvers: "Developer",
      },
    },
  };
}

const evaluating: ProjectTicket = {
  ticket: 11,
  title: "Land the release notes",
  phase: "Evaluation",
  sequence: 6,
  ...ticketInstants,
};

function awaiting(answerable = true): InboxEntryResponse {
  return inboxEntry(evaluating, { actions: [asking(answerable)] });
}

function mounted(inbox: () => readonly InboxEntryResponse[]) {
  return inboxShellMounted(inboxShellServed(inbox));
}

function question(): HTMLElement {
  return screen.getByRole("group", { name: "Stage 1 · Cycle 2" });
}

function badge(): string | undefined {
  const count =
    screen
      .queryByRole("link", { name: /^Inbox/u })
      ?.querySelector('.count-badge [aria-hidden="true"]')?.textContent ?? "";
  return count === "" ? undefined : count;
}

test("a row asking its reader shows what to look at, reaches the runs it judges, is counted, and approves in place", async () => {
  const { api } = mounted(() => [awaiting()]);
  await settled();
  expect(badge()).toBe("1");
  expect(screen.getByText("awaiting your evaluation approval")).toBeDefined();
  expect(question().textContent).toContain(instructions);
  const work = within(question()).getByRole("link", {
    name: "Cycle 2 in its runs",
  });
  expect(work.dataset).toMatchObject({
    to: "/$tenant/$project/tickets/$ticket/runs",
    ticket: "11",
  });
  await turned(() => {
    within(question()).getByRole("button", { name: "Approve" }).click();
  });
  expect(api.submitted()).toMatchObject({
    mutation: {
      mutation: "ResolveNativeAction",
      action: "action-eval",
      authorizingSequence: 51,
      resolution: "Approve",
    },
  });
  expect((api.submitted() as { mutation: object }).mutation).not.toHaveProperty(
    "feedback",
  );
});

test("a row's rejection takes feedback, and is not sent blank", async () => {
  const { api } = mounted(() => [awaiting()]);
  await settled();
  const row = question();
  await turned(() => {
    within(row).getByRole("button", { name: "Reject" }).click();
  });
  const send = within(row)
    .getAllByRole("button", { name: "Reject" })
    .at(-1) as HTMLButtonElement;
  expect(send.disabled).toBe(true);
  fireEvent.change(screen.getByRole("textbox", { name: "Feedback" }), {
    target: { value: "Name the breaking change." },
  });
  expect(
    screen.getByRole("group", { name: "Send this work back?" }),
  ).toBeDefined();
  await turned(() => {
    send.click();
  });
  expect(api.submissions()).toBe(1);
  expect(api.submitted()).toMatchObject({
    mutation: { resolution: "Reject", feedback: "Name the breaking change." },
  });
});

test("a row its reader may not answer says what it awaits and from whom, and offers no answer", async () => {
  mounted(() => [awaiting(false)]);
  await settled();
  expect(screen.getByText("awaiting evaluation approval")).toBeDefined();
  expect(
    screen.getByText("Any developer of this project", { exact: false }),
  ).toBeDefined();
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.queryByRole("button", { name: "Reject" })).toBeNull();
  expect(screen.queryByRole("button", { name: "approve" })).toBeNull();
});

test("a frame settling the approval takes its row and its offer away", async () => {
  let entries: readonly InboxEntryResponse[] = [awaiting()];
  const { server } = mounted(() => entries);
  await settled();
  expect(screen.getByRole("button", { name: "Approve" })).toBeDefined();
  entries = [];
  await turned(() => {
    server.push(
      frame("NativeAction", "12", {
        version: 1,
        resource: "11",
        representation: { actions: [] },
      }),
    );
  });
  await settled();
  expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
  expect(screen.getByText("Inbox is clear")).toBeDefined();
  expect(badge()).toBeUndefined();
});

function askingWith(
  answerable: boolean,
  approval: Partial<NonNullable<ProjectNativeActionResponse["approval"]>>,
): InboxEntryResponse {
  const base = asking(answerable);
  if (base.approval === undefined) throw new Error("no approval");
  return inboxEntry(evaluating, {
    actions: [{ ...base, approval: { ...base.approval, ...approval } }],
  });
}

test("a row its reader may not answer names the approvers of the rule in force, not the workload's own", async () => {
  mounted(() => [
    askingWith(false, {
      destructive: { approvers: "Admin" },
      changes: { read: "Absent" },
      rule: {
        inForce: "Destructive",
        because: "SummaryAbsent",
        approvers: "Admin",
      },
    }),
  ]);
  await settled();
  expect(
    screen.getByText("Any admin of this project", { exact: false }),
  ).toBeDefined();
  expect(
    screen.queryByText("Any developer of this project", { exact: false }),
  ).toBeNull();
});

test("a row asking its reader draws the card's changes and plan", async () => {
  mounted(() => [
    askingWith(true, {
      shown: {
        shown: "Document",
        execution: "e-plan",
        ordinal: 1,
        bytes: 512,
        output: "plan",
      },
      changes: {
        read: "Read",
        changes: [{ subject: "aws_instance.web", effect: "Replace" }],
        counts: { Create: 0, Update: 0, Delete: 0, Replace: 1 },
      },
      rule: {
        inForce: "Destructive",
        because: "SummaryDestructive",
        approvers: "Developer",
      },
    }),
  ]);
  await settled();
  const row = question();
  expect(row.textContent).toContain("Replace 1");
  expect(row.querySelector("li.text-tone-fail")?.textContent).toBe(
    "±Replaceaws_instance.web",
  );
  expect(row.textContent).toContain("· the plan deletes or replaces");
  expect(within(row).getByRole("button", { name: "Open" })).toBeDefined();
  expect(within(row).getByRole("button", { name: "Approve" })).toBeDefined();
});

test.each([
  [
    "an absent plan",
    {
      shown: { shown: "Absent", absence: "EvaluatorNotRun" },
      changes: { read: "Unavailable" },
    },
    "No plan, so no Approve.",
  ],
  [
    "unread changes",
    {
      changes: { read: "Unreadable", rule: "NotJson" },
      rule: {
        inForce: "Destructive",
        because: "SummaryUnreadable",
        approvers: "Developer",
      },
    },
    "The changes are unread, so no Approve.",
  ],
] as const)(
  "a row asking its reader withholds Approve for %s and keeps Reject",
  async (_, approval, said) => {
    mounted(() => [askingWith(true, approval)]);
    await settled();
    const row = question();
    expect(row.textContent).toContain(said);
    expect(screen.queryByRole("button", { name: "Approve" })).toBeNull();
    expect(within(row).getByRole("button", { name: "Reject" })).toBeDefined();
  },
);
