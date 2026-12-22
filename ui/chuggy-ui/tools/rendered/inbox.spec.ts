import {
  inboxResponseSchema,
  outputContentResponseSchema,
} from "../../../../src/contract/responses.ts";

import {
  expect,
  renderedDist,
  renderedNoOverflow,
  renderedNoViolations,
  renderedOpen,
  renderedTouchTargets,
  test,
} from "./driver.ts";
import type { RenderedViewport } from "./driver.ts";
import { servedOpen } from "./served.ts";
import { stubApiProject, stubApiRead, stubApiTenant } from "./stubApi.ts";

const zodProbeViolation = { directive: "script-src", blocked: "eval" };

const inboxViewports: readonly RenderedViewport[] = ["phone", "desk"];

const inboxPath = `/${stubApiTenant}/${stubApiProject}/inbox`;

const inboxReadPath = `/api/v1/tenants/${stubApiTenant}/projects/${stubApiProject}/inbox`;

const inboxPlanReadPath = `/api/v1/tenants/${stubApiTenant}/projects/${stubApiProject}/executions/execution-plan/artifacts/1`;

const inboxPlanSubject = `module.release_notes_storage.aws_s3_bucket_lifecycle_configuration.${"archived_release_notes_".repeat(4)}rule`;

const inboxPlanChanges = [
  { subject: inboxPlanSubject, effect: "Replace" },
  { subject: "aws_s3_bucket.release_notes_previous", effect: "Delete" },
  ...Array.from({ length: 7 }, (_, index) => ({
    subject: `aws_s3_object.release_note_page_${String(index)}`,
    effect: "Create",
  })),
];

function inboxTicket(
  ticket: number,
  phase: string,
  title: string,
  over: Readonly<Record<string, unknown>> = {},
) {
  return {
    ticket,
    title,
    phase,
    sequence: ticket,
    revision: 1,
    releasedAt: "2026-11-01T00:00:00Z",
    changedAt: "2026-11-02T00:00:00Z",
    revokedDependencies: [],
    openDependencies: [],
    ...over,
  };
}

function inboxEntry(
  ticket: ReturnType<typeof inboxTicket>,
  over: Readonly<Record<string, unknown>> = {},
) {
  return { ticket, actions: [], ...over };
}

const inboxEntries = [
  inboxEntry(inboxTicket(11, "Evaluation", "Release notes"), {
    actions: [
      {
        ticket: 11,
        action: "action-rendered",
        kind: "EvaluationApproval",
        authorizingSequence: 51,
        admits: ["Approve", "Reject"],
        answerable: true,
        approval: {
          execution: "execution-rendered",
          workCycle: 2,
          stage: 1,
          generation: 1,
          evaluator: 1,
          instructions:
            "Read every changed page of the release notes against the tickets it names before passing it",
          approvers: "Developer",
          destructive: { approvers: "Developer" },
          shown: {
            shown: "Document",
            execution: "execution-plan",
            ordinal: 1,
            bytes: 4_096,
            output: "plan",
          },
          changes: {
            read: "Read",
            changes: inboxPlanChanges,
            counts: { Create: 7, Update: 0, Delete: 1, Replace: 1 },
          },
          rule: {
            inForce: "Destructive",
            because: "SummaryDestructive",
            approvers: "Developer",
          },
        },
      },
    ],
  }),
  inboxEntry(
    inboxTicket(
      4,
      "Escalated",
      "Draw every item of the inbox from the one record list primitive the console shares",
      {
        escalation: { kind: "WorkFailureEscalated", resumeAt: "ResumeWork" },
      },
    ),
  ),
  inboxEntry(inboxTicket(42, "Pending", "Write the brief")),
];

for (const viewport of inboxViewports)
  test(`the inbox, an approval's opened plan and Revoke's dialog do not scroll sideways on the ${viewport}, and nothing else is refused`, async ({
    browser,
  }) => {
    const served = await servedOpen({
      root: renderedDist,
      reads: [
        stubApiRead(inboxReadPath, inboxResponseSchema, {
          entries: inboxEntries,
          count: inboxEntries.length,
          more: false,
        }),
        stubApiRead(inboxPlanReadPath, outputContentResponseSchema, {
          read: "Content",
          mediaType: "text/plain",
          renderer: "Text",
          encoding: "Utf8",
          content: `-/+ resource "${inboxPlanSubject}" {${" ".repeat(4)}${"id = ".repeat(40)}}`,
        }),
      ],
    });
    try {
      const rendered = await renderedOpen(browser, served.origin, {
        route: inboxPath,
        viewport,
        touch: viewport === "phone",
        signedIn: true,
        ready: (page) => page.getByRole("heading", { name: /^Questions/u }),
      });
      const page = rendered.page;
      const inbox = page.locator(".inbox-page");
      await expect(inbox.getByRole("heading", { level: 2 })).toHaveText([
        /^Approvals/u,
        /^Questions/u,
      ]);
      await expect(inbox.getByRole("heading", { level: 3 })).toHaveCount(3);
      await renderedNoOverflow(page);
      if (viewport === "phone") await renderedTouchTargets(page, inbox);
      await page.getByRole("button", { name: "Open" }).click();
      await expect(page.locator("pre.preview")).toBeVisible();
      await page.getByRole("button", { name: "2 more" }).click();
      await renderedNoOverflow(page);
      await page.getByRole("button", { name: "revoke" }).click();
      const dialog = page.getByRole("dialog", { name: "Revoke this ticket?" });
      await expect(dialog).toBeVisible();
      await renderedNoOverflow(page);
      if (viewport === "phone") await renderedTouchTargets(page, dialog);
      renderedNoViolations(rendered, [zodProbeViolation]);
      expect(served.unanswered).toEqual([]);
    } finally {
      await served.close();
    }
  });
