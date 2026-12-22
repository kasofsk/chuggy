import { QueryClient } from "@tanstack/react-query";
import { cleanup, fireEvent, screen, within } from "@testing-library/react";
import { renderCopied } from "./copied.tsx";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ReactNode } from "react";

import {
  outputPreviewBytesMax,
  type PartitionIdentity,
} from "../../../src/contract/http.ts";
import {
  answer,
  apiDouble,
  openedStream,
  operationAt,
  ScreenHarness,
  settled,
  turned,
} from "./screenHarness.tsx";
import { frame } from "./streamDouble.ts";
import { abilitiesEvery, abilitiesOver } from "./projectAbilitiesFixture.ts";
import { runSummary } from "./runPageFixture.tsx";
import { ticketInstants } from "./ticketInstants.ts";
import { viewportAtEm, viewportDeskEm } from "./viewport.ts";
import {
  TicketPageEveryTab,
  TicketRunPageAt,
  ticketHeader,
  ticketHeaderMenuChosen,
  ticketHeaderMenuEntries,
} from "./ticketPageEveryTab.tsx";

const atlas: PartitionIdentity = { tenant: "acme", project: "atlas" };

beforeEach(() => {
  viewportAtEm(viewportDeskEm);
});

vi.mock("../app/browser/ports.ts", async (importOriginal) =>
  (await import("./portsDoubled.ts")).portsSettled(importOriginal),
);

vi.mock("@tanstack/react-router", async () =>
  (await import("./routerStubbed.tsx")).routerTicketLinked("11", () => atlas),
);

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const instructions = "Read the changelog wording.";

function approvalRun(
  execution: string,
  task: number,
  evaluator: number,
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return runSummary({
    execution,
    task,
    taskKind: "Evaluation",
    identity: {
      type: "EvaluationTask",
      value: { ticket: 11, workCycle: 1, stage: 1, generation: 1, evaluator },
    },
    requirement: undefined,
    requirementDigest: undefined,
    requirementSource: undefined,
    platformDefaultVersion: undefined,
    runTotals: undefined,
    status: "Awaiting",
    outcome: undefined,
    ...over,
  });
}

function asking(
  action: string,
  execution: string,
  evaluator: number,
  over: Record<string, unknown> = {},
): Record<string, unknown> {
  return {
    action,
    kind: "EvaluationApproval",
    authorizingSequence: 51,
    admits: ["Approve", "Reject"],
    answerable: true,
    approval: {
      execution,
      workCycle: 1,
      stage: 1,
      generation: 1,
      evaluator,
      instructions,
      approvers: "Developer",
      rule: {
        inForce: "Workload",
        because: "NoDestructiveRule",
        approvers: "Developer",
      },
    },
    ...over,
  };
}

const work = runSummary({ execution: "w1", task: 1 });

interface Served {
  readonly actions: readonly Record<string, unknown>[];
  readonly executions: readonly Record<string, unknown>[];
}

const servedOne: Served = {
  actions: [asking("action-eval", "e-approval", 1)],
  executions: [work, approvalRun("e-approval", 2, 1)],
};

let contentAsked: string[] = [];

const planText = "Plan: 1 to add, 0 to change, 0 to destroy.";

function serving(
  served: Served,
  submitted: () => unknown,
): (url: string) => Response {
  return (url) => {
    if (/\/artifacts\/\d+/u.test(url)) {
      contentAsked.push(url);
      return answer({
        read: "Content",
        mediaType: "text/plain",
        renderer: "Text",
        encoding: "Utf8",
        content: planText,
      });
    }
    if (url.includes("/native-actions"))
      return answer({
        actions: submitted() === undefined ? served.actions : [],
      });
    const detail = /\/executions\/([^/?]+)/u.exec(url)?.[1];
    if (detail !== undefined) {
      const row = served.executions.find(
        (each) => each["execution"] === detail,
      );
      return row === undefined
        ? answer({}, 404)
        : answer({ ...row, attempts: [] });
    }
    if (url.includes("/executions"))
      return answer({ executions: served.executions });
    if (url.includes("/drafts/")) return answer({}, 404);
    return answer({
      ticket: 11,
      phase: "Evaluation",
      sequence: 51,
      program: [{ key: 1, evaluators: [{ key: 1 }, { key: 2 }, { key: 3 }] }],
      ...ticketInstants,
    });
  };
}

function mounted(
  served: Served = servedOne,
  over: (fetched: typeof fetch) => typeof fetch = (fetched) => fetched,
  page: ReactNode = <TicketPageEveryTab />,
): {
  readonly api: ReturnType<typeof apiDouble>;
  readonly server: ReturnType<typeof openedStream>;
} {
  contentAsked = [];
  const api = apiDouble({
    operation: operationAt("Succeeded"),
    route: (url) => serving(served, () => api.submitted())(url),
  });
  vi.stubGlobal("fetch", over(api.fetch));
  const server = openedStream();
  renderCopied(
    <ScreenHarness
      partition={atlas}
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
      transport={server.ports.fetch}
    >
      {page}
    </ScreenHarness>,
  );
  return { api, server };
}

function question(name = "Stage 1 · Cycle 1"): HTMLElement {
  return screen.getByRole("group", { name });
}

function typed(box: HTMLElement, value: string): void {
  fireEvent.change(box, { target: { value } });
}

test("the header leads with Approve, keeps Reject in its menu, and approves with no note asked of it", async () => {
  const held = mounted();
  await settled();
  const approve = within(ticketHeader()).getByRole("button", {
    name: "Approve",
  });
  expect(approve.classList.contains("btn-primary")).toBe(true);
  expect(
    within(ticketHeader()).queryByRole("button", { name: "Reject" }),
  ).toBeNull();
  expect(await ticketHeaderMenuEntries()).toContain("Reject");
  await turned(() => {
    approve.click();
  });
  expect(held.api.submitted()).toStrictEqual({
    mutation: {
      mutation: "ResolveNativeAction",
      action: "action-eval",
      authorizingSequence: 51,
      resolution: "Approve",
    },
    operation: expect.any(String) as unknown,
  });
});

test("the card asks the step under evaluation, shows its instructions and who answers, and sends a note with the approve", async () => {
  const held = mounted();
  await settled();
  const card = screen.getByRole("status", { name: "Needs you" });
  expect(card.textContent).toContain("Awaiting evaluation approval");
  const asked = within(card).getByRole("group", { name: "Stage 1 · Cycle 1" });
  expect(asked.textContent).toContain(instructions);
  expect(asked.textContent).toContain("Any developer of this project");
  expect(within(asked).getByText("The work's result")).toBeDefined();
  expect(within(asked).getByText("Its artifacts")).toBeDefined();
  typed(within(asked).getByRole("textbox", { name: "Note" }), " Reads well ");
  await turned(() => {
    within(asked).getByRole("button", { name: "Approve" }).click();
  });
  expect(held.api.submitted()).toMatchObject({
    mutation: {
      mutation: "ResolveNativeAction",
      action: "action-eval",
      resolution: "Approve",
      feedback: "Reads well",
    },
  });
});

test("each answer says what it does under the answers, as its button's description, with no hover", async () => {
  mounted();
  await settled();
  const asked = question();
  const said = (name: string): HTMLElement | null =>
    document.getElementById(
      within(asked)
        .getByRole("button", { name })
        .getAttribute("aria-describedby") ?? "",
    );
  expect(said("Approve")?.textContent).toMatch(/^pass this evaluator/u);
  expect(said("Reject")?.textContent).toMatch(/^send this ticket's work back/u);
  expect(asked.contains(said("Approve"))).toBe(true);
  expect(asked.contains(said("Reject"))).toBe(true);
  expect(screen.queryByRole("tooltip")).toBeNull();
});

test("an approve the note cannot be sent with says why beside it", async () => {
  mounted();
  await settled();
  const asked = question();
  expect(asked.textContent).not.toContain("control character");
  typed(within(asked).getByRole("textbox", { name: "Note" }), "a\u0007b");
  expect(
    within(asked)
      .getByRole("button", { name: "Approve" })
      .hasAttribute("disabled"),
  ).toBe(true);
  expect(asked.textContent).toContain(
    "A note with a control character cannot be sent",
  );
});

test("the card's rejection asks for feedback, and cannot be sent blank", async () => {
  const held = mounted();
  await settled();
  await turned(() => {
    within(question()).getByRole("button", { name: "Reject" }).click();
  });
  const confirm = within(question()).getByRole("group", {
    name: "Send this work back?",
  });
  const send = within(confirm).getByRole("button", { name: "Reject" });
  expect((send as HTMLButtonElement).disabled).toBe(true);
  const feedback = within(confirm).getByRole("textbox", { name: "Feedback" });
  typed(feedback, "   ");
  expect((send as HTMLButtonElement).disabled).toBe(true);
  send.click();
  expect(held.api.submissions()).toBe(0);
  typed(feedback, "The changelog misses the new flag.");
  expect((send as HTMLButtonElement).disabled).toBe(false);
  await turned(() => {
    send.click();
  });
  expect(held.api.submitted()).toMatchObject({
    mutation: {
      action: "action-eval",
      resolution: "Reject",
      feedback: "The changelog misses the new flag.",
    },
  });
});

test("the header menu's rejection asks for feedback in a dialog, and cannot be sent blank", async () => {
  const held = mounted();
  await settled();
  await ticketHeaderMenuChosen("Reject");
  const dialog = screen.getByRole("dialog", { name: "Send this work back?" });
  const send = within(dialog).getByRole("button", { name: "Reject" });
  expect((send as HTMLButtonElement).disabled).toBe(true);
  typed(
    within(dialog).getByRole("textbox", { name: "Feedback" }),
    "Split the commit.",
  );
  await turned(() => {
    send.click();
  });
  expect(held.api.submitted()).toMatchObject({
    mutation: { resolution: "Reject", feedback: "Split the commit." },
  });
});

async function answersOffered(): Promise<number> {
  const answers = ["Approve", "Reject"];
  return (
    answers.flatMap((name) => screen.queryAllByRole("button", { name }))
      .length +
    (await ticketHeaderMenuEntries()).filter((entry) => answers.includes(entry))
      .length
  );
}

test("a reader the approval does not ask reads that it is awaited and from whom, and is offered no answer", async () => {
  mounted({
    ...servedOne,
    actions: [asking("action-eval", "e-approval", 1, { answerable: false })],
  });
  await settled();
  expect(await answersOffered()).toBe(0);
  expect(screen.queryByRole("status", { name: "Needs you" })).toBeNull();
  const card = screen.getByRole("status", { name: "Awaiting approval" });
  expect(card.textContent).toContain("Awaiting evaluation approval");
  expect(card.textContent).toContain("Any developer of this project");
  expect(card.textContent).toContain(instructions);
});

test("a reader the approval lists by name reads the people it names", async () => {
  mounted({
    ...servedOne,
    actions: [
      asking("action-eval", "e-approval", 1, {
        answerable: false,
        approval: {
          ...(asking("action-eval", "e-approval", 1)["approval"] as object),
          approvers: ["dana", "eli"],
          rule: {
            inForce: "Workload",
            because: "NoDestructiveRule",
            approvers: ["dana", "eli"],
          },
        },
      }),
    ],
  });
  await settled();
  const card = screen.getByRole("status", { name: "Awaiting approval" });
  expect(card.textContent).toContain("dana");
  expect(card.textContent).toContain("eli");
  expect(await answersOffered()).toBe(0);
});

test("the action's flag decides: a reader who may not mutate but whom it asks is offered both answers", async () => {
  mounted(servedOne, abilitiesOver({ ...abilitiesEvery, mutate: false }));
  await settled();
  expect(
    within(ticketHeader()).getByRole("button", { name: "Approve" }),
  ).toBeDefined();
  expect(
    within(question()).getByRole("button", { name: "Reject" }),
  ).toBeDefined();
});

test("a frame settling the action takes the offer away, and the execution's frame redraws its row as answered", async () => {
  const answered = approvalRun("e-approval", 2, 1, {
    status: "Terminal",
    outcome: "Failed",
    terminalAt: "2026-08-27T00:05:00Z",
  });
  const executions: Record<string, unknown>[] = [
    work,
    approvalRun("e-approval", 2, 1),
  ];
  const served: Served = { actions: servedOne.actions, executions };
  const held = mounted(served);
  await settled();
  expect(await answersOffered()).toBeGreaterThan(0);
  expect(document.body.textContent).toContain("Waiting on a person");

  executions[1] = {
    ...answered,
    result: {
      manifest: "m1",
      approval: {
        action: "action-eval",
        principal: "fran",
        resolution: "Reject",
        answeredAt: "2026-08-27T00:05:00Z",
        feedback: "Needs a migration note.",
      },
      schemaVersion: 3,
      digest: "a".repeat(64),
      verdict: "Fail",
      recordedAt: "2026-08-27T00:05:00Z",
      artifacts: [],
    },
  };
  await turned(() => {
    held.server.push(
      frame("NativeAction", "12", {
        version: 1,
        resource: "11",
        representation: { actions: [] },
      }),
    );
    held.server.push(
      frame("Execution", "13", {
        version: 1,
        resource: "e-approval",
        representation: answered,
      }),
    );
  });
  await settled();
  expect(await answersOffered()).toBe(0);
  expect(screen.queryByRole("status", { name: "Needs you" })).toBeNull();
  expect(document.body.textContent).toContain("Rejected by");
  expect(document.body.textContent).toContain("Needs a migration note.");
  expect(held.api.submitted()).toBeUndefined();
});

test("two open approvals beside a running evaluator are each asked by their own step, and the header answers neither", async () => {
  const held = mounted({
    actions: [
      asking("action-one", "e-one", 1),
      asking("action-two", "e-two", 2),
    ],
    executions: [
      work,
      approvalRun("e-one", 2, 1),
      approvalRun("e-two", 3, 2),
      runSummary({
        execution: "e-agent",
        task: 4,
        taskKind: "Evaluation",
        identity: {
          type: "EvaluationTask",
          value: {
            ticket: 11,
            workCycle: 1,
            stage: 1,
            generation: 1,
            evaluator: 3,
          },
        },
        status: "Running",
        outcome: undefined,
        carrier: "Agent",
        runStartedAt: "2026-08-27T00:01:00Z",
      }),
    ],
  });
  await settled();
  expect(
    within(ticketHeader()).queryByRole("button", { name: "Approve" }),
  ).toBeNull();
  const second = question("Stage 1 · 2 · Cycle 1");
  expect(question("Stage 1 · 1 · Cycle 1")).not.toBe(second);
  await turned(() => {
    within(second).getByRole("button", { name: "Approve" }).click();
  });
  expect(held.api.submitted()).toMatchObject({
    mutation: { action: "action-two", resolution: "Approve" },
  });
});

function answeredBy(
  principal: string,
  resolution: "Approve" | "Reject",
  feedback: string,
): Record<string, unknown> {
  return {
    status: "Terminal",
    outcome: resolution === "Approve" ? "Passed" : "Failed",
    terminalAt: "2026-08-27T00:05:00Z",
    result: {
      manifest: "m1",
      approval: {
        action: `action-${principal}`,
        principal,
        resolution,
        answeredAt: "2026-08-27T00:05:00Z",
        feedback,
      },
      schemaVersion: 3,
      digest: "a".repeat(64),
      verdict: resolution === "Approve" ? "Pass" : "Fail",
      recordedAt: "2026-08-27T00:05:00Z",
      artifacts: [],
    },
  };
}

const answeredRows: Served = {
  actions: [asking("action-eval", "e-wait", 1)],
  executions: [
    work,
    approvalRun("e-wait", 2, 1),
    approvalRun("e-yes", 3, 2, answeredBy("dana", "Approve", "Reads well.")),
    approvalRun("e-no", 4, 3, answeredBy("eli", "Reject", "Add the flag.")),
  ],
};

function runsRow(name: string): HTMLElement {
  const named = [
    ...document.querySelectorAll<HTMLElement>(".ticket-runs-name"),
  ].find((each) => each.textContent === name);
  const row = named?.parentElement;
  if (row === null || row === undefined) throw new Error(`no row ${name}`);
  return row;
}

test("the Runs tab reads an approval waiting, approved and rejected, by whom, with what they said, and as no runner's", async () => {
  mounted(answeredRows);
  await settled();
  const waiting = runsRow("Stage 1 · 1");
  expect(waiting.textContent).toContain("Waiting on a person");
  expect(waiting.textContent).toContain("Asked");
  const approved = runsRow("Stage 1 · 2");
  expect(approved.textContent).toContain("Approved by");
  expect(approved.textContent).toContain("dana");
  expect(approved.textContent).toContain("Reads well.");
  expect(approved.textContent).toContain("Answered");
  const rejected = runsRow("Stage 1 · 3");
  expect(rejected.textContent).toContain("Rejected by");
  expect(rejected.textContent).toContain("Add the flag.");
  for (const row of [waiting, approved, rejected]) {
    expect(row.textContent).not.toMatch(/Queued|Running|Starting|Waiting \d/u);
    expect(row.textContent).not.toContain("No run figures");
  }
});

test("a withdrawn approval's row reads as withdrawn, and never as waiting or answered", async () => {
  mounted({
    actions: [],
    executions: [
      work,
      approvalRun("e-gone", 2, 1, {
        status: "Cancelled",
        terminalAt: "2026-08-27T00:05:00Z",
      }),
    ],
  });
  await settled();
  const withdrawn = runsRow("Stage 1");
  expect(withdrawn.textContent).toContain("Withdrawn without an answer");
  expect(withdrawn.textContent).not.toMatch(/Waiting|Answered|Asked/u);
});

test("an answered approval's page offers its Summary alone: who answered, when, and their feedback whole", async () => {
  mounted(answeredRows, undefined, <TicketRunPageAt task={4} />);
  await settled();
  const views = screen.getByRole("navigation", { name: "Run" });
  expect(
    within(views)
      .getAllByRole("link")
      .map((link) => link.textContent),
  ).toStrictEqual(["Summary"]);
  const body = document.querySelector(".ticket-run-body");
  expect(body?.textContent).toContain("Rejected by");
  expect(body?.textContent).toContain("eli");
  expect(body?.textContent).toContain("Add the flag.");
  expect(document.querySelector(".ticket-run-head")?.textContent).toContain(
    "Rejected",
  );
});

type Change = { readonly subject: string; readonly effect: string };

function changesRead(changes: readonly Change[]): Record<string, unknown> {
  const counted = (effect: string): number =>
    changes.filter((change) => change.effect === effect).length;
  return {
    read: "Read",
    changes,
    counts: {
      Create: counted("Create"),
      Update: counted("Update"),
      Delete: counted("Delete"),
      Replace: counted("Replace"),
    },
  };
}

const planShown = {
  shown: "Document",
  execution: "e-plan",
  ordinal: 3,
  bytes: 2_048,
  output: "plan",
};

const routine = changesRead([
  { subject: "aws_s3_bucket.logs", effect: "Update" },
  { subject: "aws_iam_role.reader", effect: "Create" },
]);

function servedAsking(
  approval: Record<string, unknown>,
  over: Record<string, unknown> = {},
): Served {
  const base = asking("action-eval", "e-approval", 1)["approval"] as object;
  return {
    ...servedOne,
    actions: [
      asking("action-eval", "e-approval", 1, {
        ...over,
        approval: { ...base, ...approval },
      }),
    ],
  };
}

function rowTerms(asked: HTMLElement): readonly Element[] {
  return [
    ...(asked
      .querySelector("dl.fields")
      ?.querySelectorAll(":scope > .field > dt") ?? []),
  ];
}

function rowsNamed(asked: HTMLElement): readonly (string | null)[] {
  return rowTerms(asked).map((term) => term.textContent);
}

function rowOf(asked: HTMLElement, name: string): HTMLElement {
  const term = rowTerms(asked).find((each) => each.textContent === name);
  const value = term?.nextElementSibling;
  if (!(value instanceof HTMLElement)) throw new Error(`no row ${name}`);
  return value;
}

async function approveOffered(): Promise<boolean> {
  return (
    screen.queryAllByRole("button", { name: "Approve" }).length > 0 ||
    (await ticketHeaderMenuEntries()).includes("Approve")
  );
}

async function rejectOffered(): Promise<boolean> {
  return (
    within(question()).queryAllByRole("button", { name: "Reject" }).length >
      0 &&
    (within(ticketHeader()).queryAllByRole("button", { name: "Reject" })
      .length > 0 ||
      (await ticketHeaderMenuEntries()).includes("Reject"))
  );
}

test("a routine plan's card reads who answers, what to look at, the changes, the plan and the work, in that order", async () => {
  mounted(servedAsking({ changes: routine, shown: planShown }));
  await settled();
  const asked = question();
  expect(rowsNamed(asked)).toStrictEqual([
    "Who answers",
    "What to look at",
    "Changes",
    "Plan",
    "Work",
  ]);
  const changes = rowOf(asked, "Changes");
  expect(changes.textContent).toContain("Update 1");
  expect(changes.textContent).toContain("Create 1");
  expect(changes.textContent).not.toMatch(/Replace|Delete/u);
  expect(
    [...changes.querySelectorAll("li")].map((row) => row.textContent),
  ).toStrictEqual(["~Updateaws_s3_bucket.logs", "+Createaws_iam_role.reader"]);
  expect(changes.querySelector("code")?.textContent).toBe("aws_s3_bucket.logs");
  expect(asked.querySelector(".text-tone-fail")).toBeNull();
  expect(rowOf(asked, "Who answers").textContent).toBe(
    "Any developer of this project",
  );
  expect(await approveOffered()).toBe(true);
});

test("the document is fetched only once its disclosure is opened, and opens inside the card", async () => {
  mounted(servedAsking({ changes: routine, shown: planShown }));
  await settled();
  const asked = question();
  expect(contentAsked).toStrictEqual([]);
  expect(asked.textContent).not.toContain(planText);
  await turned(() => {
    within(rowOf(asked, "Plan")).getByRole("button", { name: "Open" }).click();
  });
  await settled();
  expect(contentAsked).toHaveLength(1);
  expect(contentAsked[0]).toContain("/executions/e-plan/artifacts/3");
  expect(rowOf(asked, "Plan").textContent).toContain(planText);
});

test("an approval with neither a document nor changes draws no Changes, Plan or Document row", async () => {
  mounted();
  await settled();
  expect(rowsNamed(question())).toStrictEqual([
    "Who answers",
    "What to look at",
    "Work",
  ]);
});

test("an approval that shows a document but names no changes calls it Document", async () => {
  mounted(servedAsking({ shown: planShown }));
  await settled();
  expect(rowsNamed(question())).toStrictEqual([
    "Who answers",
    "What to look at",
    "Document",
    "Work",
  ]);
});

const destructive = changesRead([
  ...Array.from({ length: 7 }, (_, index) => ({
    subject: `aws_instance.old_${String(index)}`,
    effect: "Delete",
  })),
  { subject: "aws_db_instance.main", effect: "Replace" },
  ...Array.from({ length: 8 }, (_, index) => ({
    subject: `aws_instance.new_${String(index)}`,
    effect: "Create",
  })),
]);

const destructiveRule = {
  inForce: "Destructive",
  because: "SummaryDestructive",
  approvers: "Admin",
};

test("a destructive plan names its rule's approvers and why, keeps every delete and replace on screen in the fail tone, and folds the creates past five", async () => {
  mounted(
    servedAsking({
      changes: destructive,
      shown: planShown,
      destructive: { approvers: "Admin" },
      rule: destructiveRule,
    }),
  );
  await settled();
  const asked = question();
  const who = rowOf(asked, "Who answers");
  expect(who.textContent).toContain("Any admin of this project");
  expect(who.textContent).toContain("· the plan deletes or replaces");
  expect(who.textContent).not.toContain("developer");
  const changes = rowOf(asked, "Changes");
  expect(changes.textContent).toMatch(/^Replace 1Delete 7Create 8/u);
  const failing = [...changes.querySelectorAll("li.text-tone-fail")];
  expect(failing).toHaveLength(8);
  expect(failing.map((row) => row.textContent?.slice(0, 1))).toContain("±");
  expect(
    failing.filter((row) => row.textContent?.startsWith("−")),
  ).toHaveLength(7);
  expect(changes.querySelectorAll("li")).toHaveLength(13);
  const more = within(changes).getByRole("button", { name: "3 more" });
  expect(changes.textContent).not.toContain("aws_instance.new_5");
  await turned(() => {
    more.click();
  });
  expect(changes.querySelectorAll("li")).toHaveLength(16);
  expect(changes.textContent).toContain("aws_instance.new_7");
  expect(await approveOffered()).toBe(true);
});

test("many deletes are never folded, however many there are", async () => {
  mounted(
    servedAsking({
      changes: changesRead(
        Array.from({ length: 40 }, (_, index) => ({
          subject: `aws_instance.gone_${String(index)}`,
          effect: "Delete",
        })),
      ),
      rule: destructiveRule,
    }),
  );
  await settled();
  const changes = rowOf(question(), "Changes");
  expect(changes.querySelectorAll("li.text-tone-fail")).toHaveLength(40);
  expect(within(changes).queryByRole("button", { name: /more$/u })).toBeNull();
});

test.each([
  [
    "Read with none",
    {
      read: "Read",
      changes: [],
      counts: { Create: 0, Update: 0, Delete: 0, Replace: 0 },
    },
    "None",
  ],
  ["Absent", { read: "Absent" }, "Unread"],
  ["Unreadable", { read: "Unreadable", rule: "NotJson" }, "Unread"],
  ["Unavailable", { read: "Unavailable" }, "Unavailable"],
])("changes %s read as one word", async (_, changes, said) => {
  mounted(servedAsking({ changes }));
  await settled();
  expect(rowOf(question(), "Changes").textContent).toBe(said);
});

test("an absent plan reads Absent, and withholds Approve from the card and the header menu, saying why, while Reject stays", async () => {
  mounted(
    servedAsking({
      changes: routine,
      shown: { shown: "Absent", absence: "EvaluatorNotPassed" },
    }),
  );
  await settled();
  const asked = question();
  expect(rowOf(asked, "Plan").textContent).toBe("Absent");
  expect(asked.textContent).toContain("No plan, so no Approve.");
  expect(await approveOffered()).toBe(false);
  expect(await rejectOffered()).toBe(true);
});

test("a document past the preview bound withholds Approve as an absent one does", async () => {
  mounted(
    servedAsking({
      shown: { ...planShown, bytes: outputPreviewBytesMax + 1 },
    }),
  );
  await settled();
  expect(question().textContent).toContain("No document, so no Approve.");
  expect(await approveOffered()).toBe(false);
  expect(await rejectOffered()).toBe(true);
});

test("a document at the preview bound keeps Approve", async () => {
  mounted(
    servedAsking({ shown: { ...planShown, bytes: outputPreviewBytesMax } }),
  );
  await settled();
  expect(question().textContent).not.toContain("so no Approve");
  expect(await approveOffered()).toBe(true);
});

test.each([
  ["SummaryAbsent", { read: "Absent" }],
  ["SummaryUnreadable", { read: "Unreadable", rule: "ShapeInvalid" }],
])(
  "a destructive rule in force because of %s names why, and withholds Approve while Reject stays",
  async (because, changes) => {
    mounted(
      servedAsking({
        changes,
        rule: { inForce: "Destructive", because, approvers: ["dana"] },
      }),
    );
    await settled();
    const asked = question();
    const who = rowOf(asked, "Who answers");
    expect(who.textContent).toContain("dana");
    expect(who.textContent).toContain("· the changes are unread");
    expect(asked.textContent).toContain(
      "The changes are unread, so no Approve.",
    );
    expect(await approveOffered()).toBe(false);
    expect(await rejectOffered()).toBe(true);
  },
);

test("a rule that is unknown names the workload's own approvers, with no reason", async () => {
  mounted(
    servedAsking(
      {
        approvers: ["eli"],
        changes: { read: "Unavailable" },
        rule: { inForce: "Unknown", because: "SummaryUnavailable" },
      },
      { answerable: false },
    ),
  );
  await settled();
  expect(rowOf(question(), "Who answers").textContent).toBe("eli");
});

test("a person who may not answer sees every row of the card, no buttons, and Waiting where they would be", async () => {
  mounted(
    servedAsking(
      {
        changes: destructive,
        shown: planShown,
        rule: destructiveRule,
      },
      { answerable: false },
    ),
  );
  await settled();
  const asked = question();
  expect(rowsNamed(asked)).toStrictEqual([
    "Who answers",
    "What to look at",
    "Changes",
    "Plan",
    "Work",
  ]);
  expect(
    rowOf(asked, "Changes").querySelectorAll("li.text-tone-fail"),
  ).toHaveLength(8);
  expect(await answersOffered()).toBe(0);
  expect(within(asked).getByText("Waiting")).toBeDefined();
  expect(asked.textContent).not.toContain("so no Approve");
});
